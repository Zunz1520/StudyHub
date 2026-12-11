import { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  analyzeAndValidateExtractedContent,
  buildMetadataAwareChunks,
  cleanExtractedText,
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

function isMissingColumnError(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || "").toLowerCase();
  return err.code === "42703" || (msg.includes("column") && msg.includes("does not exist"));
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

  await supabase.from("document_chunks").delete().eq("document_id", documentId);

  const canonicalSubject = canonicalizeSubject(doc.subject) || String(doc.subject || "Tổng hợp");
  const chunksWithMeta = buildMetadataAwareChunks(
    qualityReport.normalizedText,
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

  const batchSize = 5;
  let successCount = 0;

  for (let i = 0; i < chunksWithMeta.length; i += batchSize) {
    const batch = chunksWithMeta.slice(i, i + batchSize);
    const chunkInserts = await Promise.all(
      batch.map(async (chunkObj) => {
        try {
          const vector = await generateTextEmbedding(chunkObj.content);
          return {
            document_id: documentId,
            chunk_index: chunkObj.chunkIndex,
            content: chunkObj.content,
            metadata: {
              ...chunkObj.metadata,
              title: doc.title,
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
        } catch (embedErr: any) {
          console.warn(
            `Failed to embed chunk ${chunkObj.chunkIndex} for doc ${documentId}:`,
            embedErr.message
          );
          return {
            document_id: documentId,
            chunk_index: chunkObj.chunkIndex,
            content: chunkObj.content,
            metadata: {
              ...chunkObj.metadata,
              title: doc.title,
            },
            curriculum_id: chunkObj.metadata.curriculum_id,
            chapter_id: chunkObj.metadata.chapter_id,
            lesson_id: chunkObj.metadata.lesson_id,
            textbook_series: chunkObj.metadata.textbook_series,
            source_type: chunkObj.metadata.source_type,
            content_mode: "AUTHORIZED_CONTENT",
            token_count: chunkObj.tokenCount,
            embedding: null,
            embedding_model: EMBEDDING_MODEL,
            embedding_status: "failed",
            error_message: embedErr.message,
          };
        }
      })
    );

    let insertRes = await supabase.from("document_chunks").insert(chunkInserts);
    if (insertRes.error && isMissingColumnError(insertRes.error)) {
      const legacyInserts = chunkInserts.map((c) => ({
        document_id: c.document_id,
        chunk_index: c.chunk_index,
        content: c.content,
        metadata: c.metadata,
        embedding: c.embedding,
        embedding_model: c.embedding_model,
        embedding_status: c.embedding_status,
        error_message: c.error_message,
      }));
      insertRes = await supabase.from("document_chunks").insert(legacyInserts);
    }

    if (insertRes.error) {
      console.error("Database insert error for document chunks:", insertRes.error);
    } else {
      successCount += chunkInserts.filter((c) => c.embedding_status === "completed").length;
    }
  }

  if (successCount > 0) {
    const statusUpdate = await supabase
      .from("documents")
      .update({
        pipeline_status: "INDEXED",
        processing_status: "ready",
        quality_passed: true,
      })
      .eq("id", documentId);

    if (statusUpdate.error && isMissingColumnError(statusUpdate.error)) {
      await supabase
        .from("documents")
        .update({ processing_status: "ready" })
        .eq("id", documentId);
    }
  }

  return {
    success: true,
    documentId,
    totalChunks: chunksWithMeta.length,
    successfulEmbeddings: successCount,
    model: EMBEDDING_MODEL,
    dimension: EMBEDDING_DIMENSION,
  };
}
