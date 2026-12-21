import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "../../src/types/diagnosis";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  canonicalizeSubject,
  getSubjectVariantsForQuery,
} from "../learning/subjectTaxonomy";
import { analyzeAndValidateExtractedContent } from "./contentPipeline";
import type { DocumentsQueryParams } from "./validators";

const PRIVATE_BUCKET = "studyhub-private-docs";

function isMissingColumnError(err: unknown): boolean {
  const msg = String((err as any)?.message || "").toLowerCase();
  return msg.includes("column") && msg.includes("does not exist");
}

function isDocumentStaff(appRole: UserRole): boolean {
  return (
    appRole === "admin" ||
    appRole === "super_admin" ||
    appRole === "content_reviewer" ||
    appRole === "reviewer" ||
    appRole === "content_manager"
  );
}

async function recordDocumentStatusHistory(
  supabase: SupabaseClient,
  entry: {
    documentId: string;
    previousPermissionStatus: string | null;
    nextPermissionStatus: string;
    previousProcessingStatus: string | null;
    nextProcessingStatus: string | null;
    changedBy: string;
    reason?: string;
  }
): Promise<void> {
  try {
    await supabase.from("document_status_history").insert({
      document_id: entry.documentId,
      previous_permission_status: entry.previousPermissionStatus,
      next_permission_status: entry.nextPermissionStatus,
      previous_processing_status: entry.previousProcessingStatus,
      next_processing_status: entry.nextProcessingStatus,
      changed_by: entry.changedBy,
      reason: entry.reason ?? null,
    });
  } catch (err) {
    console.warn("[Documents] Could not log document_status_history:", err);
  }
}

export async function listDocuments(
  supabase: SupabaseClient,
  params: DocumentsQueryParams,
  appRole: UserRole,
  userId: string
) {
  let query = supabase.from("documents").select(
    `
      *,
      permissions:document_permissions(*),
      uploader:profiles!documents_uploaded_by_fkey(id, full_name, email)
    `,
    { count: "exact" }
  );

  const isAdminOrReviewer = isDocumentStaff(appRole);

  if (!isAdminOrReviewer) {
    query = query.or(`permission_status.eq.approved,uploaded_by.eq.${userId}`);
  }

  if (params.grade) {
    query = query.eq("grade", params.grade);
  }
  if (params.subject) {
    const variants = getSubjectVariantsForQuery(params.subject);
    if (variants.length > 1) {
      query = query.in("subject", variants);
    } else {
      query = query.ilike("subject", `%${params.subject}%`);
    }
  }
  if (params.permission_status) {
    query = query.eq("permission_status", params.permission_status);
  }
  if (params.processing_status) {
    query = query.eq("processing_status", params.processing_status);
  }
  if (params.search) {
    query = query.or(`title.ilike.%${params.search}%,description.ilike.%${params.search}%`);
  }

  const { data, count, error } = await query.order("created_at", { ascending: false }).limit(100);

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to list documents: ${error.message}`);
  }

  return {
    documents: data ?? [],
    total: count ?? (data ?? []).length,
  };
}

export async function getDocumentById(
  supabase: SupabaseClient,
  id: string,
  appRole: UserRole,
  userId: string
) {
  const { data, error } = await supabase
    .from("documents")
    .select(
      `
      *,
      permissions:document_permissions(*),
      uploader:profiles!documents_uploaded_by_fkey(id, full_name, email),
      jobs:document_ingestion_jobs(id, document_id, job_type, status, error_message, attempt_count, max_attempts, next_retry_at, started_at, completed_at, created_at, updated_at, result_metadata)
    `
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to fetch document: ${error.message}`);
  }
  if (!data) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  const isAdminOrReviewer = isDocumentStaff(appRole);
  const isOwner = data.uploaded_by === userId;
  const isApproved =
    data.permission_status === "approved" &&
    ["ready", "completed"].includes(data.processing_status);

  if (!isAdminOrReviewer && !isOwner && !isApproved) {
    throw new DiagnosisHttpError(403, "FORBIDDEN", "You do not have access to this document.");
  }

  return data;
}

