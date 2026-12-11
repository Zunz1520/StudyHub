import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AvailableAssessmentSummary,
  CurriculaListPayload,
  Curriculum,
  CurriculumImportConfirmPayload,
  CurriculumImportNodePreview,
  CurriculumImportPreviewPayload,
  CurriculumSource,
  DiagnosisDashboardSummaryPayload,
  DiagnosisMasteryAreaSummary,
  DiagnosisRecentActivityItem,
  KnowledgeConceptSummary,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodesPayload,
  KnowledgeNodeTreeItem,
  KnowledgePrerequisiteLink,
  KnowledgeSkillSummary,
  MasteryStatus,
  StructuredLearningObjective,
  StudentLearningProfile,
  StudentLearningProfilePayload,
  UserRole,
} from "../../src/types/diagnosis";
import { classifyDatabaseError } from "../lib/errorClassifier";
import { getPermissionsForRole, isStaffRole } from "../middleware/rbac";
import {
  buildCurriculumImportPreview,
  detectParentCycle,
  detectPrerequisiteCycle,
  slugifyVietnameseText,
} from "./curriculumGraph";
import {
  DiagnosisHttpError,
  type CurriculaQueryParams,
  type KnowledgeNodesQueryParams,
  type ValidatedCreateCurriculumInput,
  type ValidatedCreateKnowledgeNodeInput,
  type ValidatedCurriculumImportInput,
  type ValidatedLearningObjectiveInput,
  type ValidatedPrerequisiteEdgeInput,
  type ValidatedReorderNodesInput,
  type ValidatedStudentProfileInput,
  type ValidatedUpdateKnowledgeNodeInput,
} from "./validators";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function normalizeKnowledgeNode(row: KnowledgeNode): KnowledgeNode {
  const rawStatus = row.verification_status ?? "needs_review";
  const normalizedStatus =
    rawStatus === "needs_manual_verification" ? "needs_review" : rawStatus;

  return {
    ...row,
    name: row.name ?? row.title,
    description: row.description ?? row.summary ?? null,
    summary: row.summary ?? row.description ?? null,
    learning_objectives: Array.isArray(row.learning_objectives)
      ? row.learning_objectives
      : [],
    key_concepts: Array.isArray(row.key_concepts) ? row.key_concepts : [],
    required_skills: Array.isArray(row.required_skills)
      ? row.required_skills
      : [],
    cognitive_levels: Array.isArray(row.cognitive_levels)
      ? row.cognitive_levels
      : [],
    difficulty_level:
      typeof row.difficulty_level === "number" ? row.difficulty_level : 2,
    prerequisite_node_ids: Array.isArray(row.prerequisite_node_ids)
      ? row.prerequisite_node_ids
      : [],
    verification_status: normalizedStatus,
  };
}

export function buildKnowledgeTree(
  nodes: KnowledgeNode[]
): KnowledgeNodeTreeItem[] {
  const itemMap = new Map<string, KnowledgeNodeTreeItem>();
  const roots: KnowledgeNodeTreeItem[] = [];

  for (const node of nodes) {
    itemMap.set(node.id, { ...node, children: [] });
  }

  for (const node of nodes) {
    const item = itemMap.get(node.id);
    if (!item) continue;

    if (
      node.parent_id &&
      node.parent_id !== node.id &&
      itemMap.has(node.parent_id)
    ) {
      let cursor: string | null = node.parent_id;
      let createsCycle = false;
      const seen = new Set<string>([node.id]);
      while (cursor) {
        if (seen.has(cursor)) {
          createsCycle = true;
          break;
        }
        seen.add(cursor);
        cursor = itemMap.get(cursor)?.parent_id ?? null;
      }

      if (!createsCycle) {
        itemMap.get(node.parent_id)!.children.push(item);
        continue;
      }
    }

    roots.push(item);
  }

  // Ensure deterministic sort_order inside every branch
  const sortBranch = (branch: KnowledgeNodeTreeItem[]) => {
    branch.sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
    for (const child of branch) {
      if (child.children.length > 0) {
        sortBranch(child.children);
      }
    }
  };
  sortBranch(roots);

  return roots;
}

export async function listCurricula(
  supabase: SupabaseClient,
  filters: CurriculaQueryParams,
  appRole: UserRole = "student"
): Promise<CurriculaListPayload> {
  let query = supabase
    .from("curricula")
    .select("*")
    .eq("is_active", true)
    .order("education_level", { ascending: true })
    .order("grade", { ascending: true })
    .order("subject", { ascending: true })
    .order("title", { ascending: true });

  const canViewDrafts =
    (appRole === "admin" || appRole === "content_reviewer") &&
    filters.include_drafts;

  if (!canViewDrafts) {
    query = query.neq("verification_status", "draft");
  }

  if (filters.verification_status) {
    if (filters.verification_status === "draft" && appRole === "student") {
      return { curricula: [], total: 0 };
    }
    query = query.eq("verification_status", filters.verification_status);
  }

  if (filters.education_level) {
    query = query.eq("education_level", filters.education_level);
  }
  if (filters.grade !== undefined) {
    query = query.eq("grade", filters.grade);
  }
  if (filters.subject) {
    query = query.ilike("subject", escapeLikePattern(filters.subject));
  }
  if (filters.textbook_series) {
    query = query.ilike(
      "textbook_series",
      escapeLikePattern(filters.textbook_series)
    );
  }
  if (filters.curriculum_framework) {
    query = query.ilike(
      "curriculum_framework",
      escapeLikePattern(filters.curriculum_framework)
    );
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error querying curricula:", error);
    throw new DiagnosisHttpError(
      500,
      "CURRICULA_QUERY_FAILED",
      "Failed to retrieve curricula from database."
    );
  }

  const curricula = (data ?? []) as Curriculum[];
  return {
    curricula,
    total: curricula.length,
  };
}

