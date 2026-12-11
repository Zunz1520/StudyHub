import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Edit3,
  FileEdit,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Target,
  Wrench,
} from "lucide-react";
import { apiFetch } from "../../../lib/apiClient";
import { useAuth } from "../../../contexts/AuthContext";
import { localDataProvider } from "../../../data/LocalDataProvider";
import type {
  CognitiveLevel,
  ConceptCategory,
  Curriculum,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeType,
  SkillCategory,
  VerificationStatus,
} from "../../../types/diagnosis";
import { getDevSampleNodeDetail } from "./devSampleCurriculum";

interface KnowledgeDetailPanelProps {
  selectedNode: KnowledgeNode | null;
  curriculum: Curriculum | null;
  isAdminMode: boolean;
  isSampleMode?: boolean;
  onSelectNodeById: (nodeId: string) => void;
  onEditNode?: (detail: KnowledgeNodeDetailPayload) => void;
  onAddChildNode?: (parentNode: KnowledgeNode) => void;
  onEditPrerequisites?: (detail: KnowledgeNodeDetailPayload) => void;
  onAddObjective?: (node: KnowledgeNode) => void;
  refreshSignal?: number;
}

const NODE_TYPE_LABELS: Record<KnowledgeNodeType, string> = {
  domain: "Mạch kiến thức",
  chapter: "Chương",
  lesson: "Bài học",
  topic: "Chủ đề",
  concept: "Khái niệm",
  learning_outcome: "Mục tiêu cần đạt",
  skill: "Kỹ năng",
};

const COGNITIVE_LABELS: Record<CognitiveLevel, string> = {
  recognition: "Nhận biết",
  comprehension: "Thông hiểu",
  application: "Vận dụng",
  high_application: "Vận dụng cao",
};

const CONCEPT_CATEGORY_LABELS: Record<ConceptCategory, string> = {
  physical_quantity: "Đại lượng vật lý",
  definition: "Định nghĩa",
  law_principle: "Định luật / Nguyên lý",
  mathematical_relationship: "Hệ thức toán học",
  phenomenon: "Hiện tượng",
  experimental_method: "Phương pháp thực nghiệm",
};

const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  formula_application: "Vận dụng công thức",
  unit_conversion: "Đổi đơn vị SI",
  graph_interpretation: "Đọc & phân tích đồ thị",
  experimental_reasoning: "Tư duy thực nghiệm",
  problem_solving: "Giải quyết vấn đề",
  conceptual_analysis: "Phân tích khái niệm",
};

function renderVerificationMeta(status: VerificationStatus | undefined) {
  switch (status) {
    case "verified":
      return {
        label: "Đã xác minh chuẩn GDPT",
        textClass: "text-[#087D60]",
        icon: <ShieldCheck className="w-4 h-4 text-[#087D60] shrink-0" />,
      };
    case "draft":
      return {
        label: "Bản nháp (chưa phát hành)",
        textClass: "text-[#858579]",
        icon: <FileEdit className="w-4 h-4 text-[#858579] shrink-0" />,
      };
    default:
      return {
        label: "Cần rà soát học liệu gốc",
        textClass: "text-[#7A5418] dark:text-[#E9C98E]",
        icon: <ShieldAlert className="w-4 h-4 text-[#B47D27] shrink-0" />,
      };
  }
}

