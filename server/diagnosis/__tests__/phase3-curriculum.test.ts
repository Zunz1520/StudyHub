import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Response } from "express";
import { requireRole, type AuthenticatedRequest } from "../../middleware/auth";
import {
  buildCurriculumImportPreview,
  detectParentCycle,
  detectPrerequisiteCycle,
  parseCsvRecords,
  slugifyVietnameseText,
} from "../curriculumGraph";
import { buildKnowledgeTree } from "../service";
import {
  DiagnosisHttpError,
  validateCreateCurriculum,
  validateCreateKnowledgeNode,
  validateCurriculumImportBody,
  validateDashboardSummaryQuery,
  validateKnowledgeNodesQuery,
  validateReorderKnowledgeNodes,
  validateUpdateKnowledgeNode,
  validateUpdateNodePrerequisites,
  validateUpsertLearningObjective,
} from "../validators";
import {
  getDevSampleNodeDetail,
  queryDevSampleCurricula,
  queryDevSampleKnowledgeNodes,
} from "../../../src/app/(diagnosis)/diagnosis/devSampleCurriculum";
import type { KnowledgeNode } from "../../../src/types/diagnosis";

function assertBalancedSql(sql: string, fileName: string): void {
  let parenDepth = 0;
  let inSingleQuote = false;
  let inLineComment = false;
  let inDollarBlock = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1] ?? "";

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (!inSingleQuote && ch === "-" && next === "-") {
      inLineComment = true;
      i++;
      continue;
    }
    if (!inSingleQuote && ch === "$" && next === "$") {
      inDollarBlock = !inDollarBlock;
      i++;
      continue;
    }
    if (ch === "'" && !inDollarBlock) {
      if (inSingleQuote && next === "'") {
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (!inSingleQuote && !inDollarBlock) {
      if (ch === "(") parenDepth++;
      if (ch === ")") parenDepth--;
      assert.ok(parenDepth >= 0, `${fileName}: unmatched ')' at index ${i}`);
    }
  }

  assert.equal(inSingleQuote, false, `${fileName}: unclosed single quote`);
  assert.equal(inDollarBlock, false, `${fileName}: unclosed $$ dollar block`);
  assert.equal(parenDepth, 0, `${fileName}: unbalanced parentheses (${parenDepth})`);
}

function testMigrationsAndPhysicsSeed(): void {
  const rootDir = process.cwd();
  const mig004 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/004_phase3_curriculum_and_knowledge_tree.sql"),
    "utf8"
  );
  const mig005 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/005_seed_physics10_kntt.sql"),
    "utf8"
  );

  assertBalancedSql(mig004, "004_phase3_curriculum_and_knowledge_tree.sql");
  assertBalancedSql(mig005, "005_seed_physics10_kntt.sql");

  // Required Phase 3 tables & triggers
  const requiredTables = [
    "public.curriculum_sources",
    "public.learning_objectives",
    "public.knowledge_concepts",
    "public.knowledge_node_concepts",
    "public.knowledge_skills",
    "public.knowledge_node_skills",
    "public.knowledge_prerequisites",
    "public.curriculum_import_batches",
  ];
  for (const tbl of requiredTables) {
    assert.ok(mig004.includes(`create table if not exists ${tbl}`), `Missing table ${tbl}`);
    assert.ok(
      mig004.includes(`alter table ${tbl} enable row level security`),
      `RLS not enabled for ${tbl}`
    );
  }

  assert.ok(mig004.includes("trg_prevent_knowledge_node_parent_cycle"));
  assert.ok(mig004.includes("trg_prevent_knowledge_prerequisite_cycle"));

  // Seed 005 must contain exact 7 chapters & 34 lessons and MUST NOT mark seeded rows 'verified'
  for (let c = 1; c <= 7; c++) {
    assert.ok(mig005.includes(`'VL10-CH${c}'`), `Missing Chapter ${c} code`);
  }
  for (let b = 1; b <= 34; b++) {
    const padded = String(b).padStart(2, "0");
    assert.ok(mig005.includes(`'VL10-B${padded}'`), `Missing Lesson ${b} code`);
  }

  // Critical accuracy safeguard: zero 'verified' status literals in 005 seed
  assert.doesNotMatch(
    mig005,
    /,\s*'verified'\s*,/i,
    "Seed 005 must never mark unreviewed textbook nodes as 'verified'"
  );
  assert.ok(mig005.includes("'needs_review'"), "Seed 005 must use 'needs_review'");
}

