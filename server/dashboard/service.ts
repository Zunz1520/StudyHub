import type { SupabaseClient } from "@supabase/supabase-js";
import type { EducationLevel, KnowledgeNodeType, MasteryStatus } from "../../src/types/diagnosis";
import type {
  ActiveSubjectProgressItem,
  ContinueLearningItem,
  StudentDashboardOverviewPayload,
  StudentRecentActivityItem,
  WeaknessAlertItem,
} from "../../src/types/student";
import {
  StudentHttpError,
  type ValidatedCompleteSessionInput,
  type ValidatedStartSessionInput,
} from "../student/validators";
import { listDailyGoals } from "../goals/service";
import { mapSprint4MasteryToKnowledgeMapStatus } from "../knowledge-map/service";
import { evaluateAndSyncAchievements } from "../achievements/service";
import { ensureUserProfileExists } from "../middleware/auth";
import { resolveSubjectDefaults } from "../learning/navigationService";

function buildVietnameseGreeting(now: Date): {
  timeOfDay: "morning" | "afternoon" | "evening";
  message: string;
  todayIsoDate: string;
  todayLabelVi: string;
} {
  // Use Vietnam timezone (Asia/Ho_Chi_Minh = UTC+7) for time-of-day greeting
  const vnDate = new Date(now.getTime() + 7 * 3600_000);
  const hour = vnDate.getUTCHours();
  let timeOfDay: "morning" | "afternoon" | "evening" = "morning";
  let greetingPrefix = "Chào buổi sáng";
  if (hour >= 12 && hour < 18) {
    timeOfDay = "afternoon";
    greetingPrefix = "Chào buổi chiều";
  } else if (hour >= 18 || hour < 5) {
    timeOfDay = "evening";
    greetingPrefix = "Chào buổi tối";
  }

  const todayIsoDate = vnDate.toISOString().slice(0, 10);
  const todayLabelVi = now.toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });

  return {
    timeOfDay,
    message: `${greetingPrefix}`,
    todayIsoDate,
    todayLabelVi,
  };
}