export default function KnowledgeDetailPanel({
  selectedNode,
  curriculum,
  isAdminMode,
  isSampleMode = false,
  onSelectNodeById,
  onEditNode,
  onAddChildNode,
  onEditPrerequisites,
  onAddObjective,
  refreshSignal = 0,
}: KnowledgeDetailPanelProps) {
  const { isDemoMode } = useAuth();
  const [detail, setDetail] = useState<KnowledgeNodeDetailPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedNode) {
      setDetail(null);
      setError(null);
      return;
    }

    if (isSampleMode) {
      setIsLoading(false);
      setError(null);
      setDetail(getDevSampleNodeDetail(selectedNode.id));
      return;
    }

    const controller = new AbortController();

    async function loadDetail() {
      if (!selectedNode) return;

      setIsLoading(true);
      setError(null);
      try {
        const data = isDemoMode
          ? await localDataProvider.getKnowledgeNodeDetail(selectedNode.id)
          : await apiFetch<KnowledgeNodeDetailPayload>(
              `/api/diagnosis/knowledge-nodes/${selectedNode.id}`,
              {
                method: "GET",
                signal: controller.signal,
                defaultErrorMessage: "Không thể tải chi tiết nút kiến thức.",
              }
            );

        if (!controller.signal.aborted) {
          setDetail(data);
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải chi tiết kiến thức."
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    loadDetail();
    return () => controller.abort();
  }, [selectedNode?.id, refreshSignal, isSampleMode, isDemoMode]);

  if (!selectedNode) {
    return (
      <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-8 flex flex-col items-center justify-center text-center min-h-[460px]">
        <BookOpen className="w-8 h-8 text-[#858579] mb-3" />
        <p className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
          Chọn một đơn vị kiến thức để xem chi tiết
        </p>
        <p className="text-xs text-[#858579] mt-1 max-w-sm leading-relaxed">
          Nhấn vào bất kỳ chương, bài học hoặc chủ đề nào trong cây tri thức để xem khái niệm, mục tiêu cần đạt, kỹ năng và kiến thức tiên quyết.
        </p>
      </div>
    );
  }

  const activeNode = detail?.node ?? selectedNode;
  const verificationMeta = renderVerificationMeta(activeNode.verification_status);
  const difficulty = activeNode.difficulty_level ?? 2;
  const cognitiveLevels = activeNode.cognitive_levels ?? [];
  const structuredObjectives = detail?.structured_objectives ?? [];
  const concepts = detail?.concepts ?? activeNode.key_concepts ?? [];
  const skills = detail?.skills ?? activeNode.required_skills ?? [];
  const prerequisites = detail?.prerequisites ?? [];
  const dependents = detail?.dependents ?? [];
  const sources = detail?.sources ?? [];

  return (
    <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] flex flex-col divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
      {/* Header */}
      <div className="p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#858579] flex-wrap">
              <span className="font-mono font-semibold text-[#087D60] dark:text-[#55C7A6]">
                {activeNode.code}
              </span>
              <span>·</span>
              <span className="font-medium text-[#30342F] dark:text-[#F1EFE6]">
                {NODE_TYPE_LABELS[activeNode.node_type]}
              </span>
              <span>·</span>
              <span className="tabular-nums">Độ khó {difficulty}/5</span>
            </div>
            <h4 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
              {activeNode.title}
            </h4>
          </div>

          {isLoading && (
            <Loader2 className="w-4 h-4 text-[#087D60] animate-spin shrink-0 mt-1" />
          )}
        </div>

        {detail?.parent && (
          <div className="flex items-center gap-1.5 text-xs text-[#858579]">
            <span>Thuộc:</span>
            <button
              type="button"
              onClick={() => onSelectNodeById(detail.parent!.id)}
              className="inline-flex items-center gap-1 font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
            >
              <span>{detail.parent.title}</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1 text-xs">
          <div className="flex items-center gap-2">
            {verificationMeta.icon}
            <span className={`font-medium ${verificationMeta.textClass}`}>
              {verificationMeta.label}
            </span>
          </div>
          {cognitiveLevels.length > 0 && (
            <span className="text-[11px] text-[#858579] truncate">
              {cognitiveLevels.map((lvl) => COGNITIVE_LABELS[lvl]).join(" · ")}
            </span>
          )}
        </div>

        {isAdminMode && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {detail && onEditNode && (
              <button
                type="button"
                onClick={() => onEditNode(detail)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Chỉnh sửa nút</span>
              </button>
            )}
            {onAddChildNode && (
              <button
                type="button"
                onClick={() => onAddChildNode(activeNode)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm nút con</span>
              </button>
            )}
            {detail && onEditPrerequisites && (
              <button
                type="button"
                onClick={() => onEditPrerequisites(detail)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Tiên quyết</span>
              </button>
            )}
            {onAddObjective && (
              <button
                type="button"
                onClick={() => onAddObjective(activeNode)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Target className="w-3.5 h-3.5" />
                <span>+ Mục tiêu</span>
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="px-5 py-3 bg-[#F9E8E6] text-xs text-[#9E382E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Body sections */}
      <div className="p-5 space-y-5 overflow-y-auto max-h-[540px] custom-scrollbar">
        <section className="space-y-1.5">
          <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579]">
            Mô tả trọng tâm
          </h5>
          <p className="text-sm text-[#30342F] dark:text-[#F1EFE6] leading-relaxed">
            {activeNode.description ||
              activeNode.summary ||
              "Chưa có mô tả chi tiết cho đơn vị kiến thức này."}
          </p>
        </section>

        {detail && detail.children.length > 0 && (
          <section className="space-y-2">
            <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Thành phần trực thuộc ({detail.children.length})</span>
            </h5>
            <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] border-t border-b border-[#E7E5DB] dark:border-[#2B3730]">
              {detail.children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => onSelectNodeById(child.id)}
                  className="w-full py-2 px-1 flex items-center justify-between gap-2 text-left hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#858579] shrink-0">
                      {child.code}
                    </span>
                    <span className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                      {child.title}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#858579] shrink-0">
                    {NODE_TYPE_LABELS[child.node_type]}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[#087D60]" />
            <span>
              Yêu cầu cần đạt (
              {structuredObjectives.length > 0
                ? structuredObjectives.length
                : activeNode.learning_objectives.length}
              )
            </span>
          </h5>

          {structuredObjectives.length > 0 ? (
            <ul className="space-y-2.5">
              {structuredObjectives.map((obj) => (
                <li
                  key={obj.id}
                  className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#087D60] dark:text-[#55C7A6]">
                      Động từ: {obj.action_verb} · {COGNITIVE_LABELS[obj.cognitive_level]}
                    </span>
                    {obj.code && (
                      <span className="font-mono text-[#858579]">{obj.code}</span>
                    )}
                  </div>
                  <p className="text-xs text-[#30342F] dark:text-[#F1EFE6] leading-relaxed">
                    {obj.description}
                  </p>
                  {obj.assessment_criteria && obj.assessment_criteria.length > 0 && (
                    <ul className="pt-1 space-y-1 text-[11px] text-[#858579]">
                      {obj.assessment_criteria.map((crit, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-[#087D60] shrink-0 mt-0.5" />
                          <span>{crit}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          ) : activeNode.learning_objectives.length > 0 ? (
            <ul className="space-y-2">
              {activeNode.learning_objectives.map((objective, idx) => (
                <li
                  key={`${activeNode.id}-lo-${idx}`}
                  className="flex items-start gap-2 text-xs text-[#30342F] dark:text-[#F1EFE6] bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] p-2.5 rounded-xl"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60] shrink-0 mt-0.5" />
                  <span>{objective}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#858579] italic">
              Chưa có yêu cầu cần đạt chi tiết ở cấp nút này (xem các bài học / chủ đề con).
            </p>
          )}
        </section>

        {concepts.length > 0 && (
          <section className="space-y-2">
            <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579]">
              Khái niệm &amp; Công thức cốt lõi ({concepts.length})
            </h5>
            <div className="space-y-2">
              {concepts.map((concept, idx) => (
                <div
                  key={concept.id ?? `${concept.code}-${idx}`}
                  className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      {concept.name}
                    </span>
                    <span className="text-[11px] text-[#858579]">
                      {CONCEPT_CATEGORY_LABELS[concept.category]}
                    </span>
                  </div>
                  {concept.summary && (
                    <p className="text-xs text-[#858579] leading-relaxed">
                      {concept.summary}
                    </p>
                  )}
                  {(concept.formula_latex || concept.units) && (
                    <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#244B3B] dark:text-[#BCE2D1]">
                      {concept.formula_latex && (
                        <span>Công thức: {concept.formula_latex}</span>
                      )}
                      {concept.units && (
                        <span className="text-[#858579]">
                          Đơn vị SI: {concept.units}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {skills.length > 0 && (
          <section className="space-y-2">
            <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Kỹ năng thực hành &amp; Giải bài tập ({skills.length})</span>
            </h5>
            <div className="space-y-2">
              {skills.map((skill, idx) => (
                <div
                  key={skill.id ?? `${skill.code}-${idx}`}
                  className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      {skill.name}
                    </span>
                    <span className="text-[11px] text-[#858579]">
                      {SKILL_CATEGORY_LABELS[skill.category]}
                    </span>
                  </div>
                  {skill.description && (
                    <p className="text-xs text-[#858579]">{skill.description}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-[#087D60]" />
            <span>Mạch phụ thuộc kiến thức (DAG)</span>
          </h5>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                <ArrowDownLeft className="w-3.5 h-3.5 text-[#B47D27]" />
                <span>Cần học trước ({prerequisites.length})</span>
              </div>
              {prerequisites.length > 0 ? (
                <ul className="space-y-1.5">
                  {prerequisites.map((edge) => (
                    <li key={edge.id}>
                      <button
                        type="button"
                        onClick={() => onSelectNodeById(edge.prerequisite_node_id)}
                        className="text-left w-full text-xs text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
                      >
                        <span className="font-mono text-[11px] mr-1">
                          {edge.node?.code ?? ""}
                        </span>
                        <span>{edge.node?.title ?? edge.prerequisite_node_id}</span>
                      </button>
                      {edge.rationale && (
                        <p className="text-[11px] text-[#858579]">
                          {edge.dependency_type === "recommended"
                            ? "Khuyến nghị"
                            : "Bắt buộc"}{" "}
                          · {edge.rationale}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-[#858579]">
                  Không có điều kiện tiên quyết trực tiếp.
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                <ArrowUpRight className="w-3.5 h-3.5 text-[#087D60]" />
                <span>Mở đường cho ({dependents.length})</span>
              </div>
              {dependents.length > 0 ? (
                <ul className="space-y-1.5">
                  {dependents.map((edge) => (
                    <li key={edge.id}>
                      <button
                        type="button"
                        onClick={() => onSelectNodeById(edge.knowledge_node_id)}
                        className="text-left w-full text-xs text-[#244B3B] dark:text-[#BCE2D1] hover:underline cursor-pointer"
                      >
                        <span className="font-mono text-[11px] mr-1">
                          {edge.node?.code ?? ""}
                        </span>
                        <span>{edge.node?.title ?? edge.knowledge_node_id}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-[#858579]">
                  Chưa có nút kiến thức phụ thuộc trực tiếp phía sau.
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
          <h5 className="text-[11px] font-medium uppercase tracking-wider text-[#858579]">
            Nguồn tham chiếu &amp; Đối chiếu học liệu
          </h5>
          <p className="text-xs text-[#858579] leading-relaxed">
            {activeNode.source_reference ||
              curriculum?.source_reference ||
              "Chương trình GDPT 2018 · Bộ sách Kết nối tri thức với cuộc sống (NXB Giáo dục Việt Nam)."}
          </p>
          {sources.length > 0 && (
            <ul className="space-y-1 text-[11px] text-[#858579]">
              {sources.map((src) => (
                <li key={src.id}>
                  · {src.title}
                  {src.publisher ? ` (${src.publisher})` : ""} —{" "}
                  <span className="font-medium">
                    {renderVerificationMeta(src.verification_status).label}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
