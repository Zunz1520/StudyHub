import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  FolderTree,
  HelpCircle,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import type {
  KnowledgeMapNodeItem,
  KnowledgeMapPayload,
  KnowledgeMapStatus,
  KnowledgeMapTopicDetailPayload,
} from "../../types/student";
import { studentApi } from "../../lib/studentApi";

interface StudentKnowledgeMapSectionProps {
  knowledgeMap: KnowledgeMapPayload | null;
  isLoading: boolean;
  error: string | null;
  selectedCurriculumId: string;
  onSelectCurriculumId: (curriculumId: string) => void;
  onRetry: () => void;
  onNavigateAppTab: (
    tab: "diagnosis" | "ai-assistant",
    diagnosisView?: "overview" | "tree"
  ) => void;
}

const STATUS_META: Record<
  KnowledgeMapStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  NOT_ASSESSED: {
    label: "Chưa đánh giá",
    textClass: "text-[#858579] dark:text-[#9BA59B]",
    bgClass: "bg-[#EAE7DA] dark:bg-[#19221C]",
  },
  INSUFFICIENT_DATA: {
    label: "Chưa đủ dữ liệu",
    textClass: "text-[#7A5418] dark:text-[#E9C98E]",
    bgClass: "bg-[#F6EEDF] dark:bg-[#2B2418]",
  },
  NEEDS_REVIEW: {
    label: "Cần ôn lại",
    textClass: "text-[#9E382E] dark:text-[#F2A69F]",
    bgClass: "bg-[#F9E8E6] dark:bg-[#35201E]",
  },
  DEVELOPING: {
    label: "Đang tiến bộ",
    textClass: "text-[#244B3B] dark:text-[#BCE2D1]",
    bgClass: "bg-[#E4EEE9] dark:bg-[#23382E]",
  },
  PROFICIENT: {
    label: "Thành thạo",
    textClass: "text-[#087D60] dark:text-[#55C7A6]",
    bgClass: "bg-[#D5EFE5] dark:bg-[#193A2E]",
  },
};

function renderStatusIcon(status: KnowledgeMapStatus) {
  switch (status) {
    case "PROFICIENT":
      return <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60] shrink-0" />;
    case "DEVELOPING":
      return <TrendingUp className="w-3.5 h-3.5 text-[#244B3B] dark:text-[#55C7A6] shrink-0" />;
    case "NEEDS_REVIEW":
      return <AlertTriangle className="w-3.5 h-3.5 text-[#9E382E] shrink-0" />;
    case "INSUFFICIENT_DATA":
      return <HelpCircle className="w-3.5 h-3.5 text-[#B47D27] shrink-0" />;
    default:
      return <CircleDashed className="w-3.5 h-3.5 text-[#858579] shrink-0" />;
  }
}

