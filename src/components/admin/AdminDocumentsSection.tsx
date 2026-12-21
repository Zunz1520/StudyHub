import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  ConfirmActionModal,
  StatusBadge,
  formatViDateTime,
} from "./AdminShared";

const CANONICAL_SUBJECTS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

const GRADE_OPTIONS = [6, 7, 8, 9, 10, 11, 12];

const READINESS_META: Record<
  string,
  { badgeStatus: string; label: string; hint: string }
> = {
  PUBLISHED: {
    badgeStatus: "published",
    label: "PUBLISHED",
    hint: "Có bài học đã xuất bản kèm nội dung thực",
  },
  CONTENT_READY: {
    badgeStatus: "approved",
    label: "CONTENT_READY",
    hint: "Tài liệu chính thống đã trích xuất & phê duyệt",
  },
  REVIEW_REQUIRED: {
    badgeStatus: "needs_review",
    label: "REVIEW_REQUIRED",
    hint: "Đã có bài nháp/trích xuất, chờ kiểm duyệt",
  },
  METADATA_ONLY: {
    badgeStatus: "draft",
    label: "METADATA_ONLY",
    hint: "Mới có khung chương trình, chưa có nội dung bài",
  },
  EMPTY: {
    badgeStatus: "unavailable",
    label: "EMPTY",
    hint: "Chưa có chương trình hoặc học liệu",
  },
};

function getPipelineStatusMeta(status?: string | null): { badgeStatus: string; label: string } {
  const s = (status || "").toUpperCase();
  if (s === "INDEXED" || s === "LINK_VERIFIED" || s === "APPROVED") {
    return { badgeStatus: "approved", label: s };
  }
  if (s === "EXTRACTED" || s === "CHUNKED" || s === "EXTRACTION_PENDING") {
    return { badgeStatus: "processing", label: s };
  }
  if (s === "METADATA_ONLY" || s === "LINK_NOT_VERIFIED") {
    return { badgeStatus: "needs_review", label: s };
  }
  if (s === "REJECTED" || s === "REVOKED" || s === "FAILED") {
    return { badgeStatus: "rejected", label: s };
  }
  return { badgeStatus: "draft", label: s || "PENDING" };
}

