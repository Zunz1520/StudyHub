import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DocumentExtractionFailure,
  DocumentProcessingPermissionRevoked,
  processDocumentExtraction,
  type DocumentExtractionPersistencePayload,
} from "./extractionService";
import { analyzePdfIntoLesson, PdfLessonAnalysisFailure } from "./pdfLessonAnalysis";
import { processDocumentEmbeddingPipeline } from "../ai/embeddingService";

export interface DocumentIngestionJob {
  id: string;
  document_id: string;
  job_type: string;
  attempt_count: number;
  max_attempts: number;
  locked_by: string;
  claim_token: string;
}

interface DocumentPermissions {
  permission_status: string;
  content_mode: string | null;
  permissions:
    | {
        storage_permission: boolean;
        ai_processing_permission: boolean;
        verification_status: string;
      }
    | Array<{
        storage_permission: boolean;
        ai_processing_permission: boolean;
        verification_status: string;
      }>
    | null;
}

interface ExtractionResult {
  pageCount?: number | null;
  extractionMethod?: string;
  characterCount?: number;
  pipelineStatus?: string;
  persistencePayload?: DocumentExtractionPersistencePayload;
  analysisFailure?: { retryable: boolean; message: string; retryAt?: string };
}

export interface DocumentIngestionWorkerOperations {
  claim(workerId: string, leaseSeconds: number): Promise<DocumentIngestionJob | null>;
  getDocumentPermissions(documentId: string): Promise<DocumentPermissions | null>;
  process(job: DocumentIngestionJob): Promise<ExtractionResult>;
  heartbeat(job: DocumentIngestionJob, leaseSeconds: number): Promise<boolean>;
  complete(job: DocumentIngestionJob, result: ExtractionResult): Promise<boolean>;
  retry(job: DocumentIngestionJob, errorMessage: string, nextRetryAt: string): Promise<boolean>;
  fail(job: DocumentIngestionJob, errorMessage: string): Promise<boolean>;
  stop(job: DocumentIngestionJob, errorMessage: string): Promise<boolean>;
}

export interface DocumentIngestionWorkerOptions {
  leaseSeconds?: number;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  random?: () => number;
  signal?: AbortSignal;
  onEvent?: (event: string, jobId?: string) => void;
}

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "40001",
  "40P01",
]);

function getErrorProperty(error: unknown, key: string): unknown {
  if (!error || typeof error !== "object") return undefined;
  return (error as Record<string, unknown>)[key];
}

export function isDocumentEligibleForIngestion(
  document: DocumentPermissions | null
): boolean {
  if (!document || document.permission_status !== "approved") return false;
  if (document.content_mode !== "AUTHORIZED_CONTENT") return false;

  const permissions = Array.isArray(document.permissions)
    ? document.permissions[0]
    : document.permissions;

  return (
    permissions?.storage_permission === true &&
    permissions.ai_processing_permission === true &&
    permissions.verification_status === "approved"
  );
}

export function computeRetryDelayMs(
  attemptCount: number,
  baseMs = 1_000,
  maxMs = 300_000,
  random: () => number = Math.random
): number {
  const exponent = Math.max(0, Math.min(20, attemptCount - 1));
  const exponentialDelay = Math.min(maxMs, baseMs * 2 ** exponent);
  const jitter = Math.floor(Math.max(0, Math.min(1, random())) * exponentialDelay * 0.2);
  return Math.min(maxMs, exponentialDelay + jitter);
}

export function isTransientIngestionError(error: unknown): boolean {
  if (error instanceof PdfLessonAnalysisFailure) return error.retryable;
  if (error instanceof DocumentExtractionFailure) return error.retryable;
  const status = Number(getErrorProperty(error, "statusCode") ?? getErrorProperty(error, "status"));
  if (status === 429 || status >= 500) return true;
  const code = getErrorProperty(error, "code");
  return typeof code === "string" && TRANSIENT_NETWORK_CODES.has(code);
}