export default function StudentKnowledgeMapSection({
  knowledgeMap,
  isLoading,
  error,
  selectedCurriculumId,
  onSelectCurriculumId,
  onRetry,
  onNavigateAppTab,
}: StudentKnowledgeMapSectionProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [topicDetail, setTopicDetail] =
    useState<KnowledgeMapTopicDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!knowledgeMap) return;
    const initialExpanded = new Set<string>();
    for (const root of knowledgeMap.tree) {
      initialExpanded.add(root.id);
    }
    setExpandedIds(initialExpanded);
    if (knowledgeMap.flatNodes.length > 0 && !selectedNodeId) {
      setSelectedNodeId(knowledgeMap.flatNodes[0].id);
    }
  }, [knowledgeMap?.curriculum?.id]);

  useEffect(() => {
    if (!selectedNodeId) {
      setTopicDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    studentApi
      .getKnowledgeMapTopicDetail(selectedNodeId)
      .then((res) => {
        if (!cancelled) setTopicDetail(res);
      })
      .catch(() => {
        if (!cancelled) setTopicDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedNodeId]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-16 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        <div className="h-80 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-6 space-y-3">
        <p className="text-sm font-semibold text-[#9E382E]">
          Không thể tải Bản đồ kiến thức
        </p>
        <p className="text-xs text-[#6B3A35]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-[#9E382E] text-white text-xs font-medium cursor-pointer"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  if (!knowledgeMap || !knowledgeMap.curriculum) {
    return (
      <div className="rounded-2xl border border-dashed border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-10 text-center space-y-3">
        <FolderTree className="w-8 h-8 text-[#087D60] mx-auto" />
        <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
          Chưa có chương trình học khả dụng
        </h3>
        <p className="text-xs text-[#858579] max-w-md mx-auto">
          Hệ thống đang chờ dữ liệu cây tri thức từ cơ sở dữ liệu chương trình GDPT 2018.
        </p>
      </div>
    );
  }

  const renderTree = (items: KnowledgeMapNodeItem[], depth = 0): React.ReactNode =>
    items.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = expandedIds.has(node.id);
      const isSelected = selectedNodeId === node.id;
      const statusMeta = STATUS_META[node.mapStatus];

      return (
        <div key={node.id}>
          <div
            role="button"
            tabIndex={0}
            style={{ paddingLeft: `${depth * 16 + 10}px` }}
            onClick={() => setSelectedNodeId(node.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedNodeId(node.id);
              }
            }}
            className={`flex items-center justify-between gap-2 py-2 pr-3 rounded-xl border my-0.5 cursor-pointer transition-colors ${
              isSelected
                ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 text-[#244B3B] dark:text-[#D5EBE1]"
                : "border-transparent hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] text-[#30342F] dark:text-[#F1EFE6]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpand(node.id);
                  }}
                  className="p-0.5 rounded text-[#858579] hover:text-[#30342F] cursor-pointer"
                  aria-label={isExpanded ? "Thu gọn" : "Mở rộng"}
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}

              {renderStatusIcon(node.mapStatus)}

              <span className="text-[11px] font-mono text-[#858579] shrink-0">
                {node.code}
              </span>
              <span className="text-xs font-medium truncate">{node.title}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {node.masteryScore !== null && (
                <span className="text-[11px] font-mono tabular-nums font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  {node.masteryScore}%
                </span>
              )}
              <span
                className={`text-[10px] font-medium px-2 py-0.5 rounded-md ${statusMeta.bgClass} ${statusMeta.textClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
          </div>
          {hasChildren && isExpanded && renderTree(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="space-y-6">
      {/* Curriculum Selector & Mastery Summary Strip */}
      <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Bản đồ kiến thức cá nhân hóa
            </h2>
            <p className="text-xs text-[#858579]">
              Trực quan hóa mức độ làm chủ trực tiếp từ kết quả Chẩn đoán Sprint 4 và cây tiên quyết.
            </p>
          </div>

          <select
            value={selectedCurriculumId || knowledgeMap.curriculum.id}
            onChange={(e) => onSelectCurriculumId(e.target.value)}
            aria-label="Chọn chương trình học"
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          >
            {knowledgeMap.availableCurricula.map((c) => (
              <option key={c.id} value={c.id}>
                {c.subject} Lớp {c.grade} · {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#D5EFE5]/60 dark:bg-[#193A2E] space-y-0.5">
            <span className="text-[11px] text-[#087D60] dark:text-[#55C7A6] font-medium">
              Thành thạo
            </span>
            <p className="text-lg font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {knowledgeMap.summary.proficient}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] space-y-0.5">
            <span className="text-[11px] text-[#244B3B] dark:text-[#BCE2D1] font-medium">
              Đang tiến bộ
            </span>
            <p className="text-lg font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {knowledgeMap.summary.developing}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] space-y-0.5">
            <span className="text-[11px] text-[#9E382E] dark:text-[#F2A69F] font-medium">
              Cần ôn lại
            </span>
            <p className="text-lg font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {knowledgeMap.summary.needsReview}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] space-y-0.5">
            <span className="text-[11px] text-[#7A5418] dark:text-[#E9C98E] font-medium">
              Chưa đủ dữ liệu
            </span>
            <p className="text-lg font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {knowledgeMap.summary.insufficientData}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] space-y-0.5">
            <span className="text-[11px] text-[#858579] font-medium">
              Chưa đánh giá
            </span>
            <p className="text-lg font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {knowledgeMap.summary.notAssessed}
            </p>
          </div>
        </div>
      </div>

      {/* Tree + Topic Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] font-mono tabular-nums">
              Cấu trúc chương trình ({knowledgeMap.summary.totalNodes} nút)
            </span>
            <span className="text-xs font-mono tabular-nums text-[#858579]">
              Trung bình:{" "}
              {knowledgeMap.summary.averageMasteryPercent !== null
                ? `${knowledgeMap.summary.averageMasteryPercent}%`
                : "Chưa đánh giá"}
            </span>
          </div>

          <div className="max-h-[520px] overflow-y-auto pr-1 custom-scrollbar">
            {renderTree(knowledgeMap.tree)}
          </div>
        </div>

        {/* Topic Detail Inspector */}
        <div className="xl:col-span-5 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-4">
          {detailLoading ? (
            <div className="py-12 text-center text-xs text-[#858579]">
              Đang tải chi tiết chủ đề...
            </div>
          ) : !topicDetail ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-[#858579] mx-auto" />
              <p className="text-xs text-[#858579]">
                Chọn một chương, bài học hoặc chủ đề bên trái để xem mục tiêu cần đạt và mạch tiên quyết.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#087D60]">
                    {topicDetail.node.code}
                  </span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                      STATUS_META[topicDetail.node.mapStatus].bgClass
                    } ${STATUS_META[topicDetail.node.mapStatus].textClass}`}
                  >
                    {STATUS_META[topicDetail.node.mapStatus].label}
                  </span>
                </div>
                <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  {topicDetail.node.title}
                </h3>
                {topicDetail.node.description && (
                  <p className="text-xs text-[#858579] leading-relaxed">
                    {topicDetail.node.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                  <span className="block text-[11px] text-[#858579]">Mức làm chủ</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#30342F] dark:text-[#F1EFE6]">
                    {topicDetail.node.masteryScore !== null
                      ? `${topicDetail.node.masteryScore}%`
                      : "Chưa đánh giá"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                  <span className="block text-[11px] text-[#858579]">Số lượt kiểm tra</span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#30342F] dark:text-[#F1EFE6]">
                    {topicDetail.node.attemptsCount} lượt
                  </span>
                </div>
              </div>

              {topicDetail.prerequisites.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Kiến thức tiên quyết ({topicDetail.prerequisites.length})
                  </h4>
                  <ul className="space-y-1.5">
                    {topicDetail.prerequisites.map((prereq) => (
                      <li key={prereq.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(prereq.id)}
                          className="w-full p-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:border-[#087D60]/40 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <span className="truncate font-medium text-[#30342F] dark:text-[#F1EFE6]">
                            {prereq.code} · {prereq.title}
                          </span>
                          <span className="text-[11px] text-[#858579] shrink-0">
                            {STATUS_META[prereq.mapStatus].label}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(topicDetail.structuredObjectives.length > 0 ||
                topicDetail.node.learningObjectives.length > 0) && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Yêu cầu cần đạt
                  </h4>
                  <ul className="space-y-1 text-xs text-[#858579] list-disc pl-4">
                    {topicDetail.structuredObjectives.length > 0
                      ? topicDetail.structuredObjectives.map((obj) => (
                          <li key={obj.id}>{obj.description}</li>
                        ))
                      : topicDetail.node.learningObjectives.map((obj, idx) => (
                          <li key={idx}>{obj}</li>
                        ))}
                  </ul>
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#E4EEE9]/60 dark:bg-[#23382E] text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                {topicDetail.recommendation}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateAppTab("diagnosis", "overview")}
                  className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Kiểm tra chủ đề</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateAppTab("ai-assistant")}
                  className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#087D60]" />
                  <span>Hỏi Gia sư AI</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