export async function getStudentDashboardOverview(
  supabase: SupabaseClient,
  authUser: {
    id: string;
    email: string | null;
    userMetadata: Record<string, unknown>;
  },
  options: { subjectFilter?: string | null; curriculumId?: string | null } = {}
): Promise<StudentDashboardOverviewPayload> {
  await ensureUserProfileExists(supabase, authUser);

  const greeting = buildVietnameseGreeting(new Date());

  const [
    profileRes,
    learningProfileRes,
    curriculaRes,
    sessionsRes,
    attemptsRes,
    masteryRes,
    lessonProgressRes,
    publishedLessonsRes,
    goalsPayload,
    eventsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, avatar_url")
      .eq("id", authUser.id)
      .maybeSingle(),
    supabase
      .from("student_learning_profiles")
      .select("*")
      .eq("user_id", authUser.id)
      .maybeSingle(),
    supabase
      .from("curricula")
      .select("id, code, title, thumbnail_url, subject, grade, textbook_series, is_active")
      .eq("is_active", true),
    supabase
      .from("study_sessions")
      .select("id, subject, status, duration_seconds")
      .eq("user_id", authUser.id)
      .eq("status", "completed"),
    supabase
      .from("assessment_attempts")
      .select("id, status")
      .eq("user_id", authUser.id)
      .in("status", ["submitted", "graded"]),
    supabase
      .from("knowledge_mastery")
      .select(
        "knowledge_node_id, curriculum_id, mastery_score, confidence, status, attempts_count, last_assessed_at"
      )
      .eq("user_id", authUser.id),
    supabase
      .from("lesson_progress")
      .select(
        "knowledge_node_id, lesson_id, curriculum_id, status, progress_percent, total_study_seconds, last_section_id, last_studied_at"
      )
      .eq("user_id", authUser.id)
      .order("last_studied_at", { ascending: false }),
    supabase
      .from("lessons")
      .select("id, curriculum_id, chapter_node_id, knowledge_node_id, title, status")
      .eq("status", "published"),
    listDailyGoals(supabase, authUser.id, greeting.todayIsoDate),
    supabase
      .from("learning_activity_events")
      .select("id, event_type, subject, duration_seconds, occurred_at, metadata")
      .eq("user_id", authUser.id)
      .order("occurred_at", { ascending: false })
      .limit(8),
  ]);

  if (profileRes.error) {
    throw new StudentHttpError(
      500,
      "PROFILE_QUERY_FAILED",
      "Không thể tải thông tin hồ sơ học sinh."
    );
  }

  const curriculaList = (curriculaRes.data ?? []) as Array<Record<string, any>>;
  const learningProfile = learningProfileRes.data as Record<string, any> | null;

  let activeCurrRow =
    (options.curriculumId
      ? curriculaList.find((c) => c.id === options.curriculumId)
      : undefined) ??
    (options.subjectFilter
      ? curriculaList.find(
          (c) =>
            String(c.subject).toLowerCase() ===
            options.subjectFilter!.trim().toLowerCase()
        )
      : undefined) ??
    (learningProfile?.preferred_curriculum_id
      ? curriculaList.find(
          (c) => c.id === String(learningProfile.preferred_curriculum_id)
        )
      : undefined) ??
    curriculaList.find((c) => c.subject === "Vật lý" && Number(c.grade) === 10) ??
    curriculaList[0] ??
    null;

  const activeCurriculum = activeCurrRow
    ? {
        id: String(activeCurrRow.id),
        code: String(activeCurrRow.code),
        title: String(activeCurrRow.title),
        subject: String(activeCurrRow.subject),
        grade: Number(activeCurrRow.grade),
        textbookSeries: String(
          activeCurrRow.textbook_series ?? "GDPT 2018 – Kết nối tri thức"
        ),
      }
    : null;

  const completedSessions = (sessionsRes.data ?? []).filter((s: any) => {
    if (Number(s.duration_seconds ?? 0) <= 0) return false;
    if (options.subjectFilter) {
      return (
        String(s.subject ?? "Vật lý").trim().toLowerCase() ===
        options.subjectFilter.trim().toLowerCase()
      );
    }
    return true;
  });

  const totalStudyMinutes = Math.round(
    completedSessions.reduce(
      (acc: number, s: any) => acc + Number(s.duration_seconds ?? 0),
      0
    ) / 60
  );

  // Mastery & Weakness Alert (Strictly from Sprint 4 knowledge_mastery; NEVER fabricated)
  const masteryRows = (masteryRes.data ?? []).filter(
    (m: any) => m.status !== "not_assessed" && Number(m.attempts_count ?? 0) > 0
  );

  const publishedLessonsList = (publishedLessonsRes.data ?? []) as Array<Record<string, any>>;
  const publishedLessonByNodeId = new Map<
    string,
    { id: string; curriculumId: string; chapterNodeId: string | null; title: string }
  >();
  for (const pl of publishedLessonsList) {
    publishedLessonByNodeId.set(String(pl.knowledge_node_id), {
      id: String(pl.id),
      curriculumId: String(pl.curriculum_id),
      chapterNodeId: (pl.chapter_node_id as string | null) ?? null,
      title: String(pl.title),
    });
  }

  const allLessonProgress = (lessonProgressRes.data ?? []) as Array<Record<string, any>>;

  const relatedNodeIds = Array.from(
    new Set([
      ...masteryRows.map((m: any) => String(m.knowledge_node_id)),
      ...allLessonProgress.map((lp: any) => String(lp.knowledge_node_id)),
      ...publishedLessonsList.map((pl) => String(pl.knowledge_node_id)),
    ])
  );

  const nodeMetaMap = new Map<
    string,
    {
      code: string;
      title: string;
      nodeType: KnowledgeNodeType;
      subject: string;
      grade: number | null;
      parentId: string | null;
      curriculumId: string;
      sortOrder: number;
    }
  >();
  const currById = new Map(curriculaList.map((c) => [String(c.id), c]));

  if (relatedNodeIds.length > 0) {
    const { data: nodesData } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, parent_id, code, title, node_type, sort_order")
      .in("id", relatedNodeIds);

    const parentIds = Array.from(
      new Set((nodesData ?? []).map((n: any) => n.parent_id).filter(Boolean).map(String))
    );
    const parentTitleMap = new Map<string, string>();
    if (parentIds.length > 0) {
      const { data: parentNodes } = await supabase
        .from("knowledge_nodes")
        .select("id, title")
        .in("id", parentIds);
      for (const pn of parentNodes ?? []) {
        parentTitleMap.set(String(pn.id), String(pn.title));
      }
    }

    for (const n of nodesData ?? []) {
      const curr = currById.get(String(n.curriculum_id));
      nodeMetaMap.set(String(n.id), {
        code: String(n.code),
        title: String(n.title),
        nodeType: n.node_type as KnowledgeNodeType,
        subject: curr ? String(curr.subject) : "Vật lý",
        grade: curr ? Number(curr.grade) : null,
        parentId: n.parent_id ? parentTitleMap.get(String(n.parent_id)) ?? null : null,
        curriculumId: String(n.curriculum_id),
        sortOrder: Number(n.sort_order ?? 0),
      });
    }
  }

  const weakTopics: WeaknessAlertItem[] = masteryRows
    .filter(
      (m: any) =>
        m.status === "needs_review" ||
        (m.status === "developing" && Number(m.mastery_score ?? 0) < 70)
    )
    .sort((a: any, b: any) => Number(a.mastery_score) - Number(b.mastery_score))
    .slice(0, 5)
    .map((m: any) => {
      const nodeId = String(m.knowledge_node_id);
      const meta = nodeMetaMap.get(nodeId);
      const mapStatus = mapSprint4MasteryToKnowledgeMapStatus({
        knowledge_node_id: nodeId,
        curriculum_id: String(m.curriculum_id),
        mastery_score: Number(m.mastery_score ?? 0),
        confidence: Number(m.confidence ?? 0),
        status: m.status as MasteryStatus,
        attempts_count: Number(m.attempts_count ?? 0),
        last_assessed_at: (m.last_assessed_at as string | null) ?? null,
      });

      return {
        knowledgeNodeId: nodeId,
        curriculumId: String(m.curriculum_id),
        code: meta?.code ?? "",
        title: meta?.title ?? "Chủ đề kiến thức",
        masteryScore: Number(m.mastery_score ?? 0),
        rawStatus: m.status as MasteryStatus,
        statusLabel: mapStatus,
        recommendation:
          m.status === "needs_review"
            ? "Cần ôn tập lý thuyết trọng tâm và làm lại bài kiểm tra chẩn đoán."
            : "Cần luyện thêm bài tập vận dụng để nâng mức làm chủ lên trên 80%.",
        lastAssessedAt: (m.last_assessed_at as string | null) ?? null,
      };
    });

  const overallProgressPercent =
    masteryRows.length > 0
      ? Math.round(
          (masteryRows.reduce(
            (acc: number, m: any) => acc + Number(m.mastery_score ?? 0),
            0
          ) /
            masteryRows.length) *
            10
        ) / 10
      : null;

  const mapProgressToItem = (lp: Record<string, any>): ContinueLearningItem => {
    const nodeId = String(lp.knowledge_node_id);
    const meta = nodeMetaMap.get(nodeId);
    const pubLesson = publishedLessonByNodeId.get(nodeId);
    return {
      knowledgeNodeId: nodeId,
      lessonId: (lp.lesson_id as string | null) ?? pubLesson?.id ?? null,
      curriculumId: (lp.curriculum_id as string | null) ?? meta?.curriculumId ?? null,
      code: meta?.code ?? "",
      title: pubLesson?.title ?? meta?.title ?? "Bài học đang theo dõi",
      chapterTitle: meta?.parentId ?? null,
      nodeType: meta?.nodeType ?? "lesson",
      subject: meta?.subject ?? "Vật lý",
      grade: meta?.grade ?? null,
      progressPercent: Number(lp.progress_percent ?? 0),
      status: lp.status as ContinueLearningItem["status"],
      totalStudyMinutes: Math.round(Number(lp.total_study_seconds ?? 0) / 60),
      lastSectionId: (lp.last_section_id as string | null) ?? null,
      lastStudiedAt: String(lp.last_studied_at ?? lp.last_opened_at ?? new Date().toISOString()),
    };
  };

  const continueLearning: ContinueLearningItem[] = allLessonProgress
    .filter((lp: any) => lp.last_studied_at)
    .slice(0, 4)
    .map(mapProgressToItem);

  const incompleteLessons: ContinueLearningItem[] = allLessonProgress
    .filter((lp: any) => lp.status === "in_progress")
    .slice(0, 6)
    .map(mapProgressToItem);

  // Build activeSubjects strictly from curricula that have published lessons or user progress
  const progressByNodeId = new Map<string, Record<string, any>>(
    allLessonProgress.map((lp) => [String(lp.knowledge_node_id), lp])
  );
  const studiedCurrIds = new Set(
    allLessonProgress.map((lp) => String(lp.curriculum_id ?? "")).filter(Boolean)
  );
  const publishedCurrIds = new Set(publishedLessonsList.map((pl) => String(pl.curriculum_id)));

  const activeSubjects: ActiveSubjectProgressItem[] = curriculaList
    .filter((c) => studiedCurrIds.has(String(c.id)) || publishedCurrIds.has(String(c.id)))
    .map((c) => {
      const cid = String(c.id);
      const subject = String(c.subject);
      const defaults = resolveSubjectDefaults(subject);
      const currPublished = publishedLessonsList
        .filter((pl) => String(pl.curriculum_id) === cid)
        .sort((a, b) => {
          const sa = nodeMetaMap.get(String(a.knowledge_node_id))?.sortOrder ?? 0;
          const sb = nodeMetaMap.get(String(b.knowledge_node_id))?.sortOrder ?? 0;
          return sa - sb;
        });
      const totalLessons = currPublished.length;
      let completedLessonsCount = 0;
      let inProgressLessonsCount = 0;
      let nextLesson: ActiveSubjectProgressItem["nextLesson"] = null;

      for (const pl of currPublished) {
        const nid = String(pl.knowledge_node_id);
        const lp = progressByNodeId.get(nid);
        if (lp?.status === "completed") {
          completedLessonsCount += 1;
        } else {
          if (lp?.status === "in_progress") inProgressLessonsCount += 1;
          if (!nextLesson) {
            nextLesson = {
              knowledgeNodeId: nid,
              lessonId: String(pl.id),
              title: String(pl.title),
            };
          }
        }
      }

      const progressPercent =
        totalLessons > 0 ? Math.round((completedLessonsCount / totalLessons) * 100) : 0;

      return {
        subject,
        curriculumId: cid,
        curriculumTitle: String(c.title),
        grade: Number(c.grade),
        thumbnailUrl: (c.thumbnail_url as string | null) ?? defaults.thumbnailUrl,
        totalLessons,
        completedLessonsCount,
        inProgressLessonsCount,
        progressPercent,
        nextLesson,
      };
    })
    .slice(0, 6);

  const studiedTopicsCount = new Set([
    ...masteryRows.map((m: any) => String(m.knowledge_node_id)),
    ...(lessonProgressRes.data ?? []).map((lp: any) =>
      String(lp.knowledge_node_id)
    ),
  ]).size;

  const todayGoals = goalsPayload.todayGoals;
  const completedTodayGoals = todayGoals.filter(
    (g) => g.status === "COMPLETED"
  );

  const recentActivity: StudentRecentActivityItem[] = (
    eventsRes.data ?? []
  ).map((ev: any) => ({
    id: String(ev.id),
    eventType: ev.event_type as StudentRecentActivityItem["eventType"],
    title:
      (ev.metadata && typeof ev.metadata.title === "string"
        ? ev.metadata.title
        : null) ?? formatActivityEventTitle(String(ev.event_type)),
    subject: (ev.subject as string | null) ?? null,
    durationMinutes: Math.round(Number(ev.duration_seconds ?? 0) / 60),
    occurredAt: String(ev.occurred_at),
  }));

  const fullName =
    (profileRes.data?.full_name as string | null) ??
    (typeof authUser.userMetadata?.full_name === "string"
      ? authUser.userMetadata.full_name
      : "Học viên");

  return {
    profile: {
      id: authUser.id,
      fullName,
      avatarUrl: String(profileRes.data?.avatar_url ?? ""),
      educationLevel:
        (learningProfile?.education_level as EducationLevel) ?? "high_school",
      grade: learningProfile?.current_grade
        ? Number(learningProfile.current_grade)
        : activeCurriculum?.grade ?? null,
      preferredCurriculumId:
        (learningProfile?.preferred_curriculum_id as string | null) ??
        activeCurriculum?.id ??
        null,
      selectedSubjects: Array.isArray(learningProfile?.selected_subjects)
        ? learningProfile.selected_subjects.map(String)
        : ["Vật lý"],
      learningGoals: String(learningProfile?.learning_goals ?? ""),
    },
    greeting: {
      ...greeting,
      message: `${greeting.message}, ${fullName}`,
    },
    activeCurriculum,
    overview: {
      totalStudyMinutes,
      totalStudyHours: Math.round((totalStudyMinutes / 60) * 10) / 10,
      completedSessionsCount: completedSessions.length,
      completedAssessmentsCount: (attemptsRes.data ?? []).length,
      studiedTopicsCount,
      assessedTopicsCount: masteryRows.length,
      overallProgressPercent,
    },
    todayGoalSummary: {
      totalCount: todayGoals.length,
      completedCount: completedTodayGoals.length,
      totalTargetMinutes: todayGoals.reduce((a, g) => a + g.targetMinutes, 0),
      completedMinutes: todayGoals.reduce((a, g) => a + g.completedMinutes, 0),
    },
    continueLearning,
    incompleteLessons,
    activeSubjects,
    todayTasks: todayGoals,
    weaknessAlerts: {
      hasAssessmentData: masteryRows.length > 0,
      weakTopics,
      message:
        masteryRows.length === 0
          ? "Bạn chưa thực hiện bài đánh giá năng lực nào. Hệ thống không tự suy đoán lỗ hổng kiến thức."
          : weakTopics.length > 0
            ? `Phát hiện ${weakTopics.length} chủ đề cần ưu tiên ôn tập từ kết quả Chẩn đoán kiến thức.`
            : "Các chủ đề đã kiểm tra hiện đều đạt ngưỡng ổn định.",
    },
    recentActivity,
  };
}