function isPermissionFailure(error: unknown): boolean {
  return (
    error instanceof DocumentProcessingPermissionRevoked ||
    Number(getErrorProperty(error, "statusCode")) === 403 ||
    getErrorProperty(error, "code") === "42501" ||
    getErrorProperty(error, "code") === "FORBIDDEN"
  );
}

function safeFailureMessage(error: unknown, transient: boolean): string {
  if (isPermissionFailure(error)) return "Document permissions changed before processing.";
  if (error instanceof PdfLessonAnalysisFailure) {
    return transient
      ? "Temporary Gemini PDF analysis failure; the document remains queued for retry."
      : error.message;
  }
  if (error instanceof DocumentExtractionFailure) {
    return transient
      ? "Temporary service failure during document extraction."
      : "Document extraction failed.";
  }
  return transient
    ? "Temporary service failure during document extraction."
    : "Document extraction failed.";
}

export async function processClaimedDocumentJob(
  job: DocumentIngestionJob,
  operations: DocumentIngestionWorkerOperations,
  options: Pick<
    DocumentIngestionWorkerOptions,
    "leaseSeconds" | "heartbeatIntervalMs" | "retryBaseMs" | "retryMaxMs" | "random" | "onEvent"
  > = {}
): Promise<"success" | "retry" | "failed" | "stopped" | "lease_lost"> {
  const leaseSeconds = options.leaseSeconds ?? 120;
  const event = options.onEvent ?? (() => undefined);
  let leaseLost = false;
  let heartbeatInFlight = false;

  const heartbeatIntervalMs =
    options.heartbeatIntervalMs ?? Math.max(1_000, Math.floor((leaseSeconds * 1_000) / 3));
  const heartbeatTimer = setInterval(() => {
    if (heartbeatInFlight || leaseLost) return;
    heartbeatInFlight = true;
    void operations
      .heartbeat(job, leaseSeconds)
      .then((renewed) => {
        if (!renewed) {
          leaseLost = true;
          event("lease-lost", job.id);
        }
      })
      .catch(() => {
        leaseLost = true;
        event("heartbeat-error", job.id);
      })
      .finally(() => {
        heartbeatInFlight = false;
      });
  }, heartbeatIntervalMs);

  try {
    const document = await operations.getDocumentPermissions(job.document_id);
    if (!isDocumentEligibleForIngestion(document)) {
      if (!(await operations.stop(job, "Document permissions are not approved for processing."))) {
        event("lease-lost", job.id);
        return "lease_lost";
      }
      event("stopped", job.id);
      return "stopped";
    }

    const result = await operations.process(job);
    if (leaseLost) return "lease_lost";

    const currentDocument = await operations.getDocumentPermissions(job.document_id);
    if (!isDocumentEligibleForIngestion(currentDocument)) {
      if (!(await operations.stop(job, "Document permissions changed before processing completed."))) {
        event("lease-lost", job.id);
        return "lease_lost";
      }
      event("stopped", job.id);
      return "stopped";
    }

    if (!(await operations.complete(job, result))) {
      event("lease-lost", job.id);
      return "lease_lost";
    }
    if (result.analysisFailure) {
      if (result.analysisFailure.retryable && job.attempt_count < job.max_attempts) {
        event("retry-scheduled", job.id);
        return "retry";
      }
      event("failed", job.id);
      return "failed";
    }
    event("completed", job.id);
    return "success";
  } catch (error) {
    if (leaseLost) return "lease_lost";
    if (isPermissionFailure(error)) {
      if (!(await operations.stop(job, safeFailureMessage(error, false)))) {
        event("lease-lost", job.id);
        return "lease_lost";
      }
      event("stopped", job.id);
      return "stopped";
    }

    const transient = isTransientIngestionError(error);
    const message = safeFailureMessage(error, transient);
    if (transient && job.attempt_count < job.max_attempts) {
      const delayMs = computeRetryDelayMs(
        job.attempt_count,
        options.retryBaseMs,
        options.retryMaxMs,
        options.random
      );
      const nextRetryAt = new Date(Date.now() + delayMs).toISOString();
      if (await operations.retry(job, message, nextRetryAt)) {
        event("retry-scheduled", job.id);
        return "retry";
      }
      event("lease-lost", job.id);
      return "lease_lost";
    }

    if (!(await operations.fail(job, message))) {
      event("lease-lost", job.id);
      return "lease_lost";
    }
    event("failed", job.id);
    return "failed";
  } finally {
    clearInterval(heartbeatTimer);
  }
}

