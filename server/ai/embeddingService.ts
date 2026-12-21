import { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  analyzeAndValidateExtractedContent,
  buildMetadataAwareChunks,
  cleanExtractedText,
  type NormalizedDetectedSection,
} from "../documents/contentPipeline";
import { canonicalizeSubject } from "../learning/subjectTaxonomy";

export const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2";
export const EMBEDDING_DIMENSION = 768;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    throw new Error("GEMINI_API_KEY chưa được cấu hình trên máy chủ!");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getSingleRow<T>(data: T | T[] | null): T | null {
  if (Array.isArray(data)) return data[0] ?? null;
  return data;
}

function isPageAwareSection(value: unknown): value is NormalizedDetectedSection {
  if (!value || typeof value !== "object") return false;
  const section = value as Partial<NormalizedDetectedSection>;
  return (
    typeof section.content === "string" &&
    !!section.page_provenance &&
    section.page_provenance.version === 1 &&
    Array.isArray(section.page_provenance.pages)
  );
}

export function chunkDocumentText(text: string, maxChunkSize = 900, overlap = 140): string[] {
  const chunks = buildMetadataAwareChunks(
    cleanExtractedText(text),
    {
      subject: "Tổng hợp",
      grade: 10,
    },
    maxChunkSize,
    overlap
  );
  return chunks.map((c) => c.content).filter((c) => c.length > 20);
}

export async function generateTextEmbedding(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    throw new Error("Cannot generate embedding for empty text.");
  }

  try {
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: cleaned,
      config: {
        outputDimensionality: EMBEDDING_DIMENSION,
      },
    });

    const values = (response as any).embedding?.values || (response as any).embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error("Embedding response returned no values.");
    }

    return values;
  } catch (err: any) {
    console.error("Embedding API generation error:", err);
    throw new Error(`Embedding generation failed: ${err.message || "Unknown error"}`);
  }
}

