import type { SupabaseClient } from "@supabase/supabase-js";
import type { KnowledgeNodeType, MasteryStatus } from "../../src/types/diagnosis";
import type {
  KnowledgeMapNodeItem,
  KnowledgeMapPayload,
  KnowledgeMapStatus,
  KnowledgeMapTopicDetailPayload,
} from "../../src/types/student";
import { StudentHttpError } from "../student/validators";

export interface RawMasteryRecord {
  knowledge_node_id: string;
  curriculum_id: string;
  mastery_score: number;
  confidence: number;
  status: MasteryStatus;
  attempts_count: number;
  last_assessed_at: string | null;
}

export function mapSprint4MasteryToKnowledgeMapStatus(
  record: RawMasteryRecord | null | undefined
): KnowledgeMapStatus {
  if (!record) return "NOT_ASSESSED";
  const attempts = Number(record.attempts_count ?? 0);
  if (record.status === "not_assessed" || attempts <= 0) {
    return "NOT_ASSESSED";
  }
  const confidence = Number(record.confidence ?? 0);
  if (record.status === "insufficient_evidence" || confidence < 0.5 || attempts < 2) {
    return "INSUFFICIENT_DATA";
  }
  if (record.status === "needs_review") return "NEEDS_REVIEW";
  if (record.status === "developing") return "DEVELOPING";
  if (record.status === "mastered") return "PROFICIENT";
  return "NOT_ASSESSED";
}

export function buildKnowledgeMapTree(
  nodes: KnowledgeMapNodeItem[]
): KnowledgeMapNodeItem[] {
  const map = new Map<string, KnowledgeMapNodeItem>();
  for (const node of nodes) {
    map.set(node.id, { ...node, children: [] });
  }

  const roots: KnowledgeMapNodeItem[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (items: KnowledgeMapNodeItem[]) => {
    items.sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.code.localeCompare(b.code);
    });
    for (const item of items) {
      if (item.children.length > 0) sortRecursive(item.children);
    }
  };
  sortRecursive(roots);

  return roots;
}

async function resolveTargetCurriculum(
  supabase: SupabaseClient,
  userId: string,
  filters: { curriculumId?: string | null; subject?: string | null; grade?: number | null }
) {
  const { data: curriculaData, error: currErr } = await supabase
    .from("curricula")
    .select("id, code, title, subject, grade, textbook_series, is_active")
    .eq("is_active", true)
    .order("grade", { ascending: true })
    .order("title", { ascending: true });

  if (currErr) {
    throw new StudentHttpError(
      500,
      "CURRICULA_QUERY_FAILED",
      "Không thể tải danh sách chương trình học."
    );
  }

  const available = (curriculaData ?? []).map((c: any) => ({
    id: String(c.id),
    code: String(c.code),
    title: String(c.title),
    subject: String(c.subject),
    grade: Number(c.grade),
    textbookSeries: String(c.textbook_series ?? "GDPT 2018 – Kết nối tri thức"),
  }));

  if (available.length === 0) {
    return { selected: null, available: [] };
  }

  if (filters.curriculumId) {
    const exact = available.find((c) => c.id === filters.curriculumId);
    if (exact) return { selected: exact, available };
  }

  if (filters.subject || filters.grade) {
    const filtered = available.find(
      (c) =>
        (!filters.subject || c.subject.toLowerCase() === filters.subject.toLowerCase()) &&
        (!filters.grade || c.grade === filters.grade)
    );
    if (filtered) return { selected: filtered, available };
  }

  const { data: learningProfile } = await supabase
    .from("student_learning_profiles")
    .select("preferred_curriculum_id, current_grade")
    .eq("user_id", userId)
    .maybeSingle();

  if (learningProfile?.preferred_curriculum_id) {
    const preferred = available.find(
      (c) => c.id === String(learningProfile.preferred_curriculum_id)
    );
    if (preferred) return { selected: preferred, available };
  }

  const physicsPilot =
    available.find((c) => c.subject === "Vật lý" && c.grade === 10) ?? available[0];

  return { selected: physicsPilot, available };
}

