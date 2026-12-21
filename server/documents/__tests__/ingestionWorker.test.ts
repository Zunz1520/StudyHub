import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  enqueueAdminDocumentIngestion,
  retryAdminDocumentIngestion,
} from "../../admin/contentAdminService";
import { approveDocument } from "../service";
import {
  computeRetryDelayMs,
  createSupabaseDocumentIngestionOperations,
  isDocumentEligibleForIngestion,
  processClaimedDocumentJob,
  type DocumentIngestionJob,
  type DocumentIngestionWorkerOperations,
} from "../ingestionWorker";
import {
  DocumentExtractionFailure,
  processDocumentExtraction,
} from "../extractionService";

const TEST_DOCUMENT_ID = "11111111-1111-4111-8111-111111111111";

function makeJob(
  overrides: Partial<DocumentIngestionJob> = {}
): DocumentIngestionJob {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    document_id: TEST_DOCUMENT_ID,
    job_type: "document_extraction",
    attempt_count: 1,
    max_attempts: 3,
    locked_by: "worker-claim-token",
    claim_token: "claim-token-1",
    ...overrides,
  };
}

function makeEligibleDocument() {
  return {
    permission_status: "approved",
    content_mode: "AUTHORIZED_CONTENT",
    permissions: {
      storage_permission: true,
      ai_processing_permission: true,
      verification_status: "approved",
    },
  };
}

function makeOperations(
  overrides: Partial<DocumentIngestionWorkerOperations> = {}
): DocumentIngestionWorkerOperations {
  return {
    claim: async () => null,
    getDocumentPermissions: async () => makeEligibleDocument(),
    process: async () => ({ characterCount: 20 }),
    heartbeat: async () => true,
    complete: async () => true,
    retry: async () => true,
    fail: async () => true,
    stop: async () => true,
    ...overrides,
  };
}

