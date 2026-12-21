import assert from "node:assert/strict";
import {
  hasPermission,
  requirePermission,
  validateRoleAssignmentPolicy,
  getRbacMatrixSummary,
} from "../../middleware/rbac";
import { sanitizeAuditMetadata } from "../auditService";
import { assignAdminUserRole, updateAdminUserProfile } from "../adminService";
import { createAdminQuestion, deleteAdminKnowledgeNodeSafely } from "../contentAdminService";
import { getAiAdminOverview } from "../aiAdminService";
import { approveDocument, revokeDocument } from "../../documents/service";
import { performHybridRetrieval } from "../../ai/hybridRetrieval";
import { getLiveSystemHealth } from "../../system/service";

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function testRbacMatrixAndMiddleware(): void {
  const summary = getRbacMatrixSummary();
  assert.equal(summary.length, 6, "Expected 6 core RBAC roles");

  // Student is blocked from admin overview, users, audit, AI config
  assert.equal(hasPermission("student", "overview", "read"), false);
  assert.equal(hasPermission("student", "users", "read"), false);
  assert.equal(hasPermission("student", "audit", "read"), false);
  assert.equal(hasPermission("student", "ai", "manage_prompts"), false);

  // Reviewer can approve/revoke docs and approve questions, cannot manage users/roles/AI
  assert.equal(hasPermission("reviewer", "documents", "approve"), true);
  assert.equal(hasPermission("reviewer", "documents", "revoke"), true);
  assert.equal(hasPermission("reviewer", "questions", "approve"), true);
  assert.equal(hasPermission("reviewer", "users", "update"), false);
  assert.equal(hasPermission("reviewer", "roles", "assign"), false);
  assert.equal(hasPermission("reviewer", "ai", "manage_config"), false);

  // Content manager can create/publish curriculum & questions, cannot read audit or assign roles
  assert.equal(hasPermission("content_manager", "curriculum", "create"), true);
  assert.equal(hasPermission("content_manager", "questions", "publish"), true);
  assert.equal(hasPermission("content_manager", "audit", "read"), false);
  assert.equal(hasPermission("content_manager", "roles", "assign"), false);

  // Middleware tests
  const guardAudit = requirePermission("audit", "read");

  // 1. Unauthenticated -> 401
  const resUnauth = createMockRes();
  let nextCalled = false;
  guardAudit({} as any, resUnauth, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resUnauth.statusCode, 401);

  // 2. Student -> 403
  const resStudent = createMockRes();
  guardAudit({ authUser: { id: "u1", appRole: "student" } } as any, resStudent, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resStudent.statusCode, 403);

  // 3. Reviewer -> 403 for audit
  const resReviewer = createMockRes();
  guardAudit({ authUser: { id: "u2", appRole: "reviewer" } } as any, resReviewer, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resReviewer.statusCode, 403);

  // 4. Admin -> allowed for audit
  const resAdmin = createMockRes();
  guardAudit({ authUser: { id: "u3", appRole: "admin" } } as any, resAdmin, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
}

async function testPrivilegeEscalationPrevention(): Promise<void> {
  // Policy check: self-elevation forbidden
  const selfAttempt = validateRoleAssignmentPolicy({
    actorId: "admin-1",
    actorRole: "admin",
    targetUserId: "admin-1",
    currentTargetRole: "admin",
    nextRole: "super_admin",
  });
  assert.equal(selfAttempt.allowed, false);

  // Policy check: regular admin cannot assign super_admin
  const escalateAttempt = validateRoleAssignmentPolicy({
    actorId: "admin-1",
    actorRole: "admin",
    targetUserId: "user-2",
    currentTargetRole: "teacher",
    nextRole: "super_admin",
  });
  assert.equal(escalateAttempt.allowed, false);

  // Policy check: regular admin cannot alter existing super_admin
  const modifySuperAttempt = validateRoleAssignmentPolicy({
    actorId: "admin-1",
    actorRole: "admin",
    targetUserId: "super-1",
    currentTargetRole: "super_admin",
    nextRole: "student",
  });
  assert.equal(modifySuperAttempt.allowed, false);

  // Policy check: super_admin can assign roles to other users
  const superAllowed = validateRoleAssignmentPolicy({
    actorId: "super-1",
    actorRole: "super_admin",
    targetUserId: "user-2",
    currentTargetRole: "teacher",
    nextRole: "admin",
  });
  assert.equal(superAllowed.allowed, true);

  // Integration check with assignAdminUserRole + audit logging
  const insertedAudits: any[] = [];
  const upsertedRoles: any[] = [];
  const mockDb: any = {
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { id: "target-1", email: "t@studyhub.vn", full_name: "Teacher A" }, error: null };
          }
          if (table === "user_roles") {
            return { data: { role: "teacher" }, error: null };
          }
          return { data: null, error: null };
        },
        upsert: async (payload: any) => {
          upsertedRoles.push(payload);
          return { error: null };
        },
        insert: async (payload: any) => {
          if (table === "audit_logs") insertedAudits.push(payload);
          return { error: null };
        },
      };
    },
  };

  await assert.rejects(
    () =>
      assignAdminUserRole(
        mockDb,
        { id: "admin-1", role: "admin", email: "a@studyhub.vn" },
        "target-1",
        "super_admin"
      ),
    /Super Admin/
  );
  assert.equal(upsertedRoles.length, 0);
  assert.equal(insertedAudits[0]?.action, "role.assign_denied");
  assert.equal(insertedAudits[0]?.result, "denied");

  const assigned = await assignAdminUserRole(
    mockDb,
    { id: "super-1", role: "super_admin", email: "s@studyhub.vn" },
    "target-1",
    "content_manager",
    "Promote curriculum lead"
  );
  assert.equal(assigned.role, "content_manager");
  assert.equal(upsertedRoles.length, 1);
  assert.equal(insertedAudits[1]?.action, "role.assign");
}