export async function listKnowledgeNodes(
  supabase: SupabaseClient,
  params: KnowledgeNodesQueryParams,
  appRole: UserRole = "student"
): Promise<KnowledgeNodesPayload> {
  const { data: curriculumData, error: curriculumError } = await supabase
    .from("curricula")
    .select("*")
    .eq("id", params.curriculum_id)
    .eq("is_active", true)
    .maybeSingle();

  if (curriculumError) {
    console.error("Error checking curriculum:", curriculumError);
    throw new DiagnosisHttpError(
      500,
      "CURRICULUM_LOOKUP_FAILED",
      "Failed to verify requested curriculum."
    );
  }

  if (
    !curriculumData ||
    (appRole === "student" && curriculumData.verification_status === "draft")
  ) {
    throw new DiagnosisHttpError(
      404,
      "CURRICULUM_NOT_FOUND",
      "Requested curriculum was not found or is inactive."
    );
  }

  const canViewDrafts =
    (appRole === "admin" || appRole === "content_reviewer") &&
    params.include_drafts;

  let nodesQuery = supabase
    .from("knowledge_nodes")
    .select("*")
    .eq("curriculum_id", params.curriculum_id)
    .eq("is_active", true)
    .order("depth", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("code", { ascending: true });

  if (!canViewDrafts) {
    nodesQuery = nodesQuery.neq("verification_status", "draft");
  }

  const { data: nodesData, error: nodesError } = await nodesQuery;
  if (nodesError) {
    console.error("Error querying knowledge nodes:", nodesError);
    throw new DiagnosisHttpError(
      500,
      "KNOWLEDGE_NODES_QUERY_FAILED",
      "Failed to retrieve knowledge nodes from database."
    );
  }

  const allNodes = ((nodesData ?? []) as KnowledgeNode[]).map(
    normalizeKnowledgeNode
  );
  const nodeById = new Map<string, KnowledgeNode>(
    allNodes.map((n) => [n.id, n])
  );

  // Determine chapter subtree IDs if chapter_id filter is provided
  let chapterSubtreeIds: Set<string> | null = null;
  if (params.chapter_id) {
    chapterSubtreeIds = new Set<string>();
    const childrenMap = new Map<string, string[]>();
    for (const n of allNodes) {
      if (n.parent_id) {
        const list = childrenMap.get(n.parent_id) ?? [];
        list.push(n.id);
        childrenMap.set(n.parent_id, list);
      }
    }
    const queue = [params.chapter_id];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (chapterSubtreeIds.has(cur)) continue;
      if (nodeById.has(cur)) {
        chapterSubtreeIds.add(cur);
        for (const childId of childrenMap.get(cur) ?? []) {
          queue.push(childId);
        }
      }
    }
  }

  const normalizedSearch = params.search
    ? normalizeSearchText(params.search)
    : null;

  const hasFilter = Boolean(
    params.parent_id !== undefined ||
      params.node_type ||
      params.verification_status ||
      params.chapter_id ||
      normalizedSearch
  );

  const matchedNodes = allNodes.filter((node) => {
    if (params.parent_id === null && node.parent_id !== null) return false;
    if (
      typeof params.parent_id === "string" &&
      node.parent_id !== params.parent_id
    ) {
      return false;
    }
    if (chapterSubtreeIds && !chapterSubtreeIds.has(node.id)) return false;
    if (params.node_type && node.node_type !== params.node_type) return false;
    if (
      params.verification_status &&
      node.verification_status !== params.verification_status
    ) {
      return false;
    }
    if (normalizedSearch) {
      const haystack = normalizeSearchText(
        [
          node.code,
          node.title,
          node.name ?? "",
          node.description ?? "",
          node.summary ?? "",
          ...node.learning_objectives,
        ].join(" ")
      );
      if (!haystack.includes(normalizedSearch)) return false;
    }
    return true;
  });

  let nodesForTree = matchedNodes;
  if (hasFilter && params.include_tree) {
    const includedIds = new Set<string>(matchedNodes.map((n) => n.id));
    for (const match of matchedNodes) {
      let curParentId = match.parent_id;
      const guard = new Set<string>([match.id]);
      while (curParentId && !guard.has(curParentId)) {
        guard.add(curParentId);
        const parentNode = nodeById.get(curParentId);
        if (!parentNode) break;
        includedIds.add(parentNode.id);
        curParentId = parentNode.parent_id;
      }
    }
    nodesForTree = allNodes.filter((n) => includedIds.has(n.id));
  }

  const tree = params.include_tree ? buildKnowledgeTree(nodesForTree) : [];

  return {
    curriculum: curriculumData as Curriculum,
    nodes: matchedNodes,
    tree,
    total: matchedNodes.length,
  };
}