async function testConcurrentClaimsUseAtomicRpc(): Promise<void> {
  let claimed = false;
  const claimCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const rpcClient = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      claimCalls.push({ name, args });
      if (claimed) return { data: [], error: null };
      claimed = true;
      return { data: [makeJob()], error: null };
    },
  } as unknown as SupabaseClient;

  const operations = createSupabaseDocumentIngestionOperations(rpcClient);
  const results = await Promise.all([
    operations.claim("worker-a:claim", 120),
    operations.claim("worker-b:claim", 120),
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(claimCalls.length, 2);
  assert.ok(claimCalls.every((call) => call.name === "claim_document_ingestion_job"));
  assert.ok(claimCalls.every((call) => call.args.p_lease_seconds === 120));
}

async function testLeaseHeartbeatAndLoss(): Promise<void> {
  let heartbeatCount = 0;
  let completeCount = 0;
  const job = makeJob();
  const operations = makeOperations({
    process: async () => new Promise((resolve) => setTimeout(() => resolve({}), 25)),
    heartbeat: async () => {
      heartbeatCount += 1;
      return true;
    },
    complete: async () => {
      completeCount += 1;
      return true;
    },
  });

  const result = await processClaimedDocumentJob(job, operations, {
    leaseSeconds: 30,
    heartbeatIntervalMs: 2,
  });
  assert.equal(result, "success");
  assert.ok(heartbeatCount > 0);
  assert.equal(completeCount, 1);

  const lostLease = await processClaimedDocumentJob(
    job,
    makeOperations({
      process: async () => new Promise((resolve) => setTimeout(resolve, 25)),
      heartbeat: async () => false,
      complete: async () => {
        completeCount += 1;
        return true;
      },
    }),
    { leaseSeconds: 30, heartbeatIntervalMs: 2 }
  );
  assert.equal(lostLease, "lease_lost");
  assert.equal(completeCount, 1);
}

async function testPermissionRevocationBeforeProcessing(): Promise<void> {
  let processed = false;
  let stopped = false;
  const result = await processClaimedDocumentJob(
    makeJob(),
    makeOperations({
      getDocumentPermissions: async () => ({
        ...makeEligibleDocument(),
        permission_status: "revoked",
      }),
      process: async () => {
        processed = true;
        return {};
      },
      stop: async () => {
        stopped = true;
        return true;
      },
    })
  );

  assert.equal(result, "stopped");
  assert.equal(processed, false);
  assert.equal(stopped, true);
  assert.equal(isDocumentEligibleForIngestion(null), false);
}

async function testTransientRetryAndTerminalFailure(): Promise<void> {
  const transientError = Object.assign(new Error("network detail"), { code: "ECONNRESET" });
  let scheduledRetryAt = "";
  let retryCount = 0;
  const before = Date.now();
  const retryResult = await processClaimedDocumentJob(
    makeJob({ attempt_count: 1, max_attempts: 3 }),
    makeOperations({
      process: async () => {
        throw transientError;
      },
      retry: async (_job, message, retryAt) => {
        retryCount += 1;
        scheduledRetryAt = retryAt;
        assert.equal(message, "Temporary service failure during document extraction.");
        return true;
      },
    }),
    { retryBaseMs: 1_000, random: () => 0 }
  );
  assert.equal(retryResult, "retry");
  assert.equal(retryCount, 1);
  assert.ok(Date.parse(scheduledRetryAt) >= before + 990);
  assert.equal(computeRetryDelayMs(3, 1_000, 10_000, () => 0), 4_000);

  let terminalRetryCount = 0;
  let terminalFailureCount = 0;
  const terminalResult = await processClaimedDocumentJob(
    makeJob({ attempt_count: 3, max_attempts: 3 }),
    makeOperations({
      process: async () => {
        throw transientError;
      },
      retry: async () => {
        terminalRetryCount += 1;
        return true;
      },
      fail: async () => {
        terminalFailureCount += 1;
        return true;
      },
    })
  );
  assert.equal(terminalResult, "failed");
  assert.equal(terminalRetryCount, 0);
  assert.equal(terminalFailureCount, 1);
}

async function testAnalysisFailurePersistsExtractionAndSchedulesOutcome(): Promise<void> {
  let completed = 0;
  const retryResult = await processClaimedDocumentJob(
    makeJob({ attempt_count: 1, max_attempts: 3 }),
    makeOperations({
      process: async () => ({
        analysisFailure: {
          retryable: true,
          message: "Gemini timeout",
          retryAt: new Date(Date.now() + 1_000).toISOString(),
        },
      }),
      complete: async () => {
        completed += 1;
        return true;
      },
    })
  );
  assert.equal(retryResult, "retry");
  assert.equal(completed, 1);

  const failedResult = await processClaimedDocumentJob(
    makeJob({ attempt_count: 3, max_attempts: 3 }),
    makeOperations({
      process: async () => ({
        analysisFailure: {
          retryable: false,
          message: "GEMINI_API_KEY is not configured on the server.",
        },
      }),
      complete: async () => true,
    })
  );
  assert.equal(failedResult, "failed");
}

async function testEnqueueIdempotencyKey(): Promise<void> {
  const jobsByKey = new Map<string, Record<string, unknown>>();
  let rpcCallCount = 0;
  const userClient = {
    rpc: async (_name: string, args: Record<string, unknown>) => {
      rpcCallCount += 1;
      const key = String(args.p_idempotency_key);
      if (!jobsByKey.has(key)) {
        jobsByKey.set(key, {
          id: "33333333-3333-4333-8333-333333333333",
          status: "pending",
          attempt_count: 0,
          max_attempts: 3,
          job_type: "document_extraction",
        });
      }
      return { data: jobsByKey.get(key), error: null };
    },
  } as unknown as SupabaseClient;
  const auditClient = {
    from: () => ({ insert: async () => ({ error: null }) }),
  } as unknown as SupabaseClient;
  const actor = { id: TEST_DOCUMENT_ID, role: "admin" as const, email: null };

  const first = await enqueueAdminDocumentIngestion(
    userClient,
    auditClient,
    actor,
    TEST_DOCUMENT_ID,
    "retry-token-1"
  );
  const duplicate = await enqueueAdminDocumentIngestion(
    userClient,
    auditClient,
    actor,
    TEST_DOCUMENT_ID,
    "retry-token-1"
  );

  assert.equal(first.jobId, duplicate.jobId);
  assert.equal(rpcCallCount, 2);
}

async function testRetryUsesBackgroundQueue(): Promise<void> {
  const rpcCalls: string[] = [];
  const userClient = {
    rpc: async (name: string) => {
      rpcCalls.push(name);
      return {
        data: {
          id: "77777777-7777-4777-8777-777777777777",
          status: "pending",
          attempt_count: 0,
          max_attempts: 3,
          job_type: "document_extraction",
        },
        error: null,
      };
    },
  } as unknown as SupabaseClient;
  const auditClient = {
    from: () => ({ insert: async () => ({ error: null }) }),
  } as unknown as SupabaseClient;
  const result = await retryAdminDocumentIngestion(
    userClient,
    auditClient,
    { id: TEST_DOCUMENT_ID, role: "admin", email: null },
    TEST_DOCUMENT_ID
  );

  assert.deepEqual(rpcCalls, ["enqueue_document_ingestion_job"]);
  assert.equal(result.status, "pending");
}

async function testApprovalWithoutExtractionRemainsPending(): Promise<void> {
  const document = {
    id: TEST_DOCUMENT_ID,
    title: "Test PDF",
    subject: "Toán học",
    grade: 10,
    permission_status: "pending_review",
    processing_status: "pending",
    content_mode: "AUTHORIZED_CONTENT",
    permissions: {
      rights_basis: "educational_fair_use",
      storage_permission: true,
    },
  };
  const documentUpdates: Record<string, unknown>[] = [];
  const supabase = {
    from(table: string) {
      if (table === "documents") {
        return {
          select() {
            return {
              eq() {
                return { maybeSingle: async () => ({ data: document, error: null }) };
              },
            };
          },
          update(values: Record<string, unknown>) {
            documentUpdates.push(values);
            return {
              eq() {
                return {
                  select() {
                    return {
                      single: async () => ({
                        data: { ...document, ...values },
                        error: null,
                      }),
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === "document_extractions") {
        return {
          select() {
            return {
              eq() {
                return { maybeSingle: async () => ({ data: null, error: null }) };
              },
            };
          },
        };
      }
      if (table === "document_permissions") {
        return { upsert: async () => ({ error: null }) };
      }
      if (table === "document_status_history") {
        return { insert: async () => ({ error: null }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as SupabaseClient;

  const approved = await approveDocument(supabase, TEST_DOCUMENT_ID, "reviewer");
  assert.equal(approved.processing_status, "pending");
  assert.equal(documentUpdates[0]?.pipeline_status, "EXTRACTION_PENDING");
  assert.equal(documentUpdates[0]?.quality_passed, false);
}

async function testExistingSynchronousExtractionCompatibility(): Promise<void> {
  const document = {
    id: TEST_DOCUMENT_ID,
    title: "Test document",
    subject: "Toán học",
    grade: 10,
    file_name: "test.txt",
    file_mime_type: "text/plain",
    storage_bucket: "studyhub-private-docs",
    storage_path: "test/test.txt",
    permission_status: "pending_review",
    content_mode: "AUTHORIZED_CONTENT",
    permissions: [
      {
        rights_basis: "educational_fair_use",
        storage_permission: true,
        ai_processing_permission: false,
        verification_status: "pending_review",
      },
    ],
  };
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const sourceText =
    "This is a sufficiently long sample document for verifying the existing synchronous document extraction flow.";
  const fakeSupabase = {
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "begin_document_ingestion_job") {
        return {
          data: { id: "44444444-4444-4444-8444-444444444444" },
          error: null,
        };
      }
      if (name === "persist_document_extraction_result") {
        return { data: true, error: null };
      }
      return { data: false, error: null };
    },
    from(table: string) {
      if (table === "documents") {
        return {
          select() {
            return {
              eq() {
                return { maybeSingle: async () => ({ data: document, error: null }) };
              },
            };
          },
          update(values: Record<string, unknown>) {
            return {
              eq: async () => {
                Object.assign(document, values);
                return { error: null };
              },
            };
          },
        };
      }
      if (table === "document_extractions") {
        return { upsert: async () => ({ error: null }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    storage: {
      from: () => ({
        download: async () => ({
          data: new Blob([sourceText], { type: "text/plain" }),
          error: null,
        }),
      }),
    },
  } as unknown as SupabaseClient;

  const result = await processDocumentExtraction(fakeSupabase, TEST_DOCUMENT_ID);
  assert.equal(result.success, true);
  assert.deepEqual(
    rpcCalls.map((call) => call.name),
    ["begin_document_ingestion_job", "persist_document_extraction_result"]
  );
  assert.equal(rpcCalls[1].args.p_claim_token, null);
  assert.equal(
    (rpcCalls[1].args.p_extraction as Record<string, unknown>).extracted_text,
    sourceText
  );
  assert.equal("persistencePayload" in result, false);
}

async function testTransientBackgroundFailurePreservesExtraction(): Promise<void> {
  const document = {
    id: TEST_DOCUMENT_ID,
    title: "Test document",
    subject: "Toán học",
    grade: 10,
    file_name: "test.txt",
    file_mime_type: "text/plain",
    storage_bucket: "studyhub-private-docs",
    storage_path: "test/test.txt",
    permission_status: "approved",
    processing_status: "ready",
    content_mode: "AUTHORIZED_CONTENT",
    permissions: [
      {
        rights_basis: "educational_fair_use",
        storage_permission: true,
        ai_processing_permission: true,
        verification_status: "approved",
      },
    ],
  };
  let extractionWrites = 0;
  const fakeSupabase = {
    from(table: string) {
      if (table === "documents") {
        return {
          select() {
            return {
              eq() {
                return { maybeSingle: async () => ({ data: document, error: null }) };
              },
            };
          },
          update(values: Record<string, unknown>) {
            return {
              eq: async () => {
                Object.assign(document, values);
                return { error: null };
              },
            };
          },
        };
      }
      if (table === "document_extractions") {
        return {
          upsert: async () => {
            extractionWrites += 1;
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    storage: {
      from: () => ({
        download: async () => ({
          data: null,
          error: { message: "private storage detail", statusCode: "503" },
        }),
      }),
    },
  } as unknown as SupabaseClient;

  await assert.rejects(
    processDocumentExtraction(fakeSupabase, TEST_DOCUMENT_ID, {
      jobId: "55555555-5555-4555-8555-555555555555",
      background: true,
    }),
    (error: unknown) =>
      error instanceof DocumentExtractionFailure &&
      error.retryable &&
      !error.message.includes("private storage detail")
  );
  assert.equal(document.processing_status, "ready");
  assert.equal(extractionWrites, 0);
}

async function testPermanentFailurePreservesExistingExtraction(): Promise<void> {
  const document = {
    id: TEST_DOCUMENT_ID,
    title: "Test document",
    subject: "Toán học",
    grade: 10,
    file_name: "test.bin",
    file_mime_type: "application/octet-stream",
    storage_bucket: "studyhub-private-docs",
    storage_path: "test/test.bin",
    permission_status: "approved",
    processing_status: "ready",
    content_mode: "AUTHORIZED_CONTENT",
    permissions: [
      {
        storage_permission: true,
        ai_processing_permission: true,
        verification_status: "approved",
      },
    ],
  };
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let extractionWrites = 0;
  const fakeSupabase = {
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      if (name === "begin_document_ingestion_job") {
        return { data: { id: "66666666-6666-4666-8666-666666666666" }, error: null };
      }
      return { data: true, error: null };
    },
    from(table: string) {
      if (table === "documents") {
        return {
          select() {
            return {
              eq() {
                return { maybeSingle: async () => ({ data: document, error: null }) };
              },
            };
          },
        };
      }
      if (table === "document_extractions") {
        return {
          upsert: async () => {
            extractionWrites += 1;
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    storage: {
      from: () => ({
        download: async () => ({
          data: new Blob(["existing extraction must be preserved"]),
          error: null,
        }),
      }),
    },
  } as unknown as SupabaseClient;

  await assert.rejects(processDocumentExtraction(fakeSupabase, TEST_DOCUMENT_ID));
  assert.equal(extractionWrites, 0);
  assert.equal(calls[1].name, "transition_document_ingestion_job");
  assert.equal(calls[1].args.p_next_status, "failed");
}

async function testClaimOperationsAreTokenFenced(): Promise<void> {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const fakeSupabase = {
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return { data: true, error: null };
    },
  } as unknown as SupabaseClient;
  const operations = createSupabaseDocumentIngestionOperations(fakeSupabase);
  const job = makeJob();
  const result = {
    persistencePayload: {
      extracted_text: "text",
      normalized_text: "text",
      character_count: 4,
      normalized_sections: [],
      quality_report: {
        qualityPassed: true,
        isMetadataOnly: false,
        issues: [],
        metrics: {
          charCount: 4,
          wordCount: 1,
          lineCount: 1,
          headingCount: 0,
          paragraphCount: 1,
          formulaCount: 0,
          tableCount: 0,
          replacementCharCount: 0,
          replacementCharRatio: 0,
          duplicateLineRatio: 0,
        },
      },
      extraction_method: "test",
      extraction_version: "2.0",
      page_count: 1,
      pipeline_status: "APPROVED",
      quality_passed: true,
      content_hash: "hash",
      rejection_reason: null,
      result_metadata: {
        extractionMethod: "test",
        pageCount: 1,
        characterCount: 4,
        pipelineStatus: "APPROVED",
      },
    },
  };

  assert.equal(await operations.heartbeat(job, 30), true);
  assert.equal(await operations.complete(job, result), true);
  assert.equal(await operations.retry(job, "retry", new Date().toISOString()), true);
  assert.equal(await operations.fail(job, "failure"), true);
  assert.equal(await operations.stop(job, "stopped"), true);
  assert.deepEqual(
    calls.map((call) => call.name),
    [
      "heartbeat_document_ingestion_job",
      "persist_document_extraction_result",
      "transition_document_ingestion_job",
      "transition_document_ingestion_job",
      "transition_document_ingestion_job",
    ]
  );
  assert.ok(calls.every((call) => call.args.p_claim_token === job.claim_token));
}

async function testRejectedStaleClaimDoesNotComplete(): Promise<void> {
  const fakeSupabase = {
    rpc: async () => ({ data: false, error: null }),
  } as unknown as SupabaseClient;
  const operations = createSupabaseDocumentIngestionOperations(fakeSupabase);
  const job = makeJob();
  const result = {
    persistencePayload: {
      extracted_text: "text",
      normalized_text: "text",
      character_count: 4,
      normalized_sections: [],
      quality_report: {
        qualityPassed: true,
        isMetadataOnly: false,
        issues: [],
        metrics: {
          charCount: 4,
          wordCount: 1,
          lineCount: 1,
          headingCount: 0,
          paragraphCount: 1,
          formulaCount: 0,
          tableCount: 0,
          replacementCharCount: 0,
          replacementCharRatio: 0,
          duplicateLineRatio: 0,
        },
      },
      extraction_method: "test",
      extraction_version: "2.0",
      page_count: 1,
      pipeline_status: "APPROVED",
      quality_passed: true,
      content_hash: "hash",
      rejection_reason: null,
      result_metadata: {
        extractionMethod: "test",
        pageCount: 1,
        characterCount: 4,
        pipelineStatus: "APPROVED",
      },
    },
  };

  assert.equal(await operations.heartbeat(job, 30), false);
  assert.equal(await operations.complete(job, result), false);
  assert.equal(await operations.retry(job, "retry", new Date().toISOString()), false);
  assert.equal(await operations.fail(job, "failure"), false);
  assert.equal(await operations.stop(job, "stopped"), false);
}

function testMigrationLeaseAndIdempotencyContracts(): void {
  const migrationPath = fileURLToPath(
    new URL("../../../supabase/migrations/019_document_ingestion_worker.sql", import.meta.url)
  );
  const migration = readFileSync(migrationPath, "utf8");

  assert.match(migration, /for update skip locked/i);
  assert.match(migration, /locked_until\s*<=\s*v_now/i);
  assert.match(migration, /attempt_count\s*>=\s*max_attempts/i);
  assert.match(migration, /where idempotency_key\s*=\s*v_idempotency_key/i);
  assert.match(migration, /heartbeat_document_ingestion_job/i);

  const hardeningPath = fileURLToPath(
    new URL("../../../supabase/migrations/020_document_ingestion_worker_hardening.sql", import.meta.url)
  );
  const hardeningMigration = readFileSync(hardeningPath, "utf8");
  assert.match(hardeningMigration, /claim_token\s*=\s*pg_catalog\.gen_random_uuid/i);
  assert.match(hardeningMigration, /persist_document_extraction_result/i);
  assert.match(hardeningMigration, /locked_until\s*<=\s*v_now/i);

  const lessonMigrationPath = fileURLToPath(
    new URL("../../../supabase/migrations/023_pdf_lesson_analysis.sql", import.meta.url)
  );
  const lessonMigration = readFileSync(lessonMigrationPath, "utf8");
  assert.match(lessonMigration, /persist_document_extraction_stage/i);
  assert.match(lessonMigration, /pdfLessonAnalysisFailure/i);
  assert.match(lessonMigration, /source_document_id/i);
  assert.match(lessonMigration, /generated PDF lesson/i);
  assert.match(lessonMigration, /A lesson already exists for the selected curriculum topic/i);

  for (const functionName of [
    "persist_document_extraction_stage",
    "persist_generated_pdf_lesson_on_job_success",
  ]) {
    const definition = lessonMigration.match(
      new RegExp(
        `create\\s+or\\s+replace\\s+function\\s+public\\.${functionName}\\b[\\s\\S]*?\\$\\$;`,
        "i"
      )
    );
    assert.ok(definition, `Missing ${functionName} definition.`);
    assert.match(
      definition[0],
      /auth\.role\(\)\s+is\s+distinct\s+from\s+'service_role'/i
    );
    assert.doesNotMatch(definition[0], /auth\.role\(\)\s*<>\s*'service_role'/i);
  }

  const roleCases: Array<{ role: string | null; rejects: boolean }> = [
    { role: "service_role", rejects: false },
    { role: "authenticated", rejects: true },
    { role: null, rejects: true },
  ];
  for (const { role, rejects } of roleCases) {
    assert.equal(role !== "service_role", rejects);
  }
}

async function main(): Promise<void> {
  await testConcurrentClaimsUseAtomicRpc();
  await testLeaseHeartbeatAndLoss();
  await testPermissionRevocationBeforeProcessing();
  await testTransientRetryAndTerminalFailure();
  await testAnalysisFailurePersistsExtractionAndSchedulesOutcome();
  await testEnqueueIdempotencyKey();
  await testRetryUsesBackgroundQueue();
  await testApprovalWithoutExtractionRemainsPending();
  await testExistingSynchronousExtractionCompatibility();
  await testTransientBackgroundFailurePreservesExtraction();
  await testPermanentFailurePreservesExistingExtraction();
  await testClaimOperationsAreTokenFenced();
  await testRejectedStaleClaimDoesNotComplete();
  testMigrationLeaseAndIdempotencyContracts();
  console.log("Document ingestion worker tests passed.");
}

main().catch((error) => {
  console.error("Document ingestion worker tests failed.", error);
  process.exitCode = 1;
});
