import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivityAnalyticsPayload,
  AnalyticsOverviewPayload,
  AssessmentAnalyticsPayload,
  HeatmapDayCell,
  StudyTimeAnalyticsPayload,
} from "../../src/types/student";
import { StudentHttpError } from "../student/validators";
import { computeConsecutiveStreakFromIsoDates } from "../achievements/service";
import {
  mapSprint4MasteryToKnowledgeMapStatus,
  type RawMasteryRecord,
} from "../knowledge-map/service";

export interface RawStudySessionRow {
  id: string;
  subject: string | null;
  session_type: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
}

export interface RawActivityEventRow {
  id: string;
  event_type: string;
  subject: string | null;
  duration_seconds: number;
  occurred_at: string;
  dedup_key: string | null;
}

export interface RawAssessmentAttemptRow {
  id: string;
  assessment_id: string;
  status: string;
  score: number | null;
  max_score: number | null;
  duration_seconds: number | null;
  started_at: string;
  submitted_at: string | null;
}

export function buildStudyTimeAnalytics(params: {
  sessions: RawStudySessionRow[];
  rangeDays?: number;
  subjectFilter?: string | null;
  now?: Date;
}): StudyTimeAnalyticsPayload {
  const { sessions, rangeDays = 30, subjectFilter = null, now = new Date() } = params;

  // Count ONLY completed sessions with strictly positive duration (> 0s)
  const validSessions = sessions.filter((s) => {
    if (s.status !== "completed") return false;
    const secs = Number(s.duration_seconds ?? 0);
    if (!Number.isFinite(secs) || secs <= 0) return false;
    if (subjectFilter) {
      const subj = (s.subject ?? "Vật lý").trim().toLowerCase();
      if (subj !== subjectFilter.trim().toLowerCase()) return false;
    }
    return true;
  });

  const totalSeconds = validSessions.reduce(
    (acc, s) => acc + Number(s.duration_seconds ?? 0),
    0
  );
  const totalMinutes = Math.round(totalSeconds / 60);
  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

  // Build daily map across last `Math.min(rangeDays, 30)` days
  const chartDays = Math.min(rangeDays, 30);
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  const dailyBucket = new Map<string, { minutes: number; sessionsCount: number }>();
  for (let i = chartDays - 1; i >= 0; i--) {
    const dayIso = new Date(todayUtcMs - i * 86_400_000).toISOString().slice(0, 10);
    dailyBucket.set(dayIso, { minutes: 0, sessionsCount: 0 });
  }

  const subjectBucket = new Map<string, { seconds: number; sessionsCount: number }>();
  let current7dSeconds = 0;
  let previous7dSeconds = 0;
  const current7dStart = todayUtcMs - 6 * 86_400_000;
  const previous7dStart = todayUtcMs - 13 * 86_400_000;

  for (const s of validSessions) {
    const refDate = new Date(s.ended_at || s.started_at);
    if (Number.isNaN(refDate.getTime())) continue;
    const dayKey = refDate.toISOString().slice(0, 10);
    const secs = Number(s.duration_seconds ?? 0);

    if (dailyBucket.has(dayKey)) {
      const b = dailyBucket.get(dayKey)!;
      b.minutes += Math.round(secs / 60);
      b.sessionsCount += 1;
    }

    const dayMs = Date.UTC(
      refDate.getUTCFullYear(),
      refDate.getUTCMonth(),
      refDate.getUTCDate()
    );
    if (dayMs >= current7dStart && dayMs <= todayUtcMs) {
      current7dSeconds += secs;
    } else if (dayMs >= previous7dStart && dayMs < current7dStart) {
      previous7dSeconds += secs;
    }

    const subjName = (s.subject || "Vật lý").trim();
    const sb = subjectBucket.get(subjName) ?? { seconds: 0, sessionsCount: 0 };
    sb.seconds += secs;
    sb.sessionsCount += 1;
    subjectBucket.set(subjName, sb);
  }

  const dailySeries = Array.from(dailyBucket.entries()).map(([date, val]) => ({
    date,
    label: date.slice(5).split("-").reverse().join("/"),
    minutes: val.minutes,
    sessionsCount: val.sessionsCount,
  }));

  // Group into 4 weekly buckets from the last 28 days
  const weeklySeries: Array<{
    weekStart: string;
    label: string;
    minutes: number;
    sessionsCount: number;
  }> = [];
  for (let w = 3; w >= 0; w--) {
    const startMs = todayUtcMs - (w * 7 + 6) * 86_400_000;
    const endMs = todayUtcMs - w * 7 * 86_400_000;
    let wSecs = 0;
    let wCount = 0;
    for (const s of validSessions) {
      const d = new Date(s.ended_at || s.started_at);
      if (Number.isNaN(d.getTime())) continue;
      const ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (ms >= startMs && ms <= endMs) {
        wSecs += Number(s.duration_seconds ?? 0);
        wCount += 1;
      }
    }
    const startIso = new Date(startMs).toISOString().slice(0, 10);
    weeklySeries.push({
      weekStart: startIso,
      label: `Tuần ${4 - w}`,
      minutes: Math.round(wSecs / 60),
      sessionsCount: wCount,
    });
  }

  const bySubject = Array.from(subjectBucket.entries())
    .map(([subject, val]) => {
      const mins = Math.round(val.seconds / 60);
      return {
        subject,
        minutes: mins,
        sessionsCount: val.sessionsCount,
        sharePercent:
          totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0,
      };
    })
    .sort((a, b) => b.minutes - a.minutes);

  const current7dMinutes = Math.round(current7dSeconds / 60);
  const previous7dMinutes = Math.round(previous7dSeconds / 60);
  const deltaMinutes = current7dMinutes - previous7dMinutes;
  const deltaPercent =
    previous7dMinutes > 0
      ? Math.round((deltaMinutes / previous7dMinutes) * 100)
      : null;

  return {
    hasData: validSessions.length > 0,
    totalMinutes,
    totalHours,
    validSessionsCount: validSessions.length,
    averageSessionMinutes:
      validSessions.length > 0
        ? Math.round(totalMinutes / validSessions.length)
        : null,
    dailySeries,
    weeklySeries,
    bySubject,
    periodComparison: {
      current7dMinutes,
      previous7dMinutes,
      deltaMinutes,
      deltaPercent,
      hasComparisonData: current7dMinutes > 0 || previous7dMinutes > 0,
    },
  };
}

