import type { SupabaseClient } from "@supabase/supabase-js";
import * as pdfParserModule from "pdf-parse";
import mammoth from "mammoth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  analyzeAndValidateExtractedContent,
  cleanExtractedText,
  type ContentQualityReport,
} from "./contentPipeline";

const pdfParse = (pdfParserModule as any).default || pdfParserModule;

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
  documentId: string
) {
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select(`
      *,
      permissions:document_permissions(*)
    `)
    .eq("id", documentId)
    .maybeSingle();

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

  const { data: jobData, error: jobErr } = await supabase
    .from("document_ingestion_jobs")
    .insert({
      document_id: documentId,
      status: "running",
      started_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (jobErr || !jobData) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to create ingestion job: ${jobErr?.message}`
    );
  }

  const jobId = jobData.id;

  await supabase
    .from("documents")
    .update({ processing_status: "processing" })
    .eq("id", documentId);

  try {
    const storagePath = doc.storage_path;
    const bucket = doc.storage_bucket || PRIVATE_BUCKET;

    const { data: fileBlob, error: downloadErr } = await supabase.storage
      .from(bucket)
      .download(storagePath);

    if (downloadErr || !fileBlob) {
      throw new Error(
        `Failed to download file from storage: ${downloadErr?.message || "Unknown error"}`
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let extractedText = "";
    let pageCount: number | null = null;
    let extractionMethod = "auto";

    const mimeType = (doc.file_mime_type || "").toLowerCase();
    const fileName = (doc.file_name || "").toLowerCase();

    if (mimeType.includes("pdf") || fileName.endsWith(".pdf")) {
      extractionMethod = "pdf-parse";
      const pdfResult = await pdfParse(buffer);
      extractedText = pdfResult.text || "";
      pageCount = pdfResult.numpages || null;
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
      rightsBasis: permissions?.rights_basis || null,
      sourceUrl: (doc as any).source_url || null,
      contentMode: (doc as any).content_mode || "AUTHORIZED_CONTENT",
    });

    if (!quality.normalizedText || quality.normalizedText.length === 0) {
      throw new Error("Extracted text is empty. Document may be scanned or unparseable.");
    }

    await upsertExtractionWithQuality(supabase, {
      documentId,
      extractionMethod,
      pageCount,
      quality,
    });

    const nextPipelineStatus = !quality.qualityPassed
      ? quality.isMetadataOnly
        ? "METADATA_ONLY"
        : "FAILED"
      : doc.permission_status === "approved"
        ? "APPROVED"
        : "REVIEW_REQUIRED";

    const docUpdateExtended = {
      processing_status: "ready",
      pipeline_status: nextPipelineStatus,
      quality_passed: quality.qualityPassed,
      content_hash: quality.contentHash,
      rejection_reason: quality.qualityPassed
        ? null
        : quality.issues.map((i) => i.message).join(" | "),
    };

    const { error: updDocErr } = await supabase
      .from("documents")
      .update(docUpdateExtended)
      .eq("id", documentId);

    if (updDocErr && isMissingColumnError(updDocErr)) {
      await supabase
        .from("documents")
        .update({ processing_status: "ready" })
        .eq("id", documentId);
    }

    await supabase
      .from("document_ingestion_jobs")
      .update({
        status: "success",
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    return {
      success: true,
      jobId,
      documentId,
      pageCount,
      extractionMethod,
      characterCount: quality.metrics.charCount,
      pipelineStatus: nextPipelineStatus,
      qualityReport: {
        qualityPassed: quality.qualityPassed,
        isMetadataOnly: quality.isMetadataOnly,
        issues: quality.issues,
        metrics: quality.metrics,
      },
    };
  } catch (error: any) {
    const errorMsg = error.message || "Unknown extraction failure";

    await supabase
      .from("document_extractions")
      .upsert(
        {
          document_id: documentId,
          extracted_text: "",
          extraction_method: "failed",
          status: "failed",
          error_message: errorMsg,
        },
        { onConflict: "document_id" }
      );

    const { error: failDocErr } = await supabase
      .from("documents")
      .update({
        processing_status: "failed",
        pipeline_status: "FAILED",
        quality_passed: false,
        rejection_reason: errorMsg,
      })
      .eq("id", documentId);

    if (failDocErr && isMissingColumnError(failDocErr)) {
      await supabase
        .from("documents")
        .update({ processing_status: "failed" })
        .eq("id", documentId);
    }

    await supabase
      .from("document_ingestion_jobs")
      .update({
        status: "failed",
        error_message: errorMsg,
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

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

  // Invalidate stale chunks whenever underlying text is edited
  await supabase
    .from("document_chunks")
    .update({ embedding: null, embedding_status: "revoked" })
    .eq("document_id", documentId);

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
    .select("*, document:documents(id, title, subject, grade, file_name)")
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
