import assert from "node:assert/strict";
import {
  buildActivityAnalytics,
  buildAssessmentAnalytics,
  buildStudyTimeAnalytics,
} from "../../analytics/service";
import {
  buildKnowledgeMapTree,
  mapSprint4MasteryToKnowledgeMapStatus,
} from "../../knowledge-map/service";
import { buildPrerequisiteRespectingLearningPath } from "../../learning-path/service";
import {
  computeConsecutiveStreakFromIsoDates,
  evaluateAchievementEligibility,
  type AchievementCatalogRow,
} from "../../achievements/service";
import {
  assertValidUuid,
  validateCompleteSessionInput,
  validateCreateGoalInput,
  validateUpdateGoalInput,
} from "../validators";
import {
  createDailyGoal,
  deleteDailyGoal,
  listDailyGoals,
  updateDailyGoal,
} from "../../goals/service";
import {
  completeStudySession,
  getStudentDashboardOverview,
} from "../../dashboard/service";
import { requirePermission } from "../../middleware/rbac";
import { requireSupabaseAuth } from "../../middleware/auth";
import studentRouter from "../routes";
import type { KnowledgeMapNodeItem } from "../../../src/types/student";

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

    insert(payload: any | any[]) {
      const rows = Array.isArray(payload) ? payload : [payload];
      this.pendingInsert = rows.map((r) => ({
        id:
          r.id ??
          `${this.table}-${Math.random().toString(16).slice(2, 10)}-${Date.now()}`,
        created_at: r.created_at ?? new Date().toISOString(),
        updated_at: r.updated_at ?? new Date().toISOString(),
        ...r,
      }));
      return this;
    }

    upsert(
      payload: any | any[],
      opts?: { onConflict?: string; ignoreDuplicates?: boolean }
    ) {
      this.insert(payload);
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

    private execute(): { data: any; error: null } {
      const rows = db[this.table];

      if (this.pendingInsert) {
        const inserted: any[] = [];
        const conflictCols = this.upsertConflict
          ? this.upsertConflict.split(",").map((s) => s.trim())
          : null;

        for (const item of this.pendingInsert) {
          if (conflictCols) {
            const matchIdx = rows.findIndex((existing) =>
              conflictCols.every((c) => existing[c] === item[c])
            );
            if (matchIdx >= 0) {
              if (!this.upsertIgnore) {
                rows[matchIdx] = {
                  ...rows[matchIdx],
                  ...item,
                  updated_at: new Date().toISOString(),
                };
              }
              inserted.push(rows[matchIdx]);
              continue;
            }
          }
          rows.push(item);
          inserted.push(item);
        }
        return { data: inserted, error: null };
      }

      if (this.pendingUpdate) {
        const updated: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (this.filters.every((fn) => fn(rows[i]))) {
            rows[i] = {
              ...rows[i],
              ...this.pendingUpdate,
              updated_at: new Date().toISOString(),
            };
            updated.push(rows[i]);
          }
        }
        return { data: updated, error: null };
      }

      if (this.pendingDelete) {
        const kept: any[] = [];
        const deleted: any[] = [];
        for (const row of rows) {
          if (this.filters.every((fn) => fn(row))) deleted.push(row);
          else kept.push(row);
        }
        db[this.table] = kept;
        return { data: deleted, error: null };
      }

      let result = rows.filter((r) => this.filters.every((fn) => fn(r)));
      for (const spec of [...this.sortSpecs].reverse()) {
        result = [...result].sort((a, b) => {
          const av = a[spec.col] ?? "";
          const bv = b[spec.col] ?? "";
          if (av < bv) return spec.asc ? -1 : 1;
          if (av > bv) return spec.asc ? 1 : -1;
          return 0;
        });
      }
      if (this.limitCount !== null) {
        result = result.slice(0, this.limitCount);
      }
      return { data: result, error: null };
    }

    async maybeSingle() {
      const res = this.execute();
      return {
        data: Array.isArray(res.data) ? res.data[0] ?? null : res.data,
        error: null,
      };
    }

    async single() {
      const res = this.execute();
      const first = Array.isArray(res.data) ? res.data[0] ?? null : res.data;
      return { data: first, error: first ? null : { message: "Not found" } };
    }

    then(resolve: (val: any) => void, reject?: (err: any) => void) {
      try {
        resolve(this.execute());
      } catch (err) {
        if (reject) reject(err);
      }
    }
  }

  return {
    db,
    from(table: string) {
      return new QueryBuilder(table);
    },
    async rpc(_fn: string, _args?: any) {
      return { data: null, error: { message: "RPC mocked in unit env" } };
    },
  } as any;
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
}