export function buildAssessmentAnalytics(params: {
  attempts: RawAssessmentAttemptRow[];
  assessmentMetaMap: Map<
    string,
    { title: string; assessmentType: string; subject: string }
  >;
  masteryRows: RawMasteryRecord[];
  nodeMetaMap: Map<string, { code: string; title: string; subject: string }>;
  subjectFilter?: string | null;
}): AssessmentAnalyticsPayload {
  const {
    attempts,
    assessmentMetaMap,
    masteryRows,
    nodeMetaMap,
    subjectFilter = null,
  } = params;

  const completed = attempts
    .filter((a) => a.status === "graded" || a.status === "submitted")
    .filter((a) => {
      if (!subjectFilter) return true;
      const meta = assessmentMetaMap.get(a.assessment_id);
      const subj = (meta?.subject ?? "Vật lý").trim().toLowerCase();
      return subj === subjectFilter.trim().toLowerCase();
    })
    .sort((a, b) => {
      const ta = new Date(a.submitted_at || a.started_at).getTime();
      const tb = new Date(b.submitted_at || b.started_at).getTime();
      return ta - tb;
    });

  const history = completed.map((a) => {
    const meta = assessmentMetaMap.get(a.assessment_id);
    const score =
      a.score !== null && a.score !== undefined ? Number(a.score) : null;
    const maxScore =
      a.max_score !== null && a.max_score !== undefined
        ? Number(a.max_score)
        : null;
    const scorePercent =
      score !== null && maxScore !== null && maxScore > 0
        ? Math.round((score / maxScore) * 1000) / 10
        : null;

    return {
      attemptId: a.id,
      assessmentId: a.assessment_id,
      title: meta?.title ?? "Bài đánh giá kiến thức",
      assessmentType: meta?.assessmentType ?? "diagnostic",
      subject: meta?.subject ?? "Vật lý",
      score,
      maxScore,
      scorePercent,
      durationSeconds:
        a.duration_seconds !== null && a.duration_seconds !== undefined
          ? Number(a.duration_seconds)
          : null,
      submittedAt: a.submitted_at || a.started_at,
    };
  });

  const validPercents = history
    .map((h) => h.scorePercent)
    .filter((v): v is number => v !== null);

  const averageScorePercent =
    validPercents.length > 0
      ? Math.round(
          (validPercents.reduce((acc, v) => acc + v, 0) / validPercents.length) * 10
        ) / 10
      : null;

  const latestScorePercent =
    validPercents.length > 0 ? validPercents[validPercents.length - 1] : null;
  const bestScorePercent =
    validPercents.length > 0 ? Math.max(...validPercents) : null;

  let trendDirection: AssessmentAnalyticsPayload["trendDirection"] =
    "insufficient_data";
  let trendDeltaPercent: number | null = null;
  if (validPercents.length >= 2) {
    const latest = validPercents[validPercents.length - 1];
    const previous = validPercents[validPercents.length - 2];
    trendDeltaPercent = Math.round((latest - previous) * 10) / 10;
    if (trendDeltaPercent >= 5) trendDirection = "improving";
    else if (trendDeltaPercent <= -5) trendDirection = "declining";
    else trendDirection = "stable";
  }

  const subjectMap = new Map<string, number[]>();
  for (const h of history) {
    if (h.scorePercent === null) continue;
    const list = subjectMap.get(h.subject) ?? [];
    list.push(h.scorePercent);
    subjectMap.set(h.subject, list);
  }
  const bySubject = Array.from(subjectMap.entries()).map(([subject, scores]) => ({
    subject,
    attemptsCount: scores.length,
    averageScorePercent:
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : null,
  }));

  const byTopic = masteryRows
    .filter((m) => Number(m.attempts_count ?? 0) > 0 && m.status !== "not_assessed")
    .filter((m) => {
      if (!subjectFilter) return true;
      const meta = nodeMetaMap.get(m.knowledge_node_id);
      if (!meta) return true;
      return meta.subject.toLowerCase() === subjectFilter.trim().toLowerCase();
    })
    .map((m) => {
      const meta = nodeMetaMap.get(m.knowledge_node_id);
      return {
        knowledgeNodeId: m.knowledge_node_id,
        code: meta?.code ?? "",
        title: meta?.title ?? "Chủ đề kiến thức",
        masteryScore: Number(m.mastery_score ?? 0),
        status: mapSprint4MasteryToKnowledgeMapStatus(m),
        attemptsCount: Number(m.attempts_count ?? 0),
        lastAssessedAt: m.last_assessed_at ?? null,
      };
    })
    .sort((a, b) => a.masteryScore - b.masteryScore);

  return {
    hasData: history.length > 0 || byTopic.length > 0,
    completedCount: history.length,
    averageScorePercent,
    latestScorePercent,
    bestScorePercent,
    trendDirection,
    trendDeltaPercent,
    history: [...history].reverse(),
    bySubject,
    byTopic,
  };
}

