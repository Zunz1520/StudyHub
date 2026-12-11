import type { SupabaseClient } from "@supabase/supabase-js";
import type { KnowledgeNodeType } from "../../src/types/diagnosis";
import type {
  KnowledgeMapNodeItem,
  KnowledgeMapStatus,
  LearningPathItemStatus,
  LearningPathPayload,
  LearningPathStepItem,
  LearningPathTaskType,
} from "../../src/types/student";
import { StudentHttpError } from "../student/validators";
import { getStudentKnowledgeMap } from "../knowledge-map/service";
import { evaluateAndSyncAchievements } from "../achievements/service";

export interface PlannedLearningPathStep {
  knowledgeNodeId: string;
  taskType: LearningPathTaskType;
  priorityOrder: number;
  reason: string;
  prerequisiteNodeIds: string[];
  sourceRecommendationId: string | null;
}

/**
 * Pure deterministic learning path planner that strictly honors `knowledge_prerequisites`
 * and Sprint 4 `knowledge_mastery`:
 * - Never schedules topic B before missing or unmastered prerequisite A.
 * - Never fabricates mastery scores; relies on explicit `mapStatus`.
 */
export function buildPrerequisiteRespectingLearningPath(params: {
  nodes: KnowledgeMapNodeItem[];
  recommendations?: Array<{
    id: string;
    topic_id: string | null;
    priority: string;
    reason: string;
  }>;
  maxSteps?: number;
}): PlannedLearningPathStep[] {
  const { nodes, recommendations = [], maxSteps = 10 } = params;
  if (nodes.length === 0) return [];

  const nodeById = new Map<string, KnowledgeMapNodeItem>();
  for (const n of nodes) nodeById.set(n.id, n);

  const recByNodeId = new Map<string, { id: string; priority: string; reason: string }>();
  for (const r of recommendations) {
    if (r.topic_id && !recByNodeId.has(r.topic_id)) {
      recByNodeId.set(r.topic_id, {
        id: r.id,
        priority: r.priority,
        reason: r.reason,
      });
    }
  }

  // Focus on actionable study nodes (lessons, topics, concepts; fallback to chapters if tree is shallow)
  const actionableNodes = nodes.filter(
    (n) =>
      n.nodeType === "lesson" ||
      n.nodeType === "topic" ||
      n.nodeType === "concept" ||
      n.nodeType === "skill"
  );
  const candidatePool = actionableNodes.length > 0 ? actionableNodes : nodes;

  const isMasteredOrSufficient = (status: KnowledgeMapStatus) =>
    status === "PROFICIENT";

  // Rank target nodes: active recommendations & NEEDS_REVIEW first, then DEVELOPING / INSUFFICIENT_DATA, then NOT_ASSESSED
  const scoredCandidates = candidatePool
    .filter((n) => !isMasteredOrSufficient(n.mapStatus))
    .map((n) => {
      const rec = recByNodeId.get(n.id);
      let urgency = 0;
      if (rec) urgency += rec.priority === "high" ? 500 : 350;
      if (n.mapStatus === "NEEDS_REVIEW") urgency += 300;
      else if (n.mapStatus === "INSUFFICIENT_DATA") urgency += 220;
      else if (n.mapStatus === "DEVELOPING") urgency += 180;
      else if (n.lessonStatus === "in_progress") urgency += 150;
      else urgency += 100;

      // Prefer earlier curriculum order on tie
      const orderScore = n.depth * 1000 + n.sortOrder;
      return { node: n, urgency, orderScore };
    })
    .sort((a, b) => {
      if (b.urgency !== a.urgency) return b.urgency - a.urgency;
      return a.orderScore - b.orderScore;
    });

  const planned: PlannedLearningPathStep[] = [];
  const scheduledSet = new Set<string>();
  const visitingSet = new Set<string>();

  const determineTaskTypeAndReason = (
    node: KnowledgeMapNodeItem,
    isPrereqInjection: boolean
  ): { taskType: LearningPathTaskType; reason: string } => {
    const rec = recByNodeId.get(node.id);
    if (isPrereqInjection) {
      if (node.mapStatus === "NEEDS_REVIEW") {
        return {
          taskType: "PREREQUISITE",
          reason: `Kiến thức tiên quyết "${node.title}" đang ở mức Cần ôn lại (${node.masteryScore ?? 0}%). Cần củng cố trước khi học chủ đề tiếp theo.`,
        };
      }
      return {
        taskType: "PREREQUISITE",
        reason: `Là kiến thức tiên quyết bắt buộc trước khi tiếp tục các chủ đề phụ thuộc.`,
      };
    }

    if (node.mapStatus === "NEEDS_REVIEW") {
      return {
        taskType: "REVIEW",
        reason:
          rec?.reason ||
          `Mức làm chủ hiện tại đạt ${node.masteryScore ?? 0}% (Cần ôn lại). Nên ôn tập trọng tâm và sửa lỗi sai trước.`,
      };
    }
    if (node.mapStatus === "INSUFFICIENT_DATA") {
      return {
        taskType: "ASSESS",
        reason: `Chưa đủ dữ liệu đánh giá (${node.attemptsCount} lượt). Làm thêm bài kiểm tra ngắn để xác định chính xác mức độ làm chủ.`,
      };
    }
    if (node.mapStatus === "DEVELOPING") {
      return {
        taskType: "PRACTICE",
        reason: `Đã đạt ${node.masteryScore ?? 0}% (Đang tiến bộ). Luyện tập thêm bài tập vận dụng để đạt mức Thành thạo.`,
      };
    }
    return {
      taskType: "LEARN",
      reason:
        node.lessonStatus === "in_progress"
          ? `Tiếp tục hoàn thành nội dung đang học dở (${Math.round(node.lessonProgressPercent)}%).`
          : `Chủ đề chưa được đánh giá — học lý thuyết trọng tâm và làm bài kiểm tra đầu vào.`,
    };
  };

  const scheduleWithPrerequisites = (
    node: KnowledgeMapNodeItem,
    isPrereqInjection: boolean
  ) => {
    if (planned.length >= maxSteps) return;
    if (scheduledSet.has(node.id) || visitingSet.has(node.id)) return;
    if (isMasteredOrSufficient(node.mapStatus)) return;

    visitingSet.add(node.id);

    // First schedule any missing/unmastered prerequisites recursively
    const unmetPrereqs = node.prerequisiteIds
      .map((pid) => nodeById.get(pid))
      .filter(
        (p): p is KnowledgeMapNodeItem =>
          Boolean(p) && !isMasteredOrSufficient(p!.mapStatus)
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const prereq of unmetPrereqs) {
      scheduleWithPrerequisites(prereq, true);
      if (planned.length >= maxSteps) break;
    }

    visitingSet.delete(node.id);

    if (planned.length >= maxSteps || scheduledSet.has(node.id)) return;

    const { taskType, reason } = determineTaskTypeAndReason(
      node,
      isPrereqInjection
    );
    scheduledSet.add(node.id);

    planned.push({
      knowledgeNodeId: node.id,
      taskType,
      priorityOrder: planned.length + 1,
      reason,
      prerequisiteNodeIds: node.prerequisiteIds,
      sourceRecommendationId: recByNodeId.get(node.id)?.id ?? null,
    });
  };

  for (const candidate of scoredCandidates) {
    if (planned.length >= maxSteps) break;
    scheduleWithPrerequisites(candidate.node, false);
  }

  return planned;
}

