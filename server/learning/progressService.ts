import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonProgressRecord } from "../../src/types/learning";
import { LearningHttpError, assertValidUuid } from "./contentValidator";
import { normalizeDbProgressStatus } from "./navigationService";
import { evaluateAndSyncAchievements } from "../achievements/service";

export interface UpdateLessonProgressInput {
  action:
    | "open"
    | "view_section"
    | "complete_section"
    | "unview_section"
    | "record_study"
    | "complete";
  sectionId?: string | null;
  durationSeconds?: number;
  clientSessionKey?: string | null;
  interactionState?: Record<string, unknown>;
}

async function resolveLessonTarget(
  supabase: SupabaseClient,
  lessonOrNodeId: string
): Promise<{
  knowledgeNodeId: string;
  curriculumId: string | null;
  lessonId: string | null;
  lessonTitle: string;
  subject: string;
  publishedSectionIds: string[];
}> {
  const [byLessonRes, byNodeRes] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, curriculum_id, knowledge_node_id, title, status")
      .eq("id", lessonOrNodeId)
      .maybeSingle(),
    supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, title")
      .eq("id", lessonOrNodeId)
      .maybeSingle(),
  ]);

  let lesson = byLessonRes.data as Record<string, any> | null;
  if (lesson && lesson.status !== "published") {
    throw new LearningHttpError(
      403,
      "LESSON_NOT_PUBLISHED",
      "Không thể ghi tiến độ cho bài học chưa xuất bản."
    );
  }

  let node = byNodeRes.data as Record<string, any> | null;
  if (!node && lesson) {
    const { data: kn } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, title")
      .eq("id", lesson.knowledge_node_id)
      .maybeSingle();
    node = kn as Record<string, any> | null;
  } else if (!lesson && node) {
    const { data: pubL } = await supabase
      .from("lessons")
      .select("id, curriculum_id, knowledge_node_id, title, status")
      .eq("knowledge_node_id", node.id)
      .eq("status", "published")
      .maybeSingle();
    lesson = (pubL as Record<string, any> | null) ?? null;
  }

  if (!node) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const curriculumId = (node.curriculum_id as string | null) ?? null;
  let subject = "Vật lý";
  if (curriculumId) {
    const { data: c } = await supabase
      .from("curricula")
      .select("subject")
      .eq("id", curriculumId)
      .maybeSingle();
    if (c?.subject) subject = String(c.subject);
  }

  let publishedSectionIds: string[] = [];
  if (lesson) {
    const { data: secs } = await supabase
      .from("lesson_sections")
      .select("id")
      .eq("lesson_id", lesson.id)
      .eq("is_published", true)
      .eq("status", "published");
    publishedSectionIds = (secs ?? []).map((s: any) => String(s.id));
  }

  return {
    knowledgeNodeId: String(node.id),
    curriculumId,
    lessonId: lesson ? String(lesson.id) : null,
    lessonTitle: String(lesson?.title ?? node.title ?? "Bài học"),
    subject,
    publishedSectionIds,
  };
}

export async function getLessonProgressForStudent(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string
): Promise<LessonProgressRecord> {
  const target = await resolveLessonTarget(supabase, lessonOrNodeId);

  const [lpRes, spRes] = await Promise.all([
    supabase
      .from("lesson_progress")
      .select("*")
      .eq("user_id", userId)
      .eq("knowledge_node_id", target.knowledgeNodeId)
      .maybeSingle(),
    target.lessonId
      ? supabase
          .from("lesson_section_progress")
          .select("section_id, is_viewed")
          .eq("user_id", userId)
          .eq("lesson_id", target.lessonId)
      : Promise.resolve({ data: [] }),
  ]);

  const lp = lpRes.data as Record<string, any> | null;
  const viewedIds = ((spRes.data ?? []) as Array<Record<string, any>>)
    .filter((r) => Boolean(r.is_viewed))
    .map((r) => String(r.section_id));

  return {
    knowledgeNodeId: target.knowledgeNodeId,
    lessonId: target.lessonId ?? (lp?.lesson_id as string | null) ?? null,
    curriculumId: target.curriculumId,
    status: normalizeDbProgressStatus(lp?.status),
    progressPercent: Number(lp?.progress_percent ?? 0),
    totalStudySeconds: Number(lp?.total_study_seconds ?? 0),
    totalStudyMinutes: Math.round(Number(lp?.total_study_seconds ?? 0) / 60),
    revisitCount: Number(lp?.revisit_count ?? 0),
    lastSectionId: (lp?.last_section_id as string | null) ?? null,
    lastOpenedAt: (lp?.last_opened_at as string | null) ?? null,
    lastStudiedAt: (lp?.last_studied_at as string | null) ?? null,
    completedAt: (lp?.completed_at as string | null) ?? null,
    viewedSectionIds: viewedIds,
  };
}