// -----------------------------------------------------------------------------
// TEST 1 & 2: Dashboard Overview (Unassessed vs Assessed Student; Zero Fake Data)
// -----------------------------------------------------------------------------
async function testDashboardOverviewNoFakeDataAndRealSync() {
  const userId = "11111111-1111-4111-8111-111111111111";
  const currId = "22222222-2222-4222-8222-222222222222";
  const node1 = "33333333-3333-4333-8333-333333333333";

  const mockUnassessed = createMockSupabase({
    profiles: [{ id: userId, full_name: "Nguyễn Minh Anh", avatar_url: "" }],
    student_learning_profiles: [
      { user_id: userId, education_level: "high_school", current_grade: 10, preferred_curriculum_id: currId, selected_subjects: ["Vật lý"], learning_goals: "" },
    ],
    curricula: [
      { id: currId, code: "PHYS10-KNTT", title: "Vật lý 10 - Kết nối tri thức", subject: "Vật lý", grade: 10, textbook_series: "GDPT 2018 – Kết nối tri thức", is_active: true },
    ],
    study_sessions: [],
    assessment_attempts: [],
    knowledge_mastery: [],
    lesson_progress: [],
    daily_learning_goals: [],
    learning_activity_events: [],
    knowledge_nodes: [{ id: node1, curriculum_id: currId, code: "C1-B1", title: "Chuyển động thẳng", node_type: "lesson" }],
  });

  const emptyOverview = await getStudentDashboardOverview(mockUnassessed, {
    id: userId,
    email: "minhanh@example.com",
    userMetadata: {},
  });

  assert.equal(emptyOverview.overview.totalStudyMinutes, 0);
  assert.equal(emptyOverview.overview.totalStudyHours, 0);
  assert.equal(emptyOverview.overview.completedAssessmentsCount, 0);
  assert.equal(
    emptyOverview.overview.overallProgressPercent,
    null,
    "Unassessed student must have null overallProgressPercent (never fake percentage)"
  );
  assert.equal(emptyOverview.weaknessAlerts.hasAssessmentData, false);
  assert.equal(emptyOverview.weaknessAlerts.weakTopics.length, 0);

  // Now test with real assessed mastery, completed session, and lesson progress
  const mockAssessed = createMockSupabase({
    profiles: [{ id: userId, full_name: "Nguyễn Minh Anh", avatar_url: "" }],
    student_learning_profiles: [
      { user_id: userId, education_level: "high_school", current_grade: 10, preferred_curriculum_id: currId, selected_subjects: ["Vật lý"], learning_goals: "" },
    ],
    curricula: [
      { id: currId, code: "PHYS10-KNTT", title: "Vật lý 10 - Kết nối tri thức", subject: "Vật lý", grade: 10, textbook_series: "GDPT 2018 – Kết nối tri thức", is_active: true },
    ],
    study_sessions: [
      { id: "s1", user_id: userId, subject: "Vật lý", status: "completed", duration_seconds: 1800 },
      { id: "s2", user_id: userId, subject: "Vật lý", status: "in_progress", duration_seconds: 600 }, // MUST be ignored
    ],
    assessment_attempts: [{ id: "att1", user_id: userId, status: "graded" }],
    knowledge_mastery: [
      {
        user_id: userId,
        curriculum_id: currId,
        knowledge_node_id: node1,
        mastery_score: 42,
        confidence: 0.75,
        status: "needs_review",
        attempts_count: 3,
        last_assessed_at: "2026-12-07T10:00:00Z",
      },
    ],
    lesson_progress: [
      {
        user_id: userId,
        curriculum_id: currId,
        knowledge_node_id: node1,
        status: "in_progress",
        progress_percent: 55,
        total_study_seconds: 1800,
        last_studied_at: "2026-12-08T02:00:00Z",
      },
    ],
    daily_learning_goals: [],
    learning_activity_events: [],
    knowledge_nodes: [{ id: node1, curriculum_id: currId, code: "C1-B1", title: "Chuyển động thẳng", node_type: "lesson" }],
  });

  const realOverview = await getStudentDashboardOverview(mockAssessed, {
    id: userId,
    email: "minhanh@example.com",
    userMetadata: {},
  });
  assert.equal(realOverview.overview.totalStudyMinutes, 30);
  assert.equal(realOverview.overview.completedSessionsCount, 1);
  assert.equal(realOverview.overview.overallProgressPercent, 42);
  assert.equal(realOverview.weaknessAlerts.hasAssessmentData, true);
  assert.equal(realOverview.weaknessAlerts.weakTopics.length, 1);
  assert.equal(realOverview.weaknessAlerts.weakTopics[0].knowledgeNodeId, node1);
  assert.equal(realOverview.continueLearning.length, 1);
}