async function hydrateLearningPathPayload(
  supabase: SupabaseClient,
  userId: string,
  pathRow: Record<string, any>
): Promise<LearningPathPayload> {
  const curriculumId = (pathRow.curriculum_id as string | null) ?? null;

  const [{ data: itemsData, error: itemsErr }, knowledgeMap] = await Promise.all([
    supabase
      .from("learning_path_items")
      .select("*")
      .eq("path_id", pathRow.id)
      .eq("user_id", userId)
      .order("priority_order", { ascending: true }),
    getStudentKnowledgeMap(supabase, userId, { curriculumId }),
  ]);

  if (itemsErr) {
    throw new StudentHttpError(
      500,
      "LEARNING_PATH_ITEMS_FAILED",
      "Không thể tải các bước trong lộ trình học tập."
    );
  }

  const nodeById = new Map(knowledgeMap.flatNodes.map((n) => [n.id, n]));

  const items: LearningPathStepItem[] = (itemsData ?? []).map((row: any) => {
    const node = nodeById.get(String(row.knowledge_node_id));
    const prereqIds = Array.isArray(row.prerequisite_node_ids)
      ? row.prerequisite_node_ids.map(String)
      : node?.prerequisiteIds ?? [];

    return {
      id: String(row.id),
      pathId: String(row.path_id),
      curriculumId: (row.curriculum_id as string | null) ?? curriculumId,
      knowledgeNodeId: String(row.knowledge_node_id),
      nodeCode: node?.code ?? "",
      nodeTitle: node?.title ?? "Chủ đề học tập",
      nodeType: (node?.nodeType ?? "topic") as KnowledgeNodeType,
      taskType: row.task_type as LearningPathTaskType,
      priorityOrder: Number(row.priority_order),
      reason: String(row.reason),
      prerequisiteNodeIds: prereqIds,
      prerequisiteNodes: prereqIds
        .map((pid: string) => nodeById.get(pid))
        .filter((p): p is KnowledgeMapNodeItem => Boolean(p))
        .map((p) => ({
          id: p.id,
          code: p.code,
          title: p.title,
          mapStatus: p.mapStatus,
        })),
      status: row.status as LearningPathItemStatus,
      aiExplanation: (row.ai_explanation as string | null) ?? null,
      mapStatus: node?.mapStatus ?? "NOT_ASSESSED",
      masteryScore: node?.masteryScore ?? null,
      completedAt: (row.completed_at as string | null) ?? null,
    };
  });

  const completedSteps = items.filter((i) => i.status === "COMPLETED").length;
  const totalSteps = items.length;

  return {
    hasPath: true,
    path: {
      id: String(pathRow.id),
      curriculumId,
      curriculumTitle: knowledgeMap.curriculum?.title ?? null,
      subject: String(pathRow.subject ?? knowledgeMap.curriculum?.subject ?? "Vật lý"),
      grade: Number(pathRow.grade ?? knowledgeMap.curriculum?.grade ?? 10),
      textbookSeries: String(
        pathRow.textbook_series ??
          knowledgeMap.curriculum?.textbookSeries ??
          "GDPT 2018 – Kết nối tri thức"
      ),
      generatedAt: String(pathRow.generated_at),
      totalSteps,
      completedSteps,
      progressPercent:
        totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0,
    },
    items,
    prerequisitesEnforced: true,
    generationMessage:
      items.length > 0
        ? "Lộ trình được sắp xếp ưu tiên kiến thức tiên quyết và lỗ hổng từ Chẩn đoán."
        : "Tất cả chủ đề trong chương trình hiện tại đều đã đạt mức Thành thạo.",
  };
}