export default function AdminDocumentsSection({
  canApprove,
  canRevoke,
  refreshTick,
  onToast,
}: {
  canApprove: boolean;
  canRevoke: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<"authorized" | "external">("authorized");

  // Readiness matrix
  const [readiness, setReadiness] = useState<{
    subjects: any[];
    summary: Record<string, number>;
  } | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);

  // Authorized docs state
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [permissionFilter, setPermissionFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  // External links state
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [externalLinks, setExternalLinks] = useState<any[]>([]);
  const [linkStatusFilter, setLinkStatusFilter] = useState("all");

  // Modals
  const [detailDoc, setDetailDoc] = useState<any>(null);
  const [editableText, setEditableText] = useState("");
  const [savingText, setSavingText] = useState(false);
  const [embeddingDoc, setEmbeddingDoc] = useState(false);

  const [confirmDecision, setConfirmDecision] = useState<{
    doc: any;
    action: "approve" | "reject" | "revoke";
  } | null>(null);

  const [showFileModal, setShowFileModal] = useState(false);
  const [showTextModal, setShowTextModal] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);

  // Upload File Form
  const [fileTitle, setFileTitle] = useState("");
  const [fileSubject, setFileSubject] = useState<string>("Toán học");
  const [fileGrade, setFileGrade] = useState<number>(10);
  const [fileSourceType, setFileSourceType] = useState("official_curriculum");
  const [fileRightsBasis, setFileRightsBasis] = useState("explicit_license");
  const [fileLessonNodeId, setFileLessonNodeId] = useState("");
  const [pdfLessonTargets, setPdfLessonTargets] = useState<{
    curricula: Array<{ id: string; title: string; subject: string; grade: number; textbookSeries?: string }>;
    nodes: Array<{ id: string; curriculumId: string; chapterNodeId: string | null; code: string; title: string; hasLessonRecord: boolean }>;
  }>({ curricula: [], nodes: [] });
  const [loadingPdfLessonTargets, setLoadingPdfLessonTargets] = useState(false);
  const [fileDesc, setFileDesc] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Upload Text Form
  const [textTitle, setTextTitle] = useState("");
  const [textSubject, setTextSubject] = useState<string>("Toán học");
  const [textGrade, setTextGrade] = useState<number>(10);
  const [textSeries, setTextSeries] = useState("Kết nối tri thức với cuộc sống");
  const [textSourceType, setTextSourceType] = useState("studyhub_authored");
  const [textRightsBasis, setTextRightsBasis] = useState("explicit_license");
  const [textBody, setTextBody] = useState("");
  const [uploadingText, setUploadingText] = useState(false);

  // External Link Modal Form
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkSourceName, setLinkSourceName] = useState("Loigiaihay");
  const [linkSubject, setLinkSubject] = useState<string>("Toán học");
  const [linkGrade, setLinkGrade] = useState<number>(10);
  const [linkDesc, setLinkDesc] = useState("");
  const [verifyingUrl, setVerifyingUrl] = useState(false);
  const [verifyPreview, setVerifyPreview] = useState<any>(null);
  const [savingLink, setSavingLink] = useState(false);

  const loadReadiness = useCallback(async () => {
    setReadinessLoading(true);
    try {
      const data = await adminApi.getSubjectReadiness();
      setReadiness(data);
    } catch {
      // Keep non-fatal if readiness query is temporarily unavailable
    } finally {
      setReadinessLoading(false);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listDocuments({
        search,
        subject: subjectFilter,
        permission_status: permissionFilter,
        page,
        pageSize: 15,
      });
      setDocs(res.documents || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      setError(err.message || "Không thể tải danh sách tài liệu.");
    } finally {
      setLoading(false);
    }
  }, [search, subjectFilter, permissionFilter, page]);

  const loadExternalLinks = useCallback(async () => {
    setLinksLoading(true);
    setLinksError(null);
    try {
      const res = await adminApi.listExternalLinks({
        subject: subjectFilter,
        status: linkStatusFilter,
      });
      setExternalLinks(res.links || []);
    } catch (err: any) {
      setLinksError(err.message || "Không thể tải danh sách liên kết ngoài.");
    } finally {
      setLinksLoading(false);
    }
  }, [subjectFilter, linkStatusFilter]);

  useEffect(() => {
    loadReadiness();
  }, [loadReadiness, refreshTick]);

  useEffect(() => {
    if (activeTab === "authorized") {
      loadDocuments();
    } else {
      loadExternalLinks();
    }
  }, [activeTab, loadDocuments, loadExternalLinks, refreshTick]);

  const openDetail = async (id: string) => {
    try {
      const detail = await adminApi.getDocumentDetail(id);
      setDetailDoc(detail);
      setEditableText(detail.extraction?.normalized_text || detail.extraction?.extracted_text || "");
    } catch (err: any) {
      onToast(err.message || "Không thể tải chi tiết tài liệu.");
    }
  };

  const executeDecision = async (reason: string) => {
    if (!confirmDecision) return;
    const { doc, action } = confirmDecision;
    try {
      if (action === "approve") await adminApi.approveDocument(doc.id, reason);
      else if (action === "reject") await adminApi.rejectDocument(doc.id, reason);
      else await adminApi.revokeDocument(doc.id, reason);

      onToast(
        action === "approve"
          ? `Đã phê duyệt tài liệu "${doc.title}".`
          : action === "reject"
            ? `Đã từ chối tài liệu "${doc.title}".`
            : `Đã thu hồi quyền RAG của tài liệu "${doc.title}" và vô hiệu hóa toàn bộ chunk.`
      );
      setConfirmDecision(null);
      loadDocuments();
      loadReadiness();
      if (detailDoc?.document?.id === doc.id) {
        openDetail(doc.id);
      }
    } catch (err: any) {
      onToast(err.message);
      setConfirmDecision(null);
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      onToast("Vui lòng chọn tệp PDF, DOCX, TXT hoặc MD.");
      return;
    }
    const isPdf =
      selectedFile.type.toLowerCase().includes("pdf") ||
      selectedFile.name.toLowerCase().endsWith(".pdf");
    const selectedTarget = pdfLessonTargets.nodes.find(
      (node) => node.id === fileLessonNodeId && !node.hasLessonRecord
    );
    if (isPdf && !selectedTarget) {
      onToast("Vui lòng chọn một chủ đề bài học chưa có bài tương tác.");
      return;
    }
    const targetCurriculum = selectedTarget && pdfLessonTargets.curricula.find(
      (curriculum) => curriculum.id === selectedTarget.curriculumId
    );
    if (selectedTarget && !targetCurriculum) {
      onToast("Không tìm thấy chương trình học của chủ đề đã chọn.");
      return;
    }
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("title", fileTitle.trim());
      fd.append("subject", targetCurriculum?.subject ?? fileSubject);
      fd.append("grade", String(targetCurriculum?.grade ?? fileGrade));
      if (selectedTarget && targetCurriculum) {
        fd.append("curriculum_id", selectedTarget.curriculumId);
        fd.append("lesson_id", selectedTarget.id);
        if (selectedTarget.chapterNodeId) fd.append("chapter_id", selectedTarget.chapterNodeId);
      }
      if (targetCurriculum?.textbookSeries) {
        fd.append("textbook_series", targetCurriculum.textbookSeries);
      }
      fd.append("source_type", fileSourceType);
      fd.append("rights_basis", fileRightsBasis);
      if (fileDesc.trim()) fd.append("description", fileDesc.trim());
      fd.append("file", selectedFile);

      await adminApi.uploadDocumentFile(fd);
      onToast(`Đã tải lên tài liệu chính thống "${fileTitle.trim()}".`);
      setShowFileModal(false);
      setFileTitle("");
      setFileDesc("");
      setSelectedFile(null);
      setFileLessonNodeId("");
      loadDocuments();
      loadReadiness();
    } catch (err: any) {
      onToast(err.message || "Không thể tải tệp lên.");
    } finally {
      setUploadingFile(false);
    }
  };

  const openFileUploadModal = async () => {
    setShowFileModal(true);
    setLoadingPdfLessonTargets(true);
    try {
      const data = await adminApi.listAdminLessons({ status: "all" });
      setPdfLessonTargets({
        curricula: data.availableCurricula ?? [],
        nodes: data.availableLessonNodes ?? [],
      });
    } catch (err: any) {
      onToast(err?.message || "Không thể tải danh sách chủ đề bài học.");
      setPdfLessonTargets({ curricula: [], nodes: [] });
    } finally {
      setLoadingPdfLessonTargets(false);
    }
  };

  const matchingPdfLessonNodes = pdfLessonTargets.nodes.filter((node) => {
    const curriculum = pdfLessonTargets.curricula.find((item) => item.id === node.curriculumId);
    return (
      curriculum?.subject === fileSubject &&
      Number(curriculum.grade) === fileGrade &&
      !node.hasLessonRecord
    );
  });

  const handleUploadText = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadingText(true);
    try {
      const res = await adminApi.uploadDocumentText({
        title: textTitle.trim(),
        subject: textSubject,
        grade: textGrade,
        textbook_series: textSeries.trim() || null,
        source_type: textSourceType,
        rights_basis: textRightsBasis,
        content_text: textBody,
      });
      const qualityPassed = res?.qualityReport?.qualityPassed;
      onToast(
        qualityPassed
          ? `Đã lưu văn bản chuẩn "${textTitle.trim()}" (đạt kiểm định chất lượng).`
          : `Đã lưu "${textTitle.trim()}" nhưng chưa đủ ngưỡng chất lượng RAG (cần chỉnh sửa thêm).`
      );
      setShowTextModal(false);
      setTextTitle("");
      setTextBody("");
      loadDocuments();
      loadReadiness();
    } catch (err: any) {
      onToast(err.message || "Không thể lưu nội dung văn bản.");
    } finally {
      setUploadingText(false);
    }
  };

  const handleVerifyExternalUrlPreview = async () => {
    if (!linkUrl.trim() || linkUrl.trim() === "https://") {
      onToast("Vui lòng nhập URL cần kiểm tra.");
      return;
    }
    setVerifyingUrl(true);
    try {
      const res = await adminApi.verifyExternalUrl({
        url: linkUrl.trim(),
        subject: linkSubject,
        grade: linkGrade,
        lesson_title: linkTitle.trim() || undefined,
        source_name: linkSourceName.trim() || undefined,
      });
      setVerifyPreview(res.verification);
    } catch (err: any) {
      onToast(err.message || "Không thể kiểm tra URL.");
    } finally {
      setVerifyingUrl(false);
    }
  };

  const handleCreateExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLink(true);
    try {
      const res = await adminApi.createExternalLink({
        title: linkTitle.trim(),
        url: linkUrl.trim(),
        source_name: linkSourceName.trim(),
        subject: linkSubject,
        grade: linkGrade,
        description: linkDesc.trim() || null,
      });
      const status = res?.verification?.status || "LINK_NOT_VERIFIED";
      onToast(
        status === "LINK_VERIFIED"
          ? `Đã lưu & xác minh liên kết ngoài "${linkTitle.trim()}".`
          : `Đã lưu liên kết "${linkTitle.trim()}" với trạng thái LINK_NOT_VERIFIED (${res?.verification?.errorCode || "cần kiểm tra"}).`
      );
      setShowLinkModal(false);
      setLinkTitle("");
      setLinkUrl("https://");
      setLinkDesc("");
      setVerifyPreview(null);
      loadExternalLinks();
      loadReadiness();
    } catch (err: any) {
      onToast(err.message || "Không thể lưu liên kết ngoài.");
    } finally {
      setSavingLink(false);
    }
  };

  const qualityReport = detailDoc?.extraction?.quality_report;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Kho Tri thức Đa môn, Kiểm duyệt Bản quyền & RAG Ingestion
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-0.5">
            Theo dõi mức độ sẵn sàng 6 môn GDPT 2018, quản lý tài liệu chính thống đưa vào Hybrid RAG và tách biệt liên kết ngoài.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadReadiness();
              if (activeTab === "authorized") loadDocuments();
              else loadExternalLinks();
            }}
            className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={openFileUploadModal}
            className="px-3 py-1.5 rounded-xl border border-[#087D60]/30 bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#BCE2D1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:opacity-90"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Tải tệp chính thống</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTextModal(true)}
            className="px-3 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Nhập nội dung chuẩn</span>
          </button>
        </div>
      </div>

      {/* 6-Subject Readiness Matrix */}
      <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E7E5DB] dark:border-[#2B3730] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Ma trận Sẵn sàng Kiến thức 6 Môn học (GDPT 2018)
            </h3>
            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
              Môn học chỉ đạt trạng thái PUBLISHED khi có bài học đã xuất bản kèm nội dung kiến thức thực tế.
            </p>
          </div>
          {readiness?.summary && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[#858579]">
              <span>
                PUBLISHED:{" "}
                <strong className="text-[#087D60]">{readiness.summary.publishedSubjects ?? 0}/6</strong>
              </span>
              <span>
                Bài đã xuất bản:{" "}
                <strong className="text-[#244B3B] dark:text-[#F1EFE6]">
                  {readiness.summary.totalPublishedLessons ?? 0}
                </strong>
              </span>
              <span>
                Link xác minh:{" "}
                <strong className="text-[#087D60]">
                  {readiness.summary.totalVerifiedExternalLinks ?? 0}
                </strong>
              </span>
            </div>
          )}
        </div>

        {readinessLoading ? (
          <div className="p-6 flex items-center justify-center gap-2 text-xs text-[#858579]">
            <Loader2 className="w-4 h-4 animate-spin text-[#087D60]" />
            <span>Đang tổng hợp ma trận 6 môn...</span>
          </div>
        ) : readiness?.subjects?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                  <th className="py-2 px-4 font-medium">Môn học</th>
                  <th className="py-2 px-3 font-medium">Trạng thái</th>
                  <th className="py-2 px-3 font-medium text-right">Khối lớp</th>
                  <th className="py-2 px-3 font-medium text-right">Bài xuất bản</th>
                  <th className="py-2 px-3 font-medium text-right">Mục nội dung</th>
                  <th className="py-2 px-3 font-medium text-right">Tài liệu RAG (Đã index)</th>
                  <th className="py-2 px-4 font-medium text-right">Liên kết ngoài</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {readiness.subjects.map((row) => {
                  const meta = READINESS_META[row.status] || READINESS_META.EMPTY;
                  const isSelected = subjectFilter === row.subject;
                  return (
                    <tr
                      key={row.subject}
                      onClick={() => {
                        setSubjectFilter(isSelected ? "all" : row.subject);
                        setPage(1);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-[#E4EEE9]/60 dark:bg-[#23382E]/60"
                          : "hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40"
                      }`}
                      title="Nhấn để lọc theo môn học này"
                    >
                      <td className="py-2.5 px-4 font-semibold text-[#244B3B] dark:text-[#F1EFE6] whitespace-nowrap">
                        {row.subject}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge status={meta.badgeStatus} label={meta.label} />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] tabular-nums text-[#858579]">
                        {row.grades?.length ? row.grades.join(", ") : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                          {row.publishedLessonsCount}
                        </span>
                        <span className="text-[#858579]">/{row.lessonsCount}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {row.sectionsCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-[#087D60]">{row.indexedDocsCount}</span>
                        <span className="text-[#858579]">/{row.authorizedDocsCount}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        <span className="text-[#087D60] font-semibold">
                          {row.verifiedExternalLinksCount}
                        </span>
                        {row.unverifiedExternalLinksCount > 0 && (
                          <span className="text-[#7A5418] ml-1">
                            (+{row.unverifiedExternalLinksCount} lỗi)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 text-xs text-[#858579]">Không có dữ liệu ma trận môn học.</div>
        )}
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl p-1 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730]">
          <button
            type="button"
            onClick={() => setActiveTab("authorized")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              activeTab === "authorized"
                ? "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#244B3B] dark:text-[#F1EFE6] shadow-xs"
                : "text-[#858579] hover:text-[#30342F]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#087D60]" />
            <span>Tài liệu Chính thống (RAG Authorized)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("external")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              activeTab === "external"
                ? "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#244B3B] dark:text-[#F1EFE6] shadow-xs"
                : "text-[#858579] hover:text-[#30342F]"
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-[#7A5418]" />
            <span>Liên kết Ngoài (External Metadata Only)</span>
          </button>
        </div>

        {activeTab === "external" && (
          <button
            type="button"
            onClick={() => {
              setVerifyPreview(null);
              setShowLinkModal(true);
            }}
            className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Thêm & Xác minh URL Ngoài</span>
          </button>
        )}
      </div>

      {/* TAB 1: AUTHORIZED DOCUMENTS */}
      {activeTab === "authorized" ? (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              loadDocuments();
            }}
            className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tiêu đề hoặc tên tệp..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              <option value="all">Tất cả 6 môn học</option>
              {CANONICAL_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
            <select
              value={permissionFilter}
              onChange={(e) => {
                setPermissionFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              <option value="all">Mọi trạng thái duyệt</option>
              <option value="pending_review">Chờ phê duyệt</option>
              <option value="approved">Đã phê duyệt</option>
              <option value="rejected">Từ chối</option>
              <option value="revoked">Đã thu hồi</option>
            </select>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              Lọc
            </button>
          </form>

          {loading ? (
            <AdminLoadingState />
          ) : error ? (
            <AdminErrorState message={error} onRetry={loadDocuments} />
          ) : docs.length === 0 ? (
            <AdminEmptyState
              title="Không có tài liệu chính thống nào khớp bộ lọc"
              description="Tải tệp PDF/DOCX/TXT hoặc nhập nội dung chuẩn StudyHub để kiểm định và nạp vào kho tri thức RAG."
            />
          ) : (
            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                      <th className="py-2.5 px-4 font-medium">Tài liệu</th>
                      <th className="py-2.5 px-3 font-medium">Môn / Lớp</th>
                      <th className="py-2.5 px-3 font-medium">Pipeline</th>
                      <th className="py-2.5 px-3 font-medium">Phê duyệt</th>
                      <th className="py-2.5 px-3 font-medium">Ngày tải</th>
                      <th className="py-2.5 px-4 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                    {docs.map((d) => {
                      const pipeMeta = getPipelineStatusMeta(d.pipeline_status || d.processing_status);
                      return (
                        <tr
                          key={d.id}
                          className="hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40"
                        >
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                              {d.title}
                            </p>
                            <p className="text-[11px] text-[#858579]">
                              {d.file_name} · {d.source_type || "upload"} ·{" "}
                              {d.uploader?.full_name || d.uploader?.email || "Quản trị viên"}
                            </p>
                          </td>
                          <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                            {d.subject} · Lớp {d.grade}
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge status={pipeMeta.badgeStatus} label={pipeMeta.label} />
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge
                              status={d.permission_status}
                              label={d.permission_status}
                            />
                          </td>
                          <td className="py-3 px-3 tabular-nums text-[11px] text-[#858579] whitespace-nowrap">
                            {formatViDateTime(d.created_at)}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openDetail(d.id)}
                              className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-medium hover:bg-[#E4EEE9] cursor-pointer"
                            >
                              Chi tiết & Chỉnh sửa
                            </button>
                            {canApprove && d.permission_status !== "approved" && (
                              <button
                                type="button"
                                onClick={() => setConfirmDecision({ doc: d, action: "approve" })}
                                className="px-2.5 py-1 rounded-lg bg-[#E4EEE9] text-[#244B3B] text-[11px] font-medium hover:opacity-90 cursor-pointer inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                Duyệt
                              </button>
                            )}
                            {canApprove && d.permission_status === "pending_review" && (
                              <button
                                type="button"
                                onClick={() => setConfirmDecision({ doc: d, action: "reject" })}
                                className="px-2.5 py-1 rounded-lg bg-[#F9E8E6] text-[#9E382E] text-[11px] font-medium hover:opacity-90 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            )}
                            {canRevoke && d.permission_status === "approved" && (
                              <button
                                type="button"
                                onClick={() => setConfirmDecision({ doc: d, action: "revoke" })}
                                className="px-2.5 py-1 rounded-lg bg-[#F9E8E6] text-[#9E382E] text-[11px] font-medium hover:opacity-90 cursor-pointer inline-flex items-center gap-1"
                              >
                                <ShieldOff className="w-3 h-3" />
                                Thu hồi
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between text-[11px] text-[#858579] tabular-nums">
                <span>Tổng {total} tài liệu</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] disabled:opacity-40 cursor-pointer"
                  >
                    Trước
                  </button>
                  <span>Trang {page}</span>
                  <button
                    type="button"
                    disabled={page * 15 >= total}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] disabled:opacity-40 cursor-pointer"
                  >
                    Sau
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* TAB 2: EXTERNAL LINKS */
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] text-xs text-[#7A5418] dark:text-[#E9C98E] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Chính sách EXTERNAL_REFERENCE (Không thu thập nội dung bản quyền bên thứ ba)
              </p>
              <p className="text-[11px] mt-0.5 opacity-90">
                Các liên kết ngoài (Loigiaihay, Hoc247, VietJack...) chỉ lưu metadata kiểm định URL (canonical URL, tiêu đề trang, mã HTTP) để điều hướng tham khảo và tuyệt đối không được nạp vào Hybrid RAG.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              <option value="all">Tất cả 6 môn học</option>
              {CANONICAL_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
            <select
              value={linkStatusFilter}
              onChange={(e) => setLinkStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
            >
              <option value="all">Mọi trạng thái xác minh</option>
              <option value="LINK_VERIFIED">LINK_VERIFIED (Hợp lệ)</option>
              <option value="LINK_NOT_VERIFIED">LINK_NOT_VERIFIED (Lỗi / Chưa khớp)</option>
            </select>
          </div>

          {linksLoading ? (
            <AdminLoadingState label="Đang tải danh sách liên kết ngoài..." />
          ) : linksError ? (
            <AdminErrorState message={linksError} onRetry={loadExternalLinks} />
          ) : externalLinks.length === 0 ? (
            <AdminEmptyState
              title="Chưa có liên kết ngoài nào khớp bộ lọc"
              description="Nhấn 'Thêm & Xác minh URL Ngoài' để kiểm tra URL trực tiếp và lưu liên kết tham khảo sạch."
            />
          ) : (
            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                      <th className="py-2.5 px-4 font-medium">Nguồn & Tiêu đề</th>
                      <th className="py-2.5 px-3 font-medium">Môn / Lớp</th>
                      <th className="py-2.5 px-3 font-medium">URL & Tiêu đề trang đích</th>
                      <th className="py-2.5 px-3 font-medium">Trạng thái xác minh</th>
                      <th className="py-2.5 px-4 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                    {externalLinks.map((lnk) => {
                      const pipeMeta = getPipelineStatusMeta(lnk.pipeline_status);
                      return (
                        <tr
                          key={`${lnk.table}-${lnk.id}`}
                          className="hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40"
                        >
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                              {lnk.title}
                            </p>
                            <p className="text-[11px] text-[#858579]">
                              {lnk.source_name} · {lnk.verified_domain || "—"}
                            </p>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                            {lnk.subject} · Lớp {lnk.grade}
                          </td>
                          <td className="py-3 px-3 max-w-xs">
                            <a
                              href={lnk.canonical_url || lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-[#087D60] hover:underline inline-flex items-center gap-1 break-all"
                            >
                              <span>{(lnk.canonical_url || lnk.url).slice(0, 56)}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            {lnk.fetched_page_title && (
                              <p className="text-[10px] text-[#858579] truncate mt-0.5">
                                Title: {lnk.fetched_page_title}
                              </p>
                            )}
                            {lnk.verification_error_code && (
                              <p className="text-[10px] font-mono text-[#9E382E] mt-0.5">
                                Lỗi: {lnk.verification_error_code}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={pipeMeta.badgeStatus} label={pipeMeta.label} />
                              {lnk.http_status && (
                                <span className="text-[10px] font-mono tabular-nums text-[#858579]">
                                  HTTP {lnk.http_status}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await adminApi.reverifyExternalLink(
                                    lnk.id,
                                    "verify",
                                    lnk.table
                                  );
                                  const st = res?.verification?.status || "DONE";
                                  onToast(`Kết quả kiểm tra lại "${lnk.title}": ${st}`);
                                  loadExternalLinks();
                                  loadReadiness();
                                } catch (err: any) {
                                  onToast(err.message);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#E4EEE9] text-[#244B3B] text-[11px] font-medium hover:opacity-90 cursor-pointer inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Kiểm tra lại
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminApi.deleteExternalLink(lnk.id);
                                  onToast(`Đã xóa liên kết "${lnk.title}".`);
                                  loadExternalLinks();
                                  loadReadiness();
                                } catch (err: any) {
                                  onToast(err.message);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-[#F9E8E6] text-[#9E382E] hover:opacity-90 cursor-pointer inline-flex items-center"
                              title="Xóa liên kết"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DETAIL MODAL FOR AUTHORIZED DOCUMENT */}
      {detailDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4 custom-scrollbar">
            <div className="flex items-start justify-between gap-3 border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#087D60]" />
                    {detailDoc.document?.title}
                  </h3>
                  <StatusBadge
                    status={getPipelineStatusMeta(detailDoc.document?.pipeline_status).badgeStatus}
                    label={detailDoc.document?.pipeline_status || detailDoc.document?.processing_status}
                  />
                </div>
                <p className="text-[11px] text-[#858579] mt-0.5">
                  {detailDoc.document?.file_name} · {detailDoc.document?.subject} Lớp{" "}
                  {detailDoc.document?.grade} · {detailDoc.document?.source_type}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                className="p-1 text-[#858579] hover:text-[#30342F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                <p className="text-[10px] text-[#858579]">Tổng Chunk RAG</p>
                <p className="font-mono font-semibold tabular-nums">
                  {detailDoc.chunkStats?.total ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                <p className="text-[10px] text-[#858579]">Đã lập chỉ mục</p>
                <p className="font-mono font-semibold tabular-nums text-[#087D60]">
                  {detailDoc.chunkStats?.completed ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                <p className="text-[10px] text-[#858579]">Chunk bị thu hồi</p>
                <p className="font-mono font-semibold tabular-nums text-[#9E382E]">
                  {detailDoc.chunkStats?.revoked ?? 0}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16]">
                <p className="text-[10px] text-[#858579]">Số ký tự trích xuất</p>
                <p className="font-mono font-semibold tabular-nums">
                  {detailDoc.extraction?.character_count ?? editableText.length}
                </p>
              </div>
            </div>

            {(() => {
              const jobs = Array.isArray(detailDoc.document?.jobs)
                ? [...detailDoc.document.jobs].sort(
                    (a, b) => Date.parse(b.created_at || "") - Date.parse(a.created_at || "")
                  )
                : [];
              const latestJob = jobs[0];
              return (
                <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Xử lý nền</span>
                    <button
                      type="button"
                      onClick={() => void openDetail(detailDoc.document.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#087D60] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Làm mới trạng thái
                    </button>
                  </div>
                  {latestJob ? (
                    <div className="mt-1 space-y-0.5 text-[11px] text-[#858579]">
                      <p>
                        Job {latestJob.id}: {latestJob.status} · lần thử{" "}
                        {latestJob.attempt_count ?? 0}/{latestJob.max_attempts ?? 0}
                      </p>
                      {latestJob.error_message && (
                        <p className="text-[#9E382E]">{latestJob.error_message}</p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#858579]">
                      Chưa có ingestion job. Tài liệu cần được duyệt trước khi đưa vào hàng đợi.
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Quality Validation Report */}
            {qualityReport && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                  qualityReport.qualityPassed
                    ? "bg-[#E4EEE9]/60 dark:bg-[#23382E]/50 border-[#087D60]/30 text-[#244B3B] dark:text-[#BCE2D1]"
                    : "bg-[#F6EEDF] dark:bg-[#2B2418] border-[#DFC99B] text-[#7A5418] dark:text-[#E9C98E]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    {qualityReport.qualityPassed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#087D60]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                    {qualityReport.qualityPassed
                      ? "Kiểm định chất lượng trích xuất: ĐẠT (Sẵn sàng phê duyệt & lập chỉ mục RAG)"
                      : "Cảnh báo chất lượng: Tài liệu bị chặn (METADATA_ONLY hoặc nội dung chưa đạt ngưỡng)"}
                  </span>
                  {qualityReport.metrics && (
                    <span className="font-mono text-[11px] tabular-nums">
                      {qualityReport.metrics.wordCount ?? 0} từ ·{" "}
                      {qualityReport.metrics.sectionCount ?? 0} mục
                    </span>
                  )}
                </div>
                {Array.isArray(qualityReport.issues) && qualityReport.issues.length > 0 && (
                  <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                    {qualityReport.issues.map((issue: string, idx: number) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Editable Normalized Text */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Nội dung văn bản đã chuẩn hóa (Có thể chỉnh sửa & kiểm định lại trước khi Embed)
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                  {editableText.trim().length} ký tự
                </span>
              </div>
              <textarea
                rows={8}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                placeholder="Dán hoặc chỉnh sửa nội dung kiến thức đầy đủ (tối thiểu 180 ký tự)..."
                className="w-full p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-sans leading-relaxed focus:outline-none focus:border-[#087D60]"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingText || !editableText.trim()}
                  onClick={async () => {
                    setSavingText(true);
                    try {
                      const res = await adminApi.updateDocumentExtraction(
                        detailDoc.document.id,
                        editableText
                      );
                      onToast(
                        res?.qualityReport?.qualityPassed
                          ? "Đã cập nhật nội dung và đạt chuẩn kiểm định."
                          : "Đã lưu chỉnh sửa nhưng nội dung vẫn chưa đạt ngưỡng chất lượng."
                      );
                      openDetail(detailDoc.document.id);
                      loadDocuments();
                      loadReadiness();
                    } catch (err: any) {
                      onToast(err.message);
                    } finally {
                      setSavingText(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#087D60]/40 bg-[#FCFCF9] dark:bg-[#1E2721] text-[#087D60] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingText ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu & Kiểm định lại</span>
                </button>

                {detailDoc.document?.permission_status === "approved" && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const result = await adminApi.retryDocumentIngestion(detailDoc.document.id);
                          onToast(
                            `Đã đưa tài liệu vào hàng đợi xử lý nền (job ${result.jobId}).`
                          );
                          openDetail(detailDoc.document.id);
                        } catch (err: any) {
                          onToast(err.message);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Đưa vào hàng đợi xử lý nền</span>
                    </button>

                    <button
                      type="button"
                      disabled={embeddingDoc}
                      onClick={async () => {
                        setEmbeddingDoc(true);
                        try {
                          const res = await adminApi.embedDocument(detailDoc.document.id);
                          onToast(
                            `Đã lập chỉ mục RAG (gemini-embedding-2): ${res.completed ?? 0}/${res.chunksCount ?? 0} chunks.`
                          );
                          openDetail(detailDoc.document.id);
                          loadDocuments();
                          loadReadiness();
                        } catch (err: any) {
                          onToast(err.message);
                        } finally {
                          setEmbeddingDoc(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {embeddingDoc ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cpu className="w-3.5 h-3.5" />
                      )}
                      <span>Lập chỉ mục RAG (Embed)</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Chunk preview */}
            {Array.isArray(detailDoc.chunks) && detailDoc.chunks.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Xem trước các Chunk RAG ({detailDoc.chunks.length} chunk gần nhất)
                </p>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1 custom-scrollbar">
                  {detailDoc.chunks.slice(0, 6).map((c: any) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono font-semibold text-[#244B3B] dark:text-[#BCE2D1]">
                          Chunk #{c.chunk_index} · {c.metadata?.section_heading || "Nội dung"}
                        </span>
                        <StatusBadge status={c.embedding_status} label={c.embedding_status} />
                      </div>
                      <p className="text-[#858579] line-clamp-2">{c.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Status history */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Lịch sử thay đổi trạng thái
              </p>
              {!detailDoc.statusHistory || detailDoc.statusHistory.length === 0 ? (
                <p className="text-[11px] text-[#858579]">Chưa có bản ghi chuyển trạng thái.</p>
              ) : (
                <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] rounded-xl border border-[#E7E5DB] dark:border-[#2B3730]">
                  {detailDoc.statusHistory.map((h: any) => (
                    <div
                      key={h.id}
                      className="p-2.5 text-[11px] flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-medium">
                          {h.previous_permission_status || "—"} → {h.next_permission_status}
                        </span>
                        {h.reason && <p className="text-[#858579]">{h.reason}</p>}
                      </div>
                      <span className="text-[#858579] tabular-nums">
                        {formatViDateTime(h.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* UPLOAD FILE MODAL */}
      {showFileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <form
            onSubmit={handleUploadFile}
            className="w-full max-w-lg rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
              <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Tải lên Tài liệu Chính thống (AUTHORIZED_CONTENT)
              </h3>
              <button
                type="button"
                onClick={() => setShowFileModal(false)}
                className="p-1 text-[#858579] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">Tiêu đề tài liệu *</label>
              <input
                required
                value={fileTitle}
                onChange={(e) => setFileTitle(e.target.value)}
                placeholder="VD: Chuyên đề Hàm số và Đồ thị - Toán 10"
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Môn học *</label>
                <select
                  value={fileSubject}
                  onChange={(e) => {
                    setFileSubject(e.target.value);
                    setFileLessonNodeId("");
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {CANONICAL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Khối lớp *</label>
                <select
                  value={fileGrade}
                  onChange={(e) => {
                    setFileGrade(Number(e.target.value));
                    setFileLessonNodeId("");
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">
                Chủ đề bài học nhận nội dung phân tích (bắt buộc với PDF)
              </label>
              <select
                value={fileLessonNodeId}
                onChange={(e) => setFileLessonNodeId(e.target.value)}
                disabled={loadingPdfLessonTargets}
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs disabled:opacity-60"
              >
                <option value="">
                  {loadingPdfLessonTargets ? "Đang tải chủ đề..." : "Chọn một chủ đề chưa có bài tương tác"}
                </option>
                {matchingPdfLessonNodes.map((node) => {
                  const curriculum = pdfLessonTargets.curricula.find(
                    (item) => item.id === node.curriculumId
                  );
                  return (
                    <option key={node.id} value={node.id}>
                      {node.code} · {node.title} · {curriculum?.textbookSeries ?? curriculum?.title}
                    </option>
                  );
                })}
              </select>
              {!loadingPdfLessonTargets && matchingPdfLessonNodes.length === 0 && (
                <p className="text-[10px] text-[#9E382E]">
                  Không có chủ đề phù hợp chưa có bài học; chọn môn/khối khác hoặc tạo chủ đề trong Quản lý bài học.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Loại nguồn</label>
                <select
                  value={fileSourceType}
                  onChange={(e) => setFileSourceType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  <option value="official_curriculum">Tài liệu GDPT chính thức</option>
                  <option value="studyhub_authored">Biên soạn nội bộ StudyHub</option>
                  <option value="teacher_upload">Giáo án giáo viên đóng góp</option>
                  <option value="textbook_pdf">PDF SGK được cấp phép</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Cơ sở bản quyền</label>
                <select
                  value={fileRightsBasis}
                  onChange={(e) => setFileRightsBasis(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  <option value="explicit_license">Cấp phép trực tiếp / Nội bộ</option>
                  <option value="public_domain">Phạm vi công cộng</option>
                  <option value="creative_commons">Creative Commons</option>
                  <option value="educational_fair_use">Sử dụng giáo dục hợp lệ</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">
                Tệp đính kèm (PDF, DOCX, TXT, MD — Tối đa 20MB) *
              </label>
              <input
                type="file"
                required
                accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">Mô tả ngắn</label>
              <input
                value={fileDesc}
                onChange={(e) => setFileDesc(e.target.value)}
                placeholder="Ghi chú phạm vi chương, bài học..."
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
              <button
                type="button"
                onClick={() => setShowFileModal(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={
                  uploadingFile ||
                  loadingPdfLessonTargets ||
                  (Boolean(selectedFile && (
                    selectedFile.type.toLowerCase().includes("pdf") ||
                    selectedFile.name.toLowerCase().endsWith(".pdf")
                  )) && matchingPdfLessonNodes.length === 0)
                }
                className="px-4 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {uploadingFile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Tải lên</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* UPLOAD STRUCTURED TEXT MODAL */}
      {showTextModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <form
            onSubmit={handleUploadText}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3.5 custom-scrollbar"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
              <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Nhập Văn bản Kiến thức Chuẩn (Tự động Chuẩn hóa & Kiểm định)
              </h3>
              <button
                type="button"
                onClick={() => setShowTextModal(false)}
                className="p-1 text-[#858579] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">Tiêu đề tài liệu *</label>
              <input
                required
                value={textTitle}
                onChange={(e) => setTextTitle(e.target.value)}
                placeholder="VD: Bài 1. Mệnh đề và Tập hợp - Toán 10"
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Môn học *</label>
                <select
                  value={textSubject}
                  onChange={(e) => setTextSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {CANONICAL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Khối lớp *</label>
                <select
                  value={textGrade}
                  onChange={(e) => setTextGrade(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Bộ sách</label>
                <input
                  value={textSeries}
                  onChange={(e) => setTextSeries(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Nguồn biên soạn</label>
                <select
                  value={textSourceType}
                  onChange={(e) => setTextSourceType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  <option value="studyhub_authored">StudyHub biên soạn</option>
                  <option value="official_curriculum">Chương trình GDPT 2018</option>
                  <option value="teacher_upload">Tài liệu giáo viên</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Cơ sở bản quyền</label>
                <select
                  value={textRightsBasis}
                  onChange={(e) => setTextRightsBasis(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  <option value="explicit_license">Quyền sở hữu / Cấp phép</option>
                  <option value="public_domain">Phạm vi công cộng</option>
                  <option value="creative_commons">Creative Commons</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-[#858579]">
                  Nội dung kiến thức đầy đủ (tối thiểu 180 ký tự, hỗ trợ Markdown tiêu đề `#`, bảng, ví dụ) *
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                  {textBody.trim().length} ký tự
                </span>
              </div>
              <textarea
                required
                rows={9}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder={`# 1. Kiến thức trọng tâm\nTrình bày định nghĩa, tính chất và công thức...\n\n# 2. Ví dụ minh họa\n...`}
                className="w-full p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
              <button
                type="button"
                onClick={() => setShowTextModal(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={uploadingText}
                className="px-4 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {uploadingText && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Lưu & Kiểm định chất lượng</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD EXTERNAL LINK MODAL */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <form
            onSubmit={handleCreateExternalLink}
            className="w-full max-w-lg rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
              <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Thêm & Xác minh Liên kết Ngoài (EXTERNAL_REFERENCE)
              </h3>
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="p-1 text-[#858579] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">Tiêu đề bài tham khảo *</label>
              <input
                required
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="VD: Giải SGK Toán 10 - Bài 1: Mệnh đề"
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Tên nguồn *</label>
                <input
                  required
                  value={linkSourceName}
                  onChange={(e) => setLinkSourceName(e.target.value)}
                  placeholder="Loigiaihay"
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Môn học *</label>
                <select
                  value={linkSubject}
                  onChange={(e) => setLinkSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {CANONICAL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#858579]">Khối lớp *</label>
                <select
                  value={linkGrade}
                  onChange={(e) => setLinkGrade(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#858579]">URL bài học cụ thể *</label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://loigiaihay.com/..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                />
                <button
                  type="button"
                  disabled={verifyingUrl}
                  onClick={handleVerifyExternalUrlPreview}
                  className="px-3 py-2 rounded-xl bg-[#E4EEE9] text-[#244B3B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {verifyingUrl ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  <span>Xác minh URL</span>
                </button>
              </div>
            </div>

            {verifyPreview && (
              <div
                className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                  verifyPreview.status === "LINK_VERIFIED"
                    ? "bg-[#E4EEE9]/60 border-[#087D60]/30 text-[#244B3B]"
                    : "bg-[#F9E8E6] border-[#9E382E]/30 text-[#9E382E]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>Trạng thái: {verifyPreview.status}</span>
                  {verifyPreview.httpStatus && (
                    <span className="font-mono">HTTP {verifyPreview.httpStatus}</span>
                  )}
                </div>
                {verifyPreview.pageTitle && (
                  <p>
                    Tiêu đề trang: <strong>{verifyPreview.pageTitle}</strong>
                  </p>
                )}
                {verifyPreview.canonicalUrl && (
                  <p className="truncate font-mono">Canonical: {verifyPreview.canonicalUrl}</p>
                )}
                {verifyPreview.errorCode && (
                  <p className="font-mono">Mã lỗi: {verifyPreview.errorCode}</p>
                )}
                {Array.isArray(verifyPreview.reasons) &&
                  verifyPreview.reasons.map((r: string, i: number) => <p key={i}>• {r}</p>)}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#858579]">Ghi chú tham khảo</label>
              <textarea
                rows={2}
                value={linkDesc}
                onChange={(e) => setLinkDesc(e.target.value)}
                placeholder="Ghi chú phạm vi bài học..."
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#E7E5DB] text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingLink}
                className="px-4 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingLink && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Lưu liên kết ngoài</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM DECISION MODAL */}
      <ConfirmActionModal
        open={Boolean(confirmDecision)}
        title={
          confirmDecision?.action === "approve"
            ? "Phê duyệt tài liệu"
            : confirmDecision?.action === "reject"
              ? "Từ chối tài liệu"
              : "Thu hồi quyền tài liệu khỏi Hybrid RAG"
        }
        message={
          confirmDecision?.action === "revoke"
            ? `Thu hồi "${confirmDecision.doc.title}" sẽ lập tức khóa quyền xử lý AI, dừng job đang chạy và vô hiệu hóa toàn bộ chunk vector/keyword trong RAG.`
            : `Xác nhận thao tác "${confirmDecision?.action}" đối với "${confirmDecision?.doc?.title}"?`
        }
        tone={confirmDecision?.action === "approve" ? "primary" : "danger"}
        requireReason
        onCancel={() => setConfirmDecision(null)}
        onConfirm={executeDecision}
      />
    </div>
  );
}
