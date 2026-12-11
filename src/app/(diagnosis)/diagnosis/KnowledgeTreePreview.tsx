import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FileEdit,
  FileText,
  FolderTree,
  Info,
  Layers,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Wrench,
  X,
} from "lucide-react";
import type {
  Curriculum,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeTreeItem,
  KnowledgeNodeType,
  VerificationStatus,
} from "../../../types/diagnosis";
import KnowledgeDetailPanel from "./KnowledgeDetailPanel";

interface KnowledgeTreePreviewProps {
  curriculum: Curriculum | null;
  tree: KnowledgeNodeTreeItem[];
  nodes: KnowledgeNode[];
  totalNodes: number;
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  chapterFilter: string;
  onChapterFilterChange: (chapterId: string) => void;
  nodeTypeFilter: KnowledgeNodeType | "";
  onNodeTypeFilterChange: (nodeType: KnowledgeNodeType | "") => void;
  verificationFilter: VerificationStatus | "";
  onVerificationFilterChange: (status: VerificationStatus | "") => void;
  allChapters?: KnowledgeNode[];
  isSampleMode?: boolean;
  isAdminMode: boolean;
  onRetry: () => void;
  onReorderSiblings?: (
    parentId: string | null,
    orderedIds: string[]
  ) => Promise<void>;
  onAddRootNode?: () => void;
  onAddChildNode?: (parentNode: KnowledgeNode) => void;
  onEditNode?: (detail: KnowledgeNodeDetailPayload) => void;
  onEditPrerequisites?: (detail: KnowledgeNodeDetailPayload) => void;
  onAddObjective?: (node: KnowledgeNode) => void;
  detailRefreshSignal?: number;
}

const NODE_TYPE_LABELS: Record<KnowledgeNodeType, string> = {
  domain: "Mạch kiến thức",
  chapter: "Chương",
  lesson: "Bài học",
  topic: "Chủ đề",
  concept: "Khái niệm",
  learning_outcome: "Mục tiêu",
  skill: "Kỹ năng",
};

function getNodeIcon(nodeType: KnowledgeNodeType) {
  switch (nodeType) {
    case "domain":
      return <Layers className="w-4 h-4 text-[#244B3B] dark:text-[#55C7A6] shrink-0" />;
    case "chapter":
      return <BookOpen className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6] shrink-0" />;
    case "lesson":
      return <FileText className="w-4 h-4 text-[#087D60] shrink-0" />;
    case "topic":
      return <FolderTree className="w-4 h-4 text-[#4C7A67] shrink-0" />;
    case "concept":
      return <Sparkles className="w-4 h-4 text-[#B47D27] shrink-0" />;
    case "learning_outcome":
      return <Target className="w-4 h-4 text-[#244B3B] dark:text-[#55C7A6] shrink-0" />;
    case "skill":
      return <Wrench className="w-4 h-4 text-[#858579] shrink-0" />;
  }
}

function getVerificationDot(status: VerificationStatus | undefined) {
  if (status === "verified") {
    return (
      <span title="Đã xác minh">
        <ShieldCheck className="w-3.5 h-3.5 text-[#087D60] shrink-0" />
      </span>
    );
  }
  if (status === "draft") {
    return (
      <span title="Bản nháp">
        <FileEdit className="w-3.5 h-3.5 text-[#858579] shrink-0" />
      </span>
    );
  }
  return (
    <span title="Cần rà soát học liệu">
      <ShieldAlert className="w-3.5 h-3.5 text-[#B47D27] shrink-0" />
    </span>
  );
}

function collectExpandableIds(
  items: KnowledgeNodeTreeItem[],
  visited = new Set<string>()
): string[] {
  const ids: string[] = [];
  for (const item of items) {
    if (visited.has(item.id)) continue;
    visited.add(item.id);
    if (item.children.length > 0) {
      ids.push(item.id);
      ids.push(...collectExpandableIds(item.children, visited));
    }
  }
  return ids;
}

