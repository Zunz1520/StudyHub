import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  ArrowLeft,
  Atom,
  BookOpen,
  Calculator,
  Code2,
  Dna,
  Eye,
  FileText,
  FlaskConical,
  Languages,
  Search,
  ExternalLink,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  X,
} from "lucide-react";
import { type Profile } from "../../../lib/supabase";
import { apiFetch } from "../../../lib/apiClient";
import { useAuth } from "../../../contexts/AuthContext";
import { localDataProvider } from "../../../data/LocalDataProvider";
import AuthStateNotice, {
  isAuthBlockedStatus,
} from "../../../components/AuthStateNotice";
import { EditorialCard, EditorialBadge } from "../../../components/ui/EditorialPrimitives";
import type {
  EducationLevel,
  LearningResource,
} from "../../../types/diagnosis";
import { DEV_SAMPLE_LEARNING_RESOURCES, DEV_SAMPLE_LESSONS } from "./devSampleResources";
import AdminResourceModal from "./AdminResourceModal";
import {
  getGradeScopeBadge,
  GRADE_SCOPE_BANNER_NOTICE,
} from "../../../config/curriculumScope";

interface LearningResourcesPageProps {
  profile: Profile | null;
  onOpenAuth: () => void;
}

const SUBJECT_OPTIONS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

const GRADE_OPTIONS = [6, 7, 8, 9, 10, 11, 12];

const TEXTBOOK_SERIES_OPTIONS = [
  "Kết nối tri thức với cuộc sống",
  "Chân trời sáng tạo",
  "Cánh diều",
];

const PDF_LIBRARY_SUBJECTS = [
  { name: "Toán học", Icon: Calculator },
  { name: "Vật lý", Icon: Atom },
  { name: "Hóa học", Icon: FlaskConical },
  { name: "Sinh học", Icon: Dna },
  { name: "Tin học", Icon: Code2 },
  { name: "Tiếng Anh", Icon: Languages },
] as const;

interface LibraryDocument {
  id: string;
  title: string;
  description?: string | null;
  subject: string;
  grade: number;
  file_name: string;
  file_size?: number | null;
  file_mime_type?: string | null;
  permission_status: string;
  processing_status: string;
  created_at?: string;
}

