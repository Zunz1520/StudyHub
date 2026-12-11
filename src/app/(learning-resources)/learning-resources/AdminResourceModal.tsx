import React, { useState } from "react";
import {
  X,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { apiFetch } from "../../../lib/apiClient";
import type {
  LearningResource,
  ResourceType,
  VerificationStatus,
} from "../../../types/diagnosis";

interface AdminResourceModalProps {
  resource: LearningResource | null; // null if creating new
  lessonsList: Array<{
    id: string;
    code: string;
    title: string;
    subject?: string;
    grade?: number;
  }>;
  onClose: () => void;
  onSaved: () => void;
}

const SOURCE_NAME_OPTIONS = [
  "Loigiaihay",
  "Hoc247",
  "VietJack",
  "Thư viện Bộ GD&ĐT",
  "Onday.vn",
  "HocMai",
];

const RESOURCE_TYPE_OPTIONS: Array<{ value: ResourceType; label: string }> = [
  { value: "textbook_solution", label: "Giải bài tập SGK" },
  { value: "video_lecture", label: "Video bài giảng" },
  { value: "practice_quiz", label: "Trắc nghiệm ôn tập" },
  { value: "reference_article", label: "Bài viết tham khảo" },
];

export default function AdminResourceModal({
  resource,
  lessonsList,
  onClose,
  onSaved,
}: AdminResourceModalProps) {
  const [lessonId, setLessonId] = useState<string>(
    resource?.lesson_id ?? lessonsList[0]?.id ?? ""
  );
  const [sourceName, setSourceName] = useState<string>(
    resource?.source_name ?? "Loigiaihay"
  );
  const [sourceUrl, setSourceUrl] = useState<string>(
    resource?.source_url ?? "https://"
  );
  const [resourceType, setResourceType] = useState<ResourceType>(
    resource?.resource_type ?? "textbook_solution"
  );
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    resource?.verification_status ?? "needs_review"
  );
  const [usageNotes, setUsageNotes] = useState<string>(
    resource?.usage_notes ??
      "Liên kết ngoài EXTERNAL_REFERENCE chỉ dẫn tham khảo. Không sao chép hay lưu trữ nội dung trang đích vào RAG."
  );

  const [verifying, setVerifying] = useState<boolean>(false);
  const [verifyResult, setVerifyResult] = useState<any>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const selectedLesson = lessonsList.find((l) => l.id === lessonId);

  const handleVerifyUrl = async () => {
    setError(null);
    if (!sourceUrl.trim() || (!sourceUrl.startsWith("http://") && !sourceUrl.startsWith("https://"))) {
      setError("Đường dẫn URL tài liệu phải bắt đầu bằng http:// hoặc https://.");
      return;
    }

    setVerifying(true);
    try {
      const res = await apiFetch<{ verification: any }>("/api/learning-resources/verify-url", {
        method: "POST",
        requireAuth: true,
        body: JSON.stringify({
          url: sourceUrl.trim(),
          lesson_id: /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(lessonId) ? lessonId : undefined,
          subject: selectedLesson?.subject,
          grade: selectedLesson?.grade,
          lesson_title: selectedLesson?.title,
          source_name: sourceName.trim(),
        }),
      });
      setVerifyResult(res.verification);
      if (res.verification?.status === "LINK_VERIFIED") {
        setVerificationStatus("verified");
      } else {
        setVerificationStatus("needs_review");
      }
    } catch (err: any) {
      setError(err.message || "Không thể xác minh URL.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!lessonId) {
      setError("Vui lòng chọn bài học liên kết.");
      return;
    }
    if (!sourceName.trim()) {
      setError("Vui lòng nhập tên nguồn tài liệu.");
      return;
    }
    if (!sourceUrl.trim() || (!sourceUrl.startsWith("http://") && !sourceUrl.startsWith("https://"))) {
      setError("Đường dẫn URL tài liệu phải bắt đầu bằng http:// hoặc https://.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = resource
        ? `/api/learning-resources/${encodeURIComponent(resource.id)}`
        : "/api/learning-resources";
      const method = resource ? "PUT" : "POST";

      await apiFetch(endpoint, {
        method,
        requireAuth: true,
        body: JSON.stringify({
          lesson_id: lessonId,
          source_name: sourceName.trim(),
          source_url: sourceUrl.trim(),
          resource_type: resourceType,
          verification_status: verificationStatus,
          usage_notes: usageNotes.trim() || null,
        }),
      });

      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || "Đã xảy ra lỗi khi lưu.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/40 dark:bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                {resource ? "Chỉnh sửa liên kết học liệu" : "Thêm liên kết học liệu mới"}
              </h3>
              <p className="text-[11px] text-[#858579]">
                Chế độ EXTERNAL_REFERENCE — Chỉ lưu URL tham khảo, không nạp vào RAG.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] text-xs text-[#9E382E] dark:text-[#F0ABA4] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Bài học liên kết (Knowledge Node)
            </label>
            <select
              value={lessonId}
              onChange={(e) => setLessonId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            >
              <option value="" disabled>
                -- Chọn bài học --
              </option>
              {lessonsList.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.subject ? `[${l.subject} ${l.grade ?? ""}] ` : ""}
                  {l.code} — {l.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Tên nguồn tài liệu
              </label>
              <select
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                {SOURCE_NAME_OPTIONS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Loại học liệu
              </label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as ResourceType)}
                className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                {RESOURCE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center justify-between">
              <span>Đường dẫn URL bài học cụ thể</span>
              <span className="text-[10px] text-[#858579] font-normal">
                Không dùng trang chủ hay mục lục chung
              </span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <ExternalLink className="w-4 h-4 text-[#858579] absolute left-3" />
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://loigiaihay.com/bai-..."
                  required
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60]"
                />
              </div>
              <button
                type="button"
                onClick={handleVerifyUrl}
                disabled={verifying}
                className="px-3 py-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#BCE2D1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {verifying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Xác minh URL</span>
              </button>
            </div>
          </div>

          {verifyResult && (
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                verifyResult.status === "LINK_VERIFIED"
                  ? "bg-[#E4EEE9]/70 dark:bg-[#23382E]/50 border-[#087D60]/30 text-[#244B3B] dark:text-[#BCE2D1]"
                  : "bg-[#F9E8E6] dark:bg-[#35201E] border-[#E8C5C0] text-[#9E382E] dark:text-[#F0ABA4]"
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1">
                  {verifyResult.status === "LINK_VERIFIED" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {verifyResult.status}
                </span>
                {verifyResult.httpStatus && (
                  <span className="font-mono">HTTP {verifyResult.httpStatus}</span>
                )}
              </div>
              {verifyResult.pageTitle && (
                <p>
                  Tiêu đề trang: <strong>{verifyResult.pageTitle}</strong>
                </p>
              )}
              {verifyResult.canonicalUrl && (
                <p className="font-mono truncate">Canonical: {verifyResult.canonicalUrl}</p>
              )}
              {verifyResult.errorCode && (
                <p className="font-mono">Mã lỗi: {verifyResult.errorCode}</p>
              )}
              {Array.isArray(verifyResult.reasons) &&
                verifyResult.reasons.map((reason: string, idx: number) => (
                  <p key={idx}>• {reason}</p>
                ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Trạng thái xác minh
            </label>
            <select
              value={verificationStatus}
              onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
              className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            >
              <option value="verified">Đã xác minh (LINK_VERIFIED)</option>
              <option value="needs_review">Cần rà soát (LINK_NOT_VERIFIED)</option>
              <option value="draft">Bản nháp (Draft)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Ghi chú quyền sử dụng tài liệu
            </label>
            <textarea
              value={usageNotes}
              onChange={(e) => setUsageNotes(e.target.value)}
              rows={3}
              placeholder="Quy định trích dẫn nguồn, từ chối trách nhiệm..."
              className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60] resize-none"
            />
          </div>

          <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] text-[#858579] hover:text-[#30342F] text-xs font-medium cursor-pointer transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] text-white text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{resource ? "Lưu thay đổi" : "Thêm học liệu"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