function testAuditMetadataRedaction(): void {
  const sanitized = sanitizeAuditMetadata({
    reason: "Manual check",
    apiKey: "AIzaSySecret123",
    GEMINI_API_KEY: "AIzaSySecret456",
    nested: {
      service_role_key: "eyJ...",
      authorization: "Bearer xyz",
      safeField: "ok",
    },
  });

  assert.equal(sanitized.reason, "Manual check");
  assert.equal(sanitized.apiKey, "[REDACTED]");
  assert.equal(sanitized.GEMINI_API_KEY, "[REDACTED]");
  assert.equal((sanitized.nested as any).service_role_key, "[REDACTED]");
  assert.equal((sanitized.nested as any).authorization, "[REDACTED]");
  assert.equal((sanitized.nested as any).safeField, "ok");
}

async function testDocumentRevocationSyncsWithRag(): Promise<void> {
  const docState = {
    id: "doc-1111",
    title: "Bài giảng Vật lý 10 — Động học",
    subject: "Vật lý",
    grade: 10,
    permission_status: "approved",
    processing_status: "completed",
    storage_permission: true,
    ai_processing_permission: true,
    verification_status: "approved",
    chunks: [
      {
        id: "chunk-1",
        document_id: "doc-1111",
        content: "Gia tốc là đại lượng đặc trưng cho sự biến thiên của vận tốc.",
        embedding: [0.1, 0.2],
        embedding_status: "completed",
      },
    ],
    history: [] as any[],
    jobs: [{ id: "job-1", document_id: "doc-1111", status: "running" }],
  };

  const mockSupabase: any = {
    rpc: async (name: string) => {
      if (name === "stop_document_ingestion_jobs_for_revoked_document") {
        for (const job of docState.jobs) {
          if (job.status === "pending" || job.status === "running") {
            job.status = "stopped";
          }
        }
        return { data: 1, error: null };
      }

      // Simulated SQL RPC returns only chunks where embedding_status === 'completed' and permission === 'approved'
      return {
        data:
          docState.permission_status === "approved" && docState.ai_processing_permission
            ? docState.chunks
                .filter((c) => c.embedding_status === "completed")
                .map((c) => ({
                  chunk_id: c.id,
                  document_id: c.document_id,
                  content: c.content,
                  metadata: {},
                  similarity: 0.9,
                  document_title: docState.title,
                  subject: docState.subject,
                  grade: docState.grade,
                }))
            : [],
        error: null,
      };
    },
    from(table: string) {
      let currentFilters: Record<string, any> = {};
      const executeQuery = async () => {
        if (table === "document_chunks") {
          return {
            data: docState.chunks.filter(
              (c) =>
                !currentFilters.embedding_status ||
                c.embedding_status === currentFilters.embedding_status
            ),
            error: null,
          };
        }
        if (table === "documents") {
          const matches =
            !currentFilters.permission_status ||
            docState.permission_status === currentFilters.permission_status;
          return {
            data: matches
              ? [
                  {
                    id: docState.id,
                    title: docState.title,
                    subject: docState.subject,
                    grade: docState.grade,
                    permission_status: docState.permission_status,
                    processing_status: docState.processing_status,
                    permissions: {
                      ai_processing_permission: docState.ai_processing_permission,
                      storage_permission: docState.storage_permission,
                      verification_status: docState.verification_status,
                    },
                  },
                ]
              : [],
            error: null,
          };
        }
        return { data: [], error: null };
      };

      const builder: any = {
        select() {
          return builder;
        },
        eq(col: string, val: any) {
          currentFilters[col] = val;
          return builder;
        },
        in() {
          return builder;
        },
        textSearch() {
          return builder;
        },
        limit: executeQuery,
        then(resolve: any) {
          return executeQuery().then(resolve);
        },
        maybeSingle: async () => {
          if (table === "documents") {
            return {
              data: {
                id: docState.id,
                permission_status: docState.permission_status,
                processing_status: docState.processing_status,
                permissions: {
                  storage_permission: docState.storage_permission,
                  rights_basis: "public_curriculum",
                },
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        update(patch: any) {
          if (table === "documents") {
            Object.assign(docState, patch);
          } else if (table === "document_chunks") {
            for (const c of docState.chunks) {
              Object.assign(c, patch);
            }
          } else if (table === "document_ingestion_jobs") {
            for (const j of docState.jobs) {
              Object.assign(j, patch);
            }
          }
          return {
            eq() {
              return {
                in: async () => ({ error: null }),
                select() {
                  return {
                    single: async () => ({ data: { ...docState }, error: null }),
                  };
                },
                then: (resolve: any) => Promise.resolve({ error: null }).then(resolve),
              };
            },
          };
        },
        upsert: async (payload: any) => {
          if (table === "document_permissions") {
            docState.ai_processing_permission = payload.ai_processing_permission;
            docState.verification_status = payload.verification_status;
          }
          return { error: null };
        },
        insert: async (payload: any) => {
          if (table === "document_status_history") {
            docState.history.push(payload);
          }
          return { error: null };
        },
      };
      return builder;
    },
  };

  // Before revocation: FTS retrieval finds the approved chunk
  const beforeChunks = await performHybridRetrieval(mockSupabase, {
    queryText: "Gia tốc vận tốc",
    context: { subject: "Vật lý", grade: 10 },
  });
  assert.equal(beforeChunks.length, 1);

  // Execute revocation
  await revokeDocument(mockSupabase, docState.id, "admin-1", "Hết hạn bản quyền");

  assert.equal(docState.permission_status, "revoked");
  assert.equal(docState.ai_processing_permission, false);
  assert.equal(docState.chunks[0].embedding_status, "completed");
  assert.ok(docState.chunks[0].embedding);
  assert.equal(docState.jobs[0].status, "stopped");
  assert.equal(docState.history.length, 1);
  assert.equal(docState.history[0].next_permission_status, "revoked");

  // After revocation: Hybrid RAG returns ZERO chunks
  const afterChunks = await performHybridRetrieval(mockSupabase, {
    queryText: "Gia tốc vận tốc",
    context: { subject: "Vật lý", grade: 10 },
  });
  assert.equal(afterChunks.length, 0);

  // Also test approveDocument blocks missing storage_permission
  const blockedApprovalMock: any = {
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => ({
          data: {
            id: "doc-no-perm",
            permission_status: "pending_review",
            processing_status: "pending",
            permissions: { storage_permission: false, rights_basis: null },
          },
          error: null,
        }),
      };
    },
  };
  await assert.rejects(
    () => approveDocument(blockedApprovalMock, "doc-no-perm", "reviewer-1"),
    /storage permission/
  );
}

async function testQuestionAiDraftAndNodeDependencyProtection(): Promise<void> {
  // 1. AI-generated questions must stay in draft & unpublished
  let insertedQuestion: any = null;
  const qMock: any = {
    from(table: string) {
      return {
        insert(payload: any) {
          if (table === "questions") insertedQuestion = payload;
          return {
            select() {
              return {
                single: async () => ({ data: { id: "q-new", ...payload }, error: null }),
              };
            },
            then: (resolve: any) => Promise.resolve({ error: null }).then(resolve),
          };
        },
      };
    },
  };

  await createAdminQuestion(
    qMock,
    qMock,
    { id: "cm-1", role: "content_manager", email: "cm@studyhub.vn" },
    {
      curriculum_id: "cur-1",
      knowledge_node_id: "node-1",
      question_type: "single_choice",
      cognitive_level: "comprehension",
      difficulty_level: 2,
      origin_type: "ai_generated",
      prompt: "Một vật chuyển động thẳng đều có gia tốc bằng bao nhiêu?",
      options: [
        { option_label: "A", option_text: "0 m/s^2", is_correct: true },
        { option_label: "B", option_text: "9.8 m/s^2", is_correct: false },
      ],
    }
  );
  assert.equal(insertedQuestion.origin_type, "ai_generated");
  assert.equal(insertedQuestion.review_status, "draft");
  assert.equal(insertedQuestion.is_published, false);

  // 2. Knowledge node deletion blocks when questions/children reference it
  const depMock: any = {
    from(table: string) {
      const builder: any = {
        select(_cols?: string, opts?: any) {
          if (opts?.head) {
            return {
              eq() {
                return {
                  eq: async () => ({ count: table === "knowledge_nodes" ? 2 : 0 }),
                  then: (resolve: any) =>
                    Promise.resolve({ count: table === "questions" ? 3 : 0 }).then(resolve),
                };
              },
              or: async () => ({ count: 0 }),
            };
          }
          return builder;
        },
        eq() {
          return builder;
        },
        maybeSingle: async () => ({
          data: { id: "node-1", code: "VL10-C1", title: "Chương 1: Động học", is_active: true },
          error: null,
        }),
      };
      return builder;
    },
  };

  await assert.rejects(
    () =>
      deleteAdminKnowledgeNodeSafely(
        depMock,
        { id: "admin-1", role: "admin", email: "a@studyhub.vn" },
        "node-1"
      ),
    /Không thể xóa đơn vị kiến thức/
  );

  // 3. Admin cannot self-suspend
  const userMock: any = {
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => ({
          data: { id: "admin-1", full_name: "Admin", account_status: "active", status_reason: null },
          error: null,
        }),
      };
    },
  };

  await assert.rejects(
    () =>
      updateAdminUserProfile(
        userMock,
        { id: "admin-1", role: "admin", email: "a@studyhub.vn" },
        "admin-1",
        { account_status: "suspended" }
      ),
    /Không thể tự khóa hoặc đình chỉ/
  );
}