export async function updateLessonProgressVerified(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string,
  rawInput: unknown
): Promise<{
  progress: LessonProgressRecord;
  deduplicated: boolean;
  newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
}> {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Dữ liệu cập nhật tiến độ không hợp lệ.");
  }

  const body = rawInput as Record<string, unknown>;
  const action = String(body.action ?? "") as UpdateLessonProgressInput["action"];
  if (
    ![
      "open",
      "view_section",
      "complete_section",
      "unview_section",
      "record_study",
      "complete",
    ].includes(action)
  ) {
    throw new LearningHttpError(
      400,
      "INVALID_PROGRESS_ACTION",
      "Hành động cập nhật tiến độ không hợp lệ."
    );
  }

  // SECURITY RULE: Never accept arbitrary userId in body targeting someone else
  if (body.userId && String(body.userId) !== userId) {
    throw new LearningHttpError(
      403,
      "FORBIDDEN",
      "Không được phép cập nhật tiến độ của tài khoản khác."
    );
  }

  const target = await resolveLessonTarget(supabase, lessonOrNodeId);
  const nowIso = new Date().toISOString();

  const { data: existingLp } = await supabase
    .from("lesson_progress")
    .select("*")
    .eq("user_id", userId)
    .eq("knowledge_node_id", target.knowledgeNodeId)
    .maybeSingle();

  let statusDb = String(existingLp?.status ?? "not_started");
  let progressPercent = Number(existingLp?.progress_percent ?? 0);
  let totalStudySeconds = Number(existingLp?.total_study_seconds ?? 0);
  let revisitCount = Number(existingLp?.revisit_count ?? 0);
  let lastSectionId = (existingLp?.last_section_id as string | null) ?? null;
  let lastStudiedAt = (existingLp?.last_studied_at as string | null) ?? null;
  let lastOpenedAt = (existingLp?.last_opened_at as string | null) ?? null;
  let completedAt = (existingLp?.completed_at as string | null) ?? null;
  let deduplicated = false;
  let newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }> = [];

  if (action === "open") {
    // Opening a lesson updates revisit count & last_opened_at, NEVER marks COMPLETED and NEVER adds study time!
    revisitCount += 1;
    lastOpenedAt = nowIso;
    if (statusDb === "not_started") {
      statusDb = "in_progress";
    }
  } else if (action === "view_section" || action === "complete_section") {
    const sectionId = assertValidUuid(body.sectionId, "sectionId");
    if (
      target.publishedSectionIds.length > 0 &&
      !target.publishedSectionIds.includes(sectionId)
    ) {
      throw new LearningHttpError(
        404,
        "SECTION_NOT_FOUND",
        "Section không thuộc bài học hoặc chưa được xuất bản."
      );
    }

    lastSectionId = sectionId;
    lastStudiedAt = nowIso;
    if (statusDb === "not_started") {
      statusDb = "in_progress";
    }

    if (target.lessonId) {
      await supabase.from("lesson_section_progress").upsert(
        {
          user_id: userId,
          lesson_id: target.lessonId,
          section_id: sectionId,
          is_viewed: true,
          viewed_at: nowIso,
          interaction_state:
            body.interactionState &&
            typeof body.interactionState === "object" &&
            !Array.isArray(body.interactionState)
              ? body.interactionState
              : {},
        },
        { onConflict: "user_id,section_id" }
      );

      // Compute server-verified percentage from viewed published sections (capped at 95% until explicit completion)
      const { data: viewedRows } = await supabase
        .from("lesson_section_progress")
        .select("section_id, is_viewed")
        .eq("user_id", userId)
        .eq("lesson_id", target.lessonId);

      const viewedCount = (viewedRows ?? []).filter((r: any) => Boolean(r.is_viewed)).length;
      if (target.publishedSectionIds.length > 0 && statusDb !== "completed") {
        const computed = Math.min(
          95,
          Math.round((viewedCount / target.publishedSectionIds.length) * 100)
        );
        progressPercent = Math.max(progressPercent, computed);
      }
    }
  } else if (action === "unview_section") {
    const sectionId = assertValidUuid(body.sectionId, "sectionId");
    if (
      target.publishedSectionIds.length > 0 &&
      !target.publishedSectionIds.includes(sectionId)
    ) {
      throw new LearningHttpError(
        404,
        "SECTION_NOT_FOUND",
        "Section không thuộc bài học hoặc chưa được xuất bản."
      );
    }

    lastStudiedAt = nowIso;
    if (target.lessonId) {
      await supabase.from("lesson_section_progress").upsert(
        {
          user_id: userId,
          lesson_id: target.lessonId,
          section_id: sectionId,
          is_viewed: false,
          viewed_at: null,
        },
        { onConflict: "user_id,section_id" }
      );

      const { data: viewedRows } = await supabase
        .from("lesson_section_progress")
        .select("section_id, is_viewed")
        .eq("user_id", userId)
        .eq("lesson_id", target.lessonId);

      const viewedCount = (viewedRows ?? []).filter((r: any) => Boolean(r.is_viewed)).length;
      if (statusDb !== "completed") {
        progressPercent =
          target.publishedSectionIds.length > 0
            ? Math.min(95, Math.round((viewedCount / target.publishedSectionIds.length) * 100))
            : 0;
        statusDb = viewedCount > 0 ? "in_progress" : "not_started";
      }
    }
  } else if (action === "record_study") {
    const durationSeconds = Math.round(Number(body.durationSeconds));
    if (!Number.isFinite(durationSeconds) || durationSeconds < 30 || durationSeconds > 7200) {
      throw new LearningHttpError(
        400,
        "INVALID_STUDY_DURATION",
        "Thời lượng học hợp lệ mỗi lần ghi nhận phải từ 30 giây đến 2 giờ (7200 giây)."
      );
    }

    const clientSessionKey =
      typeof body.clientSessionKey === "string" && body.clientSessionKey.trim()
        ? body.clientSessionKey.trim().slice(0, 128)
        : null;

    if (clientSessionKey) {
      const { data: existingSession } = await supabase
        .from("study_sessions")
        .select("id")
        .eq("user_id", userId)
        .eq("client_session_key", clientSessionKey)
        .maybeSingle();
      if (existingSession) {
        deduplicated = true;
      }
    }

    if (!deduplicated) {
      const { data: savedSession, error: sessErr } = await supabase
        .from("study_sessions")
        .insert({
          user_id: userId,
          curriculum_id: target.curriculumId,
          knowledge_node_id: target.knowledgeNodeId,
          subject: target.subject,
          session_type: "lesson",
          status: "completed",
          started_at: new Date(Date.now() - durationSeconds * 1000).toISOString(),
          ended_at: nowIso,
          duration_seconds: durationSeconds,
          client_session_key: clientSessionKey,
          metadata: { title: target.lessonTitle },
        })
        .select("id")
        .single();

      if (sessErr) {
        throw new LearningHttpError(
          500,
          "STUDY_RECORD_FAILED",
          "Không thể ghi nhận thời gian học hợp lệ."
        );
      }

      totalStudySeconds += durationSeconds;
      lastStudiedAt = nowIso;
      if (statusDb === "not_started") statusDb = "in_progress";

      if (body.sectionId) {
        lastSectionId = assertValidUuid(body.sectionId, "sectionId");
      }

      await supabase.from("learning_activity_events").upsert(
        {
          user_id: userId,
          event_type: "study_session_completed",
          subject: target.subject,
          curriculum_id: target.curriculumId,
          knowledge_node_id: target.knowledgeNodeId,
          reference_id: String(savedSession?.id ?? target.knowledgeNodeId),
          duration_seconds: durationSeconds,
          dedup_key: clientSessionKey
            ? `lesson-study:${clientSessionKey}`
            : `session:${savedSession?.id ?? Date.now()}`,
          occurred_at: nowIso,
          metadata: { title: `Học bài: ${target.lessonTitle}` },
        },
        { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
      );

      newlyUnlockedAchievements = await evaluateAndSyncAchievements(supabase, userId);
    }
  } else if (action === "complete") {
    // Explicit completion: idempotent if already completed, never modifies knowledge_mastery
    if (statusDb === "completed") {
      deduplicated = true;
    } else {
      statusDb = "completed";
      progressPercent = 100;
      lastStudiedAt = nowIso;
      completedAt = existingLp?.completed_at ?? nowIso;

      await supabase.from("learning_activity_events").upsert(
        {
          user_id: userId,
          event_type: "lesson_completed",
          subject: target.subject,
          curriculum_id: target.curriculumId,
          knowledge_node_id: target.knowledgeNodeId,
          reference_id: target.lessonId ?? target.knowledgeNodeId,
          duration_seconds: 0,
          dedup_key: `lesson_completed:${userId}:${target.knowledgeNodeId}`,
          occurred_at: nowIso,
          metadata: { title: `Hoàn thành bài học: ${target.lessonTitle}` },
        },
        { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
      );

      newlyUnlockedAchievements = await evaluateAndSyncAchievements(supabase, userId);
    }
  }

  await supabase.from("lesson_progress").upsert(
    {
      user_id: userId,
      curriculum_id: target.curriculumId,
      knowledge_node_id: target.knowledgeNodeId,
      lesson_id: target.lessonId,
      status: statusDb,
      progress_percent: progressPercent,
      total_study_seconds: totalStudySeconds,
      revisit_count: revisitCount,
      last_section_id: lastSectionId,
      last_opened_at: lastOpenedAt,
      last_studied_at: lastStudiedAt,
      completed_at: completedAt,
    },
    { onConflict: "user_id,knowledge_node_id" }
  );

  const progress = await getLessonProgressForStudent(supabase, userId, target.knowledgeNodeId);
  return {
    progress,
    deduplicated,
    newlyUnlockedAchievements,
  };
}
