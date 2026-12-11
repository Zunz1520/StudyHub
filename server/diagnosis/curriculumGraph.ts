import type {
  CognitiveLevel,
  CurriculumImportNodePreview,
  CurriculumImportPreviewPayload,
  KnowledgeNode,
  KnowledgeNodeType,
} from "../../src/types/diagnosis";

const VALID_NODE_TYPES = new Set<KnowledgeNodeType>([
  "domain",
  "chapter",
  "lesson",
  "topic",
  "concept",
  "learning_outcome",
  "skill",
]);

const VALID_COGNITIVE_LEVELS = new Set<CognitiveLevel>([
  "recognition",
  "comprehension",
  "application",
  "high_application",
]);

export function slugifyVietnameseText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

/**
 * Checks whether adding directed dependency edges (prerequisite -> target) creates
 * any cycle in the prerequisite DAG. Returns the cycle chain if found, or null.
 */
export function detectPrerequisiteCycle(
  existingEdges: Array<{ nodeId: string; prerequisiteId: string }>,
  proposedEdges: Array<{ nodeId: string; prerequisiteId: string }>
): string[] | null {
  // Build adjacency map: node -> prerequisites it requires
  const adj = new Map<string, string[]>();
  const addEdge = (nodeId: string, prereqId: string) => {
    const list = adj.get(nodeId) ?? [];
    if (!list.includes(prereqId)) {
      list.push(prereqId);
      adj.set(nodeId, list);
    }
  };

  for (const edge of existingEdges) {
    if (edge.nodeId === edge.prerequisiteId) {
      return [edge.nodeId, edge.prerequisiteId];
    }
    addEdge(edge.nodeId, edge.prerequisiteId);
  }

  for (const edge of proposedEdges) {
    if (edge.nodeId === edge.prerequisiteId) {
      return [edge.nodeId, edge.prerequisiteId];
    }
    addEdge(edge.nodeId, edge.prerequisiteId);
  }

  // 3-color DFS (0 = unvisited, 1 = visiting, 2 = visited)
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];

  const dfs = (u: string): string[] | null => {
    color.set(u, 1);
    stack.push(u);

    for (const v of adj.get(u) ?? []) {
      const state = color.get(v) ?? 0;
      if (state === 1) {
        const idx = stack.indexOf(v);
        return idx >= 0 ? [...stack.slice(idx), v] : [v, u, v];
      }
      if (state === 0) {
        const cycle = dfs(v);
        if (cycle) return cycle;
      }
    }

    stack.pop();
    color.set(u, 2);
    return null;
  };

  for (const node of adj.keys()) {
    if ((color.get(node) ?? 0) === 0) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }

  return null;
}

/**
 * Checks whether assigning `newParentId` to `nodeId` would create a circular parent chain.
 */
export function detectParentCycle(
  nodes: Array<{ id: string; parent_id: string | null }>,
  nodeId: string,
  newParentId: string | null
): boolean {
  if (!newParentId) return false;
  if (newParentId === nodeId) return true;

  const parentMap = new Map<string, string | null>();
  for (const n of nodes) {
    parentMap.set(n.id, n.parent_id);
  }

  const visited = new Set<string>([nodeId]);
  let cursor: string | null = newParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor) ?? null;
  }
  return false;
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields, and embedded commas/newlines.
 */
export function parseCsvRecords(rawCsv: string): Array<Record<string, string>> {
  const text = rawCsv.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      i++;
    } else if (ch === "\n") {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const records: Array<Record<string, string>> = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every((cell) => cell === "")) continue;
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = (row[idx] ?? "").trim();
    });
    records.push(record);
  }

  return records;
}

interface RawImportItem {
  code?: unknown;
  title?: unknown;
  name?: unknown;
  slug?: unknown;
  node_type?: unknown;
  parent_code?: unknown;
  sort_order?: unknown;
  description?: unknown;
  summary?: unknown;
  difficulty_level?: unknown;
  cognitive_levels?: unknown;
  prerequisite_codes?: unknown;
  learning_objectives?: unknown;
  source_reference?: unknown;
}