async function testSecretsNeverExposedInAiOrSystem(): Promise<void> {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "SUPER_SECRET_TEST_GEMINI_KEY_VALUE";

  try {
    const mockDb: any = {
      from() {
        const b: any = {
          select(_cols?: string, opts?: any) {
            if (opts?.head) {
              return {
                eq: async () => ({ count: 0, error: null }),
                then: (resolve: any) => Promise.resolve({ count: 0, error: null }).then(resolve),
              };
            }
            return b;
          },
          eq() {
            return b;
          },
          order() {
            return b;
          },
          limit() {
            return Promise.resolve({ data: [], error: null });
          },
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return b;
      },
      storage: {
        from() {
          return {
            list: async () => ({ data: [], error: null }),
          };
        },
      },
    };

    const aiOverview = await getAiAdminOverview(mockDb);
    const aiJson = JSON.stringify(aiOverview);
    assert.equal(aiOverview.settings.gemini_key_configured, true);
    assert.equal(aiJson.includes("SUPER_SECRET_TEST_GEMINI_KEY_VALUE"), false);

    const health = await getLiveSystemHealth(null);
    const healthJson = JSON.stringify(health);
    assert.equal(healthJson.includes("SUPER_SECRET_TEST_GEMINI_KEY_VALUE"), false);
    assert.ok(health.services.some((s) => s.status === "HEALTHY"));
    assert.ok(health.services.some((s) => s.status === "UNAVAILABLE" || s.status === "UNKNOWN"));
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
}

async function main(): Promise<void> {
  testRbacMatrixAndMiddleware();
  await testPrivilegeEscalationPrevention();
  testAuditMetadataRedaction();
  await testDocumentRevocationSyncsWithRag();
  await testQuestionAiDraftAndNodeDependencyProtection();
  await testSecretsNeverExposedInAiOrSystem();
  console.log("✅ All StudyHub 2.0 Sprint 6 Admin & Security tests passed!");
}

main().catch((err) => {
  console.error("❌ Sprint 6 tests failed:", err);
  process.exit(1);
});