function findNodeInTree(
  items: KnowledgeNodeTreeItem[],
  targetId: string
): KnowledgeNode | null {
  for (const item of items) {
    if (item.id === targetId) return item;
    const found = findNodeInTree(item.children, targetId);
    if (found) return found;
  }
  return null;
}

export default function KnowledgeTreePreview({
  curriculum,
  tree,
  nodes,
  totalNodes,
  isLoading,
  error,
  searchQuery,
  onSearchChange,
  chapterFilter,
  onChapterFilterChange,
  nodeTypeFilter,
  onNodeTypeFilterChange,
  verificationFilter,
  onVerificationFilterChange,
  allChapters,
  isSampleMode = false,
  isAdminMode,
  onRetry,
  onReorderSiblings,
  onAddRootNode,
  onAddChildNode,
  onEditNode,
  onEditPrerequisites,
  onAddObjective,
  detailRefreshSignal = 0,
}: KnowledgeTreePreviewProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [selectedNode, setSelectedNode] = useState<KnowledgeNode | null>(null);

  const chapterOptions = useMemo(() => {
    const source = allChapters && allChapters.length > 0 ? allChapters : nodes;
    return source
      .filter((n) => n.node_type === "chapter")
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [allChapters, nodes]);

  const hasActiveFilter = Boolean(
    searchQuery.trim() || chapterFilter || nodeTypeFilter || verificationFilter
  );

  useEffect(() => {
    if (hasActiveFilter) {
      setExpandedIds(new Set(collectExpandableIds(tree)));
    } else {
      const initialExpanded = new Set<string>();
      for (const root of tree) {
        if (root.children.length > 0) {
          initialExpanded.add(root.id);
        }
      }
      setExpandedIds(initialExpanded);
    }

    setSelectedNode((prev) => {
      if (prev) {
        const refreshed = findNodeInTree(tree, prev.id);
        if (refreshed) return refreshed;
      }
      return tree[0] ?? null;
    });
  }, [tree, curriculum?.id, hasActiveFilter]);

  const toggleExpand = (nodeId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedIds(new Set(collectExpandableIds(tree)));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleSelectNodeById = (nodeId: string) => {
    const found =
      nodes.find((n) => n.id === nodeId) ?? findNodeInTree(tree, nodeId);
    if (found) {
      setSelectedNode(found);
      const nodeMap = new Map(nodes.map((n) => [n.id, n]));
      setExpandedIds((prev) => {
        const next = new Set(prev);
        let curParent = found.parent_id;
        const guard = new Set<string>();
        while (curParent && !guard.has(curParent)) {
          guard.add(curParent);
          next.add(curParent);
          curParent = nodeMap.get(curParent)?.parent_id ?? null;
        }
        return next;
      });
    }
  };

  const moveSibling = async (
    siblings: KnowledgeNodeTreeItem[],
    index: number,
    direction: -1 | 1,
    parentId: string | null
  ) => {
    if (!onReorderSiblings) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= siblings.length) return;
    const reordered = [...siblings];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    await onReorderSiblings(
      parentId,
      reordered.map((s) => s.id)
    );
  };

  const renderTreeNodes = (
    items: KnowledgeNodeTreeItem[],
    level: number,
    parentId: string | null,
    ancestors = new Set<string>()
  ): React.ReactNode => {
    return items.map((item, idx) => {
      if (ancestors.has(item.id)) return null;
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(item.id);

      const hasChildren = item.children.length > 0;
      const isExpanded = expandedIds.has(item.id);
      const isSelected = selectedNode?.id === item.id;

      return (
        <div key={item.id} className="select-none">
          <div
            role="treeitem"
            aria-selected={isSelected}
            aria-expanded={hasChildren ? isExpanded : undefined}
            tabIndex={0}
            style={{ paddingLeft: `${level * 16 + 8}px` }}
            onClick={() => setSelectedNode(item)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedNode(item);
              } else if (e.key === "ArrowRight" && hasChildren && !isExpanded) {
                e.preventDefault();
                toggleExpand(item.id);
              } else if (e.key === "ArrowLeft" && hasChildren && isExpanded) {
                e.preventDefault();
                toggleExpand(item.id);
              }
            }}
            className={`group flex items-center justify-between gap-2 py-2 pr-2.5 rounded-xl border transition-colors cursor-pointer my-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087D60] ${
              isSelected
                ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 text-[#244B3B] dark:text-[#D5EBE1]"
                : "bg-transparent border-transparent hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] text-[#30342F] dark:text-[#F1EFE6]"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpand(item.id);
                  }}
                  className="p-1 rounded-md hover:bg-[#E7E5DB] dark:hover:bg-[#2B3730] text-[#858579] transition-colors cursor-pointer"
                  aria-label={isExpanded ? "Thu gọn nhánh" : "Mở rộng nhánh"}
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-5.5 shrink-0" />
              )}

              {getNodeIcon(item.node_type)}

              <div className="min-w-0 flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#858579] shrink-0">
                  {item.code}
                </span>
                <span className="text-xs sm:text-sm font-medium truncate">
                  {item.title}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isAdminMode && onReorderSiblings && (
                <div
                  className="hidden group-hover:flex items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveSibling(items, idx, -1, parentId)}
                    className="p-1 rounded hover:bg-[#E7E5DB] disabled:opacity-30 cursor-pointer"
                    title="Di chuyển lên"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => moveSibling(items, idx, 1, parentId)}
                    className="p-1 rounded hover:bg-[#E7E5DB] disabled:opacity-30 cursor-pointer"
                    title="Di chuyển xuống"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              )}

              <span className="text-[11px] text-[#858579] hidden sm:inline">
                {NODE_TYPE_LABELS[item.node_type]}
              </span>
              {getVerificationDot(item.verification_status)}
              {hasChildren && (
                <span className="text-[11px] font-mono tabular-nums text-[#858579] w-4 text-right">
                  {item.children.length}
                </span>
              )}
            </div>
          </div>

          {hasChildren && isExpanded && (
            <div className="border-l border-[#E7E5DB] dark:border-[#2B3730] ml-4">
              {renderTreeNodes(item.children, level + 1, item.id, nextAncestors)}
            </div>
          )}
        </div>
      );
    });
  };

  if (!curriculum) {
    return (
      <div className="rounded-2xl border border-dashed border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-10 text-center flex flex-col items-center justify-center min-h-[360px]">
        <FolderTree className="w-9 h-9 text-[#858579] mb-3" />
        <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
          Chọn một chương trình học để xem cây tri thức
        </h3>
        <p className="text-xs text-[#858579] max-w-md mt-2 leading-relaxed">
          Sử dụng bộ chọn Cấp học, Khối lớp và Môn học phía trên để tải cấu trúc kiến thức chuẩn hóa.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Tree Filter Toolbar */}
      <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo mã, tên bài học, chủ đề hoặc yêu cầu cần đạt..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#858579] hover:text-[#30342F] cursor-pointer"
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={chapterFilter}
            onChange={(e) => onChapterFilterChange(e.target.value)}
            aria-label="Lọc theo chương"
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60] max-w-[200px]"
          >
            <option value="">Tất cả các chương</option>
            {chapterOptions.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.title}
              </option>
            ))}
          </select>

          <select
            value={nodeTypeFilter}
            onChange={(e) =>
              onNodeTypeFilterChange(e.target.value as KnowledgeNodeType | "")
            }
            aria-label="Lọc theo loại nút"
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          >
            <option value="">Mọi loại nút</option>
            <option value="chapter">Chương</option>
            <option value="lesson">Bài học</option>
            <option value="topic">Chủ đề</option>
            <option value="concept">Khái niệm</option>
            <option value="skill">Kỹ năng</option>
          </select>

          <select
            value={verificationFilter}
            onChange={(e) =>
              onVerificationFilterChange(
                e.target.value as VerificationStatus | ""
              )
            }
            aria-label="Lọc theo trạng thái xác minh"
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          >
            <option value="">Mọi trạng thái</option>
            <option value="needs_review">Cần rà soát</option>
            <option value="verified">Đã xác minh</option>
            <option value="draft">Bản nháp</option>
          </select>
        </div>
      </div>

      {/* Tree + Detail Split */}
      {isLoading ? (
        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-10 flex flex-col items-center justify-center min-h-[380px]">
          <div className="w-8 h-8 border-2 border-[#E4EEE9] border-t-[#087D60] rounded-full animate-spin mb-3" />
          <p className="text-xs font-medium text-[#858579]">
            Đang tải cây tri thức cho {curriculum.title}...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-8 text-center flex flex-col items-center justify-center min-h-[380px] space-y-3">
          <Info className="w-8 h-8 text-[#9E382E]" />
          <h3 className="font-serif text-base font-semibold text-[#9E382E]">
            Không thể tải cây tri thức
          </h3>
          <p className="text-xs text-[#6B3A35] max-w-md">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-xl bg-[#9E382E] hover:bg-[#822c24] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            Thử tải lại
          </button>
        </div>
      ) : tree.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-8 min-h-[360px] flex flex-col items-center justify-center text-center space-y-3">
          <FolderTree className="w-8 h-8 text-[#087D60]" />
          <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            {hasActiveFilter
              ? "Không tìm thấy nút kiến thức khớp bộ lọc"
              : "Chưa có nút kiến thức nào trong chương trình này"}
          </h3>
          <p className="text-xs text-[#858579] max-w-lg leading-relaxed">
            {hasActiveFilter
              ? "Thử xóa bớt từ khóa tìm kiếm hoặc đặt lại bộ lọc chương / loại nút."
              : `Chương trình ${curriculum.title} hiện chưa có nút kiến thức được kích hoạt.`}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                onChapterFilterChange("");
                onNodeTypeFilterChange("");
                onVerificationFilterChange("");
              }}
              className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium hover:bg-[#F5F3E8] cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Interactive Tree Outline */}
          <div className="xl:col-span-6 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4 sm:p-5 flex flex-col">
            <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <div>
                <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                  <FolderTree className="w-4 h-4 text-[#087D60]" />
                  <span className="tabular-nums">Cây tri thức ({totalNodes} nút)</span>
                </h3>
                <p className="text-[11px] text-[#858579] mt-0.5">
                  {curriculum.curriculum_framework} · {curriculum.textbook_series}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {isAdminMode && onAddRootNode && (
                  <button
                    type="button"
                    onClick={onAddRootNode}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#087D60] hover:bg-[#244B3B] text-white transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Thêm gốc</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#F3F1E6] dark:bg-[#18201B] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] transition-colors cursor-pointer flex items-center gap-1"
                >
                  <ChevronsUpDown className="w-3 h-3" />
                  <span>Mở hết</span>
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#F3F1E6] dark:bg-[#18201B] hover:bg-[#E4EEE9] text-[#30342F] dark:text-[#F1EFE6] transition-colors cursor-pointer"
                >
                  Thu gọn
                </button>
              </div>
            </div>

            <div
              role="tree"
              aria-label={`Cây tri thức ${curriculum.title}`}
              className="overflow-y-auto max-h-[540px] pr-1 custom-scrollbar"
            >
              {renderTreeNodes(tree, 0, null)}
            </div>
          </div>

          {/* Knowledge Detail Panel */}
          <div className="xl:col-span-6">
            <KnowledgeDetailPanel
              selectedNode={selectedNode}
              curriculum={curriculum}
              isAdminMode={isAdminMode}
              isSampleMode={isSampleMode}
              onSelectNodeById={handleSelectNodeById}
              onEditNode={onEditNode}
              onAddChildNode={onAddChildNode}
              onEditPrerequisites={onEditPrerequisites}
              onAddObjective={onAddObjective}
              refreshSignal={detailRefreshSignal}
            />
          </div>
        </div>
      )}
    </div>
  );
}