function testGraphAndCycleDetection(): void {
  assert.equal(
    slugifyVietnameseText("Động lượng và Định luật bảo toàn động lượng"),
    "dong-luong-va-dinh-luat-bao-toan-dong-luong"
  );

  // Acyclic DAG allowed
  const validCycleCheck = detectPrerequisiteCycle(
    [
      { nodeId: "B", prerequisiteId: "A" },
      { nodeId: "C", prerequisiteId: "A" },
    ],
    [
      { nodeId: "D", prerequisiteId: "B" },
      { nodeId: "D", prerequisiteId: "C" },
    ]
  );
  assert.equal(validCycleCheck, null);

  // Direct self-loop blocked
  assert.ok(detectPrerequisiteCycle([], [{ nodeId: "A", prerequisiteId: "A" }]));

  // Indirect 3-node cycle A -> B -> C -> A blocked
  const indirectCycle = detectPrerequisiteCycle(
    [
      { nodeId: "B", prerequisiteId: "A" },
      { nodeId: "C", prerequisiteId: "B" },
    ],
    [{ nodeId: "A", prerequisiteId: "C" }]
  );
  assert.ok(indirectCycle && indirectCycle.length >= 3);

  // Parent-child cycle detection
  const nodes = [
    { id: "root", parent_id: null },
    { id: "ch1", parent_id: "root" },
    { id: "b1", parent_id: "ch1" },
  ];
  assert.equal(detectParentCycle(nodes, "root", "b1"), true);
  assert.equal(detectParentCycle(nodes, "b1", "b1"), true);
  assert.equal(detectParentCycle(nodes, "b1", "root"), false);
}

