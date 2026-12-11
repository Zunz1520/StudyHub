import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ArrowRight,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  Lock,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { type Profile } from "../../../lib/supabase";
import { apiFetch } from "../../../lib/apiClient";
import { useAuth } from "../../../contexts/AuthContext";
import { localDataProvider } from "../../../data/LocalDataProvider";
import AuthStateNotice, {
  isAuthBlockedStatus,
} from "../../../components/AuthStateNotice";
import type {
  CurriculaListPayload,
  Curriculum,
  DiagnosisDashboardSummaryPayload,
  EducationLevel,
  KnowledgeNode,
  KnowledgeNodesPayload,
  KnowledgeNodeTreeItem,
  KnowledgeNodeType,
  StudentLearningProfile,
  VerificationStatus,
} from "../../../types/diagnosis";
import CurriculumSelectorPanel from "./CurriculumSelectorPanel";
import DiagnosisOverviewDashboard from "./DiagnosisOverviewDashboard";
import KnowledgeTreePreview from "./KnowledgeTreePreview";
import StudentProfileCard from "./StudentProfileCard";
import AdminNodeEditorModal, {
  type AdminEditorMode,
} from "./AdminNodeEditorModal";
import CurriculumImportModal from "./CurriculumImportModal";
import {
  DEV_SAMPLE_NOTICE,
  queryDevSampleCurricula,
  queryDevSampleKnowledgeNodes,
} from "./devSampleCurriculum";

interface DiagnosisPageProps {
  profile: Profile | null;
  onOpenAuth: () => void;
  activeView?: "overview" | "tree";
  onViewChange?: (view: "overview" | "tree") => void;
  initialSearchQuery?: string;
  onNavigateLearningPath?: () => void;
}