export async function createDocumentViewLink(
  supabase: SupabaseClient,
  id: string,
  appRole: UserRole,
  userId: string
) {
  const document = await getDocumentById(supabase, id, appRole, userId);

  if (
    document.file_mime_type?.toLowerCase() !== "application/pdf" ||
    !document.file_name?.toLowerCase().endsWith(".pdf")
  ) {
    throw new DiagnosisHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Only PDF documents can be viewed.");
  }

  const bucket = document.storage_bucket || PRIVATE_BUCKET;
  if (
    bucket !== PRIVATE_BUCKET ||
    typeof document.storage_path !== "string" ||
    !document.storage_path ||
    document.storage_path.startsWith("inline://")
  ) {
    throw new DiagnosisHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "This document cannot be viewed as a PDF.");
  }

  const expiresIn = 300;
  const { data, error } = await supabase.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(document.storage_path, expiresIn);

  if (error || !data?.signedUrl) {
    throw new DiagnosisHttpError(500, "STORAGE_ERROR", "Could not create a temporary PDF view link.");
  }

  return {
    signedUrl: data.signedUrl,
    title: document.title,
    expiresIn,
  };
}

export async function createDocumentRecord(
  supabase: SupabaseClient,
  userId: string,
  meta: {
    title: string;
    description: string | null;
    subject: string;
    grade: number;
    textbook_series?: string | null;
    source_type: string;
    rights_basis: string;
    curriculum_id: string | null;
    chapter_id: string | null;
    lesson_id: string | null;
  },
  file: {
    originalname: string;
    buffer: Buffer;
    mimetype: string;
    size: number;
  }
) {
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const cleanFileName = file.originalname.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `uploads/${userId}/${Date.now()}_${randomSuffix}_${cleanFileName}`;

  const { error: uploadErr } = await supabase.storage
    .from(PRIVATE_BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (uploadErr) {
    throw new DiagnosisHttpError(
      500,
      "STORAGE_ERROR",
      `Failed to store file in private storage: ${uploadErr.message}`
    );
  }

  const canonicalSubject = canonicalizeSubject(meta.subject) || meta.subject;

  let { data: docData, error: docErr } = await supabase
    .from("documents")
    .insert({
      title: meta.title,
      description: meta.description,
      subject: canonicalSubject,
      grade: meta.grade,
      textbook_series: meta.textbook_series ?? null,
      curriculum_id: meta.curriculum_id,
      chapter_id: meta.chapter_id,
      lesson_id: meta.lesson_id,
      file_name: file.originalname,
      file_size: file.size,
      file_mime_type: file.mimetype,
      storage_bucket: PRIVATE_BUCKET,
      storage_path: storagePath,
      source_type: meta.source_type,
      content_mode: "AUTHORIZED_CONTENT",
      pipeline_status: "EXTRACTION_PENDING",
      processing_status: "pending",
      permission_status: "pending_review",
      uploaded_by: userId,
    })
    .select("*")
    .single();

  if (docErr && isMissingColumnError(docErr)) {
    ({ data: docData, error: docErr } = await supabase
      .from("documents")
      .insert({
        title: meta.title,
        description: meta.description,
        subject: canonicalSubject,
        grade: meta.grade,
        curriculum_id: meta.curriculum_id,
        chapter_id: meta.chapter_id,
        lesson_id: meta.lesson_id,
        file_name: file.originalname,
        file_size: file.size,
        file_mime_type: file.mimetype,
        storage_bucket: PRIVATE_BUCKET,
        storage_path: storagePath,
        source_type: meta.source_type === "studyhub_authored" ? "official_curriculum" : meta.source_type,
        processing_status: "pending",
        permission_status: "pending_review",
        uploaded_by: userId,
      })
      .select("*")
      .single());
  }

  if (docErr || !docData) {
    await supabase.storage.from(PRIVATE_BUCKET).remove([storagePath]);
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to create document record: ${docErr?.message}`
    );
  }

  const { error: permErr } = await supabase.from("document_permissions").insert({
    document_id: docData.id,
    rights_basis: meta.rights_basis,
    storage_permission: true,
    ai_processing_permission: false,
    verification_status: "pending_review",
  });

  if (permErr) {
    console.warn("Warning: failed to insert initial document permission record:", permErr);
  }

  return docData;
}

export async function createDocumentTextRecord(
  supabase: SupabaseClient,
  userId: string,
  meta: {
    title: string;
    description: string | null;
    subject: string;
    grade: number;
    textbook_series?: string | null;
    source_type: string;
    rights_basis: string;
    curriculum_id: string | null;
    chapter_id: string | null;
    lesson_id: string | null;
  },
  contentText: string
) {
  const canonicalSubject = canonicalizeSubject(meta.subject) || meta.subject;
  const quality = analyzeAndValidateExtractedContent({
    title: meta.title,
    subject: canonicalSubject,
    grade: meta.grade,
    rawText: contentText,
    rightsBasis: meta.rights_basis,
    contentMode: "AUTHORIZED_CONTENT",
  });

  const buffer = Buffer.from(quality.normalizedText || contentText, "utf-8");
  const safeSlug = meta.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "studyhub_text";
  const storagePath = `uploads/${userId}/${Date.now()}_${safeSlug}.txt`;

  // Store text file in private bucket (best effort fallback to virtual path if storage unavailable in dev)
  const { error: storageErr } = await supabase.storage
    .from(PRIVATE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: "text/plain; charset=utf-8",
      upsert: false,
    });

  const finalStoragePath = storageErr ? `inline://${userId}/${Date.now()}_${safeSlug}.txt` : storagePath;
  const nextPipelineStatus = !quality.qualityPassed
    ? quality.isMetadataOnly
      ? "METADATA_ONLY"
      : "FAILED"
    : "REVIEW_REQUIRED";

  let { data: docData, error: docErr } = await supabase
    .from("documents")
    .insert({
      title: meta.title,
      description: meta.description,
      subject: canonicalSubject,
      grade: meta.grade,
      textbook_series: meta.textbook_series ?? null,
      curriculum_id: meta.curriculum_id,
      chapter_id: meta.chapter_id,
      lesson_id: meta.lesson_id,
      file_name: `${safeSlug}.txt`,
      file_size: Math.max(1, buffer.byteLength),
      file_mime_type: "text/plain",
      storage_bucket: PRIVATE_BUCKET,
      storage_path: finalStoragePath,
      source_type: meta.source_type,
      content_mode: "AUTHORIZED_CONTENT",
      pipeline_status: nextPipelineStatus,
      quality_passed: quality.qualityPassed,
      content_hash: quality.contentHash,
      rejection_reason: quality.qualityPassed
        ? null
        : quality.issues.map((i) => i.message).join(" | "),
      processing_status: "ready",
      permission_status: "pending_review",
      uploaded_by: userId,
    })
    .select("*")
    .single();

  if (docErr && isMissingColumnError(docErr)) {
    ({ data: docData, error: docErr } = await supabase
      .from("documents")
      .insert({
        title: meta.title,
        description: meta.description,
        subject: canonicalSubject,
        grade: meta.grade,
        curriculum_id: meta.curriculum_id,
        chapter_id: meta.chapter_id,
        lesson_id: meta.lesson_id,
        file_name: `${safeSlug}.txt`,
        file_size: Math.max(1, buffer.byteLength),
        file_mime_type: "text/plain",
        storage_bucket: PRIVATE_BUCKET,
        storage_path: finalStoragePath,
        source_type: meta.source_type === "studyhub_authored" ? "official_curriculum" : meta.source_type,
        processing_status: "ready",
        permission_status: "pending_review",
        uploaded_by: userId,
      })
      .select("*")
      .single());
  }

  if (docErr || !docData) {
    if (!storageErr) {
      await supabase.storage.from(PRIVATE_BUCKET).remove([storagePath]);
    }
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to save structured text document: ${docErr?.message}`
    );
  }

  await supabase.from("document_permissions").insert({
    document_id: docData.id,
    rights_basis: meta.rights_basis,
    storage_permission: true,
    ai_processing_permission: false,
    verification_status: "pending_review",
  });

  const nowIso = new Date().toISOString();
  const { error: extErr } = await supabase.from("document_extractions").upsert(
    {
      document_id: docData.id,
      extracted_text: quality.normalizedText,
      normalized_text: quality.normalizedText,
      character_count: quality.metrics.charCount,
      normalized_sections: quality.normalizedSections,
      quality_report: {
        qualityPassed: quality.qualityPassed,
        isMetadataOnly: quality.isMetadataOnly,
        issues: quality.issues,
        metrics: quality.metrics,
      },
      extraction_method: "direct-structured-text",
      extraction_version: "2.0",
      page_count: 1,
      status: "completed",
      extracted_at: nowIso,
      edited_by: userId,
      edited_at: nowIso,
    },
    { onConflict: "document_id" }
  );

  if (extErr && isMissingColumnError(extErr)) {
    await supabase.from("document_extractions").upsert(
      {
        document_id: docData.id,
        extracted_text: quality.normalizedText,
        extraction_method: "direct-structured-text",
        extraction_version: "2.0",
        page_count: 1,
        status: "completed",
        extracted_at: nowIso,
      },
      { onConflict: "document_id" }
    );
  }

  return {
    document: docData,
    qualityReport: quality,
  };
}

export async function approveDocument(
  supabase: SupabaseClient,
  documentId: string,
  reviewerId: string,
  reason?: string
) {
  const { data: existingDoc, error: fetchErr } = await supabase
    .from("documents")
    .select("*, permissions:document_permissions(*)")
    .eq("id", documentId)
    .maybeSingle();

  if (fetchErr) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to inspect document before approval: ${fetchErr.message}`
    );
  }
  if (!existingDoc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  if ((existingDoc as any).content_mode === "EXTERNAL_REFERENCE") {
    throw new DiagnosisHttpError(
      400,
      "EXTERNAL_REFERENCE_CANNOT_APPROVE_FOR_RAG",
      "Liên kết ngoài (EXTERNAL_REFERENCE) không được phê duyệt làm tài liệu nội dung học tập hoặc lập chỉ mục RAG."
    );
  }

  const permRecord = Array.isArray((existingDoc as any).permissions)
    ? (existingDoc as any).permissions[0]
    : (existingDoc as any).permissions;

  if (permRecord && permRecord.storage_permission === false) {
    throw new DiagnosisHttpError(
      400,
      "RIGHTS_VALIDATION_FAILED",
      "Cannot approve document without storage permission."
    );
  }
  if (!permRecord || !permRecord.rights_basis) {
    throw new DiagnosisHttpError(
      400,
      "RIGHTS_VALIDATION_FAILED",
      "Cannot approve document without declared copyright/rights basis."
    );
  }

  // Enforce quality validation before approving extracted documents
  const { data: extraction } = await supabase
    .from("document_extractions")
    .select("*")
    .eq("document_id", documentId)
    .maybeSingle();

  if (extraction) {
    const bodyText = (extraction as any).normalized_text ?? extraction.extracted_text ?? "";
    const quality = analyzeAndValidateExtractedContent({
      title: existingDoc.title,
      subject: existingDoc.subject,
      grade: existingDoc.grade,
      rawText: bodyText,
      rightsBasis: permRecord.rights_basis,
      contentMode: (existingDoc as any).content_mode || "AUTHORIZED_CONTENT",
    });

    if (!quality.qualityPassed) {
      throw new DiagnosisHttpError(
        400,
        "QUALITY_VALIDATION_FAILED",
        `Không thể duyệt tài liệu vì chưa đạt kiểm định chất lượng: ${quality.issues
          .filter((i) => i.severity === "error")
          .map((i) => i.message)
          .join(" ")}`
      );
    }
  }

  const hasExtraction = Boolean(extraction);
  const nextProcessingStatus = hasExtraction
    ? existingDoc.processing_status === "ready"
      ? "ready"
      : "completed"
    : "pending";

  let { data: doc, error: docErr } = await supabase
    .from("documents")
    .update({
      permission_status: "approved",
      processing_status: nextProcessingStatus,
      pipeline_status: hasExtraction ? "APPROVED" : "EXTRACTION_PENDING",
      quality_passed: hasExtraction,
      rejection_reason: null,
    })
    .eq("id", documentId)
    .select("*")
    .single();

  if (docErr && isMissingColumnError(docErr)) {
    ({ data: doc, error: docErr } = await supabase
      .from("documents")
      .update({
        permission_status: "approved",
        processing_status: nextProcessingStatus,
      })
      .eq("id", documentId)
      .select("*")
      .single());
  }

  if (docErr || !doc) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to approve document: ${docErr?.message}`);
  }

  const { error: permErr } = await supabase
    .from("document_permissions")
    .upsert(
      {
        document_id: documentId,
        rights_basis: permRecord.rights_basis,
        storage_permission: true,
        ai_processing_permission: true,
        verification_status: "approved",
        reviewed_by: reviewerId,
        verified_at: new Date().toISOString(),
      },
      { onConflict: "document_id" }
    );

  if (permErr) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to update document permissions: ${permErr.message}`
    );
  }

  await recordDocumentStatusHistory(supabase, {
    documentId,
    previousPermissionStatus: existingDoc.permission_status ?? null,
    nextPermissionStatus: "approved",
    previousProcessingStatus: existingDoc.processing_status ?? null,
    nextProcessingStatus,
    changedBy: reviewerId,
    reason,
  });

  return doc;
}