function parseListField(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch {
        // Fall through to delimiter split
      }
    }
    return trimmed
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Parses JSON or CSV curriculum payloads, validates required fields, detects duplicates,
 * checks parent-child references, detects prerequisite cycles, and returns a dry-run preview.
 * Imported nodes are never automatically verified.
 */
export function buildCurriculumImportPreview(params: {
  curriculumId: string;
  sourceFormat: "json" | "csv" | "xlsx";
  rawContent: string;
  existingNodes: KnowledgeNode[];
  existingPrerequisites: Array<{ knowledge_node_id: string; prerequisite_node_id: string }>;
}): CurriculumImportPreviewPayload {
  const {
    curriculumId,
    sourceFormat,
    rawContent,
    existingNodes,
    existingPrerequisites,
  } = params;

  const globalErrors: string[] = [];
  let rawItems: RawImportItem[] = [];

  if (sourceFormat === "xlsx") {
    globalErrors.push(
      "Định dạng Excel (.xlsx) nhị phân cần được xuất sang CSV (UTF-8) hoặc JSON trước khi tải lên trong phiên bản hiện tại."
    );
  } else if (sourceFormat === "json") {
    try {
      const parsed = JSON.parse(rawContent);
      if (Array.isArray(parsed)) {
        rawItems = parsed;
      } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as any).nodes)) {
        rawItems = (parsed as any).nodes;
      } else {
        globalErrors.push("Dữ liệu JSON phải là một mảng node hoặc đối tượng có trường `nodes`.");
      }
    } catch {
      globalErrors.push("Không thể phân tích cú pháp JSON. Vui lòng kiểm tra dấu ngoặc và dấu phẩy.");
    }
  } else if (sourceFormat === "csv") {
    const csvRows = parseCsvRecords(rawContent);
    if (csvRows.length === 0) {
      globalErrors.push("Tệp CSV trống hoặc thiếu dòng tiêu đề / dữ liệu.");
    } else {
      rawItems = csvRows;
    }
  }

  if (rawItems.length > 500) {
    globalErrors.push("Mỗi đợt nhập tối đa 500 nút kiến thức để đảm bảo an toàn dữ liệu.");
    rawItems = rawItems.slice(0, 500);
  }

  const existingByCode = new Map<string, KnowledgeNode>();
  const existingCodeById = new Map<string, string>();
  for (const node of existingNodes) {
    existingByCode.set(node.code.toUpperCase(), node);
    existingCodeById.set(node.id, node.code.toUpperCase());
  }

  const seenBatchCodes = new Set<string>();
  const duplicateCodes = new Set<string>();
  const previewRows: CurriculumImportNodePreview[] = [];

  rawItems.forEach((item, index) => {
    const rowNumber = index + 1;
    const rowErrors: string[] = [];

    const code = typeof item.code === "string" ? item.code.trim().toUpperCase() : "";
    const rawTitle =
      typeof item.title === "string"
        ? item.title.trim()
        : typeof item.name === "string"
          ? item.name.trim()
          : "";
    const slugRaw = typeof item.slug === "string" ? item.slug.trim() : "";
    const slug = slugRaw ? slugifyVietnameseText(slugRaw) : slugifyVietnameseText(rawTitle || code);

    const nodeTypeRaw =
      typeof item.node_type === "string" ? item.node_type.trim() : "";
    const nodeType = VALID_NODE_TYPES.has(nodeTypeRaw as KnowledgeNodeType)
      ? (nodeTypeRaw as KnowledgeNodeType)
      : "topic";

    const parentCode =
      typeof item.parent_code === "string" && item.parent_code.trim()
        ? item.parent_code.trim().toUpperCase()
        : null;

    const description =
      typeof item.description === "string"
        ? item.description.trim()
        : typeof item.summary === "string"
          ? item.summary.trim()
          : "";

    const sortOrderRaw =
      typeof item.sort_order === "number"
        ? item.sort_order
        : typeof item.sort_order === "string" && item.sort_order.trim()
          ? Number.parseInt(item.sort_order.trim(), 10)
          : rowNumber;
    const sortOrder = Number.isInteger(sortOrderRaw) && sortOrderRaw >= 0 ? sortOrderRaw : rowNumber;

    const diffRaw =
      typeof item.difficulty_level === "number"
        ? item.difficulty_level
        : typeof item.difficulty_level === "string" && item.difficulty_level.trim()
          ? Number.parseInt(item.difficulty_level.trim(), 10)
          : 2;
    const difficultyLevel =
      Number.isInteger(diffRaw) && diffRaw >= 1 && diffRaw <= 5 ? diffRaw : 2;

    if (!code) rowErrors.push("Thiếu mã nút (`code`).");
    else if (!/^[A-Z0-9_-]{2,64}$/.test(code)) {
      rowErrors.push("Mã `code` chỉ được chứa chữ hoa, số, `-` hoặc `_` (2–64 ký tự).");
    }

    if (!rawTitle) rowErrors.push("Thiếu tên nút (`title`).");
    if (!VALID_NODE_TYPES.has(nodeTypeRaw as KnowledgeNodeType)) {
      rowErrors.push(
        `Loại nút \`node_type\` không hợp lệ ('${nodeTypeRaw || "trống"}').`
      );
    }

    if (code) {
      if (seenBatchCodes.has(code)) {
        duplicateCodes.add(code);
        rowErrors.push(`Trùng mã nút '${code}' trong dữ liệu nhập.`);
      }
      seenBatchCodes.add(code);
    }

    if (parentCode && parentCode === code) {
      rowErrors.push("Nút không thể tự làm nút cha của chính mình.");
    }

    const rawCog = parseListField(item.cognitive_levels);
    const cognitiveLevels: CognitiveLevel[] = [];
    for (const c of rawCog) {
      if (VALID_COGNITIVE_LEVELS.has(c as CognitiveLevel)) {
        cognitiveLevels.push(c as CognitiveLevel);
      } else {
        rowErrors.push(`Mức nhận thức '${c}' không hợp lệ.`);
      }
    }

    const prerequisiteCodes = parseListField(item.prerequisite_codes).map((c) =>
      c.toUpperCase()
    );
    if (code && prerequisiteCodes.includes(code)) {
      rowErrors.push("Nút không thể tự làm điều kiện tiên quyết của chính mình.");
    }

    const objectivesList: CurriculumImportNodePreview["learning_objectives"] = [];
    if (Array.isArray(item.learning_objectives)) {
      for (const obj of item.learning_objectives) {
        if (typeof obj === "string" && obj.trim()) {
          objectivesList.push({
            description: obj.trim(),
            action_verb: "vận dụng",
            cognitive_level: "comprehension",
            assessment_criteria: [],
          });
        } else if (obj && typeof obj === "object") {
          const rec = obj as Record<string, unknown>;
          const desc = typeof rec.description === "string" ? rec.description.trim() : "";
          const verb = typeof rec.action_verb === "string" ? rec.action_verb.trim() : "vận dụng";
          const cog = VALID_COGNITIVE_LEVELS.has(rec.cognitive_level as CognitiveLevel)
            ? (rec.cognitive_level as CognitiveLevel)
            : "comprehension";
          const criteria = parseListField(rec.assessment_criteria);
          if (desc) {
            objectivesList.push({
              description: desc,
              action_verb: verb || "vận dụng",
              cognitive_level: cog,
              assessment_criteria: criteria,
            });
          }
        }
      }
    } else if (typeof item.learning_objectives === "string" && item.learning_objectives.trim()) {
      for (const desc of parseListField(item.learning_objectives)) {
        objectivesList.push({
          description: desc,
          action_verb: "vận dụng",
          cognitive_level: "comprehension",
          assessment_criteria: [],
        });
      }
    }

    const sourceRef =
      typeof item.source_reference === "string" && item.source_reference.trim()
        ? item.source_reference.trim()
        : null;

    const isUpdate = Boolean(code && existingByCode.has(code));

    previewRows.push({
      rowNumber,
      code,
      title: rawTitle,
      slug,
      node_type: nodeType,
      parent_code: parentCode,
      sort_order: sortOrder,
      description,
      difficulty_level: difficultyLevel,
      cognitive_levels: cognitiveLevels,
      prerequisite_codes: prerequisiteCodes,
      learning_objectives: objectivesList,
      source_reference: sourceRef,
      status: rowErrors.length > 0 ? "error" : isUpdate ? "update" : "new",
      errors: rowErrors,
    });
  });

  // Second pass: validate parent_code and prerequisite_codes existence + detect cycles
  const allAvailableCodes = new Set<string>([
    ...existingByCode.keys(),
    ...seenBatchCodes,
  ]);
  const missingParents = new Set<string>();

  for (const row of previewRows) {
    if (row.parent_code && !allAvailableCodes.has(row.parent_code)) {
      missingParents.add(row.parent_code);
      row.errors.push(`Không tìm thấy nút cha với mã '${row.parent_code}'.`);
      row.status = "error";
    }
    for (const prereq of row.prerequisite_codes) {
      if (!allAvailableCodes.has(prereq)) {
        row.errors.push(`Không tìm thấy nút tiên quyết với mã '${prereq}'.`);
        row.status = "error";
      }
    }
  }

  // Parent-child cycle detection across combined graph (by code)
  const parentCodeMap = new Map<string, string | null>();
  for (const n of existingNodes) {
    const pCode = n.parent_id ? existingCodeById.get(n.parent_id) ?? null : null;
    parentCodeMap.set(n.code.toUpperCase(), pCode);
  }
  for (const row of previewRows) {
    if (row.code) {
      parentCodeMap.set(row.code, row.parent_code);
    }
  }

  const circularDependencies: string[] = [];
  for (const row of previewRows) {
    if (!row.code || !row.parent_code) continue;
    const visited = new Set<string>([row.code]);
    let cur: string | null = row.parent_code;
    while (cur) {
      if (visited.has(cur)) {
        const msg = `Vòng lặp cây cha-con tại nút '${row.code}' → '${cur}'.`;
        circularDependencies.push(msg);
        row.errors.push(msg);
        row.status = "error";
        break;
      }
      visited.add(cur);
      cur = parentCodeMap.get(cur) ?? null;
    }
  }

  // Prerequisite DAG cycle detection across existing + imported edges (by code)
  const existingPrereqCodeEdges: Array<{ nodeId: string; prerequisiteId: string }> = [];
  for (const edge of existingPrerequisites) {
    const nodeCode = existingCodeById.get(edge.knowledge_node_id);
    const prereqCode = existingCodeById.get(edge.prerequisite_node_id);
    if (nodeCode && prereqCode) {
      existingPrereqCodeEdges.push({ nodeId: nodeCode, prerequisiteId: prereqCode });
    }
  }

  const proposedPrereqEdges: Array<{ nodeId: string; prerequisiteId: string }> = [];
  for (const row of previewRows) {
    if (!row.code) continue;
    for (const prereqCode of row.prerequisite_codes) {
      proposedPrereqEdges.push({ nodeId: row.code, prerequisiteId: prereqCode });
    }
  }

  const prereqCycle = detectPrerequisiteCycle(existingPrereqCodeEdges, proposedPrereqEdges);
  if (prereqCycle) {
    const msg = `Phát hiện vòng lặp tiên quyết: ${prereqCycle.join(" → ")}`;
    circularDependencies.push(msg);
    globalErrors.push(msg);
  }

  const errorCount =
    globalErrors.length + previewRows.filter((r) => r.errors.length > 0).length;

  return {
    curriculum_id: curriculumId,
    source_format: sourceFormat,
    valid: errorCount === 0 && previewRows.length > 0,
    summary: {
      total_rows: previewRows.length,
      new_nodes: previewRows.filter((r) => r.status === "new").length,
      updated_nodes: previewRows.filter((r) => r.status === "update").length,
      error_count: errorCount,
      duplicate_codes: Array.from(duplicateCodes),
      missing_parents: Array.from(missingParents),
      circular_dependencies: circularDependencies,
    },
    errors: globalErrors,
    rows: previewRows,
  };
}
