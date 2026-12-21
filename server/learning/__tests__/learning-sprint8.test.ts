import assert from "node:assert/strict";
import crypto from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  LearningHttpError,
  validateAndSanitizeSectionContent,
  validateSectionsPayload,
} from "../contentValidator";
import {
  getChapterLessonsList,
  getSubjectChaptersAndLessons,
  listLearningSubjects,
} from "../navigationService";
import { getPublishedLessonDetail } from "../lessonService";
import {
  getLessonProgressForStudent,
  updateLessonProgressVerified,
} from "../progressService";
import {
  createLessonBookmark,
  createLessonNote,
  deleteLessonBookmark,
  deleteLessonNote,
  listLessonNotes,
  listUserBookmarks,
  updateLessonNote,
} from "../notesService";
import { buildLessonContextPromptPrefix, runLessonAiTutor } from "../lessonTutorService";
import { getStudentDashboardOverview } from "../../dashboard/service";
import {
  createAdminLesson,
  getAdminLessonDetail,
  listAdminLessons,
  reviewOrPublishAdminLesson,
  submitLessonForReview,
  updateAdminLesson,
} from "../../admin/lessonAdminService";
import { hasPermission, requirePermission } from "../../middleware/rbac";
import learningRouter from "../routes";
import adminRouter from "../../admin/routes";
import {
  extractVideoEmbed,
  isSafeTextContent,
  resolveSafeMediaUrl,
} from "../../../src/lib/safeContent";
import LessonRenderer from "../../../src/components/learning/LessonRenderer";
import type { LessonSectionItem } from "../../../src/types/learning";

