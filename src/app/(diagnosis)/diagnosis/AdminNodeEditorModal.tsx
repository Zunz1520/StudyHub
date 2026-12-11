import React, { useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import { apiFetch } from "../../../lib/apiClient";
import type {
  CognitiveLevel,
  EducationLevel,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeType,
  VerificationStatus,
} from "../../../types/diagnosis";

export type AdminEditorMode =
  | { type: "create_curriculum" }
  | { type: "create_node"; curriculumId: string; parentNode: KnowledgeNode | null }
  | { type: "edit_node"; detail: KnowledgeNodeDetailPayload }
  | { type: "edit_prerequisites"; detail: KnowledgeNodeDetailPayload; allNodes: KnowledgeNode[] }
  | { type: "add_objective"; node: KnowledgeNode };

interface AdminNodeEditorModalProps {
  mode: AdminEditorMode;
  onClose: () => void;
  onSaved: () => void;
}

const NODE_TYPE_OPTIONS: Array<{ value: KnowledgeNodeType; label: string }> = [
  { value: "domain", label: "Mạch kiến thức (domain)" },
  { value: "chapter", label: "Chương (chapter)" },
  { value: "lesson", label: "Bài học (lesson)" },
  { value: "topic", label: "Chủ đề (topic)" },
  { value: "concept", label: "Khái niệm (concept)" },
  { value: "learning_outcome", label: "Mục tiêu cần đạt" },
  { value: "skill", label: "Kỹ năng (skill)" },
];

const COGNITIVE_OPTIONS: Array<{ value: CognitiveLevel; label: string }> = [
  { value: "recognition", label: "Nhận biết" },
  { value: "comprehension", label: "Thông hiểu" },
  { value: "application", label: "Vận dụng" },
  { value: "high_application", label: "Vận dụng cao" },
];

const SUBJECT_OPTIONS = [
  "Vật lý",
  "Toán học",
  "Hóa học",
  "Sinh học",
  "Tiếng Anh",
  "Tin học",
  "Khoa học tự nhiên",
];

export default function AdminNodeEditorModal({
  mode,
  onClose,
  onSaved,
}: AdminNodeEditorModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currCode, setCurrCode] = useState("GDPT2018-THPT-L10-VATLY-NEW");
  const [currTitle, setCurrTitle] = useState("");
  const [currLevel, setCurrLevel] = useState<EducationLevel>("high_school");
  const [currGrade, setCurrGrade] = useState<number>(10);
  const [currSubject, setCurrSubject] = useState("Vật lý");
  const [currSeries, setCurrSeries] = useState("Kết nối tri thức với cuộc sống");
  const [currSourceRef, setCurrSourceRef] = useState("");

  const initialNode = mode.type === "edit_node" ? mode.detail.node : null;
  const [nodeCode, setNodeCode] = useState(initialNode?.code ?? "");
  const [nodeTitle, setNodeTitle] = useState(initialNode?.title ?? "");
  const [nodeType, setNodeType] = useState<KnowledgeNodeType>(
    initialNode?.node_type ??
      (mode.type === "create_node" && mode.parentNode?.node_type === "chapter"
        ? "lesson"
        : mode.type === "create_node" && mode.parentNode?.node_type === "lesson"
          ? "topic"
          : "topic")
  );
  const [nodeSortOrder, setNodeSortOrder] = useState<number>(
    initialNode?.sort_order ?? 1
  );
  const [nodeDifficulty, setNodeDifficulty] = useState<number>(
    initialNode?.difficulty_level ?? 2
  );
  const [nodeDescription, setNodeDescription] = useState<string>(
    initialNode?.description ?? initialNode?.summary ?? ""
  );
  const [nodeCognitiveLevels, setNodeCognitiveLevels] = useState<CognitiveLevel[]>(
    initialNode?.cognitive_levels ?? ["recognition", "comprehension"]
  );
  const [nodeVerificationStatus, setNodeVerificationStatus] =
    useState<VerificationStatus>(
      initialNode?.verification_status === "verified" ||
        initialNode?.verification_status === "draft"
        ? initialNode.verification_status
        : "needs_review"
    );
  const [nodeSourceRef, setNodeSourceRef] = useState<string>(
    initialNode?.source_reference ?? ""
  );

  const [selectedPrereqs, setSelectedPrereqs] = useState<
    Array<{
      prerequisite_node_id: string;
      dependency_type: "required" | "recommended";
      rationale: string;
    }>
  >(
    mode.type === "edit_prerequisites"
      ? mode.detail.prerequisites.map((p) => ({
          prerequisite_node_id: p.prerequisite_node_id,
          dependency_type: p.dependency_type,
          rationale: p.rationale ?? "",
        }))
      : []
  );
  const [prereqSearch, setPrereqSearch] = useState("");

  const [objDescription, setObjDescription] = useState("");
  const [objVerb, setObjVerb] = useState("Vận dụng");
  const [objCogLevel, setObjCogLevel] =
    useState<CognitiveLevel>("comprehension");
  const [objCriteriaText, setObjCriteriaText] = useState("");

  const toggleCognitiveLevel = (level: CognitiveLevel) => {
    setNodeCognitiveLevels((prev) =>
      prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      let url = "";
      let method: "POST" | "PATCH" | "PUT" = "POST";
      let body: Record<string, unknown> = {};

      if (mode.type === "create_curriculum") {
        url = "/api/diagnosis/curricula";
        method = "POST";
        body = {
          code: currCode.trim().toUpperCase(),
          title: currTitle.trim(),
          education_level: currLevel,
          grade: currGrade,
          subject: currSubject,
          curriculum_framework: "GDPT 2018",
          textbook_series: currSeries.trim(),
          source_reference: currSourceRef.trim() || null,
          verification_status: "needs_review",
        };
      } else if (mode.type === "create_node") {
        url = "/api/diagnosis/knowledge-nodes";
        method = "POST";
        body = {
          curriculum_id: mode.curriculumId,
          parent_id: mode.parentNode?.id ?? null,
          code: nodeCode.trim().toUpperCase(),
          title: nodeTitle.trim(),
          node_type: nodeType,
          sort_order: nodeSortOrder,
          difficulty_level: nodeDifficulty,
          description: nodeDescription.trim() || null,
          cognitive_levels: nodeCognitiveLevels,
          verification_status: nodeVerificationStatus,
          source_reference: nodeSourceRef.trim() || null,
        };
      } else if (mode.type === "edit_node") {
        url = `/api/diagnosis/knowledge-nodes/${mode.detail.node.id}`;
        method = "PATCH";
        body = {
          title: nodeTitle.trim(),
          node_type: nodeType,
          sort_order: nodeSortOrder,
          difficulty_level: nodeDifficulty,
          description: nodeDescription.trim() || null,
          cognitive_levels: nodeCognitiveLevels,
          verification_status: nodeVerificationStatus,
          source_reference: nodeSourceRef.trim() || null,
        };
      } else if (mode.type === "edit_prerequisites") {
        url = `/api/diagnosis/knowledge-nodes/${mode.detail.node.id}/prerequisites`;
        method = "PUT";
        body = {
          prerequisites: selectedPrereqs.map((p) => ({
            prerequisite_node_id: p.prerequisite_node_id,
            dependency_type: p.dependency_type,
            rationale: p.rationale.trim() || null,
          })),
        };
      } else if (mode.type === "add_objective") {
        url = `/api/diagnosis/knowledge-nodes/${mode.node.id}/objectives`;
        method = "POST";
        body = {
          description: objDescription.trim(),
          action_verb: objVerb.trim(),
          cognitive_level: objCogLevel,
          assessment_criteria: objCriteriaText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          verification_status: "needs_review",
        };
      }

      await apiFetch(url, {
        method,
        body: JSON.stringify(body),
        defaultErrorMessage: "Không thể lưu thay đổi.",
      });

      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu dữ liệu."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titleText =
    mode.type === "create_curriculum"
      ? "Tạo chương trình học mới"
      : mode.type === "create_node"
        ? mode.parentNode
          ? `Thêm nút con cho "${mode.parentNode.title}"`
          : "Thêm nút kiến thức gốc"
        : mode.type === "edit_node"
          ? `Chỉnh sửa nút: ${mode.detail.node.code}`
          : mode.type === "edit_prerequisites"
            ? `Quản lý tiên quyết: ${mode.detail.node.title}`
            : `Thêm mục tiêu cần đạt: ${mode.node.code}`;

  return (
    <div className="fixed inset-0 z-50 bg-[#244B3B]/35 dark:bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-3">
          <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
            {titleText}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#858579] hover:bg-[#F3F1E6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto custom-scrollbar">
          {error && (
            <div className="p-3 rounded-xl bg-[#F9E8E6] border border-[#E8C5C0] text-xs text-[#9E382E] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode.type === "create_curriculum" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Mã chương trình
                  </label>
                  <input
                    required
                    value={currCode}
                    onChange={(e) => setCurrCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Môn học
                  </label>
                  <select
                    value={currSubject}
                    onChange={(e) => setCurrSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    {SUBJECT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Tên chương trình
                </label>
                <input
                  required
                  value={currTitle}
                  onChange={(e) => setCurrTitle(e.target.value)}
                  placeholder="Ví dụ: Vật lý 11 - Kết nối tri thức với cuộc sống"
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Cấp học
                  </label>
                  <select
                    value={currLevel}
                    onChange={(e) => {
                      const next = e.target.value as EducationLevel;
                      setCurrLevel(next);
                      setCurrGrade(next === "high_school" ? 10 : 6);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    <option value="middle_school">THCS (6–9)</option>
                    <option value="high_school">THPT (10–12)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Khối lớp
                  </label>
                  <select
                    value={currGrade}
                    onChange={(e) => setCurrGrade(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    {(currLevel === "middle_school" ? [6, 7, 8, 9] : [10, 11, 12]).map(
                      (g) => (
                        <option key={g} value={g}>
                          Lớp {g}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Bộ sách giáo khoa
                </label>
                <input
                  required
                  value={currSeries}
                  onChange={(e) => setCurrSeries(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Nguồn tham chiếu
                </label>
                <input
                  value={currSourceRef}
                  onChange={(e) => setCurrSourceRef(e.target.value)}
                  placeholder="Chương trình GDPT 2018 / NXB Giáo dục Việt Nam"
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                />
              </div>
            </>
          )}

          {(mode.type === "create_node" || mode.type === "edit_node") && (
            <>
              <div className="grid grid-cols-2 gap-3">
                {mode.type === "create_node" && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                      Mã nút (CODE)
                    </label>
                    <input
                      required
                      value={nodeCode}
                      onChange={(e) => setNodeCode(e.target.value)}
                      placeholder="VL10-C2-B05"
                      className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6]"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Loại nút
                  </label>
                  <select
                    value={nodeType}
                    onChange={(e) =>
                      setNodeType(e.target.value as KnowledgeNodeType)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    {NODE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Thứ tự (sort_order)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={nodeSortOrder}
                    onChange={(e) =>
                      setNodeSortOrder(Number(e.target.value) || 0)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs tabular-nums text-[#30342F] dark:text-[#F1EFE6]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Độ khó (1–5)
                  </label>
                  <select
                    value={nodeDifficulty}
                    onChange={(e) => setNodeDifficulty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>
                        Mức {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Tên đơn vị kiến thức
                </label>
                <input
                  required
                  value={nodeTitle}
                  onChange={(e) => setNodeTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Mô tả trọng tâm
                </label>
                <textarea
                  rows={3}
                  value={nodeDescription}
                  onChange={(e) => setNodeDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Mức độ nhận thức (GDPT 2018)
                </label>
                <div className="flex flex-wrap gap-2">
                  {COGNITIVE_OPTIONS.map((opt) => {
                    const active = nodeCognitiveLevels.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleCognitiveLevel(opt.value)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          active
                            ? "bg-[#087D60] text-white border-[#087D60]"
                            : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Trạng thái kiểm duyệt
                  </label>
                  <select
                    value={nodeVerificationStatus}
                    onChange={(e) =>
                      setNodeVerificationStatus(
                        e.target.value as VerificationStatus
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    <option value="needs_review">Cần rà soát học liệu</option>
                    <option value="draft">Bản nháp (draft)</option>
                    <option value="verified">Đã xác minh (chỉ sau khi đối chiếu bản gốc)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Nguồn tham chiếu
                  </label>
                  <input
                    value={nodeSourceRef}
                    onChange={(e) => setNodeSourceRef(e.target.value)}
                    placeholder="SGK Vật lý 10 KNTT, Bài..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  />
                </div>
              </div>
            </>
          )}

          {mode.type === "edit_prerequisites" && (
            <div className="space-y-3">
              <p className="text-xs text-[#858579]">
                Chọn các đơn vị kiến thức học sinh cần nắm trước khi học{" "}
                <span className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  {mode.detail.node.title}
                </span>
                . Hệ thống tự động chặn mọi quan hệ phụ thuộc vòng lặp.
              </p>

              <input
                type="text"
                value={prereqSearch}
                onChange={(e) => setPrereqSearch(e.target.value)}
                placeholder="Tìm theo mã hoặc tên nút..."
                className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
              />

              <div className="max-h-60 overflow-y-auto divide-y divide-[#E7E5DB] dark:divide-[#2B3730] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl">
                {mode.allNodes
                  .filter(
                    (n) =>
                      n.id !== mode.detail.node.id &&
                      (!prereqSearch.trim() ||
                        `${n.code} ${n.title}`
                          .toLowerCase()
                          .includes(prereqSearch.trim().toLowerCase()))
                  )
                  .map((candidate) => {
                    const existingIdx = selectedPrereqs.findIndex(
                      (p) => p.prerequisite_node_id === candidate.id
                    );
                    const checked = existingIdx >= 0;
                    return (
                      <div
                        key={candidate.id}
                        className="p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            className="accent-[#087D60]"
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedPrereqs((prev) => [
                                  ...prev,
                                  {
                                    prerequisite_node_id: candidate.id,
                                    dependency_type: "required",
                                    rationale: "",
                                  },
                                ]);
                              } else {
                                setSelectedPrereqs((prev) =>
                                  prev.filter(
                                    (p) => p.prerequisite_node_id !== candidate.id
                                  )
                                );
                              }
                            }}
                          />
                          <span className="font-mono text-[11px] text-[#858579]">
                            {candidate.code}
                          </span>
                          <span className="truncate text-[#30342F] dark:text-[#F1EFE6]">
                            {candidate.title}
                          </span>
                        </label>

                        {checked && (
                          <select
                            value={selectedPrereqs[existingIdx].dependency_type}
                            onChange={(e) => {
                              const nextType = e.target.value as
                                | "required"
                                | "recommended";
                              setSelectedPrereqs((prev) =>
                                prev.map((item, idx) =>
                                  idx === existingIdx
                                    ? { ...item, dependency_type: nextType }
                                    : item
                                )
                              );
                            }}
                            className="px-2 py-1 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-[11px]"
                          >
                            <option value="required">Bắt buộc</option>
                            <option value="recommended">Khuyến nghị</option>
                          </select>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {mode.type === "add_objective" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Động từ hành động
                  </label>
                  <input
                    required
                    value={objVerb}
                    onChange={(e) => setObjVerb(e.target.value)}
                    placeholder="Phân tích / Tính toán / Vận dụng"
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Mức độ nhận thức
                  </label>
                  <select
                    value={objCogLevel}
                    onChange={(e) =>
                      setObjCogLevel(e.target.value as CognitiveLevel)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6]"
                  >
                    {COGNITIVE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Mô tả yêu cầu cần đạt
                </label>
                <textarea
                  required
                  rows={3}
                  value={objDescription}
                  onChange={(e) => setObjDescription(e.target.value)}
                  placeholder="Ví dụ: Vận dụng được công thức gia tốc a = Δv/Δt để giải bài toán chuyển động thẳng biến đổi đều."
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Tiêu chí đánh giá (mỗi dòng một tiêu chí)
                </label>
                <textarea
                  rows={3}
                  value={objCriteriaText}
                  onChange={(e) => setObjCriteriaText(e.target.value)}
                  placeholder={"Xác định đúng dấu của vận tốc và gia tốc\nQuy đổi đơn vị sang m/s và m/s²"}
                  className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] resize-none"
                />
              </div>
            </>
          )}

          <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F3F1E6] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-60 text-white text-xs font-medium flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
