import type { SupabaseClient } from "@supabase/supabase-js";
import mammoth from "mammoth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  analyzeAndValidateExtractedContent,
  cleanExtractedText,
  type ContentQualityReport,
} from "./contentPipeline";
import { extractPdfPages } from "./pdfExtraction";

const PRIVATE_BUCKET = "studyhub-private-docs";

function isMissingColumnError(err: unknown): boolean {
  const msg = String((err as any)?.message || "").toLowerCase();
  return msg.includes("column") && msg.includes("does not exist");
}

function isExtractionStaff(appRole: string): boolean {
  return (
    appRole === "admin" ||
    appRole === "super_admin" ||
    appRole === "content_reviewer" ||
    appRole === "reviewer" ||
    appRole === "content_manager"
  );
}

export interface DocumentExtractionOptions {
  jobId?: string;
  background?: boolean;
  claimToken?: string;
}

export interface DocumentExtractionPersistencePayload {
  extracted_text: string;
  normalized_text: string;
  character_count: number;
  normalized_sections: ContentQualityReport["normalizedSections"];
  quality_report: {
    qualityPassed: boolean;
    isMetadataOnly: boolean;
    issues: ContentQualityReport["issues"];
    metrics: ContentQualityReport["metrics"];
  };
  extraction_method: string;
  extraction_version: string;
  page_count: number | null;
  pipeline_status: string;
  quality_passed: boolean;
  content_hash: string;
  rejection_reason: string | null;
  result_metadata: {
    extractionMethod: string;
    pageCount: number | null;
    characterCount: number;
    pipelineStatus: string;
    [key: string]: unknown;
  };
}

export class DocumentExtractionFailure extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean
  ) {
    super(message);
    this.name = "DocumentExtractionFailure";
  }
}

export class DocumentProcessingPermissionRevoked extends Error {
  constructor() {
    super("Document processing permissions changed.");
    this.name = "DocumentProcessingPermissionRevoked";
  }
}

function isTransientExtractionError(error: unknown): boolean {
  if (error instanceof DocumentExtractionFailure) return error.retryable;
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; status?: unknown; statusCode?: unknown };
  const status = Number(value.statusCode ?? value.status);
  if (status === 429 || status >= 500) return true;
  if (typeof value.code !== "string") return false;
  return /^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|080\d{2}|40001|40P01)$/.test(
    value.code
  );
}

export function normalizeExtractedText(raw: string): string {
  return cleanExtractedText(raw);
}