export async function rejectDocument(
  supabase: SupabaseClient,
  documentId: string,
  reviewerId: string,
  reason?: string
) {
  const { data: existingDoc } = await supabase
    .from("documents")
    .select("id, permission_status, processing_status")
    .eq("id", documentId)
    .maybeSingle();

  if (!existingDoc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  let { data: doc, error: docErr } = await supabase
    .from("documents")
    .update({
      permission_status: "rejected",
      processing_status: "failed",
      pipeline_status: "FAILED",
      rejection_reason: reason ?? null,
    })
    .eq("id", documentId)
    .select("*")
    .single();

  if (docErr && isMissingColumnError(docErr)) {
    ({ data: doc, error: docErr } = await supabase
      .from("documents")
      .update({
        permission_status: "rejected",
        processing_status: "failed",
      })
      .eq("id", documentId)
      .select("*")
      .single());
  }

  if (docErr || !doc) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to reject document: ${docErr?.message}`);
  }

  await supabase
    .from("document_permissions")
    .upsert(
      {
        document_id: documentId,
        storage_permission: true,
        ai_processing_permission: false,
        verification_status: "rejected",
        reviewed_by: reviewerId,
        verified_at: new Date().toISOString(),
      },
      { onConflict: "document_id" }
    );

  await recordDocumentStatusHistory(supabase, {
    documentId,
    previousPermissionStatus: existingDoc.permission_status ?? null,
    nextPermissionStatus: "rejected",
    previousProcessingStatus: existingDoc.processing_status ?? null,
    nextProcessingStatus: "failed",
    changedBy: reviewerId,
    reason,
  });

  return doc;
}

export async function revokeDocument(
  supabase: SupabaseClient,
  documentId: string,
  reviewerId: string,
  reason?: string
) {
  const { data: existingDoc } = await supabase
    .from("documents")
    .select("id, permission_status, processing_status")
    .eq("id", documentId)
    .maybeSingle();

  if (!existingDoc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  let { data: doc, error: docErr } = await supabase
    .from("documents")
    .update({
      permission_status: "revoked",
      processing_status: "stopped",
      pipeline_status: "REVOKED",
      rejection_reason: reason ?? null,
    })
    .eq("id", documentId)
    .select("*")
    .single();

  if (docErr && isMissingColumnError(docErr)) {
    ({ data: doc, error: docErr } = await supabase
      .from("documents")
      .update({
        permission_status: "revoked",
        processing_status: "stopped",
      })
      .eq("id", documentId)
      .select("*")
      .single());
  }

  if (docErr || !doc) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to revoke document: ${docErr?.message}`);
  }

  await supabase
    .from("document_permissions")
    .upsert(
      {
        document_id: documentId,
        storage_permission: true,
        ai_processing_permission: false,
        verification_status: "revoked",
        reviewed_by: reviewerId,
        verified_at: new Date().toISOString(),
      },
      { onConflict: "document_id" }
    );

  const { error: stopJobsError } = await supabase.rpc(
    "stop_document_ingestion_jobs_for_revoked_document",
    {
      p_document_id: documentId,
      p_error_message: reason || "Revoked by administrator.",
    }
  );
  if (stopJobsError) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      "Failed to stop document ingestion jobs after revocation."
    );
  }

  await recordDocumentStatusHistory(supabase, {
    documentId,
    previousPermissionStatus: existingDoc.permission_status ?? null,
    nextPermissionStatus: "revoked",
    previousProcessingStatus: existingDoc.processing_status ?? null,
    nextProcessingStatus: "stopped",
    changedBy: reviewerId,
    reason,
  });

  return doc;
}