function assertSupabaseResult<T>(
  data: T,
  error: { message: string; code?: string; status?: number } | null
): T {
  if (error) {
    const failure = new Error("Document ingestion database operation failed.");
    Object.assign(failure, {
      ...(error.code ? { code: error.code } : {}),
      ...(error.status ? { status: error.status } : {}),
    });
    throw failure;
  }
  return data;
}

function getSingleRow<T>(data: T | T[] | null): T | null {
  if (Array.isArray(data)) return data[0] ?? null;
  return data;
}

export function createSupabaseDocumentIngestionOperations(
  supabase: SupabaseClient
): DocumentIngestionWorkerOperations {
  async function transitionOwnedJob(
    job: DocumentIngestionJob,
    status: "pending" | "failed" | "stopped",
    errorMessage: string,
    nextRetryAt: string | null = null
  ): Promise<boolean> {
    const { data, error } = await supabase.rpc("transition_document_ingestion_job", {
      p_job_id: job.id,
      p_claim_token: job.claim_token,
      p_next_status: status,
      p_error_message: errorMessage,
      p_next_retry_at: nextRetryAt,
    });
    assertSupabaseResult(data, error);
    return data === true;
  }

  return {
    async claim(workerId, leaseSeconds) {
      const { data, error } = await supabase.rpc("claim_document_ingestion_job", {
        p_worker_id: workerId,
        p_lease_seconds: leaseSeconds,
      });
      const row = getSingleRow(assertSupabaseResult(data, error));
      if (row && (typeof row.claim_token !== "string" || row.claim_token.length === 0)) {
        throw new Error("Claimed ingestion job is missing its lease token.");
      }
      return row as DocumentIngestionJob | null;
    },

    async getDocumentPermissions(documentId) {
      const { data, error } = await supabase
        .from("documents")
        .select(
          "permission_status, content_mode, permissions:document_permissions(storage_permission, ai_processing_permission, verification_status)"
        )
        .eq("id", documentId)
        .maybeSingle();

      return assertSupabaseResult(data, error) as DocumentPermissions | null;
    },

    async process(job) {
      const result: ExtractionResult & {
        persistencePayload?: DocumentExtractionPersistencePayload;
      } = await processDocumentExtraction(supabase, job.document_id, {
        jobId: job.id,
        background: true,
        claimToken: job.claim_token,
      });
      if (!result.persistencePayload) {
        throw new Error("Background extraction returned no persistence payload.");
      }
      const { data: extractionStaged, error: stageError } = await supabase.rpc(
        "persist_document_extraction_stage",
        {
          p_job_id: job.id,
          p_claim_token: job.claim_token,
          p_extraction: result.persistencePayload,
        }
      );
      assertSupabaseResult(extractionStaged, stageError);
      if (extractionStaged !== true) throw new DocumentProcessingPermissionRevoked();
      const { data: document, error } = await supabase
        .from("documents")
        .select("id, title, subject, grade, file_name, file_mime_type, lesson_id")
        .eq("id", job.document_id)
        .maybeSingle();
      assertSupabaseResult(document, error);
      if (!document) throw new Error("Document metadata is missing after extraction.");

      const isPdf =
        String(document.file_mime_type ?? "").toLowerCase().includes("pdf") ||
        String(document.file_name ?? "").toLowerCase().endsWith(".pdf");
      if (isPdf) {
        try {
          if (!document.lesson_id) {
            throw new PdfLessonAnalysisFailure(
              "PDF is not linked to a curriculum lesson node; select a lesson before queueing analysis.",
              false
            );
          }
          const analysis = await analyzePdfIntoLesson(
            {
              id: String(document.id),
              title: String(document.title),
              subject: String(document.subject),
              grade: Number(document.grade),
            },
            result.persistencePayload
          );
          try {
            const embedding = await processDocumentEmbeddingPipeline(supabase, job.document_id);
            result.persistencePayload.pipeline_status = "INDEXED";
            result.persistencePayload.result_metadata = {
              ...result.persistencePayload.result_metadata,
              pipelineStatus: "INDEXED",
              ragChunkCount: embedding.totalChunks,
              embeddingModel: embedding.model,
            };
          } catch (error) {
            const message = error instanceof Error ? error.message : "";
            throw new PdfLessonAnalysisFailure(
              /GEMINI_API_KEY/i.test(message)
                ? "GEMINI_API_KEY is not configured on the server."
                : "PDF RAG chunk embedding failed.",
              /timeout|timed out|deadline|quota|rate limit|temporary|network|5\d\d|429|phản hồi chậm|thời gian chờ/i.test(
                message
              )
            );
          }
          result.persistencePayload.result_metadata = {
            ...result.persistencePayload.result_metadata,
            pdfLessonAnalysis: analysis,
          };
        } catch (error) {
          if (!(error instanceof PdfLessonAnalysisFailure)) throw error;
          result.analysisFailure = {
            retryable: error.retryable,
            message: error.message,
            ...(error.retryable && job.attempt_count < job.max_attempts
              ? {
                  retryAt: new Date(
                    Date.now() + computeRetryDelayMs(job.attempt_count)
                  ).toISOString(),
                }
              : {}),
          };
          result.persistencePayload.result_metadata = {
            ...result.persistencePayload.result_metadata,
            pdfLessonAnalysisFailure: result.analysisFailure,
          };
        }
      }
      return result;
    },

    async heartbeat(job, leaseSeconds) {
      const { data, error } = await supabase.rpc("heartbeat_document_ingestion_job", {
        p_job_id: job.id,
        p_claim_token: job.claim_token,
        p_lease_seconds: leaseSeconds,
      });
      return assertSupabaseResult(data, error) === true;
    },

    async complete(job, result) {
      if (!result.persistencePayload) {
        throw new Error("Extraction result is missing its persistence payload.");
      }
      const { data, error } = await supabase.rpc("persist_document_extraction_result", {
        p_job_id: job.id,
        p_claim_token: job.claim_token,
        p_extraction: result.persistencePayload,
      });
      assertSupabaseResult(data, error);
      return data === true;
    },

    async retry(job, errorMessage, nextRetryAt) {
      return transitionOwnedJob(job, "pending", errorMessage, nextRetryAt);
    },

    async fail(job, errorMessage) {
      return transitionOwnedJob(job, "failed", errorMessage);
    },

    async stop(job, errorMessage) {
      return transitionOwnedJob(job, "stopped", errorMessage);
    },
  };
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function runDocumentIngestionWorker(
  supabase: SupabaseClient,
  options: DocumentIngestionWorkerOptions = {}
): Promise<void> {
  const operations = createSupabaseDocumentIngestionOperations(supabase);
  const leaseSeconds = options.leaseSeconds ?? 120;
  const pollIntervalMs = options.pollIntervalMs ?? 2_000;
  const event = options.onEvent ?? ((name, jobId) => console.info(`[ingestion-worker] ${name}${jobId ? ` job=${jobId}` : ""}`));
  const workerInstanceId = `${process.pid}:${randomUUID()}`;

  while (!options.signal?.aborted) {
    let job: DocumentIngestionJob | null;
    try {
      job = await operations.claim(workerInstanceId, leaseSeconds);
    } catch {
      event("claim-error");
      await sleep(pollIntervalMs);
      continue;
    }

    if (!job) {
      await sleep(pollIntervalMs);
      continue;
    }

    try {
      await processClaimedDocumentJob(job, operations, options);
    } catch {
      event("job-operation-error", job.id);
    }
  }
}