export async function getStudentKnowledgeMap(
  supabase: SupabaseClient,
  userId: string,
  filters: { curriculumId?: string | null; subject?: string | null; grade?: number | null } = {}
): Promise<KnowledgeMapPayload> {
  const { selected, available } = await resolveTargetCurriculum(
    supabase,
    userId,
    filters
  );

  if (!selected) {
    return {
      curriculum: null,
      availableCurricula: [],
      summary: {
        totalNodes: 0,
        notAssessed: 0,
        insufficientData: 0,
        needsReview: 0,
        developing: 0,
        proficient: 0,
        averageMasteryPercent: null,
      },
      tree: [],
      flatNodes: [],
    };
  }

  const [nodesRes, prereqsRes, masteryRes, lessonProgressRes] = await Promise.all([
    supabase
      .from("knowledge_nodes")
      .select("*")
      .eq("curriculum_id", selected.id)
      .eq("is_active", true)
      .order("depth", { ascending: true })
      .order("sort_order", { ascending: true }),
    supabase
      .from("knowledge_prerequisites")
      .select("knowledge_node_id, prerequisite_node_id")
      .eq("curriculum_id", selected.id),
    supabase
      .from("knowledge_mastery")
      .select("*")
      .eq("user_id", userId)
      .eq("curriculum_id", selected.id),
    supabase
      .from("lesson_progress")
      .select("knowledge_node_id, status, progress_percent")
      .eq("user_id", userId)
      .eq("curriculum_id", selected.id),
  ]);

  if (nodesRes.error) {
    throw new StudentHttpError(
      500,
      "KNOWLEDGE_NODES_QUERY_FAILED",
      "Không thể tải cây kiến thức cho chương trình học này."
    );
  }

  const prereqByNode = new Map<string, string[]>();
  for (const edge of prereqsRes.data ?? []) {
    const nodeId = String(edge.knowledge_node_id);
    const list = prereqByNode.get(nodeId) ?? [];
    list.push(String(edge.prerequisite_node_id));
    prereqByNode.set(nodeId, list);
  }

  const masteryByNode = new Map<string, RawMasteryRecord>();
  for (const m of masteryRes.data ?? []) {
    masteryByNode.set(String(m.knowledge_node_id), {
      knowledge_node_id: String(m.knowledge_node_id),
      curriculum_id: String(m.curriculum_id),
      mastery_score: Number(m.mastery_score ?? 0),
      confidence: Number(m.confidence ?? 0),
      status: m.status as MasteryStatus,
      attempts_count: Number(m.attempts_count ?? 0),
      last_assessed_at: (m.last_assessed_at as string | null) ?? null,
    });
  }

  const progressByNode = new Map<
    string,
    { status: "not_started" | "in_progress" | "completed"; progressPercent: number }
  >();
  for (const lp of lessonProgressRes.data ?? []) {
    progressByNode.set(String(lp.knowledge_node_id), {
      status: lp.status as "not_started" | "in_progress" | "completed",
      progressPercent: Number(lp.progress_percent ?? 0),
    });
  }

  const flatNodes: KnowledgeMapNodeItem[] = (nodesRes.data ?? []).map((n: any) => {
    const nodeId = String(n.id);
    const mastery = masteryByNode.get(nodeId);
    const mapStatus = mapSprint4MasteryToKnowledgeMapStatus(mastery);
    const lp = progressByNode.get(nodeId);
    const prereqIds = Array.from(
      new Set([
        ...((Array.isArray(n.prerequisite_node_ids)
          ? n.prerequisite_node_ids.map(String)
          : []) as string[]),
        ...(prereqByNode.get(nodeId) ?? []),
      ])
    );

    return {
      id: nodeId,
      curriculumId: String(n.curriculum_id),
      parentId: (n.parent_id as string | null) ?? null,
      code: String(n.code),
      title: String(n.title ?? n.name ?? "Chủ đề"),
      nodeType: n.node_type as KnowledgeNodeType,
      depth: Number(n.depth ?? 0),
      sortOrder: Number(n.sort_order ?? 0),
      description: (n.description ?? n.summary ?? null) as string | null,
      learningObjectives: Array.isArray(n.learning_objectives)
        ? n.learning_objectives.map(String)
        : [],
      prerequisiteIds: prereqIds,
      masteryScore:
        mastery && mapStatus !== "NOT_ASSESSED" ? mastery.mastery_score : null,
      confidence:
        mastery && mapStatus !== "NOT_ASSESSED" ? mastery.confidence : null,
      attemptsCount: mastery ? mastery.attempts_count : 0,
      rawMasteryStatus: mastery?.status ?? "not_assessed",
      mapStatus,
      lessonStatus: lp?.status ?? "not_started",
      lessonProgressPercent: lp?.progressPercent ?? 0,
      lastAssessedAt: mastery?.last_assessed_at ?? null,
      children: [],
    };
  });

  const assessedScores = flatNodes
    .filter((n) => n.masteryScore !== null && n.mapStatus !== "INSUFFICIENT_DATA")
    .map((n) => n.masteryScore as number);

  const summary = {
    totalNodes: flatNodes.length,
    notAssessed: flatNodes.filter((n) => n.mapStatus === "NOT_ASSESSED").length,
    insufficientData: flatNodes.filter((n) => n.mapStatus === "INSUFFICIENT_DATA").length,
    needsReview: flatNodes.filter((n) => n.mapStatus === "NEEDS_REVIEW").length,
    developing: flatNodes.filter((n) => n.mapStatus === "DEVELOPING").length,
    proficient: flatNodes.filter((n) => n.mapStatus === "PROFICIENT").length,
    averageMasteryPercent:
      assessedScores.length > 0
        ? Math.round(
            (assessedScores.reduce((a, b) => a + b, 0) / assessedScores.length) * 10
          ) / 10
        : null,
  };

  return {
    curriculum: selected,
    availableCurricula: available,
    summary,
    tree: buildKnowledgeMapTree(flatNodes),
    flatNodes,
  };
}