const EMPTY_DASHBOARD_SUMMARY: DiagnosisDashboardSummaryPayload = {
  curriculum_id: null,
  total_assessments_completed: 0,
  overall_progress_percent: null,
  assessed_nodes_count: 0,
  strong_areas: [],
  review_topics: [],
  recent_activity: [],
  available_assessments: [],
};

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  return (
    Boolean(signal?.aborted) ||
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

export default function DiagnosisPage({
  profile,
  onOpenAuth,
  activeView,
  onViewChange,
  initialSearchQuery,
  onNavigateLearningPath,
}: DiagnosisPageProps) {
  const {
    status: authStatus,
    mode: authMode,
    isDemoMode,
    supabaseConfigured,
    appRole,
    authzVerified,
    sessionEpoch,
    profile: authProfile,
    refreshDemoProfile,
  } = useAuth();

  const effectiveProfile = authProfile ?? profile;

  const [internalView, setInternalView] = useState<"overview" | "tree">(
    activeView ?? "overview"
  );
  const currentView = activeView ?? internalView;

  const setView = useCallback(
    (next: "overview" | "tree") => {
      setInternalView(next);
      onViewChange?.(next);
    },
    [onViewChange]
  );

  const [educationLevel, setEducationLevel] =
    useState<EducationLevel>("high_school");
  const [grade, setGrade] = useState<number>(10);
  const [subject, setSubject] = useState<string>("Toán học");

  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);

  const [allDemoCurricula, setAllDemoCurricula] = useState<Curriculum[]>([]);
  const [curricula, setCurricula] = useState<Curriculum[]>([]);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<string | null>(
    null
  );
  const [curriculaLoading, setCurriculaLoading] = useState<boolean>(false);
  const [curriculaError, setCurriculaError] = useState<string | null>(null);

  const [tree, setTree] = useState<KnowledgeNodeTreeItem[]>([]);
  const [nodes, setNodes] = useState<KnowledgeNode[]>([]);
  const [allChapters, setAllChapters] = useState<KnowledgeNode[]>([]);
  const [totalNodes, setTotalNodes] = useState<number>(0);
  const [nodesLoading, setNodesLoading] = useState<boolean>(false);
  const [nodesError, setNodesError] = useState<string | null>(null);

  const [dashboardData, setDashboardData] =
    useState<DiagnosisDashboardSummaryPayload>(EMPTY_DASHBOARD_SUMMARY);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>(initialSearchQuery ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState<string>(
    initialSearchQuery?.trim() ?? ""
  );
  const [chapterFilter, setChapterFilter] = useState<string>("");
  const [nodeTypeFilter, setNodeTypeFilter] = useState<KnowledgeNodeType | "">("");
  const [verificationFilter, setVerificationFilter] = useState<
    VerificationStatus | ""
  >("");

  const [adminModal, setAdminModal] = useState<AdminEditorMode | null>(null);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [detailRefreshSignal, setDetailRefreshSignal] = useState<number>(0);

  const [isUsingSampleData, setIsUsingSampleData] = useState<boolean>(false);
  const [hasAppliedSavedProfile, setHasAppliedSavedProfile] =
    useState<boolean>(false);

  const isAuthBlocked =
    !isDemoMode &&
    (authStatus === "INITIALIZING" ||
      authStatus === "CONFIGURATION_ERROR" ||
      authMode === "misconfigured" ||
      authStatus === "PROFILE_LOADING" ||
      authStatus === "PROFILE_ERROR" ||
      (supabaseConfigured && isAuthBlockedStatus(authStatus)));

  const isAuthenticatedProfile =
    isDemoMode ||
    (authStatus === "AUTHENTICATED" &&
      !isDemoMode &&
      supabaseConfigured &&
      Boolean(effectiveProfile && effectiveProfile.id !== "offline-user"));

  const canInspectDrafts =
    authzVerified && (appRole === "admin" || appRole === "content_reviewer");
  const canManageCurriculum =
    authStatus === "AUTHENTICATED" &&
    authzVerified &&
    appRole === "admin" &&
    !isUsingSampleData &&
    !isDemoMode;

  useEffect(() => {
    setHasAppliedSavedProfile(false);
    setIsAdminMode(false);
    setIncludeDrafts(false);
    setCurriculaError(null);
    setNodesError(null);
    setDashboardError(null);
    setDashboardData(EMPTY_DASHBOARD_SUMMARY);
  }, [sessionEpoch]);

  useEffect(() => {
    if (appRole !== "admin" && isAdminMode) {
      setIsAdminMode(false);
    }
  }, [appRole, isAdminMode]);

  useEffect(() => {
    if (activeView) {
      setInternalView(activeView);
    }
  }, [activeView]);

  useEffect(() => {
    if (typeof initialSearchQuery === "string" && initialSearchQuery.trim() !== "") {
      setSearchQuery(initialSearchQuery);
      setDebouncedSearch(initialSearchQuery.trim());
    }
  }, [initialSearchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const selectedCurriculum = useMemo(
    () => curricula.find((c) => c.id === selectedCurriculumId) ?? null,
    [curricula, selectedCurriculumId]
  );

  const handleSavedProfileLoaded = useCallback(
    (saved: StudentLearningProfile) => {
      if (hasAppliedSavedProfile) return;
      setHasAppliedSavedProfile(true);
      setEducationLevel(saved.education_level);
      setGrade(saved.current_grade);
      if (saved.selected_subjects.length > 0) {
        setSubject(saved.selected_subjects[0]);
      }
      if (saved.preferred_curriculum_id) {
        setSelectedCurriculumId(saved.preferred_curriculum_id);
      }
    },
    [hasAppliedSavedProfile]
  );

  const handleEducationLevelChange = (nextLevel: EducationLevel) => {
    setEducationLevel(nextLevel);
    if (isDemoMode && allDemoCurricula.length > 0) {
      const normalizedSubject = subject === "Toán" ? "Toán học" : subject;
      const match =
        allDemoCurricula.find(
          (c) => c.education_level === nextLevel && c.subject === normalizedSubject
        ) ?? allDemoCurricula.find((c) => c.education_level === nextLevel);
      if (match) {
        setGrade(match.grade);
        setChapterFilter("");
        return;
      }
    }
    if (nextLevel === "middle_school" && (grade < 6 || grade > 9)) {
      setGrade(9);
    } else if (nextLevel === "high_school" && (grade < 10 || grade > 12)) {
      setGrade(10);
    }
    setChapterFilter("");
  };

  const fetchCurricula = useCallback(
    async (signal?: AbortSignal) => {
      if (isAuthBlocked) {
        setIsUsingSampleData(false);
        setCurriculaLoading(false);
        setCurriculaError(null);
        setCurricula([]);
        setSelectedCurriculumId(null);
        return;
      }

      if (isDemoMode) {
        setIsUsingSampleData(false);
        setCurriculaLoading(true);
        setCurriculaError(null);
        try {
          const allList = await localDataProvider.listCurricula();
          if (signal?.aborted) return;
          setAllDemoCurricula(allList);
          const querySubject = subject === "Toán" ? "Toán học" : subject;
          const filtered = allList.filter(
            (c) =>
              c.education_level === educationLevel &&
              c.grade === grade &&
              c.subject === querySubject
          );
          setCurricula(filtered);
          setSelectedCurriculumId((prev) =>
            prev && filtered.some((c) => c.id === prev)
              ? prev
              : filtered[0]?.id ?? null
          );
        } catch (err) {
          if (signal?.aborted) return;
          setCurriculaError(
            err instanceof Error ? err.message : "Không thể tải chương trình Demo."
          );
        } finally {
          if (!signal?.aborted) setCurriculaLoading(false);
        }
        return;
      }

      if (!supabaseConfigured) {
        setIsUsingSampleData(true);
        setCurriculaLoading(false);
        setCurriculaError(null);
        const sampleList = queryDevSampleCurricula(
          educationLevel,
          grade,
          subject
        );
        setCurricula(sampleList);
        setSelectedCurriculumId(sampleList[0]?.id ?? null);
        return;
      }

      setIsUsingSampleData(false);
      setCurriculaLoading(true);
      setCurriculaError(null);

      try {
        const querySubject = subject === "Toán" ? "Toán học" : subject;
        const params = new URLSearchParams({
          education_level: educationLevel,
          grade: String(grade),
          subject: querySubject,
        });
        if (canInspectDrafts && includeDrafts) {
          params.set("include_drafts", "true");
        }

        const data = await apiFetch<CurriculaListPayload>(
          `/api/diagnosis/curricula?${params.toString()}`,
          {
            method: "GET",
            signal,
            defaultErrorMessage: "Không thể tải danh sách chương trình học.",
          }
        );

        const list = data?.curricula ?? [];
        setCurricula(list);
        setSelectedCurriculumId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? null
        );
      } catch (err) {
        if (isAbortError(err, signal)) return;
        const message =
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải chương trình học.";
        setCurriculaError(message);
        setCurricula([]);
        setSelectedCurriculumId(null);
      } finally {
        if (!signal?.aborted) {
          setCurriculaLoading(false);
        }
      }
    },
    [
      isAuthBlocked,
      isDemoMode,
      supabaseConfigured,
      authMode,
      educationLevel,
      grade,
      subject,
      canInspectDrafts,
      includeDrafts,
    ]
  );

  const fetchKnowledgeNodes = useCallback(
    async (signal?: AbortSignal) => {
      if (isAuthBlocked || !selectedCurriculumId) {
        setTree([]);
        setNodes([]);
        setAllChapters([]);
        setTotalNodes(0);
        setNodesError(null);
        return;
      }

      if (isDemoMode) {
        setNodesLoading(true);
        setNodesError(null);
        try {
          const data = await localDataProvider.getKnowledgeNodes(selectedCurriculumId);
          if (signal?.aborted) return;
          setAllChapters(data.nodes.filter((n) => n.node_type === "chapter"));
          let filteredNodes = data.nodes;
          if (chapterFilter) {
            filteredNodes = filteredNodes.filter(
              (n) => n.id === chapterFilter || n.parent_id === chapterFilter
            );
          }
          if (nodeTypeFilter) {
            filteredNodes = filteredNodes.filter((n) => n.node_type === nodeTypeFilter);
          }
          if (verificationFilter) {
            filteredNodes = filteredNodes.filter(
              (n) => n.verification_status === verificationFilter
            );
          }
          if (debouncedSearch) {
            const q = debouncedSearch.toLowerCase();
            filteredNodes = filteredNodes.filter(
              (n) =>
                n.title.toLowerCase().includes(q) ||
                n.code.toLowerCase().includes(q) ||
                (n.description ?? "").toLowerCase().includes(q)
            );
          }
          const byId = new Map<string, KnowledgeNodeTreeItem>(
            filteredNodes.map((n) => [n.id, { ...n, children: [] }])
          );
          const nextTree: KnowledgeNodeTreeItem[] = [];
          for (const item of byId.values()) {
            if (item.parent_id && byId.has(item.parent_id)) {
              byId.get(item.parent_id)!.children.push(item);
            } else {
              nextTree.push(item);
            }
          }
          setTree(nextTree);
          setNodes(filteredNodes);
          setTotalNodes(filteredNodes.length);
        } catch (err) {
          if (signal?.aborted) return;
          setNodesError(
            err instanceof Error ? err.message : "Không thể tải cây tri thức Demo."
          );
        } finally {
          if (!signal?.aborted) setNodesLoading(false);
        }
        return;
      }

      if (isUsingSampleData && !supabaseConfigured) {
        setNodesLoading(false);
        setNodesError(null);
        const fullSample = queryDevSampleKnowledgeNodes({});
        setAllChapters(
          fullSample.nodes.filter((n) => n.node_type === "chapter")
        );
        const filtered = queryDevSampleKnowledgeNodes({
          chapterId: chapterFilter || undefined,
          nodeType: nodeTypeFilter,
          verificationStatus: verificationFilter,
          search: debouncedSearch,
        });
        setTree(filtered.tree);
        setNodes(filtered.nodes);
        setTotalNodes(filtered.total);
        return;
      }

      setNodesLoading(true);
      setNodesError(null);

      try {
        const params = new URLSearchParams({
          curriculum_id: selectedCurriculumId,
          include_tree: "true",
        });
        if (chapterFilter) params.set("chapter_id", chapterFilter);
        if (nodeTypeFilter) params.set("node_type", nodeTypeFilter);
        if (verificationFilter) {
          params.set("verification_status", verificationFilter);
        }
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (canInspectDrafts && includeDrafts) {
          params.set("include_drafts", "true");
        }

        const data = await apiFetch<KnowledgeNodesPayload>(
          `/api/diagnosis/knowledge-nodes?${params.toString()}`,
          {
            method: "GET",
            signal,
            defaultErrorMessage: "Không thể tải cấu trúc cây tri thức.",
          }
        );

        setTree(data.tree);
        setNodes(data.nodes);
        setTotalNodes(data.total);
        if (!chapterFilter && !nodeTypeFilter && !verificationFilter && !debouncedSearch) {
          setAllChapters(
            data.nodes.filter((n) => n.node_type === "chapter")
          );
        }
      } catch (err) {
        if (isAbortError(err, signal)) return;
        const message =
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải cây tri thức.";
        setNodesError(message);
        setTree([]);
        setNodes([]);
        setTotalNodes(0);
      } finally {
        if (!signal?.aborted) {
          setNodesLoading(false);
        }
      }
    },
    [
      isAuthBlocked,
      selectedCurriculumId,
      isDemoMode,
      isUsingSampleData,
      supabaseConfigured,
      chapterFilter,
      nodeTypeFilter,
      verificationFilter,
      debouncedSearch,
      canInspectDrafts,
      includeDrafts,
    ]
  );

  const fetchDashboardSummary = useCallback(
    async (signal?: AbortSignal) => {
      if (isDemoMode) {
        setDashboardLoading(true);
        setDashboardError(null);
        try {
          const data = await localDataProvider.getDiagnosisDashboard(
            selectedCurriculumId ?? undefined
          );
          if (!signal?.aborted) {
            setDashboardData(data);
          }
        } catch (err) {
          if (!signal?.aborted) {
            setDashboardError(
              err instanceof Error ? err.message : "Không thể tải bảng điều khiển Demo."
            );
          }
        } finally {
          if (!signal?.aborted) setDashboardLoading(false);
        }
        return;
      }

      if (
        isAuthBlocked ||
        !supabaseConfigured ||
        isUsingSampleData
      ) {
        setDashboardData({
          ...EMPTY_DASHBOARD_SUMMARY,
          curriculum_id: selectedCurriculumId,
        });
        setDashboardLoading(false);
        setDashboardError(null);
        return;
      }

      setDashboardLoading(true);
      setDashboardError(null);
      try {
        const params = new URLSearchParams();
        if (selectedCurriculumId) {
          params.set("curriculum_id", selectedCurriculumId);
        }
        const queryString = params.toString();
        const data = await apiFetch<DiagnosisDashboardSummaryPayload>(
          `/api/diagnosis/dashboard${queryString ? `?${queryString}` : ""}`,
          {
            method: "GET",
            signal,
            defaultErrorMessage: "Không thể tải thống kê chẩn đoán.",
          }
        );

        setDashboardData(data);
      } catch (err) {
        if (isAbortError(err, signal)) return;
        setDashboardError(
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi tải bảng điều khiển chẩn đoán."
        );
        setDashboardData({
          ...EMPTY_DASHBOARD_SUMMARY,
          curriculum_id: selectedCurriculumId,
        });
      } finally {
        if (!signal?.aborted) {
          setDashboardLoading(false);
        }
      }
    },
    [
      isAuthBlocked,
      supabaseConfigured,
      isDemoMode,
      isUsingSampleData,
      selectedCurriculumId,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchCurricula(controller.signal);
    return () => controller.abort();
  }, [fetchCurricula, sessionEpoch]);

  useEffect(() => {
    const controller = new AbortController();
    fetchKnowledgeNodes(controller.signal);
    return () => controller.abort();
  }, [fetchKnowledgeNodes, sessionEpoch]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboardSummary(controller.signal);
    return () => controller.abort();
  }, [fetchDashboardSummary, sessionEpoch]);

  const handleReorderSiblings = async (
    parentId: string | null,
    orderedIds: string[]
  ) => {
    if (!selectedCurriculumId || isUsingSampleData || isAuthBlocked) return;
    try {
      await apiFetch("/api/diagnosis/knowledge-nodes/reorder", {
        method: "POST",
        body: JSON.stringify({
          curriculum_id: selectedCurriculumId,
          parent_id: parentId,
          ordered_node_ids: orderedIds,
        }),
        defaultErrorMessage: "Không thể sắp xếp lại thứ tự nút.",
      });
      await fetchKnowledgeNodes();
    } catch (err) {
      setNodesError(
        err instanceof Error ? err.message : "Không thể sắp xếp lại thứ tự nút."
      );
    }
  };

  const refreshTreeAndDetail = () => {
    fetchCurricula();
    fetchKnowledgeNodes();
    fetchDashboardSummary();
    setDetailRefreshSignal((n) => n + 1);
  };

  const handleOpenKnowledgeTree = (chapterId?: string) => {
    if (chapterId) {
      setChapterFilter(chapterId);
    }
    setView("tree");
  };

  const curriculumVerification =
    selectedCurriculum?.verification_status ?? "needs_review";

  return (
    <div className="flex-1 overflow-y-auto px-5 md:px-8 py-6 space-y-6 max-w-[1440px] mx-auto w-full pb-20">
      {/* Top Workspace Header & View Tabs */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E7E5DB] dark:border-[#2B3730]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6]">
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span>StudyHub 2.0</span>
            <span aria-hidden="true">·</span>
            <span>Chẩn đoán kiến thức</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6]">
            Chẩn đoán năng lực &amp; Bản đồ tri thức GDPT 2018
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Chế độ xem Chẩn đoán kiến thức"
            className="inline-flex items-center p-1 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={currentView === "overview"}
              onClick={() => setView("overview")}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === "overview"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>Tổng quan chẩn đoán</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentView === "tree"}
              onClick={() => setView("tree")}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === "tree"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              <FolderTree className="w-3.5 h-3.5 shrink-0" />
              <span>Cây tri thức</span>
            </button>
          </div>

          {canInspectDrafts && !isUsingSampleData && (
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeDrafts}
                onChange={(e) => setIncludeDrafts(e.target.checked)}
                className="accent-[#087D60]"
              />
              <span>Hiện bản nháp</span>
            </label>
          )}

          {canManageCurriculum && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAdminMode((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isAdminMode
                    ? "bg-[#087D60] text-white border-[#087D60]"
                    : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9]"
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>{isAdminMode ? "Đang bật Quản trị" : "Quản trị"}</span>
              </button>

              <button
                type="button"
                onClick={() => setAdminModal({ type: "create_curriculum" })}
                className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] hover:bg-[#E4EEE9] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo chương trình</span>
              </button>

              {selectedCurriculum && (
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] hover:bg-[#E4EEE9] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Nhập JSON / CSV</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {isAuthBlocked ? (
        <AuthStateNotice
          onOpenAuth={onOpenAuth}
          title="Chẩn đoán năng lực & Bản đồ tri thức GDPT 2018"
          unauthenticatedMessage="Vui lòng đăng nhập tài khoản Supabase để truy cập cây tri thức GDPT 2018, chẩn đoán năng lực và lưu hồ sơ học tập cá nhân."
        />
      ) : (
        <>
          {/* Transparent Data-Source Notice only when Supabase is unconfigured */}
          {isUsingSampleData && !supabaseConfigured && (
            <section className="rounded-2xl border border-[#087D60]/25 bg-[#E4EEE9]/70 dark:bg-[#23382E] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                    {DEV_SAMPLE_NOTICE}
                  </p>
                  <p className="text-xs text-[#30342F] dark:text-[#BCE2D1] leading-relaxed">
                    Kết nối Supabase chưa được kích hoạt trong môi trường xem trước. Cây tri thức Vật lý 10 đang sử dụng bộ dữ liệu mẫu phát triển tách biệt hoàn toàn khỏi dữ liệu sản xuất và không tạo số liệu học tập giả.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Functional Curriculum Selector */}
          <CurriculumSelectorPanel
            educationLevel={educationLevel}
            grade={grade}
            subject={subject}
            curricula={curricula}
            availableCurricula={allDemoCurricula}
            isDemoMode={isDemoMode}
            selectedCurriculumId={selectedCurriculumId}
            curriculaLoading={curriculaLoading}
            curriculaError={curriculaError}
            isSampleMode={isUsingSampleData}
            onEducationLevelChange={handleEducationLevelChange}
            onGradeChange={(g) => {
              setGrade(g);
              setChapterFilter("");
            }}
            onSubjectChange={(subj) => {
              const normalized = subj === "Toán" ? "Toán học" : subj;
              setSubject(normalized);
              if (isDemoMode && allDemoCurricula.length > 0) {
                const matchInLevel = allDemoCurricula.find(
                  (c) =>
                    c.subject === normalized && c.education_level === educationLevel
                );
                if (matchInLevel && matchInLevel.grade !== grade) {
                  setGrade(matchInLevel.grade);
                }
              }
              setChapterFilter("");
            }}
            onSelectCurriculum={(id) => {
              setSelectedCurriculumId(id);
              setChapterFilter("");
            }}
            onRefreshCurricula={() => fetchCurricula()}
          />

          {currentView === "overview" ? (
            <div className="space-y-6">
              <DiagnosisOverviewDashboard
                profile={effectiveProfile}
                educationLevel={educationLevel}
                grade={grade}
                subject={subject}
                selectedCurriculum={selectedCurriculum}
                totalNodes={totalNodes}
                chapters={allChapters}
                dashboardData={dashboardData}
                dashboardLoading={dashboardLoading}
                dashboardError={dashboardError}
                isSampleMode={isUsingSampleData}
                isDemoMode={isDemoMode}
                onRetryDashboard={() => fetchDashboardSummary()}
                onOpenKnowledgeTree={handleOpenKnowledgeTree}
                onAssessmentCompleted={async () => {
                  await Promise.all([fetchDashboardSummary(), fetchKnowledgeNodes()]);
                  if (isDemoMode) {
                    await refreshDemoProfile();
                  }
                }}
                onOpenLearningPath={onNavigateLearningPath}
              />

              <StudentProfileCard
                isAuthenticated={isAuthenticatedProfile}
                curricula={curricula}
                selectedCurriculumId={selectedCurriculumId}
                onProfileLoaded={handleSavedProfileLoaded}
              />
            </div>
      ) : (
        <div className="space-y-5">
          {/* Curriculum Overview Bar */}
          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                <span>
                  {educationLevel === "middle_school" ? "THCS" : "THPT"}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#858579]" />
                <span>Lớp {grade}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#858579]" />
                <span>{subject}</span>
                {selectedCurriculum && (
                  <>
                    <ArrowRight className="w-3.5 h-3.5 text-[#858579]" />
                    <span className="text-[#087D60] dark:text-[#55C7A6]">
                      {selectedCurriculum.textbook_series}
                    </span>
                  </>
                )}
              </div>
              {selectedCurriculum?.description && (
                <p className="text-xs text-[#858579]">
                  {selectedCurriculum.description}
                </p>
              )}
            </div>

            {selectedCurriculum && (
              <div className="flex items-center gap-4 text-xs shrink-0">
                <div className="flex items-center gap-1.5">
                  {curriculumVerification === "verified" ? (
                    <ShieldCheck className="w-4 h-4 text-[#087D60]" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#B47D27]" />
                  )}
                  <span
                    className={`font-medium ${
                      curriculumVerification === "verified"
                        ? "text-[#087D60]"
                        : "text-[#7A5418] dark:text-[#E9C98E]"
                    }`}
                  >
                    {curriculumVerification === "verified"
                      ? "Đã xác minh"
                      : curriculumVerification === "draft"
                        ? "Bản nháp"
                        : "Cần rà soát học liệu"}
                  </span>
                </div>
                <span className="text-[#E7E5DB] dark:text-[#2B3730]">|</span>
                <span className="font-mono font-semibold tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
                  {totalNodes} nút
                </span>
              </div>
            )}
          </div>

          <KnowledgeTreePreview
            curriculum={selectedCurriculum}
            tree={tree}
            nodes={nodes}
            allChapters={allChapters}
            totalNodes={totalNodes}
            isLoading={nodesLoading}
            error={nodesError}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            chapterFilter={chapterFilter}
            onChapterFilterChange={setChapterFilter}
            nodeTypeFilter={nodeTypeFilter}
            onNodeTypeFilterChange={setNodeTypeFilter}
            verificationFilter={verificationFilter}
            onVerificationFilterChange={setVerificationFilter}
            isSampleMode={isUsingSampleData}
            isAdminMode={canManageCurriculum && isAdminMode}
            onRetry={() => fetchKnowledgeNodes()}
            onReorderSiblings={handleReorderSiblings}
            onAddRootNode={
              selectedCurriculum && !isUsingSampleData
                ? () =>
                    setAdminModal({
                      type: "create_node",
                      curriculumId: selectedCurriculum.id,
                      parentNode: null,
                    })
                : undefined
            }
            onAddChildNode={
              selectedCurriculum && !isUsingSampleData
                ? (parentNode) =>
                    setAdminModal({
                      type: "create_node",
                      curriculumId: selectedCurriculum.id,
                      parentNode,
                    })
                : undefined
            }
            onEditNode={(detail) =>
              setAdminModal({ type: "edit_node", detail })
            }
            onEditPrerequisites={(detail) =>
              setAdminModal({
                type: "edit_prerequisites",
                detail,
                allNodes: nodes,
              })
            }
            onAddObjective={(node) =>
              setAdminModal({ type: "add_objective", node })
            }
            detailRefreshSignal={detailRefreshSignal}
          />
        </div>
      )}

      {adminModal && (
        <AdminNodeEditorModal
          mode={adminModal}
          onClose={() => setAdminModal(null)}
          onSaved={refreshTreeAndDetail}
        />
      )}

      {importModalOpen && selectedCurriculum && !isUsingSampleData && (
        <CurriculumImportModal
          curriculum={selectedCurriculum}
          onClose={() => setImportModalOpen(false)}
          onImported={refreshTreeAndDetail}
        />
      )}
        </>
      )}
    </div>
  );
}
