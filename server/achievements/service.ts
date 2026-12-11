import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AchievementCategory,
  AchievementProgressItem,
  AchievementsPayload,
} from "../../src/types/student";
import { StudentHttpError } from "../student/validators";
import { createAdminServiceClient } from "../middleware/auth";

export interface AchievementCatalogRow {
  id: string;
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  badge_icon: string;
  condition_type: string;
  condition_threshold: number;
  subject: string | null;
  sort_order: number;
}

export interface StudentAchievementMetrics {
  active_streak_days: number;
  mastered_nodes_count: number;
  path_review_completed: number;
  completed_sessions_count: number;
  total_study_minutes: number;
  completed_assessments_count: number;
  completed_goals_count: number;
  subject_mastered_nodes: number;
  subject_correct_practices: number;
}

export function computeConsecutiveStreakFromIsoDates(
  isoTimestamps: string[],
  now: Date = new Date()
): { currentStreak: number; longestStreak: number; activeDays: string[] } {
  const uniqueDays = Array.from(
    new Set(
      isoTimestamps
        .map((ts) => {
          const d = new Date(ts);
          return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
        })
        .filter((d): d is string => Boolean(d))
    )
  ).sort();

  if (uniqueDays.length === 0) {
    return { currentStreak: 0, longestStreak: 0, activeDays: [] };
  }

  // Longest streak
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = new Date(`${uniqueDays[i - 1]}T00:00:00.000Z`).getTime();
    const curr = new Date(`${uniqueDays[i]}T00:00:00.000Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else if (diffDays > 1) {
      running = 1;
    }
  }

  // Current streak: must have activity today or yesterday (UTC)
  const todayStr = now.toISOString().slice(0, 10);
  const yesterdayDate = new Date(now.getTime() - 86_400_000);
  const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

  const daySet = new Set(uniqueDays);
  let anchorStr: string | null = null;
  if (daySet.has(todayStr)) {
    anchorStr = todayStr;
  } else if (daySet.has(yesterdayStr)) {
    anchorStr = yesterdayStr;
  }

  let currentStreak = 0;
  if (anchorStr) {
    let cursor = new Date(`${anchorStr}T00:00:00.000Z`).getTime();
    while (daySet.has(new Date(cursor).toISOString().slice(0, 10))) {
      currentStreak += 1;
      cursor -= 86_400_000;
    }
  }

  return { currentStreak, longestStreak, activeDays: uniqueDays };
}

export function getMetricValueForCondition(
  metrics: StudentAchievementMetrics,
  conditionType: string
): number {
  switch (conditionType) {
    case "active_streak_days":
      return metrics.active_streak_days;
    case "mastered_nodes_count":
      return metrics.mastered_nodes_count;
    case "path_review_completed":
      return metrics.path_review_completed;
    case "completed_sessions_count":
      return metrics.completed_sessions_count;
    case "total_study_minutes":
      return metrics.total_study_minutes;
    case "completed_assessments_count":
      return metrics.completed_assessments_count;
    case "completed_goals_count":
      return metrics.completed_goals_count;
    case "subject_mastered_nodes":
      return metrics.subject_mastered_nodes;
    case "subject_correct_practices":
      return metrics.subject_correct_practices;
    default:
      return 0;
  }
}

export function evaluateAchievementEligibility(
  metrics: StudentAchievementMetrics,
  catalog: AchievementCatalogRow[],
  alreadyUnlockedIds: Set<string>
): Array<{
  achievement: AchievementCatalogRow;
  observedValue: number;
}> {
  const newlyEligible: Array<{
    achievement: AchievementCatalogRow;
    observedValue: number;
  }> = [];

  for (const item of catalog) {
    if (alreadyUnlockedIds.has(item.id)) continue;
    const observedValue = getMetricValueForCondition(metrics, item.condition_type);
    if (observedValue >= item.condition_threshold) {
      newlyEligible.push({ achievement: item, observedValue });
    }
  }

  return newlyEligible;
}

export async function computeStudentAchievementMetrics(
  supabase: SupabaseClient,
  userId: string
): Promise<StudentAchievementMetrics> {
  const [
    sessionsRes,
    eventsRes,
    attemptsRes,
    masteryRes,
    goalsRes,
    pathItemsRes,
    practiceRes,
    curriculaRes,
  ] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("duration_seconds, status")
      .eq("user_id", userId)
      .eq("status", "completed"),
    supabase
      .from("learning_activity_events")
      .select("occurred_at")
      .eq("user_id", userId),
    supabase
      .from("assessment_attempts")
      .select("id, status")
      .eq("user_id", userId)
      .in("status", ["submitted", "graded"]),
    supabase
      .from("knowledge_mastery")
      .select("curriculum_id, status")
      .eq("user_id", userId)
      .eq("status", "mastered"),
    supabase
      .from("daily_learning_goals")
      .select("id, status")
      .eq("user_id", userId)
      .eq("status", "COMPLETED"),
    supabase
      .from("learning_path_items")
      .select("id, task_type, status")
      .eq("user_id", userId)
      .in("task_type", ["REVIEW", "PREREQUISITE"])
      .eq("status", "COMPLETED"),
    supabase
      .from("ai_practice_sessions")
      .select("id, subject, is_correct")
      .eq("user_id", userId)
      .eq("is_correct", true),
    supabase.from("curricula").select("id, subject"),
  ]);

  const completedSessions = (sessionsRes.data ?? []).filter(
    (s) => Number(s.duration_seconds ?? 0) > 0
  );
  const totalMinutes = Math.floor(
    completedSessions.reduce((acc, s) => acc + Number(s.duration_seconds ?? 0), 0) / 60
  );

  const streakInfo = computeConsecutiveStreakFromIsoDates(
    (eventsRes.data ?? []).map((e) => String(e.occurred_at))
  );

  const physicsCurriculaIds = new Set(
    (curriculaRes.data ?? [])
      .filter((c) => String(c.subject) === "Vật lý")
      .map((c) => String(c.id))
  );

  const masteredRows = masteryRes.data ?? [];
  const physicsMastered = masteredRows.filter((m) =>
    physicsCurriculaIds.has(String(m.curriculum_id))
  ).length;

  const physicsCorrect = (practiceRes.data ?? []).filter(
    (p) => String(p.subject) === "Vật lý"
  ).length;

  return {
    active_streak_days: streakInfo.currentStreak,
    mastered_nodes_count: masteredRows.length,
    path_review_completed: (pathItemsRes.data ?? []).length,
    completed_sessions_count: completedSessions.length,
    total_study_minutes: totalMinutes,
    completed_assessments_count: (attemptsRes.data ?? []).length,
    completed_goals_count: (goalsRes.data ?? []).length,
    subject_mastered_nodes: physicsMastered,
    subject_correct_practices: physicsCorrect,
  };
}

export async function evaluateAndSyncAchievements(
  supabase: SupabaseClient,
  userId: string
): Promise<Array<{ code: string; title: string; unlockedAt: string }>> {
  // Primary path: SECURITY DEFINER PostgreSQL RPC verifying caller & computing directly from DB
  const { data: rpcData, error: rpcErr } = await supabase.rpc(
    "sync_student_achievements",
    { p_user_id: userId }
  );

  if (!rpcErr && Array.isArray(rpcData)) {
    return rpcData.map((row: any) => ({
      code: String(row.code),
      title: String(row.title),
      unlockedAt: String(row.unlocked_at),
    }));
  }

  // Fallback for service-role execution when RPC is unavailable in isolated test envs
  const adminClient = createAdminServiceClient();
  if (!adminClient) {
    return [];
  }

  const [{ data: catalogData }, { data: unlockedData }, metrics] = await Promise.all([
    adminClient
      .from("achievements")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    adminClient
      .from("user_achievements")
      .select("achievement_id")
      .eq("user_id", userId),
    computeStudentAchievementMetrics(adminClient, userId),
  ]);

  const catalog = (catalogData ?? []) as AchievementCatalogRow[];
  const alreadyUnlocked = new Set(
    (unlockedData ?? []).map((u: any) => String(u.achievement_id))
  );
  const eligible = evaluateAchievementEligibility(metrics, catalog, alreadyUnlocked);
  if (eligible.length === 0) return [];

  const nowIso = new Date().toISOString();
  const inserts = eligible.map(({ achievement, observedValue }) => ({
    user_id: userId,
    achievement_id: achievement.id,
    unlocked_at: nowIso,
    evidence_summary: {
      condition_type: achievement.condition_type,
      threshold: achievement.condition_threshold,
      observed_value: observedValue,
    },
  }));

  const { data: inserted } = await adminClient
    .from("user_achievements")
    .upsert(inserts, {
      onConflict: "user_id,achievement_id",
      ignoreDuplicates: true,
    })
    .select("achievement_id, unlocked_at");

  const insertedSet = new Set(
    (inserted ?? []).map((row: any) => String(row.achievement_id))
  );
  return eligible
    .filter(({ achievement }) => insertedSet.has(achievement.id))
    .map(({ achievement }) => ({
      code: achievement.code,
      title: achievement.title,
      unlockedAt: nowIso,
    }));
}

export async function listAchievementsWithProgress(
  supabase: SupabaseClient,
  userId: string
): Promise<AchievementsPayload> {
  const newlyUnlocked = await evaluateAndSyncAchievements(supabase, userId);

  const [{ data: catalogData, error: catErr }, { data: unlockedData, error: unlErr }, metrics] =
    await Promise.all([
      supabase
        .from("achievements")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("user_achievements")
        .select("achievement_id, unlocked_at")
        .eq("user_id", userId),
      computeStudentAchievementMetrics(supabase, userId),
    ]);

  if (catErr) {
    throw new StudentHttpError(
      500,
      "ACHIEVEMENTS_QUERY_FAILED",
      "Không thể tải danh sách thành tích học tập."
    );
  }
  if (unlErr) {
    throw new StudentHttpError(
      500,
      "USER_ACHIEVEMENTS_QUERY_FAILED",
      "Không thể tải thành tích đã đạt được."
    );
  }

  const unlockedMap = new Map<string, string>();
  for (const row of unlockedData ?? []) {
    unlockedMap.set(String(row.achievement_id), String(row.unlocked_at));
  }

  const items: AchievementProgressItem[] = ((catalogData ?? []) as AchievementCatalogRow[]).map(
    (ach) => {
      const unlockedAt = unlockedMap.get(ach.id) ?? null;
      const currentValue = getMetricValueForCondition(metrics, ach.condition_type);
      const threshold = Math.max(1, Number(ach.condition_threshold ?? 1));
      const progressPercent = unlockedAt
        ? 100
        : Math.min(100, Math.round((currentValue / threshold) * 100));

      return {
        id: ach.id,
        code: ach.code,
        category: ach.category,
        title: ach.title,
        description: ach.description,
        badgeIcon: ach.badge_icon,
        conditionType: ach.condition_type,
        conditionThreshold: threshold,
        subject: ach.subject ?? null,
        currentValue,
        progressPercent,
        isUnlocked: Boolean(unlockedAt),
        unlockedAt,
      };
    }
  );

  return {
    totalCount: items.length,
    unlockedCount: items.filter((i) => i.isUnlocked).length,
    items,
    newlyUnlocked,
  };
}

export async function listUnlockedAchievements(
  supabase: SupabaseClient,
  userId: string
): Promise<{ unlockedCount: number; items: AchievementProgressItem[] }> {
  const full = await listAchievementsWithProgress(supabase, userId);
  const unlockedItems = full.items.filter((item) => item.isUnlocked);
  return {
    unlockedCount: unlockedItems.length,
    items: unlockedItems,
  };
}