// -----------------------------------------------------------------------------
// TEST 3, 4, 5: Analytics Valid Sessions, Null vs 0, Trends, Deduplication & Streak
// -----------------------------------------------------------------------------
async function testAnalyticsIntegrityAndTrends() {
  const now = new Date("2026-12-08T12:00:00.000Z");

  // Validate session bounds
  assert.throws(() => validateCompleteSessionInput({ durationSeconds: 10 }));
  assert.throws(() => validateCompleteSessionInput({ durationSeconds: 99999 }));
  const validSession = validateCompleteSessionInput({
    durationSeconds: 1500,
    sessionType: "pomodoro",
    clientSessionKey: "pomo-123",
  });
  assert.equal(validSession.durationSeconds, 1500);

  // Study time ignores in_progress and zero-duration rows
  const studyTime = buildStudyTimeAnalytics({
    now,
    sessions: [
      {
        id: "1",
        subject: "Vật lý",
        session_type: "pomodoro",
        status: "completed",
        started_at: "2026-12-08T08:00:00.000Z",
        ended_at: "2026-12-08T08:25:00.000Z",
        duration_seconds: 1500,
      },
      {
        id: "2",
        subject: "Vật lý",
        session_type: "lesson",
        status: "in_progress",
        started_at: "2026-12-08T09:00:00.000Z",
        ended_at: null,
        duration_seconds: 3600,
      },
      {
        id: "3",
        subject: "Vật lý",
        session_type: "lesson",
        status: "completed",
        started_at: "2026-12-08T09:10:00.000Z",
        ended_at: "2026-12-08T09:10:00.000Z",
        duration_seconds: 0,
      },
      {
        id: "4",
        subject: "Vật lý",
        session_type: "review",
        status: "completed",
        started_at: "2026-11-28T08:00:00.000Z",
        ended_at: "2026-11-28T08:15:00.000Z",
        duration_seconds: 900,
      },
    ],
  });

  assert.equal(studyTime.validSessionsCount, 2);
  assert.equal(studyTime.totalMinutes, 40);
  assert.equal(studyTime.periodComparison.current7dMinutes, 25);
  assert.equal(studyTime.periodComparison.previous7dMinutes, 15);
  assert.equal(studyTime.periodComparison.deltaMinutes, 10);

  // Assessment analytics: 0 assessments -> averageScorePercent === null (NOT 0!)
  const emptyAssessments = buildAssessmentAnalytics({
    attempts: [],
    assessmentMetaMap: new Map(),
    masteryRows: [],
    nodeMetaMap: new Map(),
  });
  assert.equal(emptyAssessments.hasData, false);
  assert.equal(emptyAssessments.averageScorePercent, null);
  assert.equal(emptyAssessments.trendDirection, "insufficient_data");

  // Assessment trend calculation with 2 attempts (60% -> 85% = +25% improving)
  const metaMap = new Map([
    ["a1", { title: "Kiểm tra 1", assessmentType: "diagnostic", subject: "Vật lý" }],
  ]);
  const improvingAssessments = buildAssessmentAnalytics({
    attempts: [
      {
        id: "att1",
        assessment_id: "a1",
        status: "graded",
        score: 6,
        max_score: 10,
        duration_seconds: 600,
        started_at: "2026-12-01T10:00:00Z",
        submitted_at: "2026-12-01T10:10:00Z",
      },
      {
        id: "att2",
        assessment_id: "a1",
        status: "graded",
        score: 8.5,
        max_score: 10,
        duration_seconds: 540,
        started_at: "2026-12-07T10:00:00Z",
        submitted_at: "2026-12-07T10:09:00Z",
      },
    ],
    assessmentMetaMap: metaMap,
    masteryRows: [],
    nodeMetaMap: new Map(),
  });
  assert.equal(improvingAssessments.averageScorePercent, 72.5);
  assert.equal(improvingAssessments.trendDirection, "improving");
  assert.equal(improvingAssessments.trendDeltaPercent, 25);

  // Activity deduplication + streak calculation
  const activity = buildActivityAnalytics({
    now,
    completedLessonsCount: 2,
    completedAssessmentsCount: 1,
    practiceRows: [
      { is_correct: true, subject: "Vật lý" },
      { is_correct: false, subject: "Vật lý" },
    ],
    sessions: [],
    events: [
      {
        id: "e1",
        event_type: "study_session_completed",
        subject: "Vật lý",
        duration_seconds: 1500,
        occurred_at: "2026-12-08T08:00:00.000Z",
        dedup_key: "session:1",
      },
      {
        id: "e2",
        event_type: "study_session_completed",
        subject: "Vật lý",
        duration_seconds: 1500,
        occurred_at: "2026-12-08T08:00:00.000Z",
        dedup_key: "session:1", // Duplicate key! Must be counted once
      },
      {
        id: "e3",
        event_type: "goal_completed",
        subject: "Vật lý",
        duration_seconds: 1800,
        occurred_at: "2026-12-07T08:00:00.000Z",
        dedup_key: "goal:1",
      },
    ],
  });

  assert.equal(activity.currentStreakDays, 2);
  assert.equal(activity.activeDaysCount, 2);
  assert.equal(activity.heatmap.length, 84);
  const todayCell = activity.heatmap.find((c) => c.date === "2026-12-08");
  assert.equal(todayCell?.eventsCount, 1, "Duplicate dedup_key must not double count heatmap cell");
  assert.equal(activity.practiceQuestionsCount, 2);
  assert.equal(activity.practiceCorrectCount, 1);

  const streakCheck = computeConsecutiveStreakFromIsoDates(
    ["2026-12-06T10:00:00Z", "2026-12-07T10:00:00Z", "2026-12-08T10:00:00Z"],
    now
  );
  assert.equal(streakCheck.currentStreak, 3);
}