export async function getActiveLearningPath(
  supabase: SupabaseClient,
  userId: string,
  curriculumId?: string | null
): Promise<LearningPathPayload> {
  let query = supabase
    .from("learning_paths")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("generated_at", { ascending: false })
    .limit(1);

  if (curriculumId) {
    query = query.eq("curriculum_id", curriculumId);
  }

  const { data, error } = await query;
  if (error) {
    throw new StudentHttpError(
      500,
      "LEARNING_PATH_QUERY_FAILED",
      "Không thể tải lộ trình học tập."
    );
  }

  const active = (data ?? [])[0] as Record<string, any> | undefined;
  if (!active) {
    return {
      hasPath: false,
      path: null,
      items: [],
      prerequisitesEnforced: true,
      generationMessage:
        "Bạn chưa tạo lộ trình học tập cá nhân hóa. Nhấn 'Tạo lộ trình' để hệ thống xây dựng thứ tự học theo cây tiên quyết.",
    };
  }

  return hydrateLearningPathPayload(supabase, userId, active);
}

export async function generatePersonalizedLearningPath(
  supabase: SupabaseClient,
  userId: string,
  options: { curriculumId?: string | null; subject?: string | null; grade?: number | null } = {}
): Promise<LearningPathPayload> {
  const knowledgeMap = await getStudentKnowledgeMap(supabase, userId, options);
  if (!knowledgeMap.curriculum) {
    throw new StudentHttpError(
      400,
      "NO_ACTIVE_CURRICULUM",
      "Chưa có chương trình học phù hợp để tạo lộ trình."
    );
  }

  const { data: recsData } = await supabase
    .from("learning_recommendations")
    .select("id, topic_id, priority, reason")
    .eq("user_id", userId)
    .eq("status", "active");

  const plannedSteps = buildPrerequisiteRespectingLearningPath({
    nodes: knowledgeMap.flatNodes,
    recommendations: (recsData ?? []) as Array<{
      id: string;
      topic_id: string | null;
      priority: string;
      reason: string;
    }>,
    maxSteps: 10,
  });

  // Archive previous active learning paths for this user + curriculum
  await supabase
    .from("learning_paths")
    .update({ status: "archived" })
    .eq("user_id", userId)
    .eq("curriculum_id", knowledgeMap.curriculum.id)
    .eq("status", "active");

  const { data: createdPath, error: pathErr } = await supabase
    .from("learning_paths")
    .insert({
      user_id: userId,
      curriculum_id: knowledgeMap.curriculum.id,
      subject: knowledgeMap.curriculum.subject,
      grade: knowledgeMap.curriculum.grade,
      textbook_series: knowledgeMap.curriculum.textbookSeries,
      status: "active",
      generation_summary: {
        total_nodes: knowledgeMap.summary.totalNodes,
        needs_review: knowledgeMap.summary.needsReview,
        developing: knowledgeMap.summary.developing,
        proficient: knowledgeMap.summary.proficient,
        planned_steps: plannedSteps.length,
      },
      generated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (pathErr || !createdPath) {
    throw new StudentHttpError(
      500,
      "LEARNING_PATH_CREATE_FAILED",
      "Không thể lưu lộ trình học tập mới."
    );
  }

  if (plannedSteps.length > 0) {
    const inserts = plannedSteps.map((step) => ({
      path_id: createdPath.id,
      user_id: userId,
      curriculum_id: knowledgeMap.curriculum!.id,
      knowledge_node_id: step.knowledgeNodeId,
      task_type: step.taskType,
      priority_order: step.priorityOrder,
      reason: step.reason,
      prerequisite_node_ids: step.prerequisiteNodeIds,
      status: "PENDING",
      source_recommendation_id: step.sourceRecommendationId,
    }));

    const { error: itemsErr } = await supabase
      .from("learning_path_items")
      .insert(inserts);

    if (itemsErr) {
      throw new StudentHttpError(
        500,
        "LEARNING_PATH_ITEMS_INSERT_FAILED",
        "Không thể tạo các chặng học tập trong lộ trình."
      );
    }
  }

  return hydrateLearningPathPayload(supabase, userId, createdPath);
}

export async function updateLearningPathItemStatus(
  supabase: SupabaseClient,
  userId: string,
  itemId: string,
  status: LearningPathItemStatus
): Promise<LearningPathStepItem> {
  const { data: existing, error: fetchErr } = await supabase
    .from("learning_path_items")
    .select("*")
    .eq("id", itemId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new StudentHttpError(404, "PATH_ITEM_NOT_FOUND", "Không tìm thấy bước học tập.");
  }

  if (String(existing.user_id) !== userId) {
    throw new StudentHttpError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền cập nhật lộ trình của học sinh khác."
    );
  }

  const completedAt = status === "COMPLETED" ? new Date().toISOString() : null;
  const { data: updated, error: updateErr } = await supabase
    .from("learning_path_items")
    .update({
      status,
      completed_at: completedAt,
    })
    .eq("id", itemId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (updateErr || !updated) {
    throw new StudentHttpError(
      500,
      "PATH_ITEM_UPDATE_FAILED",
      "Không thể cập nhật trạng thái bước học tập."
    );
  }

  if (status === "COMPLETED" && existing.status !== "COMPLETED") {
    await supabase.from("learning_activity_events").upsert(
      {
        user_id: userId,
        event_type: "path_item_completed",
        curriculum_id: existing.curriculum_id ?? null,
        knowledge_node_id: existing.knowledge_node_id,
        reference_id: itemId,
        duration_seconds: 0,
        dedup_key: `path_item:${itemId}`,
        occurred_at: completedAt ?? new Date().toISOString(),
        metadata: { task_type: existing.task_type },
      },
      { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
    );

    await evaluateAndSyncAchievements(supabase, userId);
  }

  return {
    id: String(updated.id),
    pathId: String(updated.path_id),
    curriculumId: (updated.curriculum_id as string | null) ?? null,
    knowledgeNodeId: String(updated.knowledge_node_id),
    nodeCode: "",
    nodeTitle: "",
    nodeType: "topic",
    taskType: updated.task_type as LearningPathTaskType,
    priorityOrder: Number(updated.priority_order),
    reason: String(updated.reason),
    prerequisiteNodeIds: Array.isArray(updated.prerequisite_node_ids)
      ? updated.prerequisite_node_ids.map(String)
      : [],
    prerequisiteNodes: [],
    status: updated.status as LearningPathItemStatus,
    aiExplanation: (updated.ai_explanation as string | null) ?? null,
    mapStatus: "NOT_ASSESSED",
    masteryScore: null,
    completedAt: (updated.completed_at as string | null) ?? null,
  };
}