async function upsertExtractionWithQuality(
  supabase: SupabaseClient,
  params: {
    documentId: string;
    extractionMethod: string;
    pageCount: number | null;
    quality: ContentQualityReport;
    editedBy?: string;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const extendedRow = {
    document_id: params.documentId,
    extracted_text: params.quality.normalizedText,
    normalized_text: params.quality.normalizedText,
    character_count: params.quality.metrics.charCount,
    normalized_sections: params.quality.normalizedSections,
    quality_report: {
      qualityPassed: params.quality.qualityPassed,
      isMetadataOnly: params.quality.isMetadataOnly,
      issues: params.quality.issues,
      metrics: params.quality.metrics,
    },
    extraction_method: params.extractionMethod,
    extraction_version: "2.0",
    page_count: params.pageCount,
    status: "completed",
    extracted_at: nowIso,
    error_message: null,
    ...(params.editedBy ? { edited_by: params.editedBy, edited_at: nowIso } : {}),
  };

  let { error: extractUpsertErr } = await supabase
    .from("document_extractions")
    .upsert(extendedRow, { onConflict: "document_id" });

  if (extractUpsertErr && isMissingColumnError(extractUpsertErr)) {
    ({ error: extractUpsertErr } = await supabase
      .from("document_extractions")
      .upsert(
        {
          document_id: params.documentId,
          extracted_text: params.quality.normalizedText,
          extraction_method: params.extractionMethod,
          extraction_version: "2.0",
          page_count: params.pageCount,
          status: "completed",
          extracted_at: nowIso,
          error_message: null,
        },
        { onConflict: "document_id" }
      ));
  }

  if (extractUpsertErr) {
    throw new Error(`Failed to save extraction result: ${extractUpsertErr.message}`);
  }
}

export async function processDocumentExtraction(
  supabase: SupabaseClient,
  documentId: string,
  options: DocumentExtractionOptions = {}
) {
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select(`
      *,
      permissions:document_permissions(*)
    `)
    .eq("id", documentId)
    .maybeSingle();

  if (options.background && docErr && isTransientExtractionError(docErr)) {
    throw new DocumentExtractionFailure(
      "Temporary database service failure during document extraction.",
      true
    );
  }

  if (docErr || !doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found for extraction.");
  }

  if ((doc as any).content_mode === "EXTERNAL_REFERENCE") {
    throw new DiagnosisHttpError(
      400,
      "EXTERNAL_REFERENCE_NOT_EXTRACTABLE",
      "Liên kết tham khảo ngoài (EXTERNAL_REFERENCE) không được phép trích xuất hoặc đưa vào kho tri thức RAG."
    );
  }

  if (doc.permission_status === "rejected" || doc.permission_status === "revoked") {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Tài liệu đã bị từ chối hoặc thu hồi quyền, không thể trích xuất nội dung."
    );
  }

  const permissions = Array.isArray(doc.permissions) ? doc.permissions[0] : doc.permissions;
  if (permissions && permissions.storage_permission === false) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Tài liệu không có quyền lưu trữ hợp lệ để trích xuất."
    );
  }

  if (
    options.background &&
    (doc.permission_status !== "approved" ||
      doc.content_mode !== "AUTHORIZED_CONTENT" ||
      !permissions ||
      permissions.storage_permission !== true ||
      permissions.ai_processing_permission !== true ||
      permissions.verification_status !== "approved")
  ) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Document is not approved for background processing."
    );
  }

  let jobId = options.jobId;
  if (!jobId) {
    const { data: jobData, error: jobErr } = await supabase.rpc(
      "begin_document_ingestion_job",
      { p_document_id: documentId }
    );

    if (jobErr || !jobData) {
      if (jobErr?.code === "42501") {
        throw new DiagnosisHttpError(
          403,
          "FORBIDDEN",
          "Document is not available for extraction."
        );
      }
      throw new DiagnosisHttpError(
        500,
        "DATABASE_ERROR",
        "Failed to create ingestion job."
      );
    }

    const createdJob = Array.isArray(jobData) ? jobData[0] : jobData;
    if (!createdJob || typeof createdJob.id !== "string") {
      throw new DiagnosisHttpError(
        500,
        "DATABASE_ERROR",
        "Document ingestion queue returned an invalid job."
      );
    }
    jobId = createdJob.id;
  }

  try {
    const storagePath = doc.storage_path;
    const bucket = doc.storage_bucket || PRIVATE_BUCKET;

    const { data: fileBlob, error: downloadErr } = await supabase.storage
      .from(bucket)
      .download(storagePath);

    if (downloadErr || !fileBlob) {
      if (options.background && downloadErr && isTransientExtractionError(downloadErr)) {
        throw new DocumentExtractionFailure(
          "Temporary storage service failure during document extraction.",
          true
        );
      }
      throw new Error(
        `Failed to download file from storage: ${downloadErr?.message || "Unknown error"}`
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let extractedText = "";
    let pageCount: number | null = null;
    let pdfPages: Awaited<ReturnType<typeof extractPdfPages>> | undefined;
    let extractionMethod = "auto";

    const mimeType = (doc.file_mime_type || "").toLowerCase();
    const fileName = (doc.file_name || "").toLowerCase();

    if (mimeType.includes("pdf") || fileName.endsWith(".pdf")) {
      extractionMethod = "pdf-parse";
      pdfPages = await extractPdfPages(buffer);
      extractedText = pdfPages.map((page) => page.text).join("\n\n");
      pageCount = pdfPages.length;
    } else if (mimeType.includes("wordprocessingml") || fileName.endsWith(".docx")) {
      extractionMethod = "mammoth-docx";
      const mammothResult = await mammoth.extractRawText({ buffer });
      extractedText = mammothResult.value || "";
    } else if (
      mimeType.includes("text/plain") ||
      mimeType.includes("text/markdown") ||
      fileName.endsWith(".txt") ||
      fileName.endsWith(".md")
    ) {
      extractionMethod = "utf8-text";
      extractedText = buffer.toString("utf-8");
    } else {
      throw new Error(`Unsupported file type for text extraction: ${doc.file_mime_type}`);
    }

    const quality = analyzeAndValidateExtractedContent({
      title: doc.title,
      subject: doc.subject,
      grade: doc.grade,
      rawText: extractedText,
      ...(pdfPages ? { pages: pdfPages } : {}),
      rightsBasis: permissions?.rights_basis || null,
      sourceUrl: (doc as any).source_url || null,
      contentMode: (doc as any).content_mode || "AUTHORIZED_CONTENT",
    });

    if (options.background) {
      const { data: currentDoc, error: currentDocErr } = await supabase
        .from("documents")
        .select("permission_status, content_mode, permissions:document_permissions(storage_permission, ai_processing_permission, verification_status)")
        .eq("id", documentId)
        .maybeSingle();

      if (currentDocErr && isTransientExtractionError(currentDocErr)) {
        throw new DocumentExtractionFailure(
          "Temporary database service failure during document extraction.",
          true
        );
      }

      const currentPermissions = Array.isArray(currentDoc?.permissions)
        ? currentDoc.permissions[0]
        : currentDoc?.permissions;
      if (
        currentDocErr ||
        !currentDoc ||
        currentDoc.permission_status !== "approved" ||
        currentDoc.content_mode !== "AUTHORIZED_CONTENT" ||
        currentPermissions?.storage_permission !== true ||
        currentPermissions?.ai_processing_permission !== true ||
        currentPermissions?.verification_status !== "approved"
      ) {
        throw new DocumentProcessingPermissionRevoked();
      }
    }

    if (!quality.normalizedText || quality.normalizedText.length === 0) {
      throw new Error("Extracted text is empty. Document may be scanned or unparseable.");
    }

    const nextPipelineStatus = !quality.qualityPassed
      ? quality.isMetadataOnly
        ? "METADATA_ONLY"
        : "FAILED"
      : doc.permission_status === "approved"
        ? "APPROVED"
        : "REVIEW_REQUIRED";

    const persistencePayload: DocumentExtractionPersistencePayload = {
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
      extraction_method: extractionMethod,
      extraction_version: "2.0",
      page_count: pageCount,
      pipeline_status: nextPipelineStatus,
      quality_passed: quality.qualityPassed,
      content_hash: quality.contentHash,
      rejection_reason: quality.qualityPassed
        ? null
        : quality.issues.map((i) => i.message).join(" | "),
      result_metadata: {
        extractionMethod,
        pageCount,
        characterCount: quality.metrics.charCount,
        pipelineStatus: nextPipelineStatus,
      },
    };

    if (options.background) {
      if (!options.jobId || !options.claimToken) {
        throw new Error("Background extraction requires a claimed job and token.");
      }
    } else {
      const { data: persisted, error: persistError } = await supabase.rpc(
        "persist_document_extraction_result",
        {
          p_job_id: jobId,
          p_claim_token: null,
          p_extraction: persistencePayload,
        }
      );
      if (persistError) {
        if (persistError.code === "42501") {
          throw new DocumentProcessingPermissionRevoked();
        }
        throw new Error("Failed to persist document extraction.");
      }
      if (persisted !== true) {
        throw new DocumentProcessingPermissionRevoked();
      }
    }

    return {
      success: true,
      jobId,
      documentId,
      pageCount,
      extractionMethod,
      characterCount: quality.metrics.charCount,
      pipelineStatus: nextPipelineStatus,
      ...(options.background ? { persistencePayload } : {}),
      qualityReport: {
        qualityPassed: quality.qualityPassed,
        isMetadataOnly: quality.isMetadataOnly,
        issues: quality.issues,
        metrics: quality.metrics,
      },
    };
  } catch (error: any) {
    if (options.background && error instanceof DocumentProcessingPermissionRevoked) {
      throw error;
    }

    const errorMsg = error.message || "Unknown extraction failure";
    const retryable = isTransientExtractionError(error);
    const persistedErrorMessage = options.background
      ? retryable
        ? "Temporary dependency failure during document extraction."
        : "Document extraction failed."
      : errorMsg;

    if (options.background) {
      throw new DocumentExtractionFailure(persistedErrorMessage, retryable);
    }

    const permissionRevoked = error instanceof DocumentProcessingPermissionRevoked;
    const { error: transitionError } = await supabase.rpc(
      "transition_document_ingestion_job",
      {
        p_job_id: jobId,
        p_claim_token: null,
        p_next_status: permissionRevoked ? "stopped" : "failed",
        p_error_message: permissionRevoked
          ? "Document processing permissions changed."
          : persistedErrorMessage,
        p_next_retry_at: null,
      }
    );
    if (transitionError) {
      throw new DiagnosisHttpError(
        500,
        "DATABASE_ERROR",
        "Failed to record document extraction failure."
      );
    }
    if (permissionRevoked) {
      throw new DiagnosisHttpError(
        403,
        "FORBIDDEN",
        "Document processing permissions changed."
      );
    }
    throw new DiagnosisHttpError(500, "EXTRACTION_ERROR", errorMsg);
  }
}

export async function updateDocumentExtractionText(
  supabase: SupabaseClient,
  documentId: string,
  editorId: string,
  nextRawText: string
) {
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select("*, permissions:document_permissions(*)")
    .eq("id", documentId)
    .maybeSingle();

  if (docErr || !doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  if ((doc as any).content_mode === "EXTERNAL_REFERENCE") {
    throw new DiagnosisHttpError(
      400,
      "EXTERNAL_REFERENCE_NOT_EDITABLE",
      "Không thể lưu văn bản kiến thức cho liên kết EXTERNAL_REFERENCE."
    );
  }

  const permissions = Array.isArray(doc.permissions) ? doc.permissions[0] : doc.permissions;
  const quality = analyzeAndValidateExtractedContent({
    title: doc.title,
    subject: doc.subject,
    grade: doc.grade,
    rawText: nextRawText,
    rightsBasis: permissions?.rights_basis || null,
    sourceUrl: (doc as any).source_url || null,
    contentMode: (doc as any).content_mode || "AUTHORIZED_CONTENT",
  });

  await upsertExtractionWithQuality(supabase, {
    documentId,
    extractionMethod: "admin-manual-edit",
    pageCount: null,
    quality,
    editedBy: editorId,
  });

  const nextPipelineStatus = !quality.qualityPassed
    ? quality.isMetadataOnly
      ? "METADATA_ONLY"
      : "FAILED"
    : "REVIEW_REQUIRED";

  const { error: updErr } = await supabase
    .from("documents")
    .update({
      processing_status: "ready",
      pipeline_status: nextPipelineStatus,
      quality_passed: quality.qualityPassed,
      content_hash: quality.contentHash,
      rejection_reason: quality.qualityPassed
        ? null
        : quality.issues.map((i) => i.message).join(" | "),
    })
    .eq("id", documentId);

  if (updErr && isMissingColumnError(updErr)) {
    await supabase
      .from("documents")
      .update({ processing_status: "ready" })
      .eq("id", documentId);
  }

  return {
    documentId,
    normalizedText: quality.normalizedText,
    characterCount: quality.metrics.charCount,
    pipelineStatus: nextPipelineStatus,
    qualityReport: {
      qualityPassed: quality.qualityPassed,
      isMetadataOnly: quality.isMetadataOnly,
      issues: quality.issues,
      metrics: quality.metrics,
    },
    normalizedSections: quality.normalizedSections,
  };
}

export async function getDocumentExtraction(
  supabase: SupabaseClient,
  documentId: string,
  appRole: string,
  userId: string
) {
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select("uploaded_by, permission_status, processing_status")
    .eq("id", documentId)
    .maybeSingle();

  if (docErr || !doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found.");
  }

  const isAdminOrReviewer = isExtractionStaff(appRole);
  const isOwner = doc.uploaded_by === userId;
  const isApprovedActive =
    doc.permission_status === "approved" && ["ready", "completed"].includes(doc.processing_status);

  if (!isAdminOrReviewer && !isOwner && !isApprovedActive) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "You do not have access to this document extraction."
    );
  }

  const { data: extraction, error } = await supabase
    .from("document_extractions")
    .select("*")
    .eq("document_id", documentId)
    .maybeSingle();

  if (error) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to fetch extraction: ${error.message}`
    );
  }
  if (!extraction) {
    throw new DiagnosisHttpError(
      404,
      "NOT_FOUND",
      "Extraction result not found for this document."
    );
  }

  const normalizedText = (extraction as any).normalized_text ?? extraction.extracted_text ?? "";
  return {
    ...extraction,
    normalized_text: normalizedText,
    character_count: (extraction as any).character_count ?? normalizedText.length,
  };
}

export async function getIngestionJob(
  supabase: SupabaseClient,
  jobId: string,
  appRole: string
) {
  if (!isExtractionStaff(appRole)) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Only administrators or reviewers can view ingestion jobs."
    );
  }

  const { data: job, error } = await supabase
    .from("document_ingestion_jobs")
    .select(
      "id, document_id, job_type, status, error_message, attempt_count, max_attempts, next_retry_at, started_at, completed_at, created_at, updated_at, result_metadata, document:documents(id, title, subject, grade, file_name)"
    )
    .eq("id", jobId)
    .maybeSingle();

  if (error) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to fetch ingestion job: ${error.message}`
    );
  }
  if (!job) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Ingestion job not found.");
  }

  return job;
}