function formatActivityEventTitle(eventType: string): string {
  switch (eventType) {
    case "study_session_completed":
      return "Hoàn thành phiên tập trung học tập";
    case "lesson_completed":
      return "Hoàn thành bài học";
    case "assessment_completed":
      return "Hoàn thành bài đánh giá kiến thức";
    case "practice_completed":
      return "Hoàn thành bài luyện tập";
    case "goal_completed":
      return "Hoàn thành mục tiêu trong ngày";
    case "path_item_completed":
      return "Hoàn thành chặng lộ trình học tập";
    default:
      return "Hoạt động học tập";
  }
}

export async function getStudentRecentActivity(
  supabase: SupabaseClient,
  userId: string
): Promise<{ items: StudentRecentActivityItem[] }> {
  const { data, error } = await supabase
    .from("learning_activity_events")
    .select("id, event_type, subject, duration_seconds, occurred_at, metadata")
    .eq("user_id", userId)
    .order("occurred_at", { ascending: false })
    .limit(25);

  if (error) {
    throw new StudentHttpError(
      500,
      "RECENT_ACTIVITY_FAILED",
      "Không thể tải nhật ký hoạt động học tập."
    );
  }

  return {
    items: (data ?? []).map((ev: any) => ({
      id: String(ev.id),
      eventType: ev.event_type as StudentRecentActivityItem["eventType"],
      title:
        (ev.metadata && typeof ev.metadata.title === "string"
          ? ev.metadata.title
          : null) ?? formatActivityEventTitle(String(ev.event_type)),
      subject: (ev.subject as string | null) ?? null,
      durationMinutes: Math.round(Number(ev.duration_seconds ?? 0) / 60),
      occurredAt: String(ev.occurred_at),
    })),
  };
}