export async function processDocumentEmbeddingPipeline(
  supabase: SupabaseClient,
  documentId: string
) {
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select("*, permissions:document_permissions(*)")
    .eq("id", documentId)
    .maybeSingle();

  if (docErr || !doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Document not found for embedding.");
  }

  if (doc.content_mode === "EXTERNAL_REFERENCE") {
    throw new DiagnosisHttpError(
      403,
      "EXTERNAL_REFERENCE_NOT_INDEXABLE",
      "Tài nguyên EXTERNAL_REFERENCE chỉ lưu liên kết tham khảo ngoài, không được lập chỉ mục vào kho RAG."
    );
  }

  const permissions = Array.isArray(doc.permissions) ? doc.permissions[0] : doc.permissions;
  if (doc.permission_status !== "approved" || !permissions || !permissions.ai_processing_permission) {
    throw new DiagnosisHttpError(
      403,
      "FORBIDDEN",
      "Document is not approved for AI processing/embeddings."
    );
  }

  const { data: extraction, error: extErr } = await supabase
    .from("document_extractions")
    .select("*")
    .eq("document_id", documentId)
    .maybeSingle();

  const rawText = String(extraction?.normalized_text || extraction?.extracted_text || "").trim();
  if (extErr || !extraction || !rawText) {
    throw new DiagnosisHttpError(
      400,
      "BAD_REQUEST",
      "Document text must be extracted before embedding generation."
    );
  }

  const qualityReport = analyzeAndValidateExtractedContent({
    title: String(doc.title || ""),
    subject: doc.subject,
    grade: typeof doc.grade === "number" ? doc.grade : Number(doc.grade || 10),
    rawText,
    rightsBasis: permissions.rights_basis,
    sourceUrl: doc.source_url,
    contentMode: "AUTHORIZED_CONTENT",
  });

  if (!qualityReport.qualityPassed) {
    throw new DiagnosisHttpError(
      400,
      "QUALITY_VALIDATION_FAILED",
      qualityReport.issues.map((i) => i.message).join(" ") ||
        "Nội dung tài liệu không đạt tiêu chuẩn chất lượng để lập chỉ mục RAG."
    );
  }

  const canonicalSubject = canonicalizeSubject(doc.subject) || String(doc.subject || "Tổng hợp");
  const storedSections = Array.isArray(extraction.normalized_sections)
    ? extraction.normalized_sections.filter(isPageAwareSection)
    : [];
  const normalizedSections =
    storedSections.length === extraction.normalized_sections?.length
      ? storedSections
      : qualityReport.normalizedSections;
  const chunksWithMeta = buildMetadataAwareChunks(
    normalizedSections,
    {
      subject: canonicalSubject,
      grade: Number(doc.grade ?? 10),
      curriculumId: doc.curriculum_id ?? null,
      chapterId: doc.chapter_id ?? null,
      lessonId: doc.lesson_id ?? null,
      textbookSeries: doc.textbook_series ?? null,
      sourceType: doc.source_type ?? "teacher_upload",
      approvalStatus: doc.permission_status,
      permissionStatus: permissions.verification_status ?? "approved",
      contentMode: "AUTHORIZED_CONTENT",
    },
    900,
    140
  );

  if (chunksWithMeta.length === 0) {
    throw new DiagnosisHttpError(400, "BAD_REQUEST", "No valid text chunks generated from document.");
  }

  const sourceContentHash = qualityReport.contentHash;
  if (doc.content_hash && doc.content_hash !== sourceContentHash) {
    throw new DiagnosisHttpError(
      409,
      "STALE_EXTRACTION",
      "Document content changed after extraction; re-extract it before indexing."
    );
  }

  const { data: activeRevision, error: activeRevisionError } = await supabase
    .from("document_chunk_revisions")
    .select("id, revision_number, expected_chunk_count, expected_embedding_count")
    .eq("document_id", documentId)
    .eq("source_content_hash", sourceContentHash)
    .eq("embedding_model", EMBEDDING_MODEL)
    .eq("expected_chunk_count", chunksWithMeta.length)
    .eq("expected_embedding_count", chunksWithMeta.length)
    .eq("status", "active")
    .maybeSingle();
  if (activeRevisionError) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Could not check the active chunk revision: ${activeRevisionError.message}`
    );
  }
  if (activeRevision) {
    return {
      success: true,
      documentId,
      totalChunks: activeRevision.expected_chunk_count,
      successfulEmbeddings: activeRevision.expected_embedding_count,
      model: EMBEDDING_MODEL,
      dimension: EMBEDDING_DIMENSION,
      revisionId: activeRevision.id,
      revisionNumber: activeRevision.revision_number,
      reused: true,
    };
  }

  const { data: beginData, error: beginError } = await supabase.rpc(
    "begin_document_chunk_revision",
    {
      p_document_id: documentId,
      p_source_content_hash: sourceContentHash,
      p_embedding_model: EMBEDDING_MODEL,
      p_expected_chunk_count: chunksWithMeta.length,
      p_job_id: null,
      p_claim_token: null,
    }
  );
  if (beginError) {
    throw new DiagnosisHttpError(
      500,
      "REVISION_START_FAILED",
      `Could not start a chunk revision: ${beginError.message}`
    );
  }
  const revision = getSingleRow(beginData);
  if (
    !revision ||
    typeof revision.revision_id !== "string" ||
    typeof revision.build_token !== "string"
  ) {
    throw new DiagnosisHttpError(
      409,
      "REVISION_START_REJECTED",
      "A chunk revision could not be started; another revision may already be building."
    );
  }

  const batchSize = 5;
  try {
    for (let i = 0; i < chunksWithMeta.length; i += batchSize) {
      const { data: renewed, error: renewError } = await supabase.rpc(
        "renew_document_chunk_revision_lease",
        {
          p_revision_id: revision.revision_id,
          p_build_token: revision.build_token,
          p_job_id: null,
          p_claim_token: null,
        }
      );
      if (renewError) {
        throw new Error(`Failed to renew chunk revision lease: ${renewError.message}`);
      }
      if (renewed !== true) {
        throw new Error("Chunk revision lease was lost before persistence.");
      }

      const batch = chunksWithMeta.slice(i, i + batchSize);
      const chunkInserts = await Promise.all(
        batch.map(async (chunkObj) => {
          const vector = await generateTextEmbedding(chunkObj.content);
          return {
            document_id: documentId,
            revision_id: revision.revision_id,
            revision_build_token: revision.build_token,
            chunk_index: chunkObj.chunkIndex,
            content: chunkObj.content,
            metadata: {
              ...chunkObj.metadata,
              title: doc.title,
              revision_id: revision.revision_id,
            },
            curriculum_id: chunkObj.metadata.curriculum_id,
            chapter_id: chunkObj.metadata.chapter_id,
            lesson_id: chunkObj.metadata.lesson_id,
            textbook_series: chunkObj.metadata.textbook_series,
            source_type: chunkObj.metadata.source_type,
            content_mode: "AUTHORIZED_CONTENT",
            token_count: chunkObj.tokenCount,
            embedding: `[${vector.join(",")}]`,
            embedding_model: EMBEDDING_MODEL,
            embedding_status: "completed",
            error_message: null,
          };
        })
      );

      const { error: insertError } = await supabase
        .from("document_chunks")
        .insert(chunkInserts);
      if (insertError) {
        throw new Error(`Failed to persist chunk revision batch: ${insertError.message}`);
      }
    }

    const { data: activated, error: activationError } = await supabase.rpc(
      "activate_document_chunk_revision",
      {
        p_revision_id: revision.revision_id,
        p_build_token: revision.build_token,
        p_job_id: null,
        p_claim_token: null,
      }
    );
    if (activationError) {
      throw new Error(`Failed to activate chunk revision: ${activationError.message}`);
    }
    if (activated !== true) {
      throw new Error("Chunk revision was incomplete, stale, or no longer authorized.");
    }
  } catch (error) {
    const { error: failError } = await supabase.rpc("fail_document_chunk_revision", {
      p_revision_id: revision.revision_id,
      p_build_token: revision.build_token,
      p_job_id: null,
      p_claim_token: null,
    });
    if (failError) {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}; failed to mark revision as failed: ${failError.message}`
      );
    }
    throw error;
  }

  return {
    success: true,
    documentId,
    totalChunks: chunksWithMeta.length,
    successfulEmbeddings: chunksWithMeta.length,
    model: EMBEDDING_MODEL,
    dimension: EMBEDDING_DIMENSION,
    revisionId: revision.revision_id,
    revisionNumber: revision.revision_number,
  };
}