export async function deleteDocument(
  supabase: SupabaseClient,
  documentId: string,
  appRole: UserRole,
  userId: string
) {
  const { data: doc } = await supabase
    .from("documents")
    .select("storage_path, storage_bucket, uploaded_by")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  const isAdmin = appRole === "admin" || appRole === "super_admin";
  const isOwner = doc.uploaded_by === userId;
  if (!isAdmin && !isOwner) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Only administrators or document owners can delete documents."
    );
  }

  const { count: revisionCount, error: revisionError } = await supabase
    .from("document_chunk_revisions")
    .select("id", { count: "exact", head: true })
    .eq("document_id", documentId);
  if (revisionError) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Could not verify historical citations before deleting the document: ${revisionError.message}`
    );
  }
  if ((revisionCount ?? 0) > 0) {
    throw new DiagnosisHttpError(
      409,
      "HISTORICAL_CITATIONS_RETAINED",
      "This document has indexed chunk revisions referenced by historical citations and cannot be hard-deleted."
    );
  }

  if (doc.storage_path && !doc.storage_path.startsWith("inline://")) {
    await supabase.storage.from(doc.storage_bucket || PRIVATE_BUCKET).remove([doc.storage_path]);
  }

  const { error } = await supabase.from("documents").delete().eq("id", documentId);
  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to delete document: ${error.message}`);
  }

  return { success: true, id: documentId };
}
