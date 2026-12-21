import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { processDocumentEmbeddingPipeline } from "../ai/embeddingService";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sendError(res: Response, err: unknown): void {
  if (err instanceof DiagnosisHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }
  const errorMessage = err instanceof Error ? err.message : String(err);
  console.error("Embedding controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: errorMessage || "An unexpected error occurred during embedding processing.",
    },
  });
}

export async function processDocumentEmbeddingController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const supabase = req.supabaseUserClient;
    if (!supabase) {
      throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Supabase client required.");
    }
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const result = await processDocumentEmbeddingPipeline(supabase, id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getDocumentChunksController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const supabase = req.supabaseUserClient;
    if (!supabase) {
      throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Supabase client required.");
    }
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const { data: chunks, error } = await supabase
      .from("document_chunks")
      .select("id, revision_id, chunk_index, embedding_status, error_message, created_at, content, revision:document_chunk_revisions!inner(status)")
      .eq("document_id", id)
      .eq("revision.status", "active")
      .order("chunk_index", { ascending: true });

    if (error) {
      throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to fetch document chunks: ${error.message}`);
    }

    res.status(200).json({
      success: true,
      data: { chunks: chunks ?? [] },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getRagStatsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const supabase = req.supabaseUserClient;
    if (!supabase) {
      throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Supabase client required.");
    }

    const [totalChunksRes, completedRes, failedRes] = await Promise.all([
      supabase.from("document_chunks").select("id", { count: "exact", head: true }),
      supabase.from("document_chunks").select("id", { count: "exact", head: true }).eq("embedding_status", "completed"),
      supabase.from("document_chunks").select("id", { count: "exact", head: true }).eq("embedding_status", "failed"),
    ]);

    res.status(200).json({
      success: true,
      data: {
        totalChunks: totalChunksRes.count ?? 0,
        completedChunks: completedRes.count ?? 0,
        failedChunks: failedRes.count ?? 0,
        model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2",
      },
    });
  } catch (err) {
    sendError(res, err);
  }
}