export async function startStudySession(
  supabase: SupabaseClient,
  userId: string,
  input: ValidatedStartSessionInput
) {
  if (input.clientSessionKey) {
    const { data: existing } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("client_session_key", input.clientSessionKey)
      .maybeSingle();

    if (existing) {
      return { session: existing, deduplicated: true };
    }
  }

  const { data, error } = await supabase
    .from("study_sessions")
    .insert({
      user_id: userId,
      curriculum_id: input.curriculumId,
      knowledge_node_id: input.knowledgeNodeId,
      subject: input.subject ?? "Vật lý",
      session_type: input.sessionType,
      status: "in_progress",
      started_at: new Date().toISOString(),
      duration_seconds: 0,
      client_session_key: input.clientSessionKey,
      metadata: input.notes ? { notes: input.notes } : {},
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new StudentHttpError(
      500,
      "STUDY_SESSION_START_FAILED",
      "Không thể bắt đầu phiên học tập."
    );
  }

  return { session: data, deduplicated: false };
}

export async function completeStudySession(
  supabase: SupabaseClient,
  userId: string,
  input: ValidatedCompleteSessionInput
) {
  // Check idempotency if clientSessionKey or sessionId is provided
  let existingSession: Record<string, any> | null = null;

  if (input.sessionId) {
    const { data } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("id", input.sessionId)
      .maybeSingle();
    if (!data) {
      throw new StudentHttpError(404, "SESSION_NOT_FOUND", "Không tìm thấy phiên học.");
    }
    if (String(data.user_id) !== userId) {
      throw new StudentHttpError(403, "FORBIDDEN", "Bạn không sở hữu phiên học này.");
    }
    existingSession = data;
  } else if (input.clientSessionKey) {
    const { data } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("client_session_key", input.clientSessionKey)
      .maybeSingle();
    if (data) {
      existingSession = data;
    }
  }

  // Prevent duplicate counting if this session was already completed
  if (existingSession && existingSession.status === "completed") {
    return {
      session: existingSession,
      deduplicated: true,
      newlyUnlockedAchievements: [],
    };
  }

  const nowIso = new Date().toISOString();
  let savedSession: Record<string, any>;

  if (existingSession) {
    const { data, error } = await supabase
      .from("study_sessions")
      .update({
        status: "completed",
        ended_at: nowIso,
        duration_seconds: input.durationSeconds,
        metadata: {
          ...(existingSession.metadata ?? {}),
          ...(input.notes ? { notes: input.notes } : {}),
        },
      })
      .eq("id", existingSession.id)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (error || !data) {
      throw new StudentHttpError(
        500,
        "STUDY_SESSION_COMPLETE_FAILED",
        "Không thể lưu kết thúc phiên học."
      );
    }
    savedSession = data;
  } else {
    const { data, error } = await supabase
      .from("study_sessions")
      .insert({
        user_id: userId,
        curriculum_id: input.curriculumId,
        knowledge_node_id: input.knowledgeNodeId,
        subject: input.subject ?? "Vật lý",
        session_type: input.sessionType,
        status: "completed",
        started_at: new Date(
          Date.now() - input.durationSeconds * 1000
        ).toISOString(),
        ended_at: nowIso,
        duration_seconds: input.durationSeconds,
        client_session_key: input.clientSessionKey,
        metadata: input.notes ? { notes: input.notes } : {},
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new StudentHttpError(
        500,
        "STUDY_SESSION_COMPLETE_FAILED",
        "Không thể ghi nhận phiên học hợp lệ."
      );
    }
    savedSession = data;
  }

  // Update lesson_progress if linked to a knowledge node (never marks daily goals auto-completed!)
  const linkedNodeId =
    input.knowledgeNodeId ??
    (savedSession.knowledge_node_id as string | null) ??
    null;
  const linkedCurriculumId =
    input.curriculumId ??
    (savedSession.curriculum_id as string | null) ??
    null;

  if (linkedNodeId) {
    const { data: existingLp } = await supabase
      .from("lesson_progress")
      .select("*")
      .eq("user_id", userId)
      .eq("knowledge_node_id", linkedNodeId)
      .maybeSingle();

    const prevSecs = Number(existingLp?.total_study_seconds ?? 0);
    const nextProgress =
      input.progressPercent ??
      Math.max(
        Number(existingLp?.progress_percent ?? 0),
        Math.min(100, Math.round(((prevSecs + input.durationSeconds) / 1800) * 100))
      );
    const nextStatus =
      nextProgress >= 100
        ? "completed"
        : nextProgress > 0
          ? "in_progress"
          : "not_started";

    await supabase.from("lesson_progress").upsert(
      {
        user_id: userId,
        curriculum_id: linkedCurriculumId,
        knowledge_node_id: linkedNodeId,
        status: nextStatus,
        progress_percent: nextProgress,
        total_study_seconds: prevSecs + input.durationSeconds,
        last_studied_at: nowIso,
        completed_at:
          nextStatus === "completed"
            ? existingLp?.completed_at ?? nowIso
            : null,
      },
      { onConflict: "user_id,knowledge_node_id" }
    );
  }

  // Record deduplicated learning activity event
  await supabase.from("learning_activity_events").upsert(
    {
      user_id: userId,
      event_type: "study_session_completed",
      subject: String(savedSession.subject ?? input.subject ?? "Vật lý"),
      curriculum_id: linkedCurriculumId,
      knowledge_node_id: linkedNodeId,
      reference_id: String(savedSession.id),
      duration_seconds: input.durationSeconds,
      dedup_key: `session:${savedSession.id}`,
      occurred_at: nowIso,
      metadata: {
        session_type: savedSession.session_type,
        title:
          input.notes ||
          (savedSession.session_type === "pomodoro"
            ? "Hoàn thành phiên tập trung Pomodoro"
            : "Hoàn thành phiên học tập"),
      },
    },
    { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
  );

  const newlyUnlockedAchievements = await evaluateAndSyncAchievements(
    supabase,
    userId
  );

  return {
    session: savedSession,
    deduplicated: false,
    newlyUnlockedAchievements,
  };
}