export async function getKnowledgeMapTopicDetail(
  supabase: SupabaseClient,
  userId: string,
  nodeId: string
): Promise<KnowledgeMapTopicDetailPayload> {
  const { data: nodeRow, error: nodeErr } = await supabase
    .from("knowledge_nodes")
    .select("*")
    .eq("id", nodeId)
    .maybeSingle();

  if (nodeErr || !nodeRow) {
    throw new StudentHttpError(
      404,
      "KNOWLEDGE_NODE_NOT_FOUND",
      "Không tìm thấy chủ đề kiến thức."
    );
  }

  const curriculumId = String(nodeRow.curriculum_id);
  const fullMap = await getStudentKnowledgeMap(supabase, userId, { curriculumId });
  const targetNode = fullMap.flatNodes.find((n) => n.id === nodeId);

  if (!targetNode) {
    throw new StudentHttpError(
      404,
      "KNOWLEDGE_NODE_NOT_FOUND",
      "Chủ đề kiến thức không còn hoạt động trong chương trình."
    );
  }

  const nodeById = new Map(fullMap.flatNodes.map((n) => [n.id, n]));
  const prerequisites = targetNode.prerequisiteIds
    .map((pid) => nodeById.get(pid))
    .filter((n): n is KnowledgeMapNodeItem => Boolean(n))
    .map((n) => ({
      id: n.id,
      code: n.code,
      title: n.title,
      mapStatus: n.mapStatus,
      masteryScore: n.masteryScore,
    }));

  const dependents = fullMap.flatNodes
    .filter((n) => n.prerequisiteIds.includes(nodeId))
    .map((n) => ({
      id: n.id,
      code: n.code,
      title: n.title,
      mapStatus: n.mapStatus,
    }));

  const { data: objectivesData } = await supabase
    .from("learning_objectives")
    .select("id, code, description, cognitive_level, sort_order")
    .eq("knowledge_node_id", nodeId)
    .order("sort_order", { ascending: true });

  const missingPrereqs = prerequisites.filter(
    (p) => p.mapStatus !== "PROFICIENT" && p.mapStatus !== "DEVELOPING"
  );

  let recommendation =
    "Bạn có thể bắt đầu ôn tập mục tiêu cần đạt và làm bài kiểm tra ngắn để cập nhật mức độ làm chủ.";
  if (missingPrereqs.length > 0) {
    recommendation = `Nên củng cố kiến thức tiên quyết (${missingPrereqs
      .map((p) => p.title)
      .join(", ")}) trước khi học sâu chủ đề này.`;
  } else if (targetNode.mapStatus === "NEEDS_REVIEW") {
    recommendation =
      "Chủ đề đang ở mức Cần ôn lại. Hãy xem lại phần lý thuyết trọng tâm và luyện tập cùng Gia sư AI.";
  } else if (targetNode.mapStatus === "INSUFFICIENT_DATA") {
    recommendation =
      "Chủ đề mới có ít lượt kiểm tra (dưới 2 lượt hoặc độ tin cậy thấp). Hãy làm thêm bài chẩn đoán để đánh giá chính xác.";
  } else if (targetNode.mapStatus === "DEVELOPING") {
    recommendation =
      "Bạn đã nắm kiến thức nền tảng của chủ đề. Hãy luyện thêm bài tập vận dụng để đạt mức Thành thạo.";
  } else if (targetNode.mapStatus === "PROFICIENT") {
    recommendation =
      "Bạn đã làm chủ tốt chủ đề này. Có thể chuyển sang các chủ đề kế tiếp hoặc làm bài tổng hợp.";
  }

  return {
    node: targetNode,
    prerequisites,
    dependents,
    structuredObjectives: (objectivesData ?? []).map((o: any) => ({
      id: String(o.id),
      code: String(o.code),
      description: String(o.description),
      cognitiveLevel: String(o.cognitive_level ?? "comprehension"),
    })),
    recommendation,
  };
}
