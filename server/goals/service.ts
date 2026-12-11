import type { SupabaseClient } from "@supabase/supabase-js";
import type { DailyGoalItem, DailyGoalsPayload } from "../../src/types/student";
import {
  StudentHttpError,
  type ValidatedCreateGoalInput,
  type ValidatedUpdateGoalInput,
} from "../student/validators";
import { evaluateAndSyncAchievements } from "../achievements/service";

function normalizeGoalRow(
  row: Record<string, any>,
  nodeTitleMap?: Map<string, string>
): DailyGoalItem {
  const nodeId = (row.knowledge_node_id as string | null) ?? null;
  const embeddedTitle =
    row.knowledge_node && typeof row.knowledge_node === "object"
      ? (row.knowledge_node.title as string | null) ?? null
      : null;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    goalDate: String(row.goal_date),
    title: String(row.title),
    subject: String(row.subject ?? "Vật lý"),
    curriculumId: (row.curriculum_id as string | null) ?? null,
    knowledgeNodeId: nodeId,
    knowledgeNodeTitle:
      embeddedTitle ?? (nodeId ? nodeTitleMap?.get(nodeId) ?? null : null),
    targetMinutes: Number(row.target_minutes ?? 30),
    completedMinutes: Number(row.completed_minutes ?? 0),
    targetExercises: Number(row.target_exercises ?? 0),
    completedExercises: Number(row.completed_exercises ?? 0),
    status: row.status as DailyGoalItem["status"],
    completedAt: (row.completed_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listDailyGoals(
  supabase: SupabaseClient,
  userId: string,
  todayDate: string = new Date().toISOString().slice(0, 10)
): Promise<DailyGoalsPayload> {
  const { data, error } = await supabase
    .from("daily_learning_goals")
    .select("*")
    .eq("user_id", userId)
    .order("goal_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(120);

  if (error) {
    throw new StudentHttpError(
      500,
      "GOALS_QUERY_FAILED",
      "Không thể tải danh sách mục tiêu học tập."
    );
  }

  const rows = (data ?? []) as Array<Record<string, any>>;
  const nodeIds = Array.from(
    new Set(
      rows
        .map((r) => r.knowledge_node_id as string | null)
        .filter((id): id is string => Boolean(id))
    )
  );

  const nodeTitleMap = new Map<string, string>();
  if (nodeIds.length > 0) {
    const { data: nodes } = await supabase
      .from("knowledge_nodes")
      .select("id, title")
      .in("id", nodeIds);
    for (const n of nodes ?? []) {
      nodeTitleMap.set(String(n.id), String(n.title));
    }
  }

  const goals = rows.map((r) => normalizeGoalRow(r, nodeTitleMap));
  const todayGoals = goals.filter((g) => g.goalDate === todayDate);
  const historyGoals = goals.filter((g) => g.goalDate !== todayDate);

  // Weekly stats (last 7 days inclusive of todayDate)
  const todayTs = new Date(`${todayDate}T00:00:00.000Z`).getTime();
  const weekStartStr = new Date(todayTs - 6 * 86_400_000).toISOString().slice(0, 10);
  const weeklyGoals = goals.filter(
    (g) => g.goalDate >= weekStartStr && g.goalDate <= todayDate && g.status !== "CANCELLED"
  );
  const weeklyCompleted = weeklyGoals.filter((g) => g.status === "COMPLETED");

  return {
    todayDate,
    goals,
    todayGoals,
    historyGoals,
    weeklyStats: {
      totalGoals: weeklyGoals.length,
      completedGoals: weeklyCompleted.length,
      completionRatePercent:
        weeklyGoals.length > 0
          ? Math.round((weeklyCompleted.length / weeklyGoals.length) * 100)
          : null,
      totalCompletedMinutes: weeklyGoals.reduce(
        (acc, g) => acc + g.completedMinutes,
        0
      ),
      totalCompletedExercises: weeklyGoals.reduce(
        (acc, g) => acc + g.completedExercises,
        0
      ),
    },
  };
}

export async function createDailyGoal(
  supabase: SupabaseClient,
  userId: string,
  input: ValidatedCreateGoalInput
): Promise<DailyGoalItem> {
  if (input.knowledge_node_id) {
    const { data: node } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id")
      .eq("id", input.knowledge_node_id)
      .maybeSingle();

    if (!node) {
      throw new StudentHttpError(
        400,
        "INVALID_KNOWLEDGE_NODE",
        "Chủ đề kiến thức được chọn không tồn tại."
      );
    }
    if (!input.curriculum_id && node.curriculum_id) {
      input.curriculum_id = String(node.curriculum_id);
    }
  }

  const { data, error } = await supabase
    .from("daily_learning_goals")
    .insert({
      user_id: userId,
      goal_date: input.goal_date,
      title: input.title,
      subject: input.subject,
      curriculum_id: input.curriculum_id,
      knowledge_node_id: input.knowledge_node_id,
      target_minutes: input.target_minutes,
      completed_minutes: 0,
      target_exercises: input.target_exercises,
      completed_exercises: 0,
      status: "PENDING",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new StudentHttpError(
      500,
      "GOAL_CREATE_FAILED",
      "Không thể tạo mục tiêu học tập mới."
    );
  }

  return normalizeGoalRow(data as Record<string, any>);
}

export async function updateDailyGoal(
  supabase: SupabaseClient,
  userId: string,
  goalId: string,
  patch: ValidatedUpdateGoalInput
): Promise<DailyGoalItem> {
  const { data: existing, error: fetchErr } = await supabase
    .from("daily_learning_goals")
    .select("*")
    .eq("id", goalId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new StudentHttpError(404, "GOAL_NOT_FOUND", "Không tìm thấy mục tiêu học tập.");
  }

  if (String(existing.user_id) !== userId) {
    throw new StudentHttpError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền chỉnh sửa mục tiêu của học sinh khác."
    );
  }

  const updatePayload: Record<string, unknown> = { ...patch };

  if (patch.status === "COMPLETED" && existing.status !== "COMPLETED") {
    updatePayload.completed_at = new Date().toISOString();
    if (
      patch.completed_minutes === undefined &&
      Number(existing.completed_minutes ?? 0) === 0
    ) {
      updatePayload.completed_minutes = Number(
        patch.target_minutes ?? existing.target_minutes ?? 0
      );
    }
  } else if (patch.status && patch.status !== "COMPLETED") {
    updatePayload.completed_at = null;
  }

  const { data: updated, error: updateErr } = await supabase
    .from("daily_learning_goals")
    .update(updatePayload)
    .eq("id", goalId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (updateErr || !updated) {
    throw new StudentHttpError(
      500,
      "GOAL_UPDATE_FAILED",
      "Không thể cập nhật mục tiêu học tập."
    );
  }

  // Record deduplicated completion activity event & evaluate achievements ONLY when genuinely marked COMPLETED
  if (updated.status === "COMPLETED" && existing.status !== "COMPLETED") {
    await supabase.from("learning_activity_events").upsert(
      {
        user_id: userId,
        event_type: "goal_completed",
        subject: String(updated.subject ?? "Vật lý"),
        curriculum_id: updated.curriculum_id ?? null,
        knowledge_node_id: updated.knowledge_node_id ?? null,
        reference_id: goalId,
        duration_seconds: Math.min(28800, Number(updated.completed_minutes ?? 0) * 60),
        dedup_key: `goal:${goalId}`,
        occurred_at: String(updated.completed_at ?? new Date().toISOString()),
        metadata: { title: updated.title },
      },
      { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
    );

    await evaluateAndSyncAchievements(supabase, userId);
  }

  return normalizeGoalRow(updated as Record<string, any>);
}

export async function deleteDailyGoal(
  supabase: SupabaseClient,
  userId: string,
  goalId: string
): Promise<{ deletedId: string }> {
  const { data: existing } = await supabase
    .from("daily_learning_goals")
    .select("id, user_id")
    .eq("id", goalId)
    .maybeSingle();

  if (!existing) {
    throw new StudentHttpError(404, "GOAL_NOT_FOUND", "Không tìm thấy mục tiêu để xóa.");
  }

  if (String(existing.user_id) !== userId) {
    throw new StudentHttpError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền xóa mục tiêu của học sinh khác."
    );
  }

  const { error } = await supabase
    .from("daily_learning_goals")
    .delete()
    .eq("id", goalId)
    .eq("user_id", userId);

  if (error) {
    throw new StudentHttpError(
      500,
      "GOAL_DELETE_FAILED",
      "Không thể xóa mục tiêu học tập."
    );
  }

  return { deletedId: goalId };
}