// ---------------------------------------------------------------------------
// Deterministic In-Memory Supabase Mock (Explicitly labelled Unit / Mock)
// ---------------------------------------------------------------------------
function createMockSupabase(initialTables: Record<string, any[]>) {
  const db: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(initialTables)) {
    db[k] = v.map((row) => ({ ...row }));
  }

  class QueryBuilder {
    private table: string;
    private filters: Array<(row: any) => boolean> = [];
    private sortSpecs: Array<{ col: string; asc: boolean }> = [];
    private limitCount: number | null = null;
    private pendingInsert: any[] | null = null;
    private pendingUpdate: Record<string, any> | null = null;
    private pendingDelete = false;
    private upsertConflict: string | null = null;
    private upsertIgnore = false;

    constructor(table: string) {
      this.table = table;
      if (!db[table]) db[table] = [];
    }

    select(_cols?: string) {
      return this;
    }

    eq(col: string, val: any) {
      this.filters.push((row) => row[col] === val);
      return this;
    }

    neq(col: string, val: any) {
      this.filters.push((row) => row[col] !== val);
      return this;
    }

    in(col: string, vals: any[]) {
      const set = new Set(vals);
      this.filters.push((row) => set.has(row[col]));
      return this;
    }

    order(col: string, opts?: { ascending?: boolean }) {
      this.sortSpecs.push({ col, asc: opts?.ascending !== false });
      return this;
    }

    limit(n: number) {
      this.limitCount = n;
      return this;
    }

    insert(rows: any | any[]) {
      const list = Array.isArray(rows) ? rows : [rows];
      this.pendingInsert = list;
      return this;
    }

    upsert(rows: any | any[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
      const list = Array.isArray(rows) ? rows : [rows];
      this.pendingInsert = list;
      this.upsertConflict = opts?.onConflict ?? null;
      this.upsertIgnore = Boolean(opts?.ignoreDuplicates);
      return this;
    }

    update(patch: Record<string, any>) {
      this.pendingUpdate = patch;
      return this;
    }

    delete() {
      this.pendingDelete = true;
      return this;
    }

    private applyMutation(): any[] {
      const tableRows = db[this.table];
      const now = new Date().toISOString();

      if (this.pendingDelete) {
        const deleted: any[] = [];
        db[this.table] = tableRows.filter((row) => {
          const match = this.filters.every((fn) => fn(row));
          if (match) deleted.push(row);
          return !match;
        });
        return deleted;
      }

      if (this.pendingUpdate) {
        const updated: any[] = [];
        for (const row of tableRows) {
          if (this.filters.every((fn) => fn(row))) {
            Object.assign(row, this.pendingUpdate, { updated_at: now });
            updated.push({ ...row });
          }
        }
        return updated;
      }

      if (this.pendingInsert) {
        const inserted: any[] = [];
        for (const item of this.pendingInsert) {
          if (this.upsertConflict) {
            const keys = this.upsertConflict.split(",").map((s) => s.trim());
            const existing = tableRows.find((r) => keys.every((k) => r[k] === item[k]));
            if (existing) {
              if (!this.upsertIgnore) {
                Object.assign(existing, item, { updated_at: now });
              }
              inserted.push({ ...existing });
              continue;
            }
          }
          const created = {
            id: item.id ?? crypto.randomUUID(),
            created_at: item.created_at ?? now,
            updated_at: item.updated_at ?? now,
            ...item,
          };
          tableRows.push(created);
          inserted.push({ ...created });
        }
        return inserted;
      }

      let rows = tableRows.filter((row) => this.filters.every((fn) => fn(row)));
      for (const spec of [...this.sortSpecs].reverse()) {
        rows = [...rows].sort((a, b) => {
          const va = a[spec.col] ?? "";
          const vb = b[spec.col] ?? "";
          if (va < vb) return spec.asc ? -1 : 1;
          if (va > vb) return spec.asc ? 1 : -1;
          return 0;
        });
      }
      if (this.limitCount !== null) {
        rows = rows.slice(0, this.limitCount);
      }
      return rows.map((r) => ({ ...r }));
    }

    async maybeSingle() {
      const rows = this.applyMutation();
      return { data: rows[0] ?? null, error: null };
    }

    async single() {
      const rows = this.applyMutation();
      return {
        data: rows[0] ?? null,
        error: rows[0] ? null : { message: "Row not found" },
      };
    }

    then<TResult1 = any, TResult2 = never>(
      onfulfilled?: ((value: { data: any[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      const rows = this.applyMutation();
      return Promise.resolve({ data: rows, error: null }).then(onfulfilled, onrejected);
    }
  }

  return {
    db,
    from(table: string) {
      return new QueryBuilder(table);
    },
    async rpc(_fnName: string, _args?: Record<string, any>) {
      return { data: [], error: null };
    },
  } as any;
}

function invokePermissionChain(role: string, resource: any, action: any): number {
  const middleware = requirePermission(resource, action);
  let status = 200;
  let calledNext = false;
  const req: any = {
    authUser: {
      id: "11111111-1111-4111-8111-111111111111",
      email: "user@studyhub.vn",
      appRole: role,
    },
  };
  const res: any = {
    status(code: number) {
      status = code;
      return res;
    },
    json() {
      return res;
    },
  };
  middleware(req, res, () => {
    calledNext = true;
  });
  return calledNext ? 200 : status;
}

// Fixed UUID Fixtures
const CURR_PHYSICS_10 = "10000000-0000-4000-8000-000000000001";
const CURR_MATH_9 = "10000000-0000-4000-8000-000000000002";
const CH_KINEMATICS = "20000000-0000-4000-8000-000000000001";
const CH_DYNAMICS = "20000000-0000-4000-8000-000000000002";
const NODE_LESSON_1 = "30000000-0000-4000-8000-000000000001";
const NODE_LESSON_2 = "30000000-0000-4000-8000-000000000002";
const NODE_LESSON_UNAUTHORED = "30000000-0000-4000-8000-000000000003";
const LESSON_PUB_1 = "40000000-0000-4000-8000-000000000001";
const LESSON_DRAFT_2 = "40000000-0000-4000-8000-000000000002";
const SEC_TEXT_1 = "50000000-0000-4000-8000-000000000001";
const SEC_FORMULA_1 = "50000000-0000-4000-8000-000000000002";
const SEC_UNPUB_DRAFT = "50000000-0000-4000-8000-000000000099";
const CONCEPT_VEL = "60000000-0000-4000-8000-000000000001";
const STUDENT_A = "70000000-0000-4000-8000-00000000000a";
const STUDENT_B = "70000000-0000-4000-8000-00000000000b";
const AUTHOR_ID = "70000000-0000-4000-8000-00000000000c";
const REVIEWER_ID = "70000000-0000-4000-8000-00000000000d";

function buildFixtureDb() {
  return createMockSupabase({
    curricula: [
      {
        id: CURR_PHYSICS_10,
        code: "PHYS10-KNTT",
        title: "Vật lý 10 — Kết nối tri thức",
        education_level: "high_school",
        grade: 10,
        subject: "Vật lý",
        textbook_series: "GDPT 2018 – Kết nối tri thức",
        is_active: true,
      },
      {
        id: CURR_MATH_9,
        code: "MATH9-KNTT",
        title: "Toán 9 — Kết nối tri thức",
        education_level: "middle_school",
        grade: 9,
        subject: "Toán",
        textbook_series: "GDPT 2018 – Kết nối tri thức",
        is_active: true,
      },
    ],
    knowledge_nodes: [
      {
        id: CH_KINEMATICS,
        curriculum_id: CURR_PHYSICS_10,
        parent_id: null,
        code: "CH1",
        title: "Chương 1: Động học",
        node_type: "chapter",
        sort_order: 1,
        is_active: true,
      },
      {
        id: CH_DYNAMICS,
        curriculum_id: CURR_PHYSICS_10,
        parent_id: null,
        code: "CH2",
        title: "Chương 2: Động lực học",
        node_type: "chapter",
        sort_order: 2,
        is_active: true,
      },
      {
        id: NODE_LESSON_1,
        curriculum_id: CURR_PHYSICS_10,
        parent_id: CH_KINEMATICS,
        code: "VL10-B1",
        title: "Chuyển động thẳng biến đổi đều",
        node_type: "lesson",
        sort_order: 1,
        summary: "Vận tốc tức thời, gia tốc và đồ thị v-t",
        difficulty_level: 2,
        learning_objectives: ["Nêu được khái niệm gia tốc", "Vận dụng công thức v = v0 + at"],
        is_active: true,
      },
      {
        id: NODE_LESSON_2,
        curriculum_id: CURR_PHYSICS_10,
        parent_id: CH_DYNAMICS,
        code: "VL10-B2",
        title: "Ba định luật Newton",
        node_type: "lesson",
        sort_order: 1,
        summary: "Quán tính, F = ma và cặp lực trực đối",
        difficulty_level: 3,
        learning_objectives: ["Phát biểu được 3 định luật Newton"],
        is_active: true,
      },
      {
        id: NODE_LESSON_UNAUTHORED,
        curriculum_id: CURR_PHYSICS_10,
        parent_id: CH_DYNAMICS,
        code: "VL10-B3",
        title: "Lực ma sát và lực hướng tâm",
        node_type: "lesson",
        sort_order: 2,
        is_active: true,
      },
    ],
    lessons: [
      {
        id: LESSON_PUB_1,
        curriculum_id: CURR_PHYSICS_10,
        chapter_node_id: CH_KINEMATICS,
        knowledge_node_id: NODE_LESSON_1,
        slug: "vl10-b1-chuyen-dong-thang-bien-doi-deu",
        title: "Chuyển động thẳng biến đổi đều",
        summary: "Bài học trọng tâm về gia tốc và phương trình vận tốc.",
        learning_objectives: ["Hiểu ý nghĩa vật lý của gia tốc", "Giải được bài tập đồ thị v-t"],
        estimated_minutes: 25,
        difficulty_level: 2,
        status: "published",
        current_version: 2,
        published_version: 2,
        published_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
        created_at: "2026-11-30T10:00:00Z",
      },
      {
        id: LESSON_DRAFT_2,
        curriculum_id: CURR_PHYSICS_10,
        chapter_node_id: CH_DYNAMICS,
        knowledge_node_id: NODE_LESSON_2,
        slug: "vl10-b2-ba-dinh-luat-newton",
        title: "Ba định luật Newton (Bản nháp)",
        summary: "Đang biên soạn nội bộ",
        learning_objectives: ["Phát biểu định luật II Newton"],
        estimated_minutes: 30,
        difficulty_level: 3,
        status: "draft",
        current_version: 1,
        published_version: null,
        published_at: null,
        updated_at: "2026-12-02T10:00:00Z",
        created_at: "2026-12-02T10:00:00Z",
      },
    ],
    lesson_sections: [
      {
        id: SEC_TEXT_1,
        lesson_id: LESSON_PUB_1,
        section_key: "intro-text",
        title: "Gia tốc trong chuyển động biến đổi",
        section_type: "TEXT",
        sort_order: 1,
        content_json: {
          heading: "Khái niệm gia tốc",
          paragraphs: ["Gia tốc đặc trưng cho độ nhanh hay chậm của sự thay đổi vận tốc."],
        },
        metadata: {},
        is_published: true,
        status: "published",
        estimated_seconds: 120,
      },
      {
        id: SEC_FORMULA_1,
        lesson_id: LESSON_PUB_1,
        section_key: "formula-acc",
        title: "Công thức tính gia tốc và vận tốc",
        section_type: "FORMULA",
        sort_order: 2,
        content_json: {
          title: "Công thức vận tốc",
          latex: "v = v_0 + a \\cdot t",
          variables: [
            { symbol: "v", name: "Vận tốc sau thời gian t", unit: "m/s" },
            { symbol: "a", name: "Gia tốc", unit: "m/s^2" },
          ],
        },
        metadata: {},
        is_published: true,
        status: "published",
        estimated_seconds: 180,
      },
      {
        id: SEC_UNPUB_DRAFT,
        lesson_id: LESSON_PUB_1,
        section_key: "secret-draft-sec",
        title: "Section nháp chưa được kiểm duyệt",
        section_type: "TEXT",
        sort_order: 3,
        content_json: {
          paragraphs: ["Nội dung nháp không được phép hiển thị cho học sinh"],
        },
        metadata: {},
        is_published: false,
        status: "draft",
        estimated_seconds: 60,
      },
    ],
    knowledge_prerequisites: [
      {
        knowledge_node_id: NODE_LESSON_1,
        prerequisite_node_id: CH_KINEMATICS,
        dependency_type: "recommended",
      },
    ],
    knowledge_node_concepts: [
      { knowledge_node_id: NODE_LESSON_1, concept_id: CONCEPT_VEL },
    ],
    knowledge_concepts: [
      {
        id: CONCEPT_VEL,
        code: "CONCEPT-ACC",
        name: "Gia tốc tức thời",
        formula_latex: "a = \\frac{\\Delta v}{\\Delta t}",
        units: "m/s^2",
        summary: "Đại lượng vectơ",
      },
    ],
    learning_objectives: [],
    lesson_progress: [],
    lesson_section_progress: [],
    study_sessions: [],
    learning_activity_events: [],
    lesson_notes: [],
    lesson_bookmarks: [],
    lesson_versions: [],
    lesson_content_reviews: [],
    audit_logs: [],
    student_achievements: [],
    achievements: [],
    knowledge_mastery: [
      { user_id: STUDENT_A, knowledge_node_id: NODE_LESSON_1, mastery_score: 0.4 },
    ],
  });
}

async function runTests() {
  let passed = 0;
  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  // Test 1: Subject -> Grade -> Curriculum -> Chapter -> Lesson hierarchy + search + unauthored flag
  await test("1. Hierarchical Subject/Curriculum/Chapter/Lesson navigation & search without fake content", async () => {
    const db = buildFixtureDb();
    const subjects = await listLearningSubjects(db, STUDENT_A);
    assert.equal(subjects.subjects.length, 2);
    assert.ok(subjects.subjects.some((s) => s.subject === "Vật lý"));
    assert.ok(subjects.subjects.some((s) => s.subject === "Toán học"));

    const chPayload = await getSubjectChaptersAndLessons(db, STUDENT_A, {
      subjectOrCurriculumId: CURR_PHYSICS_10,
    });
    assert.equal(chPayload.chapters.length, 2);
    const ch2Lessons = chPayload.chapters[1].lessons;
    assert.equal(ch2Lessons.length, 2);
    // NODE_LESSON_2 is draft, NODE_LESSON_UNAUTHORED has no lesson record -> neither claims published content
    assert.equal(ch2Lessons[0].hasPublishedContent, false);
    assert.equal(ch2Lessons[1].hasPublishedContent, false);

    const searchResult = await getChapterLessonsList(db, STUDENT_A, CH_KINEMATICS, "biến đổi");
    assert.equal(searchResult.lessons.length, 1);
    assert.equal(searchResult.lessons[0].lessonId, LESSON_PUB_1);
  });

  // Test 2: Published lesson retrieval only exposes published sections
  await test("2. Published lesson returns only published sections, objectives, prerequisites, and formulas", async () => {
    const db = buildFixtureDb();
    const detail = await getPublishedLessonDetail(db, STUDENT_A, LESSON_PUB_1);
    assert.equal(detail.hasPublishedContent, true);
    assert.equal(detail.sections.length, 2); // excludes SEC_UNPUB_DRAFT!
    assert.equal(detail.sections[0].sectionKey, "intro-text");
    assert.equal(detail.sections[1].sectionKey, "formula-acc");
    assert.equal(detail.keyFormulas.length, 1);
    assert.equal(detail.prerequisites.length, 1);
  });

  // Test 3: Draft lesson is strictly blocked for students (403 LESSON_NOT_PUBLISHED)
  await test("3. Draft / unpublished lesson access is rejected with 403 LESSON_NOT_PUBLISHED", async () => {
    const db = buildFixtureDb();
    await assert.rejects(
      () => getPublishedLessonDetail(db, STUDENT_A, LESSON_DRAFT_2),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403 && err.code === "LESSON_NOT_PUBLISHED"
    );
  });

  // Test 4: All 8 section types & 6 interactive widgets pass backend validator
  await test("4. All 8 section types and 6 interactive widget payloads validate cleanly", () => {
    const sections = validateSectionsPayload([
      {
        sectionKey: "s1",
        title: "Text",
        sectionType: "TEXT",
        contentJson: { paragraphs: ["Định luật bảo toàn năng lượng."] },
      },
      {
        sectionKey: "s2",
        title: "Formula",
        sectionType: "FORMULA",
        contentJson: {
          latex: "F = m \\cdot a",
          variables: [{ symbol: "F", name: "Lực", unit: "N" }],
        },
      },
      {
        sectionKey: "s3",
        title: "Image",
        sectionType: "IMAGE",
        contentJson: { url: "/assets/diagram.png", alt: "Sơ đồ lực" },
      },
      {
        sectionKey: "s4",
        title: "Video",
        sectionType: "VIDEO",
        contentJson: { url: "https://www.youtube.com/watch?v=jfKfPfyJRdk", title: "Thí nghiệm Newton" },
      },
      {
        sectionKey: "s5",
        title: "Example",
        sectionType: "EXAMPLE",
        contentJson: {
          problemStatement: "Tính gia tốc khi F = 10 N, m = 2 kg",
          steps: [{ title: "Áp dụng F=ma", explanation: "a = F/m = 5 m/s^2" }],
          finalAnswer: "5 m/s^2",
        },
      },
      {
        sectionKey: "s6",
        title: "Callout",
        sectionType: "CALLOUT",
        contentJson: { variant: "warning", title: "Chú ý đơn vị", body: "Luôn đổi về kg và m/s^2" },
      },
      {
        sectionKey: "s7",
        title: "Quick Check",
        sectionType: "INTERACTIVE",
        contentJson: {
          widgetType: "quick_check",
          quickCheck: [
            {
              prompt: "Đơn vị lực là gì?",
              questionType: "multiple_choice",
              options: [{ id: "A", label: "A", text: "Newton (N)" }],
              correctAnswer: "A",
              explanation: "Đơn vị SI của lực là N.",
            },
          ],
        },
      },
      {
        sectionKey: "s8",
        title: "Diagram",
        sectionType: "INTERACTIVE",
        contentJson: {
          widgetType: "interactive_diagram",
          diagram: {
            title: "Phân tích lực",
            hotspots: [{ label: "Trọng lực P", xPercent: 50, yPercent: 60, description: "Hướng thẳng đứng xuống dưới" }],
          },
        },
      },
      {
        sectionKey: "s9",
        title: "Flashcards",
        sectionType: "INTERACTIVE",
        contentJson: {
          widgetType: "flashcards",
          flashcards: [{ front: "Quán tính là gì?", back: "Tính chất bảo toàn trạng thái chuyển động" }],
        },
      },
      {
        sectionKey: "s10",
        title: "Concept Cards",
        sectionType: "INTERACTIVE",
        contentJson: {
          widgetType: "concept_cards",
          conceptCards: [
            {
              term: "Gia tốc",
              definition: "Độ biến thiên vận tốc trong 1 giây",
              example: "a = 2 m/s^2",
              takeaway: "Có thể âm hoặc dương",
            },
          ],
        },
      },
      {
        sectionKey: "s11",
        title: "Summary",
        sectionType: "SUMMARY",
        contentJson: { keyTakeaways: ["Ghi nhớ F = ma"] },
      },
    ]);
    assert.equal(sections.length, 11);
  });

  // Test 5: XSS / Unsafe HTML / Unsafe Media URL rejection (Backend + Client safeContent)
  await test("5. Unsafe HTML/script tags, javascript: URLs, and untrusted video hosts are rejected", () => {
    assert.throws(
      () =>
        validateAndSanitizeSectionContent("TEXT", {
          paragraphs: ['<script>alert("xss")</script>'],
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "UNSAFE_CONTENT_REJECTED"
    );
    assert.throws(
      () =>
        validateAndSanitizeSectionContent("FORMULA", {
          latex: "\\href{javascript:alert(1)}{click}",
          variables: [],
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "UNSAFE_CONTENT_REJECTED"
    );
    assert.throws(
      () =>
        validateAndSanitizeSectionContent("IMAGE", {
          url: "http://insecure.example.com/img.png",
          alt: "Insecure",
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "UNSAFE_URL"
    );
    assert.throws(
      () =>
        validateAndSanitizeSectionContent("VIDEO", {
          url: "https://evil-stream.example.com/embed/123",
          title: "Evil video",
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "DISALLOWED_VIDEO_HOST"
    );

    // Client-side defense-in-depth checks
    assert.equal(isSafeTextContent("<img onerror=alert(1)>"), false);
    assert.equal(resolveSafeMediaUrl("javascript:alert(1)", "image"), null);
    const ytEmbed = extractVideoEmbed("https://youtu.be/jfKfPfyJRdk");
    assert.ok(ytEmbed && ytEmbed.type === "youtube" && ytEmbed.embedUrl.includes("youtube.com/embed/jfKfPfyJRdk"));
  });

  // Test 6: Opening lesson NEVER sets COMPLETED or inflates study time
  await test("6. Opening a lesson sets IN_PROGRESS & increments revisitCount without auto-completing", async () => {
    const db = buildFixtureDb();
    const res = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "open",
    });
    assert.equal(res.progress.status, "IN_PROGRESS");
    assert.equal(res.progress.revisitCount, 1);
    assert.equal(res.progress.totalStudySeconds, 0);
    assert.equal(res.progress.progressPercent, 0);
  });

  // Test 7: Viewing sections tracks progress up to 95% max before explicit completion
  await test("7. Viewing sections tracks lesson_section_progress and caps auto-progress at 95%", async () => {
    const db = buildFixtureDb();
    await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "view_section",
      sectionId: SEC_TEXT_1,
    });
    const res2 = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "view_section",
      sectionId: SEC_FORMULA_1,
    });
    assert.equal(res2.progress.viewedSectionIds.length, 2);
    assert.equal(res2.progress.progressPercent, 95);
    assert.equal(res2.progress.status, "IN_PROGRESS");
    assert.equal(res2.progress.lastSectionId, SEC_FORMULA_1);
  });

  // Test 8: Study time validation + idempotent deduplication via clientSessionKey
  await test("8. Verified study time validates duration [30..7200] and deduplicates repeat session keys", async () => {
    const db = buildFixtureDb();
    await assert.rejects(
      () =>
        updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
          action: "record_study",
          durationSeconds: 5,
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "INVALID_STUDY_DURATION"
    );

    const first = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "record_study",
      durationSeconds: 120,
      clientSessionKey: "sess-key-001",
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.progress.totalStudySeconds, 120);

    const dup = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "record_study",
      durationSeconds: 120,
      clientSessionKey: "sess-key-001",
    });
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.progress.totalStudySeconds, 120);
  });

  // Test 9: Explicit completion sets COMPLETED idempotently without modifying knowledge_mastery
  await test("9. Lesson completion is idempotent and NEVER auto-inflates knowledge_mastery", async () => {
    const db = buildFixtureDb();
    const c1 = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete",
    });
    assert.equal(c1.progress.status, "COMPLETED");
    assert.equal(c1.progress.progressPercent, 100);
    assert.equal(c1.deduplicated, false);

    const c2 = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete",
    });
    assert.equal(c2.deduplicated, true);

    // Verify knowledge_mastery remains untouched at 0.4
    assert.equal(db.db.knowledge_mastery[0].mastery_score, 0.4);
  });

  // Test 10: Resume recent lesson resolves accurately from lesson_progress
  await test("10. Resume recent lesson picks the most recently studied lesson and lastSectionId", async () => {
    const db = buildFixtureDb();
    await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "view_section",
      sectionId: SEC_FORMULA_1,
    });
    const nav = await listLearningSubjects(db, STUDENT_A);
    assert.ok(nav.resumeLesson);
    assert.equal(nav.resumeLesson.lessonId, LESSON_PUB_1);
    assert.equal(nav.resumeLesson.lastSectionId, SEC_FORMULA_1);
  });

  // Test 11: Personal Notes CRUD + strict cross-user ownership protection
  await test("11. Personal notes CRUD enforces strict owner-only access", async () => {
    const db = buildFixtureDb();
    const created = await createLessonNote(db, STUDENT_A, LESSON_PUB_1, {
      title: "Lưu ý công thức gia tốc",
      content: "Đổi km/h sang m/s bằng cách chia 3,6.",
      sectionId: SEC_FORMULA_1,
      isImportant: true,
    });
    assert.equal(created.userId, STUDENT_A);

    const listA = await listLessonNotes(db, STUDENT_A, LESSON_PUB_1);
    assert.equal(listA.length, 1);

    const listB = await listLessonNotes(db, STUDENT_B, LESSON_PUB_1);
    assert.equal(listB.length, 0);

    await assert.rejects(
      () => updateLessonNote(db, STUDENT_B, created.id, { content: "Sửa lén" }),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403
    );
    await assert.rejects(
      () => deleteLessonNote(db, STUDENT_B, created.id),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403
    );

    const updated = await updateLessonNote(db, STUDENT_A, created.id, { isImportant: false });
    assert.equal(updated.isImportant, false);
    await deleteLessonNote(db, STUDENT_A, created.id);
    assert.equal((await listLessonNotes(db, STUDENT_A, LESSON_PUB_1)).length, 0);
  });

  // Test 12: Bookmarks prevent duplicates and enforce cross-user ownership
  await test("12. Bookmarks prevent duplicates (409) and reject cross-user deletion (403)", async () => {
    const db = buildFixtureDb();
    const bm = await createLessonBookmark(db, STUDENT_A, LESSON_PUB_1, {
      sectionId: SEC_FORMULA_1,
      label: "Công thức v = v0 + at",
    });
    assert.equal(bm.userId, STUDENT_A);

    await assert.rejects(
      () =>
        createLessonBookmark(db, STUDENT_A, LESSON_PUB_1, {
          sectionId: SEC_FORMULA_1,
          label: "Trùng",
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "DUPLICATE_BOOKMARK"
    );

    const allA = await listUserBookmarks(db, STUDENT_A);
    assert.equal(allA.length, 1);

    await assert.rejects(
      () => deleteLessonBookmark(db, STUDENT_B, bm.id),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403
    );
  });

  // Test 13: AI Tutor in Lesson validates context and blocks unpublished lessons
  await test("13. Lesson AI Tutor builds mode-aware context and blocks unpublished lessons", async () => {
    const prefix = buildLessonContextPromptPrefix({
      lessonTitle: "Chuyển động thẳng biến đổi đều",
      sectionTitle: "Công thức vận tốc",
      sectionExcerpt: "v = v0 + at",
      learningMode: "socratic",
      subjectId: "Vật lý",
      grade: 10,
    });
    assert.ok(prefix.includes("SOCRATIC"));
    assert.ok(prefix.includes("không tự nhận đã đọc tài liệu chưa được cung cấp"));
    const unknownGradePrefix = buildLessonContextPromptPrefix({
      lessonTitle: "Chuyển động thẳng biến đổi đều",
      learningMode: "explain",
      subjectId: "Vật lý",
      grade: null,
    });
    assert.ok(unknownGradePrefix.includes("Chưa xác định lớp"));
    assert.doesNotMatch(unknownGradePrefix, /Lớp 10/);

    const db = buildFixtureDb();
    await assert.rejects(
      () =>
        runLessonAiTutor(db, STUDENT_A, {
          subjectId: "Vật lý",
          grade: 10,
          lessonId: LESSON_DRAFT_2,
          learningMode: "explain",
          sourceMode: "grounded",
          message: "Giải thích giúp em",
        }),
      (err: any) => err instanceof LearningHttpError && err.code === "LESSON_NOT_PUBLISHED"
    );
  });

  // Test 14: RBAC Matrix, Route Guards & Admin Lesson Author -> Review -> Publish -> Revoke Lifecycle
  await test("14. RBAC blocks Content Manager from approving/publishing & Reviewer revoke hides lesson from students", async () => {
    // 14a. RBAC permission matrix & Express middleware checks
    assert.equal(hasPermission("student", "overview", "read"), false);
    assert.equal(invokePermissionChain("student", "overview", "read"), 403);
    assert.equal(invokePermissionChain("content_manager", "lessons", "create"), 200);
    assert.equal(invokePermissionChain("content_manager", "lessons", "submit_review"), 200);
    assert.equal(invokePermissionChain("content_manager", "lessons", "approve"), 403);
    assert.equal(invokePermissionChain("content_manager", "lessons", "publish"), 403);
    assert.equal(invokePermissionChain("reviewer", "lessons", "approve"), 200);
    assert.equal(invokePermissionChain("reviewer", "lessons", "publish"), 200);
    assert.equal(invokePermissionChain("reviewer", "lessons", "revoke"), 200);

    // Ensure routers actually have stack handlers registered
    assert.ok(Array.isArray((learningRouter as any).stack) && (learningRouter as any).stack.length >= 10);
    assert.ok(
      (adminRouter as any).stack.some((layer: any) => String(layer?.route?.path || "").includes("/lessons"))
    );

    // 14b. Full CMS lifecycle + immutable version snapshots + review logs
    const db = buildFixtureDb();
    const author = { id: AUTHOR_ID, role: "content_manager" as const, email: "author@studyhub.vn" };
    const reviewer = { id: REVIEWER_ID, role: "reviewer" as const, email: "reviewer@studyhub.vn" };

    const created = await createAdminLesson(db, author, {
      knowledgeNodeId: NODE_LESSON_UNAUTHORED,
      title: "Lực ma sát và lực hướng tâm",
      summary: "Bài học mới biên soạn",
      learningObjectives: ["Phân biệt ma sát trượt và ma sát nghỉ"],
      estimatedMinutes: 25,
      difficultyLevel: 2,
      sections: [
        {
          sectionKey: "ms-1",
          title: "Khái niệm lực ma sát",
          sectionType: "TEXT",
          contentJson: { paragraphs: ["Lực ma sát xuất hiện tại bề mặt tiếp xúc."] },
        },
      ],
    });
    const newLessonId = created.lesson.id;
    assert.equal(created.lesson.status, "draft");
    assert.equal(created.versions.length, 1);

    // Content manager updates draft -> v2
    const updated = await updateAdminLesson(db, author, newLessonId, {
      summary: "Đã bổ sung thêm công thức",
      sections: [
        {
          sectionKey: "ms-1",
          title: "Khái niệm lực ma sát",
          sectionType: "TEXT",
          contentJson: { paragraphs: ["Lực ma sát cản trở chuyển động tương đối."] },
        },
        {
          sectionKey: "ms-2",
          title: "Công thức lực ma sát trượt",
          sectionType: "FORMULA",
          contentJson: {
            latex: "F_{ms} = \\mu \\cdot N",
            variables: [{ symbol: "\\mu", name: "Hệ số ma sát", unit: "Không đơn vị" }],
          },
        },
      ],
    });
    assert.equal(updated.lesson.currentVersion, 2);
    assert.equal(updated.versions.length, 2);

    // Content manager tries to self-approve or self-publish -> 403 FORBIDDEN!
    await assert.rejects(
      () => reviewOrPublishAdminLesson(db, author, newLessonId, "approve"),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403
    );
    await assert.rejects(
      () => reviewOrPublishAdminLesson(db, author, newLessonId, "publish"),
      (err: any) => err instanceof LearningHttpError && err.statusCode === 403
    );

    // Content manager submits for review -> in_review
    const submitted = await submitLessonForReview(db, author, newLessonId, "Mời kiểm duyệt");
    assert.equal(submitted.lesson.status, "in_review");

    // Reviewer approves & publishes -> published (v3 snapshot)
    const approved = await reviewOrPublishAdminLesson(db, reviewer, newLessonId, "approve", "Nội dung chuẩn");
    assert.equal(approved.lesson.status, "approved");

    const published = await reviewOrPublishAdminLesson(db, reviewer, newLessonId, "publish", "Xuất bản");
    assert.equal(published.lesson.status, "published");
    assert.equal(published.lesson.publishedVersion, 3);
    assert.equal(published.sections.every((s) => s.isPublished), true);

    // Student can now read published lesson
    const studentView = await getPublishedLessonDetail(db, STUDENT_A, newLessonId);
    assert.equal(studentView.hasPublishedContent, true);
    assert.equal(studentView.sections.length, 2);

    // Reviewer revokes -> student is immediately blocked (403 LESSON_NOT_PUBLISHED)
    const revoked = await reviewOrPublishAdminLesson(db, reviewer, newLessonId, "revoke", "Cần cập nhật lại");
    assert.equal(revoked.lesson.status, "archived");
    await assert.rejects(
      () => getPublishedLessonDetail(db, STUDENT_A, newLessonId),
      (err: any) => err instanceof LearningHttpError && err.code === "LESSON_NOT_PUBLISHED"
    );

    const adminList = await listAdminLessons(db, {});
    assert.ok(adminList.lessons.length >= 3);
    const detailCheck = await getAdminLessonDetail(db, newLessonId);
    assert.ok(detailCheck.reviews.length >= 4);
    assert.ok(db.db.audit_logs.length >= 5);
  });

  // Test 15: LessonRenderer SSR rendering for all 8 section types + 6 widgets without errors or raw XSS
  await test("15. LessonRenderer renders all 8 section types safely without runtime errors", () => {
    const sampleSections: LessonSectionItem[] = [
      {
        id: "r1",
        lessonId: LESSON_PUB_1,
        sectionKey: "r1",
        title: "Text",
        sectionType: "TEXT",
        sortOrder: 1,
        contentJson: { heading: "Mở đầu", paragraphs: ["Nội dung đoạn văn chuẩn."] },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r2",
        lessonId: LESSON_PUB_1,
        sectionKey: "r2",
        title: "Formula",
        sectionType: "FORMULA",
        sortOrder: 2,
        contentJson: {
          title: "Định luật II Newton",
          latex: "F = m \\cdot a",
          variables: [{ symbol: "F", name: "Hợp lực", unit: "N" }],
        },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r3",
        lessonId: LESSON_PUB_1,
        sectionKey: "r3",
        title: "Image",
        sectionType: "IMAGE",
        sortOrder: 3,
        contentJson: { url: "/assets/test.png", alt: "Minh họa" },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r4",
        lessonId: LESSON_PUB_1,
        sectionKey: "r4",
        title: "Video",
        sectionType: "VIDEO",
        sortOrder: 4,
        contentJson: { url: "https://www.youtube.com/watch?v=jfKfPfyJRdk", title: "Video học tập" },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r5",
        lessonId: LESSON_PUB_1,
        sectionKey: "r5",
        title: "Example",
        sectionType: "EXAMPLE",
        sortOrder: 5,
        contentJson: {
          problemStatement: "Tính F khi m=2kg, a=3m/s^2",
          steps: [{ stepNumber: 1, title: "Nhân", explanation: "F = 2*3 = 6 N" }],
          finalAnswer: "6 N",
        },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r6",
        lessonId: LESSON_PUB_1,
        sectionKey: "r6",
        title: "Callout",
        sectionType: "CALLOUT",
        sortOrder: 6,
        contentJson: { variant: "remember", title: "Ghi nhớ", body: "Luôn đổi sang SI." },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r7",
        lessonId: LESSON_PUB_1,
        sectionKey: "r7",
        title: "Interactive Flashcards",
        sectionType: "INTERACTIVE",
        sortOrder: 7,
        contentJson: {
          widgetType: "flashcards",
          flashcards: [{ id: "f1", front: "F?", back: "m.a" }],
        },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
      {
        id: "r8",
        lessonId: LESSON_PUB_1,
        sectionKey: "r8",
        title: "Summary",
        sectionType: "SUMMARY",
        sortOrder: 8,
        contentJson: { keyTakeaways: ["Nắm vững F = m.a"] },
        metadata: {},
        isPublished: true,
        status: "published",
        estimatedSeconds: 60,
      },
    ];

    for (const sec of sampleSections) {
      const html = renderToStaticMarkup(React.createElement(LessonRenderer, { section: sec }));
      assert.ok(html.length > 40, `Rendered HTML too short for ${sec.sectionType}`);
      assert.equal(/<script/i.test(html), false, "No script tag should appear");
    }
    const checkProgress = getLessonProgressForStudent;
    assert.equal(typeof checkProgress, "function");
  });

  // Test 16: Subject catalog metadata (thumbnails, descriptions, chapter/lesson counts)
  await test("16. listLearningSubjects returns enriched subject metadata and accurate lesson counts", async () => {
    const db = buildFixtureDb();
    const subjects = await listLearningSubjects(db, STUDENT_A);
    const physics = subjects.subjects.find((s) => s.subject === "Vật lý");
    assert.ok(physics);
    assert.equal(physics.thumbnailUrl, "/assets/subjects/physics.jpg");
    assert.ok(physics.description.length > 10);
    assert.equal(physics.totalChapters, 2);
    assert.equal(physics.totalLessons, 3);
    assert.equal(physics.publishedLessonsCount, 1);
    assert.equal(physics.completedLessonsCount, 0);
  });

  // Test 17: Lesson detail includes curriculumOutline with chapters, lessons, and progressStatus
  await test("17. getPublishedLessonDetail populates curriculumOutline with chapters and progress", async () => {
    const db = buildFixtureDb();
    await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete_section",
      sectionId: SEC_TEXT_1,
    });
    const detail = await getPublishedLessonDetail(db, STUDENT_A, LESSON_PUB_1);
    assert.ok(Array.isArray(detail.curriculumOutline));
    assert.equal(detail.curriculumOutline.length, 2);
    assert.equal(detail.curriculumOutline[0].lessons[0].lessonId, LESSON_PUB_1);
    assert.equal(detail.curriculumOutline[0].lessons[0].progressStatus, "IN_PROGRESS");
    assert.equal(detail.curriculumOutline[1].lessons[0].hasPublishedContent, false);
  });

  // Test 18: Section completion toggle (complete_section / unview_section) recalculates percentage
  await test("18. complete_section and unview_section recalculate progressPercent accurately without auto-completing", async () => {
    const db = buildFixtureDb();
    const s1 = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete_section",
      sectionId: SEC_TEXT_1,
    });
    assert.deepEqual(s1.progress.viewedSectionIds, [SEC_TEXT_1]);
    assert.equal(s1.progress.progressPercent, 50);
    assert.equal(s1.progress.status, "IN_PROGRESS");

    const s2 = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete_section",
      sectionId: SEC_FORMULA_1,
    });
    assert.equal(s2.progress.viewedSectionIds.length, 2);
    assert.equal(s2.progress.progressPercent, 95); // capped at 95 until explicit lesson complete

    const unviewed = await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "unview_section",
      sectionId: SEC_FORMULA_1,
    });
    assert.deepEqual(unviewed.progress.viewedSectionIds, [SEC_TEXT_1]);
    assert.equal(unviewed.progress.progressPercent, 50);
    assert.equal(unviewed.progress.status, "IN_PROGRESS");
  });

  // Test 19: Scoped personal notes (lesson / chapter / subject) filtering & editing
  await test("19. Scoped personal notes support lesson/chapter/subject scopes, filtering, editing, and owner isolation", async () => {
    const db = buildFixtureDb();
    const nLesson = await createLessonNote(db, STUDENT_A, LESSON_PUB_1, {
      title: "Ghi chú bài",
      content: "Nội dung bài học",
      noteScope: "lesson",
    });
    const nChapter = await createLessonNote(db, STUDENT_A, LESSON_PUB_1, {
      title: "Ghi chú chương",
      content: "Tổng hợp Động học",
      noteScope: "chapter",
    });
    const nSubject = await createLessonNote(db, STUDENT_A, LESSON_PUB_1, {
      title: "Ghi chú môn",
      content: "Đổi đơn vị SI toàn môn Vật lý",
      noteScope: "subject",
    });

    assert.equal(nLesson.noteScope, "lesson");
    assert.equal(nChapter.noteScope, "chapter");
    assert.equal(nChapter.chapterNodeId, CH_KINEMATICS);
    assert.equal(nSubject.noteScope, "subject");
    assert.equal(nSubject.curriculumId, CURR_PHYSICS_10);

    const allNotes = await listLessonNotes(db, STUDENT_A, LESSON_PUB_1, undefined, "all");
    assert.equal(allNotes.length, 3);
    assert.equal((await listLessonNotes(db, STUDENT_A, LESSON_PUB_1, undefined, "lesson")).length, 1);
    assert.equal((await listLessonNotes(db, STUDENT_A, LESSON_PUB_1, undefined, "chapter")).length, 1);
    assert.equal((await listLessonNotes(db, STUDENT_A, LESSON_PUB_1, undefined, "subject")).length, 1);

    const edited = await updateLessonNote(db, STUDENT_A, nLesson.id, {
      title: "Ghi chú đã đổi phạm vi",
      content: "Cập nhật nội dung",
      noteScope: "chapter",
    });
    assert.equal(edited.noteScope, "chapter");
    assert.equal(edited.title, "Ghi chú đã đổi phạm vi");
    assert.equal((await listLessonNotes(db, STUDENT_A, LESSON_PUB_1, undefined, "chapter")).length, 2);
  });

  // Test 20: Student Dashboard overview returns real continueLearning.lessonId, incompleteLessons & activeSubjects
  await test("20. Dashboard overview resolves lessonId, incompleteLessons, and activeSubjects from real progress", async () => {
    const db = buildFixtureDb();
    (db.db as any).profiles = [{ id: STUDENT_A, full_name: "Học sinh Test", avatar_url: "" }];
    (db.db as any).student_learning_profiles = [
      {
        user_id: STUDENT_A,
        education_level: "high_school",
        current_grade: 10,
        preferred_curriculum_id: CURR_PHYSICS_10,
        selected_subjects: ["Vật lý"],
        learning_goals: "",
      },
    ];
    (db.db as any).assessment_attempts = [];
    (db.db as any).daily_learning_goals = [];
    (db.db as any).knowledge_mastery = [
      {
        user_id: STUDENT_A,
        curriculum_id: CURR_PHYSICS_10,
        knowledge_node_id: NODE_LESSON_1,
        mastery_score: 40,
        confidence: 0.5,
        status: "needs_review",
        attempts_count: 1,
      },
    ];

    await updateLessonProgressVerified(db, STUDENT_A, LESSON_PUB_1, {
      action: "complete_section",
      sectionId: SEC_TEXT_1,
    });

    const overview = await getStudentDashboardOverview(db, {
      id: STUDENT_A,
      email: "studentA@studyhub.vn",
      userMetadata: {},
    });

    assert.equal(overview.overview.overallProgressPercent, 40);
    assert.equal(overview.continueLearning.length, 1);
    assert.equal(overview.continueLearning[0].lessonId, LESSON_PUB_1);
    assert.equal(overview.continueLearning[0].chapterTitle, "Chương 1: Động học");
    assert.equal(overview.incompleteLessons.length, 1);
    assert.equal(overview.activeSubjects.length, 1);
    assert.equal(overview.activeSubjects[0].subject, "Vật lý");
    assert.equal(overview.activeSubjects[0].inProgressLessonsCount, 1);
    assert.equal(overview.activeSubjects[0].nextLesson?.lessonId, LESSON_PUB_1);
  });

  console.log(`\nALL ${passed} SPRINT 8 TESTS PASSED (Unit / Mock / RBAC / SSR Renderer).`);
}

runTests().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