// -----------------------------------------------------------------------------
// TEST 6: Knowledge Map 5-Status Mapping Reusing Sprint 4 Mastery
// -----------------------------------------------------------------------------
function testKnowledgeMapMasteryMapping() {
  assert.equal(mapSprint4MasteryToKnowledgeMapStatus(null), "NOT_ASSESSED");
  assert.equal(
    mapSprint4MasteryToKnowledgeMapStatus({
      knowledge_node_id: "n1",
      curriculum_id: "c1",
      mastery_score: 0,
      confidence: 0,
      status: "not_assessed",
      attempts_count: 0,
      last_assessed_at: null,
    }),
    "NOT_ASSESSED"
  );
  assert.equal(
    mapSprint4MasteryToKnowledgeMapStatus({
      knowledge_node_id: "n1",
      curriculum_id: "c1",
      mastery_score: 100,
      confidence: 0.25,
      status: "mastered",
      attempts_count: 1,
      last_assessed_at: "2026-12-08T00:00:00Z",
    }),
    "INSUFFICIENT_DATA"
  );
  assert.equal(
    mapSprint4MasteryToKnowledgeMapStatus({
      knowledge_node_id: "n1",
      curriculum_id: "c1",
      mastery_score: 40,
      confidence: 0.75,
      status: "needs_review",
      attempts_count: 3,
      last_assessed_at: "2026-12-08T00:00:00Z",
    }),
    "NEEDS_REVIEW"
  );
  assert.equal(
    mapSprint4MasteryToKnowledgeMapStatus({
      knowledge_node_id: "n1",
      curriculum_id: "c1",
      mastery_score: 65,
      confidence: 0.75,
      status: "developing",
      attempts_count: 3,
      last_assessed_at: "2026-12-08T00:00:00Z",
    }),
    "DEVELOPING"
  );
  assert.equal(
    mapSprint4MasteryToKnowledgeMapStatus({
      knowledge_node_id: "n1",
      curriculum_id: "c1",
      mastery_score: 90,
      confidence: 1,
      status: "mastered",
      attempts_count: 4,
      last_assessed_at: "2026-12-08T00:00:00Z",
    }),
    "PROFICIENT"
  );

  const tree = buildKnowledgeMapTree([
    {
      id: "ch1",
      curriculumId: "c1",
      parentId: null,
      code: "CH1",
      title: "Chương 1",
      nodeType: "chapter",
      depth: 0,
      sortOrder: 1,
      description: null,
      learningObjectives: [],
      prerequisiteIds: [],
      masteryScore: null,
      confidence: null,
      attemptsCount: 0,
      rawMasteryStatus: "not_assessed",
      mapStatus: "NOT_ASSESSED",
      lessonStatus: "not_started",
      lessonProgressPercent: 0,
      lastAssessedAt: null,
      children: [],
    },
    {
      id: "l1",
      curriculumId: "c1",
      parentId: "ch1",
      code: "B1",
      title: "Bài 1",
      nodeType: "lesson",
      depth: 1,
      sortOrder: 1,
      description: null,
      learningObjectives: [],
      prerequisiteIds: [],
      masteryScore: 85,
      confidence: 0.75,
      attemptsCount: 3,
      rawMasteryStatus: "mastered",
      mapStatus: "PROFICIENT",
      lessonStatus: "completed",
      lessonProgressPercent: 100,
      lastAssessedAt: null,
      children: [],
    },
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children.length, 1);
}

// -----------------------------------------------------------------------------
// TEST 7 & 8: Personalized Learning Path Prerequisite Ordering & Regeneration
// -----------------------------------------------------------------------------
function testPersonalizedLearningPathPrerequisites() {
  const nodeA: KnowledgeMapNodeItem = {
    id: "node-a",
    curriculumId: "c1",
    parentId: null,
    code: "VL10-A",
    title: "Độ dịch chuyển và Quãng đường",
    nodeType: "lesson",
    depth: 1,
    sortOrder: 1,
    description: null,
    learningObjectives: [],
    prerequisiteIds: [],
    masteryScore: 40,
    confidence: 0.75,
    attemptsCount: 3,
    rawMasteryStatus: "needs_review",
    mapStatus: "NEEDS_REVIEW",
    lessonStatus: "not_started",
    lessonProgressPercent: 0,
    lastAssessedAt: null,
    children: [],
  };

  const nodeB: KnowledgeMapNodeItem = {
    id: "node-b",
    curriculumId: "c1",
    parentId: null,
    code: "VL10-B",
    title: "Chuyển động thẳng biến đổi đều",
    nodeType: "lesson",
    depth: 1,
    sortOrder: 2,
    description: null,
    learningObjectives: [],
    prerequisiteIds: ["node-a"],
    masteryScore: 30,
    confidence: 0.75,
    attemptsCount: 3,
    rawMasteryStatus: "needs_review",
    mapStatus: "NEEDS_REVIEW",
    lessonStatus: "not_started",
    lessonProgressPercent: 0,
    lastAssessedAt: null,
    children: [],
  };

  // Even if recommendation targets B urgently, A MUST come before B!
  const steps = buildPrerequisiteRespectingLearningPath({
    nodes: [nodeA, nodeB],
    recommendations: [
      { id: "rec1", topic_id: "node-b", priority: "high", reason: "Weak on node B" },
    ],
  });

  assert.equal(steps.length, 2);
  assert.equal(steps[0].knowledgeNodeId, "node-a");
  assert.equal(steps[0].taskType, "PREREQUISITE");
  assert.equal(steps[1].knowledgeNodeId, "node-b");

  // Once A becomes PROFICIENT, regenerating path skips A and prioritizes B directly
  const regenerated = buildPrerequisiteRespectingLearningPath({
    nodes: [{ ...nodeA, mapStatus: "PROFICIENT", rawMasteryStatus: "mastered", masteryScore: 92 }, nodeB],
    recommendations: [
      { id: "rec1", topic_id: "node-b", priority: "high", reason: "Weak on node B" },
    ],
  });
  assert.equal(regenerated.length, 1);
  assert.equal(regenerated[0].knowledgeNodeId, "node-b");
  assert.equal(regenerated[0].taskType, "REVIEW");
}

// -----------------------------------------------------------------------------
// TEST 9: Daily Goals CRUD + Strict Ownership + No Auto-Complete
// -----------------------------------------------------------------------------
async function testDailyGoalsCrudAndOwnership() {
  const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const mockDb = createMockSupabase({ daily_learning_goals: [], learning_activity_events: [], study_sessions: [], assessment_attempts: [], knowledge_mastery: [], learning_path_items: [], ai_practice_sessions: [], curricula: [] });

  const input = validateCreateGoalInput({
    title: "Giải 5 bài tập định luật II Newton",
    subject: "Vật lý",
    targetMinutes: 45,
    targetExercises: 5,
  });

  const created = await createDailyGoal(mockDb, userA, input);
  assert.equal(created.status, "PENDING");
  assert.equal(created.userId, userA);

  // User B cannot update or delete User A's goal -> 403 FORBIDDEN
  await assert.rejects(
    () =>
      updateDailyGoal(
        mockDb,
        userB,
        created.id,
        validateUpdateGoalInput({ status: "COMPLETED" })
      ),
    (err: any) => err.statusCode === 403
  );

  await assert.rejects(
    () => deleteDailyGoal(mockDb, userB, created.id),
    (err: any) => err.statusCode === 403
  );

  // User A explicitly marks completed
  const completed = await updateDailyGoal(
    mockDb,
    userA,
    created.id,
    validateUpdateGoalInput({ status: "COMPLETED" })
  );
  assert.equal(completed.status, "COMPLETED");
  assert.ok(completed.completedAt);

  const list = await listDailyGoals(mockDb, userA, created.goalDate);
  assert.equal(list.weeklyStats.totalGoals, 1);
  assert.equal(list.weeklyStats.completedGoals, 1);
  assert.equal(list.weeklyStats.completionRatePercent, 100);
}

// -----------------------------------------------------------------------------
// TEST 10: Achievements Server-Verified & Idempotent (No Fake Unlock Endpoint)
// -----------------------------------------------------------------------------
function testAchievementsServerVerifiedAndNoClientUnlockRoute() {
  const catalog: AchievementCatalogRow[] = [
    {
      id: "ach-1",
      code: "MILESTONE_FIRST_SESSION",
      category: "milestone",
      title: "Phiên học đầu tiên",
      description: "Hoàn thành phiên học đầu tiên",
      badge_icon: "clock",
      condition_type: "completed_sessions_count",
      condition_threshold: 1,
      subject: null,
      sort_order: 1,
    },
    {
      id: "ach-2",
      code: "STREAK_7_DAYS",
      category: "streak",
      title: "Tuần lễ tập trung",
      description: "Chuỗi 7 ngày",
      badge_icon: "flame",
      condition_type: "active_streak_days",
      condition_threshold: 7,
      subject: null,
      sort_order: 2,
    },
  ];

  const unlocked = evaluateAchievementEligibility(
    {
      active_streak_days: 2,
      mastered_nodes_count: 0,
      path_review_completed: 0,
      completed_sessions_count: 1,
      total_study_minutes: 25,
      completed_assessments_count: 0,
      completed_goals_count: 0,
      subject_mastered_nodes: 0,
      subject_correct_practices: 0,
    },
    catalog,
    new Set()
  );

  assert.equal(unlocked.length, 1);
  assert.equal(unlocked[0].achievement.code, "MILESTONE_FIRST_SESSION");

  // Re-evaluating with ach-1 already unlocked MUST be idempotent (0 new unlocks)
  const reEvaluated = evaluateAchievementEligibility(
    {
      active_streak_days: 2,
      mastered_nodes_count: 0,
      path_review_completed: 0,
      completed_sessions_count: 1,
      total_study_minutes: 25,
      completed_assessments_count: 0,
      completed_goals_count: 0,
      subject_mastered_nodes: 0,
      subject_correct_practices: 0,
    },
    catalog,
    new Set(["ach-1"])
  );
  assert.equal(reEvaluated.length, 0);

  // Verify studentRouter does NOT expose any POST unlock endpoint
  const stackPaths = (studentRouter as any).stack
    .filter((layer: any) => layer.route)
    .map((layer: any) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }));
  const hasFakeUnlock = stackPaths.some(
    (r: any) => r.path.includes("unlock") && r.methods.includes("post")
  );
  assert.equal(hasFakeUnlock, false, "Client achievement unlock endpoint is forbidden");
}