function makeExistingNode(overrides: Partial<KnowledgeNode>): KnowledgeNode {
  return {
    id: overrides.id ?? "00000000-0000-0000-0000-000000000001",
    curriculum_id: "00000000-0000-0000-0000-000000000010",
    parent_id: overrides.parent_id ?? null,
    code: overrides.code ?? "VL10-C1",
    title: overrides.title ?? "Chương I",
    node_type: overrides.node_type ?? "chapter",
    depth: overrides.depth ?? 0,
    sort_order: overrides.sort_order ?? 1,
    summary: null,
    learning_objectives: [],
    prerequisite_node_ids: [],
    verification_status: "needs_review",
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function testImportPreviewValidation(): void {
  const existingNodes = [
    makeExistingNode({
      id: "11111111-1111-4111-8111-111111111111",
      code: "VL10-C1",
      title: "Chương I. Mở đầu",
      node_type: "chapter",
    }),
  ];

  // 1. Valid JSON import (new + update)
  const validJson = JSON.stringify({
    nodes: [
      {
        code: "VL10-C1",
        title: "Chương I. Mở đầu (cập nhật)",
        node_type: "chapter",
        sort_order: 1,
      },
      {
        code: "VL10-C1-B01",
        title: "Bài 1. Làm quen với Vật lí",
        node_type: "lesson",
        parent_code: "VL10-C1",
        sort_order: 1,
        cognitive_levels: ["recognition", "comprehension"],
        learning_objectives: ["Nêu được đối tượng nghiên cứu của Vật lí"],
      },
      {
        code: "VL10-C1-B02",
        title: "Bài 2. Các quy tắc an toàn",
        node_type: "lesson",
        parent_code: "VL10-C1",
        prerequisite_codes: ["VL10-C1-B01"],
        sort_order: 2,
      },
    ],
  });

  const validPreview = buildCurriculumImportPreview({
    curriculumId: "00000000-0000-0000-0000-000000000010",
    sourceFormat: "json",
    rawContent: validJson,
    existingNodes,
    existingPrerequisites: [],
  });

  assert.equal(validPreview.valid, true);
  assert.equal(validPreview.summary.total_rows, 3);
  assert.equal(validPreview.summary.updated_nodes, 1);
  assert.equal(validPreview.summary.new_nodes, 2);
  assert.equal(validPreview.summary.error_count, 0);

  // 2. CSV with UTF-8 BOM, quoted commas, duplicate codes, missing parent, and prerequisite cycle
  const badCsv = `\uFEFFcode,title,node_type,parent_code,prerequisite_codes
"VL10-A","Nút A, có dấu phẩy",lesson,VL10-C1,VL10-B
"VL10-B","Nút B",lesson,MISSING_PARENT,VL10-A
"VL10-A","Nút A trùng mã",lesson,VL10-C1,`;

  const parsedCsv = parseCsvRecords(badCsv);
  assert.equal(parsedCsv.length, 3);
  assert.equal(parsedCsv[0].title, "Nút A, có dấu phẩy");

  const badPreview = buildCurriculumImportPreview({
    curriculumId: "00000000-0000-0000-0000-000000000010",
    sourceFormat: "csv",
    rawContent: badCsv,
    existingNodes,
    existingPrerequisites: [],
  });

  assert.equal(badPreview.valid, false);
  assert.deepEqual(badPreview.summary.duplicate_codes, ["VL10-A"]);
  assert.deepEqual(badPreview.summary.missing_parents, ["MISSING_PARENT"]);
  assert.ok(badPreview.summary.circular_dependencies.length > 0);
}

function testValidatorsAndRbacGuards(): void {
  // Query filters
  const q = validateKnowledgeNodesQuery({
    curriculum_id: "11111111-1111-4111-8111-111111111111",
    node_type: "lesson",
    verification_status: "needs_review",
    search: "động lượng",
    include_drafts: "false",
  });
  assert.equal(q.node_type, "lesson");
  assert.equal(q.verification_status, "needs_review");

  assert.throws(
    () =>
      validateKnowledgeNodesQuery({
        curriculum_id: "not-a-uuid",
      }),
    DiagnosisHttpError
  );

  // Reject client-supplied id
  assert.throws(
    () =>
      validateCreateCurriculum({
        id: "11111111-1111-4111-8111-111111111111",
        code: "TEST-10",
        title: "Test",
        education_level: "high_school",
        grade: 10,
        subject: "Vật lý",
        textbook_series: "KNTT",
      }),
    DiagnosisHttpError
  );

  assert.throws(
    () =>
      validateCreateKnowledgeNode({
        curriculum_id: "11111111-1111-4111-8111-111111111111",
        code: "BAD CODE!",
        title: "Node",
        node_type: "topic",
      }),
    DiagnosisHttpError
  );

  const validUpdate = validateUpdateKnowledgeNode({
    title: "Bài mới",
    difficulty_level: 3,
    verification_status: "needs_review",
  });
  assert.equal(validUpdate.difficulty_level, 3);

  const validReorder = validateReorderKnowledgeNodes({
    curriculum_id: "11111111-1111-4111-8111-111111111111",
    parent_id: null,
    ordered_node_ids: [
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    ],
  });
  assert.equal(validReorder.ordered_node_ids.length, 2);

  const validEdges = validateUpdateNodePrerequisites({
    prerequisites: [
      {
        prerequisite_node_id: "22222222-2222-4222-8222-222222222222",
        dependency_type: "required",
        rationale: "Cần biết khái niệm vận tốc",
      },
    ],
  });
  assert.equal(validEdges.length, 1);

  const validLo = validateUpsertLearningObjective({
    description: "Tính được gia tốc tức thời từ đồ thị v-t.",
    action_verb: "Tính toán",
    cognitive_level: "application",
    assessment_criteria: ["Đọc đúng độ dốc đồ thị"],
  });
  assert.equal(validLo.cognitive_level, "application");

  // Import guard: never auto-verify, and confirm requires confirmed: true
  assert.throws(
    () =>
      validateCurriculumImportBody(
        {
          source_format: "json",
          raw_content: "[]",
          default_verification_status: "verified",
        },
        false
      ),
    DiagnosisHttpError
  );

  assert.throws(
    () =>
      validateCurriculumImportBody(
        {
          source_format: "json",
          raw_content: "[]",
          confirmed: false,
        },
        true
      ),
    DiagnosisHttpError
  );

  // RBAC guard check: student & reviewer blocked from admin routes (403), admin allowed
  const adminGuard = requireRole("admin");
  const makeReq = (appRole: "student" | "content_reviewer" | "admin") =>
    ({
      authUser: {
        id: "user-1",
        email: "user@example.com",
        role: "authenticated",
        appRole,
        userMetadata: {},
        accessToken: "token",
      },
    }) as unknown as AuthenticatedRequest;

  const makeRes = () => {
    const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
    const res = {
      status(code: number) {
        state.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        state.body = payload;
        return this;
      },
    } as unknown as Response;
    return { res, state };
  };

  for (const blockedRole of ["student", "content_reviewer"] as const) {
    let nextCalled = false;
    const { res, state } = makeRes();
    adminGuard(makeReq(blockedRole), res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(state.statusCode, 403);
    assert.equal(state.body.error.code, "FORBIDDEN");
  }

  let adminNextCalled = false;
  const adminRes = makeRes();
  adminGuard(makeReq("admin"), adminRes.res, () => {
    adminNextCalled = true;
  });
  assert.equal(adminNextCalled, true);

  // Tree sorting & cycle protection
  const tree = buildKnowledgeTree([
    makeExistingNode({
      id: "c1",
      code: "C1",
      sort_order: 2,
      title: "Ch 2",
      parent_id: null,
    }),
    makeExistingNode({
      id: "c0",
      code: "C0",
      sort_order: 1,
      title: "Ch 1",
      parent_id: null,
    }),
    makeExistingNode({
      id: "b1",
      code: "B1",
      sort_order: 1,
      title: "Lesson 1",
      parent_id: "c0",
      node_type: "lesson",
    }),
  ]);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].code, "C0");
  assert.equal(tree[0].children[0].code, "B1");
}

function testDashboardAndIsolatedSampleCurriculum(): void {
  // Dashboard validator rejects unknown params and invalid UUIDs
  assert.deepEqual(validateDashboardSummaryQuery({}), { curriculum_id: undefined });
  assert.throws(
    () => validateDashboardSummaryQuery({ user_id: "spoofed-id" }),
    (err: unknown) => err instanceof DiagnosisHttpError && err.statusCode === 400
  );
  assert.throws(
    () => validateDashboardSummaryQuery({ curriculum_id: "not-a-uuid" }),
    (err: unknown) => err instanceof DiagnosisHttpError && err.statusCode === 400
  );
  const validCurrId = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(
    validateDashboardSummaryQuery({ curriculum_id: validCurrId }),
    { curriculum_id: validCurrId }
  );

  // Isolated development sample curriculum covers pilot only and keeps unimplemented subjects empty
  const pilot = queryDevSampleCurricula("high_school", 10, "Vật lý");
  assert.equal(pilot.length, 1);
  assert.equal(pilot[0].code, "GDPT2018-THPT-L10-VATLY-KNTT");
  assert.equal(pilot[0].verification_status, "needs_review");

  assert.equal(queryDevSampleCurricula("high_school", 10, "Toán").length, 0);
  assert.equal(queryDevSampleCurricula("middle_school", 8, "Vật lý").length, 0);

  const fullSample = queryDevSampleKnowledgeNodes({});
  const chapters = fullSample.nodes.filter((n) => n.node_type === "chapter");
  const lessons = fullSample.nodes.filter((n) => n.node_type === "lesson");
  assert.equal(chapters.length, 7);
  assert.equal(lessons.length, 34);

  const searchResult = queryDevSampleKnowledgeNodes({ search: "dong luong" });
  assert.ok(searchResult.nodes.some((n) => n.code === "VL10-B28"));

  const detail = getDevSampleNodeDetail("dev-b03-t1");
  assert.ok(detail);
  assert.ok(detail.structured_objectives.length > 0);
  assert.ok(detail.concepts.length > 0);
  assert.ok(detail.skills.length > 0);
}

function main() {
  testMigrationsAndPhysicsSeed();
  testGraphAndCycleDetection();
  testImportPreviewValidation();
  testValidatorsAndRbacGuards();
  testDashboardAndIsolatedSampleCurriculum();
  console.log("ALL PHASE 3 CURRICULUM & KNOWLEDGE TREE TESTS PASSED");
}

main();