function formatFileSize(size?: number | null): string {
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) return "";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function LearningResourcesPage({
  onOpenAuth,
}: LearningResourcesPageProps) {
  const {
    status: authStatus,
    mode: authMode,
    isDemoMode,
    supabaseConfigured,
    appRole,
    authzVerified,
    sessionEpoch,
  } = useAuth();

  const [educationLevel, setEducationLevel] = useState<EducationLevel>("high_school");
  const [grade, setGrade] = useState<number>(10);
  const [subject, setSubject] = useState<string>("Toán học");
  const [textbookSeries, setTextbookSeries] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedResourceType, setSelectedResourceType] = useState<string>("");

  const [resources, setResources] = useState<LearningResource[]>([]);
  const [lessonsList, setLessonsList] = useState<
    Array<{ id: string; code: string; title: string; subject?: string; grade?: number }>
  >([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isUsingSampleData, setIsUsingSampleData] = useState<boolean>(false);

  const [adminModalResource, setAdminModalResource] = useState<LearningResource | null | undefined>(
    undefined
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [librarySubject, setLibrarySubject] = useState<string>(SUBJECT_OPTIONS[0]);
  const [libraryDocuments, setLibraryDocuments] = useState<LibraryDocument[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryReloadKey, setLibraryReloadKey] = useState(0);
  const [selectedPdf, setSelectedPdf] = useState<LibraryDocument | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const isAuthBlocked =
    authStatus === "INITIALIZING" ||
    authStatus === "CONFIGURATION_ERROR" ||
    authMode === "misconfigured" ||
    authStatus === "PROFILE_LOADING" ||
    authStatus === "PROFILE_ERROR" ||
    (supabaseConfigured && !isDemoMode && isAuthBlockedStatus(authStatus));

  const canManage =
    authStatus === "AUTHENTICATED" &&
    authzVerified &&
    !isDemoMode &&
    supabaseConfigured &&
    (appRole === "admin" ||
      appRole === "super_admin" ||
      appRole === "content_manager");

  useEffect(() => {
    setError(null);
    setConfirmDeleteId(null);
    setAdminModalResource(undefined);
    setSelectedPdf(null);
    setPdfUrl("");
    setPdfError(null);
  }, [sessionEpoch]);

  useEffect(() => {
    let cancelled = false;
    setLibraryDocuments([]);
    setLibraryError(null);

    if (isAuthBlocked) {
      setLibraryLoading(false);
      return () => {
        cancelled = true;
      };
    }

    if (isDemoMode || !supabaseConfigured) {
      setLibraryLoading(false);
      setLibraryError("Thư viện PDF cần kết nối và đăng nhập bằng tài khoản Supabase.");
      return () => {
        cancelled = true;
      };
    }

    setLibraryLoading(true);
    const loadLibraryDocuments = async () => {
      try {
        const results = await Promise.all(
          (["ready", "completed"] as const).map((processingStatus) => {
            const params = new URLSearchParams({
              grade: "10",
              subject: librarySubject,
              permission_status: "approved",
              processing_status: processingStatus,
            });
            return apiFetch<{ documents: LibraryDocument[] }>(
              `/api/documents?${params.toString()}`,
              { requireAuth: true }
            );
          })
        );

        const documents = new Map<string, LibraryDocument>();
        for (const result of results) {
          for (const document of result.documents || []) {
            if (
              document.grade === 10 &&
              document.permission_status === "approved" &&
              ["ready", "completed"].includes(document.processing_status) &&
              document.file_mime_type?.toLowerCase() === "application/pdf" &&
              document.file_name?.toLowerCase().endsWith(".pdf")
            ) {
              documents.set(document.id, document);
            }
          }
        }

        if (!cancelled) setLibraryDocuments(Array.from(documents.values()));
      } catch (err) {
        if (!cancelled) {
          setLibraryError(
            err instanceof Error ? err.message : "Không thể tải danh sách sách giáo khoa PDF."
          );
        }
      } finally {
        if (!cancelled) setLibraryLoading(false);
      }
    };

    void loadLibraryDocuments();
    return () => {
      cancelled = true;
    };
  }, [isAuthBlocked, isDemoMode, supabaseConfigured, librarySubject, sessionEpoch, libraryReloadKey]);

  const refreshPdfLink = useCallback(async (documentId: string) => {
    setPdfLoading(true);
    setPdfError(null);
    try {
      const view = await apiFetch<{ signedUrl: string; title: string; expiresIn: number }>(
        `/api/documents/${encodeURIComponent(documentId)}/view`,
        { requireAuth: true }
      );
      setPdfUrl(view.signedUrl);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : "Không thể tạo liên kết xem PDF mới."
      );
    } finally {
      setPdfLoading(false);
    }
  }, []);

  const openPdf = useCallback(
    async (document: LibraryDocument) => {
      setSelectedPdf(document);
      setPdfUrl("");
      setPdfError(null);
      await refreshPdfLink(document.id);
    },
    [refreshPdfLink]
  );

  const closePdf = useCallback(() => {
    setSelectedPdf(null);
    setPdfUrl("");
    setPdfError(null);
  }, []);

  useEffect(() => {
    if (!selectedPdf || !pdfUrl) return;
    const refreshTimer = window.setTimeout(() => {
      void refreshPdfLink(selectedPdf.id);
    }, 4 * 60 * 1000);
    return () => window.clearTimeout(refreshTimer);
  }, [selectedPdf, pdfUrl, refreshPdfLink]);

  // Load real curriculum lessons for AdminResourceModal selector
  useEffect(() => {
    if (isAuthBlocked) {
      setLessonsList([]);
      return;
    }

    if (!supabaseConfigured) {
      setLessonsList(DEV_SAMPLE_LESSONS);
      return;
    }

    if (authStatus !== "AUTHENTICATED" || isDemoMode || !canManage) {
      setLessonsList([]);
      return;
    }

    let cancelled = false;
    async function loadCurriculumLessons() {
      try {
        const curriculaRes = await apiFetch<{ curricula: Array<{ id: string; subject: string; grade: number }> }>(
          `/api/diagnosis/curricula?subject=${encodeURIComponent(subject)}&grade=${grade}`,
          { requireAuth: true }
        );
        const curricula = curriculaRes?.curricula || [];
        if (curricula.length === 0) {
          if (!cancelled) setLessonsList([]);
          return;
        }
        const nodesLists = await Promise.all(
          curricula.slice(0, 3).map(async (c) => {
            const nodeRes = await apiFetch<{ nodes: Array<{ id: string; code: string; title: string }> }>(
              `/api/diagnosis/knowledge-nodes?curriculum_id=${encodeURIComponent(c.id)}&node_type=lesson`,
              { requireAuth: true }
            );
            return (nodeRes?.nodes || []).map((n) => ({
              id: n.id,
              code: n.code,
              title: n.title,
              subject: c.subject,
              grade: c.grade,
            }));
          })
        );
        const flattened = nodesLists.flat();
        if (!cancelled) {
          setLessonsList(flattened);
        }
      } catch {
        if (!cancelled) setLessonsList([]);
      }
    }
    loadCurriculumLessons();
    return () => {
      cancelled = true;
    };
  }, [isAuthBlocked, supabaseConfigured, authMode, authStatus, isDemoMode, canManage, subject, grade, sessionEpoch]);

  const fetchResources = useCallback(async () => {
    if (isAuthBlocked) {
      setLoading(false);
      setError(null);
      setIsUsingSampleData(false);
      setResources([]);
      return;
    }

    setLoading(true);
    setError(null);

    if (isDemoMode) {
      setIsUsingSampleData(false);
      try {
        const allDemo = await localDataProvider.listResources();
        const combined = allDemo.length > 0 ? allDemo : DEV_SAMPLE_LEARNING_RESOURCES;
        const filtered = combined.filter((r) => {
          const curr = r.lesson?.curriculum;
          if (!curr) return true;
          if (curr.grade !== grade) return false;
          if (curr.subject !== subject) return false;
          if (textbookSeries && curr.textbook_series !== textbookSeries) return false;
          if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            const match =
              r.source_name.toLowerCase().includes(q) ||
              (r.lesson?.title || "").toLowerCase().includes(q) ||
              (r.usage_notes || "").toLowerCase().includes(q);
            if (!match) return false;
          }
          return true;
        });
        setResources(filtered);
      } catch (err: any) {
        setError(err.message || "Lỗi tải dữ liệu học liệu Demo.");
        setResources([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!supabaseConfigured) {
      setIsUsingSampleData(true);
      setLoading(false);
      const filtered = DEV_SAMPLE_LEARNING_RESOURCES.filter((r) => {
        const curr = r.lesson?.curriculum;
        if (!curr) return true;
        if (curr.grade !== grade) return false;
        if (curr.subject !== subject) return false;
        if (textbookSeries && curr.textbook_series !== textbookSeries) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const match =
            r.source_name.toLowerCase().includes(q) ||
            (r.lesson?.title || "").toLowerCase().includes(q) ||
            (r.usage_notes || "").toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      });
      setResources(filtered);
      return;
    }

    setIsUsingSampleData(false);
    try {
      const params = new URLSearchParams({
        grade: String(grade),
        subject,
      });
      if (textbookSeries) {
        params.set("textbook_series", textbookSeries);
      }
      if (searchQuery.trim()) {
        params.set("search", searchQuery.trim());
      }

      const data = await apiFetch<{ resources: LearningResource[]; total: number }>(
        `/api/learning-resources?${params.toString()}`,
        { requireAuth: true }
      );
      setResources(data.resources || []);
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu học liệu.");
      setResources([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthBlocked, isDemoMode, supabaseConfigured, authMode, grade, subject, textbookSeries, searchQuery]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources, sessionEpoch]);

  const handleDeleteResource = async (id: string) => {
    try {
      await apiFetch(`/api/learning-resources/${encodeURIComponent(id)}`, {
        method: "DELETE",
        requireAuth: true,
      });
      setConfirmDeleteId(null);
      fetchResources();
    } catch (err: any) {
      setError(err.message || "Lỗi khi xóa liên kết học liệu.");
      setConfirmDeleteId(null);
    }
  };

  const filteredResources = useMemo(() => {
    if (!selectedResourceType) return resources;
    return resources.filter((r) => r.resource_type === selectedResourceType);
  }, [resources, selectedResourceType]);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
      <div className="max-w-7xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FCFCF9] dark:bg-[#1E2721] p-6 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <EditorialBadge tone="sage">THƯ VIỆN HỌC LIỆU · 6 Môn GDPT 2018</EditorialBadge>
              {isUsingSampleData && (
                <EditorialBadge tone="amber">Dữ liệu mẫu tham khảo</EditorialBadge>
              )}
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Thư viện Học liệu
            </h1>
            <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] max-w-2xl leading-relaxed">
              Đọc sách giáo khoa PDF lớp 10 và tra cứu các liên kết học liệu đã kiểm định. Liên kết ngoài giữ nguyên cách điều hướng tới nguồn gốc.
            </p>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => setAdminModalResource(null)}
              className="px-4 py-2.5 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] text-white text-xs font-medium rounded-xl flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm & Xác minh URL</span>
            </button>
          )}
        </div>

        {isAuthBlocked ? (
          <AuthStateNotice
            onOpenAuth={onOpenAuth}
            title="Thư viện Học liệu & Liên kết Tham khảo"
            unauthenticatedMessage="Vui lòng đăng nhập tài khoản Supabase để tra cứu học liệu GDPT 2018."
          />
        ) : (
          <>
            <section className="space-y-4" aria-labelledby="pdf-library-heading">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <EditorialBadge tone="sage">PDF · LỚP 10</EditorialBadge>
                  <h2
                    id="pdf-library-heading"
                    className="font-serif text-xl sm:text-2xl font-semibold text-[#30342F] dark:text-[#F1EFE6] mt-2"
                  >
                    Thư viện sách giáo khoa
                  </h2>
                  <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-1">
                    Chọn môn học để xem các tài liệu PDF đã duyệt.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {PDF_LIBRARY_SUBJECTS.map(({ name, Icon }) => {
                  const isSelected = librarySubject === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setLibrarySubject(name)}
                      className={`flex items-center gap-3 p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] dark:border-[#17A17D]"
                          : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/50"
                      }`}
                    >
                      <Icon className="w-5 h-5 shrink-0 text-[#087D60] dark:text-[#55C7A6]" />
                      <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                        {name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {libraryLoading ? (
                <div className="py-12 flex flex-col items-center justify-center space-y-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]">
                  <Loader2 className="w-7 h-7 animate-spin text-[#087D60]" />
                  <p className="text-xs text-[#858579]">Đang tải tài liệu {librarySubject}...</p>
                </div>
              ) : libraryError ? (
                <div className="p-5 rounded-2xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] text-xs text-[#9E382E] flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    {libraryError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLibraryReloadKey((key) => key + 1)}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/70 dark:bg-black/20 hover:bg-white dark:hover:bg-black/30 font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Thử tải lại
                  </button>
                </div>
              ) : libraryDocuments.length === 0 ? (
                <div className="py-12 text-center space-y-2 bg-[#FCFCF9] dark:bg-[#1E2721] rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730]">
                  <BookOpen className="w-9 h-9 text-[#858579] mx-auto opacity-60" />
                  <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Chưa có PDF {librarySubject} lớp 10
                  </h3>
                  <p className="text-xs text-[#858579]">
                    Tài liệu đã duyệt sẽ xuất hiện tại đây.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {libraryDocuments.map((document) => (
                    <EditorialCard
                      key={document.id}
                      padding="md"
                      className="flex items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-serif text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
                            {document.title}
                          </h3>
                          <p className="text-[11px] text-[#858579] mt-1">
                            {document.subject} · Lớp 10 · PDF
                            {formatFileSize(document.file_size)
                              ? ` · ${formatFileSize(document.file_size)}`
                              : ""}
                          </p>
                          {document.description && (
                            <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-2 line-clamp-2">
                              {document.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openPdf(document)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] text-white text-xs font-medium transition-colors cursor-pointer shrink-0"
                      >
                        <Eye className="w-4 h-4" />
                        Mở tài liệu
                      </button>
                    </EditorialCard>
                  ))}
                </div>
              )}
            </section>

            {/* Filter Controls Bar */}
            <div className="bg-[#F3F1E6] dark:bg-[#18201B] p-4 sm:p-5 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                    Cấp học & Khối lớp ({educationLevel === "middle_school" ? "THCS" : "THPT"})
                  </label>
              <select
                value={grade}
                onChange={(e) => {
                  const g = Number(e.target.value);
                  setGrade(g);
                  setEducationLevel(g <= 9 ? "middle_school" : "high_school");
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                {GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    Lớp {g} ({g <= 9 ? "THCS" : "THPT"} · {getGradeScopeBadge(g)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                Môn học
              </label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                Bộ sách giáo khoa
              </label>
              <select
                value={textbookSeries}
                onChange={(e) => setTextbookSeries(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                <option value="">Tất cả bộ sách</option>
                {TEXTBOOK_SERIES_OPTIONS.map((series) => (
                  <option key={series} value={series}>
                    {series}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                Loại tài liệu
              </label>
              <select
                value={selectedResourceType}
                onChange={(e) => setSelectedResourceType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                <option value="">Tất cả loại học liệu</option>
                <option value="textbook_solution">Giải bài tập SGK</option>
                <option value="video_lecture">Video bài giảng</option>
                <option value="practice_quiz">Trắc nghiệm ôn tập</option>
                <option value="reference_article">Bài viết tham khảo</option>
              </select>
            </div>
          </div>

          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#858579] absolute left-3.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm theo tên nguồn, ghi chú bản quyền hoặc từ khóa bài học..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60]"
            />
          </div>
        </div>

        {/* Resources Cards Grid */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-[#087D60]" />
            <p className="text-xs text-[#858579]">Đang tải thư viện học liệu...</p>
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] text-xs text-[#9E382E] flex items-center gap-3">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : filteredResources.length === 0 ? (
          <div className="py-16 text-center space-y-3 bg-[#FCFCF9] dark:bg-[#1E2721] rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730]">
            <BookOpen className="w-10 h-10 text-[#858579] mx-auto opacity-60" />
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Chưa có liên kết ngoài đã xác minh cho {subject} Lớp {grade}
            </h3>
            <p className="text-xs text-[#858579] max-w-md mx-auto">
              Thử đổi sang khối lớp/môn học khác hoặc thêm & xác minh URL bài học cụ thể nếu bạn có quyền quản trị.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredResources.map((res) => {
              const typeLabel =
                res.resource_type === "textbook_solution"
                  ? "Giải bài tập SGK"
                  : res.resource_type === "video_lecture"
                    ? "Video bài giảng"
                    : res.resource_type === "practice_quiz"
                      ? "Trắc nghiệm ôn tập"
                      : "Bài viết tham khảo";

              const isLinkVerified =
                res.pipeline_status === "LINK_VERIFIED" ||
                (!res.pipeline_status && res.verification_status === "verified");

              const targetUrl = res.canonical_url || res.source_url;

              return (
                <EditorialCard
                  key={res.id}
                  padding="md"
                  className="flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <EditorialBadge tone="sage">{res.source_name}</EditorialBadge>
                        <span className="text-[11px] font-medium text-[#858579]">
                          {typeLabel}
                        </span>
                      </div>
                      <EditorialBadge tone={isLinkVerified ? "sage" : "amber"}>
                        {isLinkVerified ? "LINK_VERIFIED" : "LINK_NOT_VERIFIED"}
                      </EditorialBadge>
                    </div>

                    <div>
                      <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
                        {res.lesson?.title || res.fetched_page_title || "Bài học kiến thức"}
                      </h3>
                      <p className="text-xs font-mono text-[#087D60] dark:text-[#55C7A6] mt-0.5 tabular-nums">
                        Mã: {res.lesson?.code || subject} · {res.lesson?.curriculum?.subject || subject} Lớp{" "}
                        {res.lesson?.curriculum?.grade || grade}
                      </p>
                      {res.fetched_page_title && (
                        <p className="text-[11px] text-[#858579] mt-1">
                          Trang đích: {res.fetched_page_title}
                        </p>
                      )}
                      {!isLinkVerified && res.verification_error_code && (
                        <p className="text-[11px] text-[#7A5418] dark:text-[#E9C98E] mt-1 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>Cần kiểm tra URL ({res.verification_error_code})</span>
                        </p>
                      )}
                    </div>

                    {res.usage_notes && (
                      <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed pt-1 border-t border-[#E7E5DB]/70 dark:border-[#2B3730]/70">
                        {res.usage_notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730]">
                    <span className="text-[10px] text-[#858579] font-mono tabular-nums">
                      Cập nhật: {new Date(res.updated_at).toLocaleDateString("vi-VN")}
                    </span>

                    <div className="flex items-center gap-2">
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAdminModalResource(res)}
                            className="p-1.5 rounded-lg text-[#858579] hover:text-[#087D60] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] transition-colors cursor-pointer"
                            title="Sửa tài liệu"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(res.id)}
                            className="p-1.5 rounded-lg text-[#858579] hover:text-[#9E382E] hover:bg-[#F9E8E6] dark:hover:bg-[#35201E] transition-colors cursor-pointer"
                            title="Xóa tài liệu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Mở liên kết ngoài</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </EditorialCard>
              );
            })}
          </div>
        )}

        {selectedPdf && (
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-[#141A16] text-[#F1EFE6]"
            role="dialog"
            aria-modal="true"
            aria-label={`Đọc tài liệu ${selectedPdf.title}`}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#1E2721] border-b border-[#2B3730]">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={closePdf}
                  className="p-2 rounded-lg hover:bg-[#2B3730] transition-colors cursor-pointer shrink-0"
                  aria-label="Quay lại danh sách tài liệu"
                  title="Quay lại danh sách"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold truncate">{selectedPdf.title}</h2>
                  <p className="text-[11px] text-[#9BA59B]">PDF · {selectedPdf.subject} · Lớp 10</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void refreshPdfLink(selectedPdf.id)}
                  disabled={pdfLoading}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[#2B3730] disabled:opacity-50 transition-colors cursor-pointer"
                  aria-label="Làm mới liên kết xem PDF"
                  title="Làm mới liên kết xem"
                >
                  <RefreshCw className={`w-4 h-4 ${pdfLoading ? "animate-spin" : ""}`} />
                  <span className="hidden sm:inline text-xs">Làm mới</span>
                </button>
                <button
                  type="button"
                  onClick={closePdf}
                  className="p-2 rounded-lg hover:bg-[#2B3730] transition-colors cursor-pointer"
                  aria-label="Đóng trình đọc PDF"
                  title="Đóng trình đọc"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {pdfError && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#35201E] text-[#F0B6AE] text-xs">
                <span className="inline-flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {pdfError}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshPdfLink(selectedPdf.id)}
                  disabled={pdfLoading}
                  className="underline underline-offset-2 cursor-pointer disabled:opacity-50"
                >
                  Xin URL mới
                </button>
              </div>
            )}

            {pdfUrl ? (
              <iframe
                key={pdfUrl}
                src={pdfUrl}
                title={`Trình đọc PDF: ${selectedPdf.title}`}
                className="w-full flex-1 border-0 bg-white"
                onError={() => setPdfError("Không thể tải PDF. Liên kết có thể đã hết hạn.")}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-3">
                {pdfLoading ? (
                  <>
                    <Loader2 className="w-8 h-8 animate-spin text-[#55C7A6]" />
                    <p className="text-sm text-[#9BA59B]">Đang mở tài liệu...</p>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void refreshPdfLink(selectedPdf.id)}
                    className="px-4 py-2 rounded-xl bg-[#17A17D] hover:bg-[#087D60] text-white text-sm cursor-pointer"
                  >
                    Thử mở lại PDF
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {confirmDeleteId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/40 dark:bg-black/70 backdrop-blur-xs">
            <div className="w-full max-w-sm bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-xl space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-[#F9E8E6] text-[#9E382E] flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Xác nhận xóa liên kết học liệu?
              </h3>
              <p className="text-xs text-[#858579]">
                Hành động này sẽ gỡ bỏ liên kết học liệu khỏi hệ thống StudyHub vĩnh viễn.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-4 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] text-[#858579] hover:text-[#30342F] text-xs font-medium cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteResource(confirmDeleteId)}
                  className="px-4 py-2 rounded-xl bg-[#9E382E] hover:bg-[#852e26] text-white text-xs font-medium cursor-pointer"
                >
                  Xác nhận xóa
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin Add/Edit Modal */}
            {adminModalResource !== undefined && (
              <AdminResourceModal
                resource={adminModalResource}
                lessonsList={lessonsList}
                onClose={() => setAdminModalResource(undefined)}
                onSaved={() => {
                  fetchResources();
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