export async function getKnowledgeNodeDetail(
  supabase: SupabaseClient,
  nodeId: string,
  appRole: UserRole = "student"
): Promise<KnowledgeNodeDetailPayload> {
  const { data: rawNode, error: nodeErr } = await supabase
    .from("knowledge_nodes")
    .select("*")
    .eq("id", nodeId)
    .maybeSingle();

  if (nodeErr) {
    console.error("Error fetching node detail:", nodeErr);
    throw new DiagnosisHttpError(
      500,
      "NODE_DETAIL_FAILED",
      "Failed to fetch knowledge node detail."
    );
  }

  if (!rawNode) {
    throw new DiagnosisHttpError(
      404,
      "KNOWLEDGE_NODE_NOT_FOUND",
      "Knowledge node was not found."
    );
  }

  const node = normalizeKnowledgeNode(rawNode as KnowledgeNode);
  if (
    appRole === "student" &&
    (!node.is_active || node.verification_status === "draft")
  ) {
    throw new DiagnosisHttpError(
      404,
      "KNOWLEDGE_NODE_NOT_FOUND",
      "Knowledge node was not found."
    );
  }

  const { data: curriculumData, error: currErr } = await supabase
    .from("curricula")
    .select("*")
    .eq("id", node.curriculum_id)
    .maybeSingle();

  if (currErr || !curriculumData) {
    throw new DiagnosisHttpError(
      404,
      "CURRICULUM_NOT_FOUND",
      "Curriculum for knowledge node was not found."
    );
  }

  // Parallel detail queries
  const [
    parentRes,
    childrenRes,
    objectivesRes,
    nodeConceptsRes,
    nodeSkillsRes,
    prereqsRes,
    dependentsRes,
    sourcesRes,
  ] = await Promise.all([
    node.parent_id
      ? supabase
          .from("knowledge_nodes")
          .select("id, code, title, node_type")
          .eq("id", node.parent_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("knowledge_nodes")
      .select("id, code, title, node_type")
      .eq("parent_id", node.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("learning_objectives")
      .select("*")
      .eq("knowledge_node_id", node.id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("knowledge_node_concepts")
      .select("relation_role, knowledge_concepts(*)")
      .eq("knowledge_node_id", node.id),
    supabase
      .from("knowledge_node_skills")
      .select("knowledge_skills(*)")
      .eq("knowledge_node_id", node.id),
    supabase
      .from("knowledge_prerequisites")
      .select("*")
      .eq("knowledge_node_id", node.id),
    supabase
      .from("knowledge_prerequisites")
      .select("*")
      .eq("prerequisite_node_id", node.id),
    supabase
      .from("curriculum_sources")
      .select("*")
      .eq("curriculum_id", node.curriculum_id)
      .order("created_at", { ascending: true }),
  ]);

  const rawObjectives = (objectivesRes.data ?? []) as StructuredLearningObjective[];
  const structuredObjectives =
    appRole === "student"
      ? rawObjectives.filter((o) => o.verification_status !== "draft")
      : rawObjectives;

  // Map joined concepts
  const joinedConcepts: KnowledgeConceptSummary[] = [];
  for (const row of (nodeConceptsRes.data ?? []) as Array<Record<string, unknown>>) {
    const c = row.knowledge_concepts as Record<string, unknown> | null;
    if (!c) continue;
    if (appRole === "student" && c.verification_status === "draft") continue;
    joinedConcepts.push({
      id: String(c.id),
      code: String(c.code),
      name: String(c.name),
      category: c.concept_category as KnowledgeConceptSummary["category"],
      summary: typeof c.summary === "string" ? c.summary : null,
      formula_latex: typeof c.formula_latex === "string" ? c.formula_latex : null,
      units: typeof c.units === "string" ? c.units : null,
    });
  }

  const concepts =
    joinedConcepts.length > 0 ? joinedConcepts : node.key_concepts ?? [];

  // Map joined skills
  const joinedSkills: KnowledgeSkillSummary[] = [];
  for (const row of (nodeSkillsRes.data ?? []) as Array<Record<string, unknown>>) {
    const s = row.knowledge_skills as Record<string, unknown> | null;
    if (!s) continue;
    if (appRole === "student" && s.verification_status === "draft") continue;
    joinedSkills.push({
      id: String(s.id),
      code: String(s.code),
      name: String(s.name),
      category: s.skill_category as KnowledgeSkillSummary["category"],
      description: typeof s.description === "string" ? s.description : null,
      assessment_criteria: Array.isArray(s.assessment_criteria)
        ? (s.assessment_criteria as string[])
        : [],
    });
  }

  const skills = joinedSkills.length > 0 ? joinedSkills : node.required_skills ?? [];

  // Hydrate node summaries for prerequisites & dependents
  const prereqRows = (prereqsRes.data ?? []) as KnowledgePrerequisiteLink[];
  const dependentRows = (dependentsRes.data ?? []) as KnowledgePrerequisiteLink[];
  const relatedIds = Array.from(
    new Set([
      ...prereqRows.map((p) => p.prerequisite_node_id),
      ...dependentRows.map((d) => d.knowledge_node_id),
    ])
  );

  const relatedMap = new Map<
    string,
    { id: string; code: string; title: string; node_type: KnowledgeNode["node_type"] }
  >();
  if (relatedIds.length > 0) {
    const { data: relNodes } = await supabase
      .from("knowledge_nodes")
      .select("id, code, title, node_type")
      .in("id", relatedIds);
    for (const rn of relNodes ?? []) {
      relatedMap.set(rn.id, rn as any);
    }
  }

  const prerequisites = prereqRows.map((row) => ({
    ...row,
    node: relatedMap.get(row.prerequisite_node_id),
  }));

  const dependents = dependentRows.map((row) => ({
    ...row,
    node: relatedMap.get(row.knowledge_node_id),
  }));

  return {
    node,
    curriculum: curriculumData as Curriculum,
    parent: (parentRes.data as KnowledgeNodeDetailPayload["parent"]) ?? null,
    children: (childrenRes.data ?? []) as KnowledgeNodeDetailPayload["children"],
    structured_objectives: structuredObjectives,
    concepts,
    skills,
    prerequisites,
    dependents,
    sources: (sourcesRes.data ?? []) as CurriculumSource[],
  };
}

export async function listCurriculumPrerequisites(
  supabase: SupabaseClient,
  curriculumId: string
): Promise<{
  curriculum_id: string;
  edges: KnowledgePrerequisiteLink[];
}> {
  const { data: curriculumData, error: currErr } = await supabase
    .from("curricula")
    .select("id")
    .eq("id", curriculumId)
    .eq("is_active", true)
    .maybeSingle();

  if (currErr || !curriculumData) {
    throw new DiagnosisHttpError(404, "CURRICULUM_NOT_FOUND", "Curriculum not found.");
  }

  const { data, error } = await supabase
    .from("knowledge_prerequisites")
    .select("*")
    .eq("curriculum_id", curriculumId);

  if (error) {
    throw new DiagnosisHttpError(
      500,
      "PREREQUISITES_QUERY_FAILED",
      "Failed to fetch curriculum prerequisites."
    );
  }

  return {
    curriculum_id: curriculumId,
    edges: (data ?? []) as KnowledgePrerequisiteLink[],
  };
}

// =============================================================================
// ADMIN CRUD, REORDER, PREREQUISITES & IMPORT WORKFLOWS
// =============================================================================

export async function createCurriculum(
  supabase: SupabaseClient,
  input: ValidatedCreateCurriculumInput
): Promise<Curriculum> {
  const { data: existing } = await supabase
    .from("curricula")
    .select("id")
    .eq("code", input.code)
    .maybeSingle();

  if (existing) {
    throw new DiagnosisHttpError(
      409,
      "DUPLICATE_CURRICULUM_CODE",
      `Curriculum with code '${input.code}' already exists.`
    );
  }

  const { data, error } = await supabase
    .from("curricula")
    .insert({
      code: input.code,
      title: input.title,
      education_level: input.education_level,
      grade: input.grade,
      subject: input.subject,
      curriculum_framework: input.curriculum_framework,
      textbook_series: input.textbook_series,
      academic_year: input.academic_year,
      description: input.description,
      source_reference: input.source_reference,
      verification_status: input.verification_status,
      version: 1,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    console.error("Failed to create curriculum:", error);
    throw new DiagnosisHttpError(
      500,
      "CURRICULUM_CREATE_FAILED",
      "Failed to create curriculum."
    );
  }

  return data as Curriculum;
}

export async function createKnowledgeNode(
  supabase: SupabaseClient,
  input: ValidatedCreateKnowledgeNodeInput
): Promise<KnowledgeNode> {
  const { data: curriculumData } = await supabase
    .from("curricula")
    .select("id")
    .eq("id", input.curriculum_id)
    .maybeSingle();

  if (!curriculumData) {
    throw new DiagnosisHttpError(404, "CURRICULUM_NOT_FOUND", "Curriculum not found.");
  }

  let depth = 0;
  if (input.parent_id) {
    const { data: parentNode } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, depth")
      .eq("id", input.parent_id)
      .maybeSingle();

    if (!parentNode || parentNode.curriculum_id !== input.curriculum_id) {
      throw new DiagnosisHttpError(
        400,
        "INVALID_PARENT_NODE",
        "Parent node does not exist inside the target curriculum."
      );
    }
    depth = Number(parentNode.depth) + 1;
  }

  const { data: dupCode } = await supabase
    .from("knowledge_nodes")
    .select("id")
    .eq("curriculum_id", input.curriculum_id)
    .eq("code", input.code)
    .maybeSingle();

  if (dupCode) {
    throw new DiagnosisHttpError(
      409,
      "DUPLICATE_NODE_CODE",
      `Knowledge node code '${input.code}' already exists in this curriculum.`
    );
  }

  const baseSlug = slugifyVietnameseText(input.slug || `${input.code}-${input.title}`);
  const slug = baseSlug || slugifyVietnameseText(input.code);

  const { data, error } = await supabase
    .from("knowledge_nodes")
    .insert({
      curriculum_id: input.curriculum_id,
      parent_id: input.parent_id,
      code: input.code,
      name: input.title,
      title: input.title,
      slug,
      node_type: input.node_type,
      depth,
      sort_order: input.sort_order,
      summary: input.description,
      description: input.description,
      learning_objectives: input.learning_objectives,
      difficulty_level: input.difficulty_level,
      cognitive_levels: input.cognitive_levels,
      source_reference: input.source_reference,
      verification_status: input.verification_status,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    console.error("Error creating knowledge node:", error);
    throw new DiagnosisHttpError(
      400,
      "KNOWLEDGE_NODE_CREATE_FAILED",
      error.message || "Failed to create knowledge node."
    );
  }

  return normalizeKnowledgeNode(data as KnowledgeNode);
}

export async function updateKnowledgeNode(
  supabase: SupabaseClient,
  nodeId: string,
  input: ValidatedUpdateKnowledgeNodeInput
): Promise<KnowledgeNode> {
  const { data: existing, error: fetchErr } = await supabase
    .from("knowledge_nodes")
    .select("*")
    .eq("id", nodeId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new DiagnosisHttpError(404, "KNOWLEDGE_NODE_NOT_FOUND", "Knowledge node not found.");
  }

  const updatePayload: Record<string, unknown> = {};

  if ("parent_id" in input) {
    const { data: curriculumNodes } = await supabase
      .from("knowledge_nodes")
      .select("id, parent_id, depth")
      .eq("curriculum_id", existing.curriculum_id);

    const nodesList = (curriculumNodes ?? []) as Array<{
      id: string;
      parent_id: string | null;
      depth: number;
    }>;

    if (input.parent_id) {
      const parentFound = nodesList.find((n) => n.id === input.parent_id);
      if (!parentFound) {
        throw new DiagnosisHttpError(
          400,
          "INVALID_PARENT_NODE",
          "Parent node must belong to the same curriculum."
        );
      }
      if (detectParentCycle(nodesList, nodeId, input.parent_id)) {
        throw new DiagnosisHttpError(
          400,
          "CIRCULAR_PARENT_HIERARCHY",
          "Updating parent_id would create a circular parent-child loop."
        );
      }
      updatePayload.depth = parentFound.depth + 1;
    } else {
      updatePayload.depth = 0;
    }
    updatePayload.parent_id = input.parent_id;
  }

  if (input.title !== undefined) {
    updatePayload.title = input.title;
    updatePayload.name = input.title;
  }
  if (input.slug !== undefined) {
    updatePayload.slug = slugifyVietnameseText(input.slug);
  }
  if (input.node_type !== undefined) updatePayload.node_type = input.node_type;
  if (input.sort_order !== undefined) updatePayload.sort_order = input.sort_order;
  if ("description" in input) {
    updatePayload.description = input.description;
    updatePayload.summary = input.description;
  }
  if (input.difficulty_level !== undefined) {
    updatePayload.difficulty_level = input.difficulty_level;
  }
  if (input.cognitive_levels !== undefined) {
    updatePayload.cognitive_levels = input.cognitive_levels;
  }
  if (input.learning_objectives !== undefined) {
    updatePayload.learning_objectives = input.learning_objectives;
  }
  if ("source_reference" in input) {
    updatePayload.source_reference = input.source_reference;
  }
  if (input.verification_status !== undefined) {
    updatePayload.verification_status = input.verification_status;
  }
  if (input.is_active !== undefined) {
    updatePayload.is_active = input.is_active;
  }

  const { data: updated, error: updateErr } = await supabase
    .from("knowledge_nodes")
    .update(updatePayload)
    .eq("id", nodeId)
    .select("*")
    .single();

  if (updateErr) {
    console.error("Error updating knowledge node:", updateErr);
    throw new DiagnosisHttpError(
      400,
      "KNOWLEDGE_NODE_UPDATE_FAILED",
      updateErr.message || "Failed to update knowledge node."
    );
  }

  return normalizeKnowledgeNode(updated as KnowledgeNode);
}

export async function reorderKnowledgeNodes(
  supabase: SupabaseClient,
  input: ValidatedReorderNodesInput
): Promise<{ updated_count: number }> {
  const { data: matchingNodes, error: fetchErr } = await supabase
    .from("knowledge_nodes")
    .select("id, parent_id")
    .eq("curriculum_id", input.curriculum_id)
    .in("id", input.ordered_node_ids);

  if (fetchErr) {
    throw new DiagnosisHttpError(500, "REORDER_LOOKUP_FAILED", "Failed to verify nodes.");
  }

  const found = (matchingNodes ?? []) as Array<{ id: string; parent_id: string | null }>;
  if (found.length !== input.ordered_node_ids.length) {
    throw new DiagnosisHttpError(
      400,
      "INVALID_REORDER_NODES",
      "Some node IDs do not belong to the specified curriculum."
    );
  }

  for (const row of found) {
    if ((row.parent_id ?? null) !== input.parent_id) {
      throw new DiagnosisHttpError(
        400,
        "INVALID_SIBLING_PARENT",
        "All reordered nodes must share the same parent_id."
      );
    }
  }

  for (let i = 0; i < input.ordered_node_ids.length; i++) {
    const id = input.ordered_node_ids[i];
    const { error } = await supabase
      .from("knowledge_nodes")
      .update({ sort_order: i + 1 })
      .eq("id", id);

    if (error) {
      throw new DiagnosisHttpError(500, "REORDER_SAVE_FAILED", "Failed to update node order.");
    }
  }

  return { updated_count: input.ordered_node_ids.length };
}

export async function replaceNodePrerequisites(
  supabase: SupabaseClient,
  nodeId: string,
  edges: ValidatedPrerequisiteEdgeInput[]
): Promise<{ prerequisites: KnowledgePrerequisiteLink[] }> {
  const { data: targetNode, error: nodeErr } = await supabase
    .from("knowledge_nodes")
    .select("id, curriculum_id, code")
    .eq("id", nodeId)
    .maybeSingle();

  if (nodeErr || !targetNode) {
    throw new DiagnosisHttpError(404, "KNOWLEDGE_NODE_NOT_FOUND", "Knowledge node not found.");
  }

  for (const edge of edges) {
    if (edge.prerequisite_node_id === nodeId) {
      throw new DiagnosisHttpError(
        400,
        "SELF_PREREQUISITE_FORBIDDEN",
        "A knowledge node cannot depend on itself."
      );
    }
  }

  const prereqIds = edges.map((e) => e.prerequisite_node_id);
  if (prereqIds.length > 0) {
    const { data: prereqNodes } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id")
      .eq("curriculum_id", targetNode.curriculum_id)
      .in("id", prereqIds);

    if ((prereqNodes ?? []).length !== prereqIds.length) {
      throw new DiagnosisHttpError(
        400,
        "INVALID_PREREQUISITE_NODE",
        "All prerequisite nodes must belong to the same curriculum."
      );
    }
  }

  const { data: allCurriculumEdges } = await supabase
    .from("knowledge_prerequisites")
    .select("knowledge_node_id, prerequisite_node_id")
    .eq("curriculum_id", targetNode.curriculum_id)
    .neq("knowledge_node_id", nodeId);

  const existingOtherEdges = (allCurriculumEdges ?? []).map((e) => ({
    nodeId: e.knowledge_node_id as string,
    prerequisiteId: e.prerequisite_node_id as string,
  }));
  const proposedEdges = edges.map((e) => ({
    nodeId,
    prerequisiteId: e.prerequisite_node_id,
  }));

  const cycle = detectPrerequisiteCycle(existingOtherEdges, proposedEdges);
  if (cycle) {
    throw new DiagnosisHttpError(
      400,
      "CIRCULAR_PREREQUISITE_DEPENDENCY",
      `Circular prerequisite dependency detected (${cycle.join(" -> ")}).`,
      { prerequisites: [`Cycle detected: ${cycle.join(" -> ")}`] }
    );
  }

  const { error: delErr } = await supabase
    .from("knowledge_prerequisites")
    .delete()
    .eq("knowledge_node_id", nodeId);

  if (delErr) {
    throw new DiagnosisHttpError(
      500,
      "PREREQUISITE_UPDATE_FAILED",
      "Failed to replace existing prerequisite edges."
    );
  }

  let insertedRows: KnowledgePrerequisiteLink[] = [];
  if (edges.length > 0) {
    const { data: insData, error: insErr } = await supabase
      .from("knowledge_prerequisites")
      .insert(
        edges.map((e) => ({
          curriculum_id: targetNode.curriculum_id,
          knowledge_node_id: nodeId,
          prerequisite_node_id: e.prerequisite_node_id,
          dependency_type: e.dependency_type,
          rationale: e.rationale,
        }))
      )
      .select("*");

    if (insErr) {
      throw new DiagnosisHttpError(
        400,
        "PREREQUISITE_INSERT_FAILED",
        insErr.message || "Failed to save prerequisite edges."
      );
    }
    insertedRows = (insData ?? []) as KnowledgePrerequisiteLink[];
  }

  await supabase
    .from("knowledge_nodes")
    .update({ prerequisite_node_ids: prereqIds })
    .eq("id", nodeId);

  return { prerequisites: insertedRows };
}

export async function upsertLearningObjective(
  supabase: SupabaseClient,
  nodeId: string,
  input: ValidatedLearningObjectiveInput
): Promise<StructuredLearningObjective> {
  const { data: node, error: nodeErr } = await supabase
    .from("knowledge_nodes")
    .select("id, curriculum_id, code")
    .eq("id", nodeId)
    .maybeSingle();

  if (nodeErr || !node) {
    throw new DiagnosisHttpError(404, "KNOWLEDGE_NODE_NOT_FOUND", "Knowledge node not found.");
  }

  const code =
    input.code ||
    `${node.code}-LO-${Date.now().toString(36).toUpperCase().slice(-5)}`;

  let saved: StructuredLearningObjective;
  if (input.id) {
    const { data, error } = await supabase
      .from("learning_objectives")
      .update({
        description: input.description,
        action_verb: input.action_verb,
        cognitive_level: input.cognitive_level,
        assessment_criteria: input.assessment_criteria,
        sort_order: input.sort_order,
        source_reference: input.source_reference,
        verification_status: input.verification_status,
      })
      .eq("id", input.id)
      .eq("knowledge_node_id", nodeId)
      .select("*")
      .single();

    if (error || !data) {
      throw new DiagnosisHttpError(
        400,
        "LEARNING_OBJECTIVE_UPDATE_FAILED",
        error?.message || "Failed to update learning objective."
      );
    }
    saved = data as StructuredLearningObjective;
  } else {
    const { data, error } = await supabase
      .from("learning_objectives")
      .insert({
        curriculum_id: node.curriculum_id,
        knowledge_node_id: nodeId,
        code,
        description: input.description,
        action_verb: input.action_verb,
        cognitive_level: input.cognitive_level,
        assessment_criteria: input.assessment_criteria,
        sort_order: input.sort_order,
        source_reference: input.source_reference,
        verification_status: input.verification_status,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new DiagnosisHttpError(
        400,
        "LEARNING_OBJECTIVE_CREATE_FAILED",
        error?.message || "Failed to create learning objective."
      );
    }
    saved = data as StructuredLearningObjective;
  }

  // Re-sync quick summary array on knowledge_nodes
  const { data: allObjectives } = await supabase
    .from("learning_objectives")
    .select("description")
    .eq("knowledge_node_id", nodeId)
    .order("sort_order", { ascending: true });

  await supabase
    .from("knowledge_nodes")
    .update({
      learning_objectives: (allObjectives ?? []).map((o) => String(o.description)),
    })
    .eq("id", nodeId);

  return saved;
}

export async function previewCurriculumImport(
  supabase: SupabaseClient,
  curriculumId: string,
  input: ValidatedCurriculumImportInput
): Promise<CurriculumImportPreviewPayload> {
  const { data: curriculum, error: currErr } = await supabase
    .from("curricula")
    .select("id")
    .eq("id", curriculumId)
    .maybeSingle();

  if (currErr || !curriculum) {
    throw new DiagnosisHttpError(404, "CURRICULUM_NOT_FOUND", "Curriculum not found.");
  }

  const [{ data: existingNodes }, { data: existingPrereqs }] = await Promise.all([
    supabase
      .from("knowledge_nodes")
      .select("*")
      .eq("curriculum_id", curriculumId),
    supabase
      .from("knowledge_prerequisites")
      .select("knowledge_node_id, prerequisite_node_id")
      .eq("curriculum_id", curriculumId),
  ]);

  return buildCurriculumImportPreview({
    curriculumId,
    sourceFormat: input.source_format,
    rawContent: input.raw_content,
    existingNodes: ((existingNodes ?? []) as KnowledgeNode[]).map(
      normalizeKnowledgeNode
    ),
    existingPrerequisites: (existingPrereqs ?? []) as Array<{
      knowledge_node_id: string;
      prerequisite_node_id: string;
    }>,
  });
}

export async function confirmCurriculumImport(
  supabase: SupabaseClient,
  curriculumId: string,
  input: ValidatedCurriculumImportInput,
  verifiedUserId: string
): Promise<CurriculumImportConfirmPayload> {
  if (!input.confirmed) {
    throw new DiagnosisHttpError(
      400,
      "IMPORT_CONFIRMATION_REQUIRED",
      "Admin confirmation is required before applying curriculum import."
    );
  }

  const preview = await previewCurriculumImport(supabase, curriculumId, input);
  if (!preview.valid) {
    throw new DiagnosisHttpError(
      400,
      "IMPORT_VALIDATION_FAILED",
      "Import contains validation errors and cannot be committed.",
      {
        errors: preview.errors,
        duplicate_codes: preview.summary.duplicate_codes,
        missing_parents: preview.summary.missing_parents,
        circular_dependencies: preview.summary.circular_dependencies,
      }
    );
  }

  const { data: existingNodesRaw } = await supabase
    .from("knowledge_nodes")
    .select("*")
    .eq("curriculum_id", curriculumId);

  const existingByCode = new Map<string, KnowledgeNode>();
  for (const n of (existingNodesRaw ?? []) as KnowledgeNode[]) {
    existingByCode.set(n.code.toUpperCase(), normalizeKnowledgeNode(n));
  }

  // Order rows topologically so parent_code rows are persisted before children
  const pending = new Map<string, CurriculumImportNodePreview>(
    preview.rows.map((r) => [r.code, r])
  );
  const resolvedCodeToRow = new Map<string, KnowledgeNode>(existingByCode);
  const orderedRows: CurriculumImportNodePreview[] = [];

  let safetyCounter = preview.rows.length * 2 + 5;
  while (pending.size > 0 && safetyCounter > 0) {
    safetyCounter--;
    let progressed = false;
    for (const [code, row] of pending.entries()) {
      const parentReady =
        !row.parent_code ||
        resolvedCodeToRow.has(row.parent_code) ||
        orderedRows.some((o) => o.code === row.parent_code);
      if (parentReady) {
        orderedRows.push(row);
        pending.delete(code);
        progressed = true;
      }
    }
    if (!progressed) {
      throw new DiagnosisHttpError(
        400,
        "IMPORT_DEPENDENCY_ORDER_ERROR",
        "Unable to resolve parent hierarchy ordering during import."
      );
    }
  }

  let createdCount = 0;
  let updatedCount = 0;

  // 1. Insert / update nodes (never auto-verify; preserve existing data non-destructively)
  for (const row of orderedRows) {
    const parentNode = row.parent_code
      ? resolvedCodeToRow.get(row.parent_code) ?? null
      : null;
    const depth = parentNode ? parentNode.depth + 1 : 0;
    const existing = existingByCode.get(row.code);

    const payload = {
      curriculum_id: curriculumId,
      parent_id: parentNode ? parentNode.id : null,
      code: row.code,
      name: row.title,
      title: row.title,
      slug: row.slug || slugifyVietnameseText(`${row.code}-${row.title}`),
      node_type: row.node_type,
      depth,
      sort_order: row.sort_order,
      summary: row.description || null,
      description: row.description || null,
      difficulty_level: row.difficulty_level,
      cognitive_levels: row.cognitive_levels,
      learning_objectives: row.learning_objectives.map((lo) => lo.description),
      source_reference: row.source_reference,
      verification_status: input.default_verification_status, // Always 'draft' or 'needs_review'
      is_active: true,
    };

    if (existing) {
      const { data: updated, error: upErr } = await supabase
        .from("knowledge_nodes")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single();

      if (upErr || !updated) {
        throw new DiagnosisHttpError(
          400,
          "IMPORT_NODE_UPDATE_FAILED",
          upErr?.message || `Failed to update node '${row.code}'.`
        );
      }
      resolvedCodeToRow.set(row.code, normalizeKnowledgeNode(updated as KnowledgeNode));
      updatedCount++;
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("knowledge_nodes")
        .insert(payload)
        .select("*")
        .single();

      if (insErr || !inserted) {
        throw new DiagnosisHttpError(
          400,
          "IMPORT_NODE_INSERT_FAILED",
          insErr?.message || `Failed to insert node '${row.code}'.`
        );
      }
      resolvedCodeToRow.set(row.code, normalizeKnowledgeNode(inserted as KnowledgeNode));
      createdCount++;
    }
  }

  // 2. Persist structured learning objectives and prerequisite edges
  for (const row of orderedRows) {
    const savedNode = resolvedCodeToRow.get(row.code);
    if (!savedNode) continue;

    if (row.learning_objectives.length > 0) {
      for (let idx = 0; idx < row.learning_objectives.length; idx++) {
        const obj = row.learning_objectives[idx];
        const objCode = `${row.code}-LO${idx + 1}`;
        await supabase.from("learning_objectives").upsert(
          {
            curriculum_id: curriculumId,
            knowledge_node_id: savedNode.id,
            code: objCode,
            description: obj.description,
            action_verb: obj.action_verb,
            cognitive_level: obj.cognitive_level,
            assessment_criteria: obj.assessment_criteria,
            sort_order: idx + 1,
            verification_status: input.default_verification_status,
            source_reference: row.source_reference,
          },
          { onConflict: "curriculum_id,code" }
        );
      }
    }

    if (row.prerequisite_codes.length > 0) {
      const prereqIds = row.prerequisite_codes
        .map((c) => resolvedCodeToRow.get(c)?.id)
        .filter((id): id is string => Boolean(id));

      for (const prereqId of prereqIds) {
        await supabase.from("knowledge_prerequisites").upsert(
          {
            curriculum_id: curriculumId,
            knowledge_node_id: savedNode.id,
            prerequisite_node_id: prereqId,
            dependency_type: "required",
          },
          { onConflict: "knowledge_node_id,prerequisite_node_id" }
        );
      }

      const mergedPrereqIds = Array.from(
        new Set([...(savedNode.prerequisite_node_ids ?? []), ...prereqIds])
      );
      await supabase
        .from("knowledge_nodes")
        .update({ prerequisite_node_ids: mergedPrereqIds })
        .eq("id", savedNode.id);
    }
  }

  // 3. Log import batch for auditability
  const { data: batchRow } = await supabase
    .from("curriculum_import_batches")
    .insert({
      curriculum_id: curriculumId,
      source_format: input.source_format,
      status: "imported",
      summary: {
        created_count: createdCount,
        updated_count: updatedCount,
        default_verification_status: input.default_verification_status,
        total_rows: preview.summary.total_rows,
      },
      imported_by: verifiedUserId,
    })
    .select("id")
    .maybeSingle();

  return {
    batch_id: (batchRow?.id as string | undefined) ?? "audit-logged",
    curriculum_id: curriculumId,
    created_count: createdCount,
    updated_count: updatedCount,
    verification_status: input.default_verification_status,
  };
}

// =============================================================================
// STUDENT PROFILE & AUTH SESSION SERVICES (PRESERVED FROM PHASE 1 & 2)
// =============================================================================

export async function getStudentLearningProfile(
  supabase: SupabaseClient,
  verifiedUserId: string
): Promise<StudentLearningProfilePayload> {
  const { data, error } = await supabase
    .from("student_learning_profiles")
    .select("*")
    .eq("user_id", verifiedUserId)
    .maybeSingle();

  if (error) {
    console.error("Error loading student learning profile:", error);
    throw new DiagnosisHttpError(
      500,
      "PROFILE_QUERY_FAILED",
      "Failed to retrieve student learning profile."
    );
  }

  return {
    profile: (data as StudentLearningProfile | null) ?? null,
  };
}

export async function getVerifiedAuthSessionSummary(
  supabase: SupabaseClient,
  authUser: {
    id: string;
    email: string | null;
    appRole: string;
    userMetadata: Record<string, unknown>;
  },
  ensureProfileFn: (
    client: SupabaseClient,
    user: { id: string; email: string | null; userMetadata: Record<string, unknown> }
  ) => Promise<void>
) {
  await ensureProfileFn(supabase, authUser);

  const { data: coreProfile, error: profileErr } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, avatar_url, xp, level, current_streak, pet_name, pet_xp, pet_level"
    )
    .eq("id", authUser.id)
    .maybeSingle();

  if (profileErr) {
    console.error("Error loading core profile:", profileErr);
    const classified = classifyDatabaseError(profileErr);
    if (classified) {
      throw new DiagnosisHttpError(
        classified.statusCode,
        classified.code,
        classified.message
      );
    }
    throw new DiagnosisHttpError(
      500,
      "CORE_PROFILE_QUERY_FAILED",
      "Failed to retrieve user profile."
    );
  }

  const { data: learningProfile } = await supabase
    .from("student_learning_profiles")
    .select("*")
    .eq("user_id", authUser.id)
    .maybeSingle();

  return {
    user: {
      id: authUser.id,
      email: authUser.email,
      app_role: authUser.appRole,
      is_staff: isStaffRole(authUser.appRole),
      permissions: getPermissionsForRole(authUser.appRole),
    },
    profile: coreProfile ?? null,
    learning_profile: (learningProfile as StudentLearningProfile | null) ?? null,
  };
}

export async function upsertStudentLearningProfile(
  supabase: SupabaseClient,
  verifiedUserId: string,
  input: ValidatedStudentProfileInput,
  authContext?: { email: string | null; userMetadata: Record<string, unknown> },
  ensureProfileFn?: (
    client: SupabaseClient,
    user: { id: string; email: string | null; userMetadata: Record<string, unknown> }
  ) => Promise<void>
): Promise<StudentLearningProfilePayload> {
  if (authContext && ensureProfileFn) {
    await ensureProfileFn(supabase, {
      id: verifiedUserId,
      email: authContext.email,
      userMetadata: authContext.userMetadata,
    });
  }

  if (input.preferred_curriculum_id) {
    const { data: currData, error: currError } = await supabase
      .from("curricula")
      .select("id")
      .eq("id", input.preferred_curriculum_id)
      .eq("is_active", true)
      .maybeSingle();

    if (currError) {
      console.error("Error checking preferred curriculum:", currError);
      throw new DiagnosisHttpError(
        500,
        "CURRICULUM_LOOKUP_FAILED",
        "Failed to verify preferred curriculum."
      );
    }

    if (!currData) {
      throw new DiagnosisHttpError(
        400,
        "INVALID_CURRICULUM_REFERENCE",
        "Selected preferred curriculum does not exist or is inactive."
      );
    }
  }

  const { data, error } = await supabase
    .from("student_learning_profiles")
    .upsert(
      {
        user_id: verifiedUserId,
        education_level: input.education_level,
        current_grade: input.current_grade,
        preferred_curriculum_id: input.preferred_curriculum_id,
        selected_subjects: input.selected_subjects,
        learning_goals: input.learning_goals,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    console.error("Error saving student learning profile:", error);
    throw new DiagnosisHttpError(
      500,
      "PROFILE_SAVE_FAILED",
      "Failed to save student learning profile."
    );
  }

  return {
    profile: data as StudentLearningProfile,
  };
}

export async function getDiagnosisDashboardSummary(
  supabase: SupabaseClient,
  verifiedUserId: string,
  curriculumId?: string
): Promise<DiagnosisDashboardSummaryPayload> {
  let assessmentsQuery = supabase
    .from("assessments")
    .select(
      "id, curriculum_id, code, title, description, assessment_type, time_limit_minutes, question_count"
    )
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (curriculumId) {
    assessmentsQuery = assessmentsQuery.eq("curriculum_id", curriculumId);
  }

  const { data: publishedAssessments, error: assessmentsErr } =
    await assessmentsQuery;
  if (assessmentsErr) {
    console.error("Error querying published assessments:", assessmentsErr);
    throw new DiagnosisHttpError(
      500,
      "ASSESSMENTS_QUERY_FAILED",
      "Failed to retrieve published assessments."
    );
  }

  const assessmentMap = new Map<
    string,
    {
      id: string;
      curriculum_id: string;
      code: string;
      title: string;
      description: string | null;
      assessment_type: AvailableAssessmentSummary["assessment_type"];
      time_limit_minutes: number | null;
      question_count: number;
    }
  >();

  for (const row of publishedAssessments ?? []) {
    assessmentMap.set(row.id as string, {
      id: row.id as string,
      curriculum_id: row.curriculum_id as string,
      code: row.code as string,
      title: row.title as string,
      description: (row.description as string | null) ?? null,
      assessment_type:
        row.assessment_type as AvailableAssessmentSummary["assessment_type"],
      time_limit_minutes: (row.time_limit_minutes as number | null) ?? null,
      question_count: Number(row.question_count ?? 0),
    });
  }

  const { data: attemptsData, error: attemptsErr } = await supabase
    .from("assessment_attempts")
    .select(
      "id, assessment_id, status, started_at, submitted_at, score, max_score"
    )
    .eq("user_id", verifiedUserId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (attemptsErr) {
    console.error("Error querying assessment attempts:", attemptsErr);
    throw new DiagnosisHttpError(
      500,
      "ATTEMPTS_QUERY_FAILED",
      "Failed to retrieve assessment attempts."
    );
  }

  let reportsQuery = supabase
    .from("diagnosis_reports")
    .select("attempt_id, curriculum_id, overall_mastery, summary")
    .eq("user_id", verifiedUserId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (curriculumId) {
    reportsQuery = reportsQuery.eq("curriculum_id", curriculumId);
  }

  const { data: reportsData, error: reportsErr } = await reportsQuery;
  if (reportsErr) {
    console.error("Error querying diagnosis reports:", reportsErr);
    throw new DiagnosisHttpError(
      500,
      "REPORTS_QUERY_FAILED",
      "Failed to retrieve diagnosis reports."
    );
  }

  const reportByAttempt = new Map<
    string,
    { overall_mastery: number; summary: string }
  >();
  for (const r of reportsData ?? []) {
    reportByAttempt.set(r.attempt_id as string, {
      overall_mastery: Number(r.overall_mastery ?? 0),
      summary: String(r.summary ?? ""),
    });
  }

  const attempts = (attemptsData ?? []).filter((a) => {
    if (!curriculumId) return true;
    const matchedAssessment = assessmentMap.get(a.assessment_id as string);
    if (matchedAssessment) {
      return matchedAssessment.curriculum_id === curriculumId;
    }
    return reportByAttempt.has(a.id as string);
  });

  const completedAttempts = attempts.filter(
    (a) => a.status === "graded" || a.status === "submitted"
  );

  const recentActivity: DiagnosisRecentActivityItem[] = attempts
    .slice(0, 8)
    .map((a) => {
      const meta = assessmentMap.get(a.assessment_id as string);
      const report = reportByAttempt.get(a.id as string);
      return {
        attempt_id: a.id as string,
        assessment_id: a.assessment_id as string,
        assessment_title: meta?.title ?? "Bài đánh giá kiến thức",
        assessment_type: meta?.assessment_type ?? "diagnostic",
        status: a.status as DiagnosisRecentActivityItem["status"],
        score: a.score !== null && a.score !== undefined ? Number(a.score) : null,
        max_score:
          a.max_score !== null && a.max_score !== undefined
            ? Number(a.max_score)
            : null,
        submitted_at: (a.submitted_at as string | null) ?? null,
        started_at: String(a.started_at),
        overall_mastery: report ? report.overall_mastery : null,
        summary: report ? report.summary : null,
      };
    });

  let masteryQuery = supabase
    .from("knowledge_mastery")
    .select(
      "knowledge_node_id, mastery_score, status, attempts_count, last_assessed_at"
    )
    .eq("user_id", verifiedUserId);

  if (curriculumId) {
    masteryQuery = masteryQuery.eq("curriculum_id", curriculumId);
  }

  const { data: masteryData, error: masteryErr } = await masteryQuery;
  if (masteryErr) {
    console.error("Error querying knowledge mastery:", masteryErr);
    throw new DiagnosisHttpError(
      500,
      "MASTERY_QUERY_FAILED",
      "Failed to retrieve knowledge mastery records."
    );
  }

  const assessedMastery = (masteryData ?? []).filter(
    (m) => m.status !== "not_assessed" && Number(m.attempts_count ?? 0) > 0
  );

  const nodeIds = assessedMastery.map((m) => m.knowledge_node_id as string);
  const nodeInfoMap = new Map<string, { code: string; title: string }>();

  if (nodeIds.length > 0) {
    const { data: nodeRows } = await supabase
      .from("knowledge_nodes")
      .select("id, code, title")
      .in("id", nodeIds);

    for (const n of nodeRows ?? []) {
      nodeInfoMap.set(n.id as string, {
        code: String(n.code),
        title: String(n.title),
      });
    }
  }

  const masteryAreas: DiagnosisMasteryAreaSummary[] = assessedMastery.map((m) => {
    const info = nodeInfoMap.get(m.knowledge_node_id as string);
    return {
      knowledge_node_id: m.knowledge_node_id as string,
      code: info?.code ?? "",
      title: info?.title ?? "Đơn vị kiến thức",
      mastery_score: Number(m.mastery_score ?? 0),
      status: m.status as MasteryStatus,
      last_assessed_at: (m.last_assessed_at as string | null) ?? null,
    };
  });

  const strongAreas = masteryAreas
    .filter((m) => m.status === "mastered" || m.mastery_score >= 80)
    .sort((a, b) => b.mastery_score - a.mastery_score)
    .slice(0, 6);

  const reviewTopics = masteryAreas
    .filter(
      (m) =>
        m.status === "needs_review" ||
        ((m.status === "developing" || m.status === "insufficient_evidence") &&
          m.mastery_score < 70)
    )
    .sort((a, b) => a.mastery_score - b.mastery_score)
    .slice(0, 6);

  const overallProgressPercent =
    masteryAreas.length > 0
      ? Math.round(
          (masteryAreas.reduce((acc, item) => acc + item.mastery_score, 0) /
            masteryAreas.length) *
            10
        ) / 10
      : null;

  return {
    curriculum_id: curriculumId ?? null,
    total_assessments_completed: completedAttempts.length,
    overall_progress_percent: overallProgressPercent,
    assessed_nodes_count: masteryAreas.length,
    strong_areas: strongAreas,
    review_topics: reviewTopics,
    recent_activity: recentActivity,
    available_assessments: Array.from(assessmentMap.values()).map((a) => ({
      id: a.id,
      code: a.code,
      title: a.title,
      description: a.description,
      assessment_type: a.assessment_type,
      time_limit_minutes: a.time_limit_minutes,
      question_count: a.question_count,
    })),
  };
}