export function buildActivityAnalytics(params: {
  events: RawActivityEventRow[];
  sessions: RawStudySessionRow[];
  completedLessonsCount: number;
  completedAssessmentsCount: number;
  practiceRows: Array<{ is_correct: boolean | null; subject: string }>;
  subjectFilter?: string | null;
  now?: Date;
}): ActivityAnalyticsPayload {
  const {
    events,
    sessions,
    completedLessonsCount,
    completedAssessmentsCount,
    practiceRows,
    subjectFilter = null,
    now = new Date(),
  } = params;

  // Deduplicate events by dedup_key (if present) or id
  const seenKeys = new Set<string>();
  const dedupedEvents: RawActivityEventRow[] = [];
  for (const ev of events) {
    if (subjectFilter && ev.subject) {
      if (ev.subject.trim().toLowerCase() !== subjectFilter.trim().toLowerCase()) {
        continue;
      }
    }
    const key = ev.dedup_key ? `d:${ev.dedup_key}` : `id:${ev.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedEvents.push(ev);
  }

  const validSessions = sessions.filter((s) => {
    if (s.status !== "completed" || Number(s.duration_seconds ?? 0) <= 0) {
      return false;
    }
    if (subjectFilter) {
      const subj = (s.subject ?? "Vật lý").trim().toLowerCase();
      if (subj !== subjectFilter.trim().toLowerCase()) return false;
    }
    return true;
  });

  const filteredPractice = practiceRows.filter((p) => {
    if (p.is_correct === null || p.is_correct === undefined) return false;
    if (subjectFilter) {
      return (p.subject || "Vật lý").trim().toLowerCase() === subjectFilter.trim().toLowerCase();
    }
    return true;
  });

  const activeTimestamps = [
    ...dedupedEvents.map((e) => e.occurred_at),
    ...validSessions.map((s) => s.ended_at || s.started_at),
  ];
  const streak = computeConsecutiveStreakFromIsoDates(activeTimestamps, now);

  // Build 84-day (12-week) calendar heatmap
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const cellMap = new Map<string, { eventsCount: number; studySeconds: number }>();
  for (let i = 83; i >= 0; i--) {
    const dayIso = new Date(todayUtcMs - i * 86_400_000).toISOString().slice(0, 10);
    cellMap.set(dayIso, { eventsCount: 0, studySeconds: 0 });
  }

  for (const ev of dedupedEvents) {
    const d = new Date(ev.occurred_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    const cell = cellMap.get(key);
    if (cell) {
      cell.eventsCount += 1;
      cell.studySeconds += Number(ev.duration_seconds ?? 0);
    }
  }

  for (const s of validSessions) {
    const d = new Date(s.ended_at || s.started_at);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    const cell = cellMap.get(key);
    if (cell) {
      // Avoid double counting if study_session_completed event already accounted for this session
      const hasMatchingEvent = seenKeys.has(`d:session:${s.id}`);
      if (!hasMatchingEvent) {
        cell.eventsCount += 1;
        cell.studySeconds += Number(s.duration_seconds ?? 0);
      }
    }
  }

  const heatmap: HeatmapDayCell[] = Array.from(cellMap.entries()).map(
    ([date, val]) => {
      const mins = Math.round(val.studySeconds / 60);
      let intensity: 0 | 1 | 2 | 3 | 4 = 0;
      if (val.eventsCount > 0 || mins > 0) {
        if (mins >= 60 || val.eventsCount >= 4) intensity = 4;
        else if (mins >= 30 || val.eventsCount >= 3) intensity = 3;
        else if (mins >= 15 || val.eventsCount >= 2) intensity = 2;
        else intensity = 1;
      }
      return {
        date,
        eventsCount: val.eventsCount,
        studyMinutes: mins,
        intensity,
      };
    }
  );

  const hasData =
    validSessions.length > 0 ||
    completedLessonsCount > 0 ||
    completedAssessmentsCount > 0 ||
    filteredPractice.length > 0 ||
    dedupedEvents.length > 0;

  return {
    hasData,
    completedSessionsCount: validSessions.length,
    completedLessonsCount,
    completedAssessmentsCount,
    practiceQuestionsCount: filteredPractice.length,
    practiceCorrectCount: filteredPractice.filter((p) => p.is_correct === true).length,
    weeklyAverageSessions:
      validSessions.length > 0
        ? Math.round((validSessions.length / 4) * 10) / 10
        : null,
    activeDaysCount: streak.activeDays.length,
    currentStreakDays: streak.currentStreak,
    longestStreakDays: streak.longestStreak,
    heatmap,
  };
}

async function fetchAnalyticsInputs(supabase: SupabaseClient, userId: string) {
  const [
    sessionsRes,
    eventsRes,
    attemptsRes,
    assessmentsRes,
    curriculaRes,
    masteryRes,
    nodesRes,
    lessonProgressRes,
    practiceRes,
  ] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("id, subject, session_type, status, started_at, ended_at, duration_seconds")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(500),
    supabase
      .from("learning_activity_events")
      .select("id, event_type, subject, duration_seconds, occurred_at, dedup_key")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(1000),
    supabase
      .from("assessment_attempts")
      .select("id, assessment_id, status, score, max_score, duration_seconds, started_at, submitted_at")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(100),
    supabase
      .from("assessments")
      .select("id, curriculum_id, title, assessment_type"),
    supabase.from("curricula").select("id, subject"),
    supabase
      .from("knowledge_mastery")
      .select("knowledge_node_id, curriculum_id, mastery_score, confidence, status, attempts_count, last_assessed_at")
      .eq("user_id", userId),
    supabase.from("knowledge_nodes").select("id, curriculum_id, code, title"),
    supabase
      .from("lesson_progress")
      .select("id, status")
      .eq("user_id", userId)
      .eq("status", "completed"),
    supabase
      .from("ai_practice_sessions")
      .select("is_correct, subject")
      .eq("user_id", userId),
  ]);

  if (sessionsRes.error) {
    throw new StudentHttpError(
      500,
      "ANALYTICS_SESSIONS_FAILED",
      "Không thể tải dữ liệu phiên học."
    );
  }

  const curriculumSubjectMap = new Map<string, string>();
  for (const c of curriculaRes.data ?? []) {
    curriculumSubjectMap.set(String(c.id), String(c.subject));
  }

  const assessmentMetaMap = new Map<
    string,
    { title: string; assessmentType: string; subject: string }
  >();
  for (const a of assessmentsRes.data ?? []) {
    assessmentMetaMap.set(String(a.id), {
      title: String(a.title),
      assessmentType: String(a.assessment_type ?? "diagnostic"),
      subject: curriculumSubjectMap.get(String(a.curriculum_id)) ?? "Vật lý",
    });
  }

  const nodeMetaMap = new Map<
    string,
    { code: string; title: string; subject: string }
  >();
  for (const n of nodesRes.data ?? []) {
    nodeMetaMap.set(String(n.id), {
      code: String(n.code),
      title: String(n.title),
      subject: curriculumSubjectMap.get(String(n.curriculum_id)) ?? "Vật lý",
    });
  }

  return {
    sessions: (sessionsRes.data ?? []) as RawStudySessionRow[],
    events: (eventsRes.data ?? []) as RawActivityEventRow[],
    attempts: (attemptsRes.data ?? []) as RawAssessmentAttemptRow[],
    assessmentMetaMap,
    masteryRows: (masteryRes.data ?? []) as RawMasteryRecord[],
    nodeMetaMap,
    completedLessonsCount: (lessonProgressRes.data ?? []).length,
    practiceRows: (practiceRes.data ?? []) as Array<{
      is_correct: boolean | null;
      subject: string;
    }>,
  };
}

export async function getAnalyticsOverview(
  supabase: SupabaseClient,
  userId: string,
  options: { rangeDays?: number; subjectFilter?: string | null } = {}
): Promise<AnalyticsOverviewPayload> {
  const inputs = await fetchAnalyticsInputs(supabase, userId);
  const studyTime = buildStudyTimeAnalytics({
    sessions: inputs.sessions,
    rangeDays: options.rangeDays ?? 30,
    subjectFilter: options.subjectFilter ?? null,
  });
  const assessments = buildAssessmentAnalytics({
    attempts: inputs.attempts,
    assessmentMetaMap: inputs.assessmentMetaMap,
    masteryRows: inputs.masteryRows,
    nodeMetaMap: inputs.nodeMetaMap,
    subjectFilter: options.subjectFilter ?? null,
  });
  const activity = buildActivityAnalytics({
    events: inputs.events,
    sessions: inputs.sessions,
    completedLessonsCount: inputs.completedLessonsCount,
    completedAssessmentsCount: assessments.completedCount,
    practiceRows: inputs.practiceRows,
    subjectFilter: options.subjectFilter ?? null,
  });

  return {
    subjectFilter: options.subjectFilter ?? null,
    studyTime,
    assessments,
    activity,
  };
}

export async function getStudyTimeAnalytics(
  supabase: SupabaseClient,
  userId: string,
  options: { rangeDays?: number; subjectFilter?: string | null } = {}
): Promise<StudyTimeAnalyticsPayload> {
  const inputs = await fetchAnalyticsInputs(supabase, userId);
  return buildStudyTimeAnalytics({
    sessions: inputs.sessions,
    rangeDays: options.rangeDays ?? 30,
    subjectFilter: options.subjectFilter ?? null,
  });
}

export async function getAssessmentAnalytics(
  supabase: SupabaseClient,
  userId: string,
  options: { subjectFilter?: string | null } = {}
): Promise<AssessmentAnalyticsPayload> {
  const inputs = await fetchAnalyticsInputs(supabase, userId);
  return buildAssessmentAnalytics({
    attempts: inputs.attempts,
    assessmentMetaMap: inputs.assessmentMetaMap,
    masteryRows: inputs.masteryRows,
    nodeMetaMap: inputs.nodeMetaMap,
    subjectFilter: options.subjectFilter ?? null,
  });
}

export async function getActivityAnalytics(
  supabase: SupabaseClient,
  userId: string,
  options: { subjectFilter?: string | null } = {}
): Promise<ActivityAnalyticsPayload> {
  const inputs = await fetchAnalyticsInputs(supabase, userId);
  const assessments = buildAssessmentAnalytics({
    attempts: inputs.attempts,
    assessmentMetaMap: inputs.assessmentMetaMap,
    masteryRows: inputs.masteryRows,
    nodeMetaMap: inputs.nodeMetaMap,
    subjectFilter: options.subjectFilter ?? null,
  });

  return buildActivityAnalytics({
    events: inputs.events,
    sessions: inputs.sessions,
    completedLessonsCount: inputs.completedLessonsCount,
    completedAssessmentsCount: assessments.completedCount,
    practiceRows: inputs.practiceRows,
    subjectFilter: options.subjectFilter ?? null,
  });
}