// -----------------------------------------------------------------------------
// TEST 11: RBAC, Auth Fail-Closed & Input Validation
// -----------------------------------------------------------------------------
async function testAuthAndRbacEnforcement() {
  // Invalid UUID rejected cleanly
  assert.throws(() => assertValidUuid("not-a-uuid", "id"));

  // Unauthenticated request to requireSupabaseAuth returns 401
  const res401 = createMockRes();
  let nextCalled = false;
  await requireSupabaseAuth({ headers: {} } as any, res401 as any, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res401.statusCode, 401);

  // Student blocked from Admin routes (403)
  const adminGuard = requirePermission("overview", "read");
  const res403 = createMockRes();
  adminGuard(
    { authUser: { id: "u1", appRole: "student" } } as any,
    res403 as any,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(res403.statusCode, 403);
}

// -----------------------------------------------------------------------------
// TEST 12: End-to-End Idempotent Session Completion + Lesson Progress Sync
// -----------------------------------------------------------------------------
async function testIdempotentStudySessionCompletion() {
  const userId = "11111111-1111-4111-8111-111111111111";
  const nodeId = "44444444-4444-4444-8444-444444444444";
  const mockDb = createMockSupabase({
    study_sessions: [],
    lesson_progress: [],
    learning_activity_events: [],
    assessment_attempts: [],
    knowledge_mastery: [],
    daily_learning_goals: [],
    learning_path_items: [],
    ai_practice_sessions: [],
    curricula: [],
  });

  const first = await completeStudySession(mockDb, userId, {
    sessionId: null,
    clientSessionKey: "pomo-abc-001",
    curriculumId: null,
    knowledgeNodeId: nodeId,
    subject: "Vật lý",
    sessionType: "pomodoro",
    durationSeconds: 1500,
    notes: "Ôn tập Động học",
  });

  assert.equal(first.deduplicated, false);
  assert.equal(mockDb.db.study_sessions.length, 1);
  assert.equal(mockDb.db.lesson_progress.length, 1);
  assert.equal(mockDb.db.learning_activity_events.length, 1);

  // Re-sending the exact same clientSessionKey MUST deduplicate and never double-count
  const duplicate = await completeStudySession(mockDb, userId, {
    sessionId: null,
    clientSessionKey: "pomo-abc-001",
    curriculumId: null,
    knowledgeNodeId: nodeId,
    subject: "Vật lý",
    sessionType: "pomodoro",
    durationSeconds: 1500,
    notes: "Ôn tập Động học",
  });

  assert.equal(duplicate.deduplicated, true);
  assert.equal(mockDb.db.study_sessions.length, 1);
  assert.equal(mockDb.db.learning_activity_events.length, 1);
}

async function runAll() {
  await testDashboardOverviewNoFakeDataAndRealSync();
  await testAnalyticsIntegrityAndTrends();
  testKnowledgeMapMasteryMapping();
  testPersonalizedLearningPathPrerequisites();
  await testDailyGoalsCrudAndOwnership();
  testAchievementsServerVerifiedAndNoClientUnlockRoute();
  await testAuthAndRbacEnforcement();
  await testIdempotentStudySessionCompletion();
  console.log("✅ Sprint 7 Student Dashboard & Learning Analytics test suite passed (all 12 scenarios verified with unit & mock integration checks).");
}

runAll().catch((err) => {
  console.error("❌ Sprint 7 tests failed:", err);
  process.exit(1);
});
