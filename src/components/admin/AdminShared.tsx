import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const s = (status || "unknown").toLowerCase();

  let style =
    "bg-[#F5F3E8] dark:bg-[#141A16] text-[#858579] dark:text-[#9BA59B] border-[#E7E5DB] dark:border-[#2B3730]";
  let Icon = HelpCircle;
  let text = label || status;

  if (
    s === "healthy" ||
    s === "approved" ||
    s === "verified" ||
    s === "active" ||
    s === "completed" ||
    s === "published" ||
    s === "success" ||
    s === "ready"
  ) {
    style =
      "bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#55C7A6] border-[#087D60]/30";
    Icon = CheckCircle2;
  } else if (
    s === "degraded" ||
    s === "pending" ||
    s === "pending_review" ||
    s === "needs_review" ||
    s === "draft" ||
    s === "processing"
  ) {
    style =
      "bg-[#F6EEDF] dark:bg-[#2B2418] text-[#7A5418] dark:text-[#E9C98E] border-[#DFC99B] dark:border-[#4B3D24]";
    Icon = Clock;
  } else if (
    s === "unavailable" ||
    s === "rejected" ||
    s === "revoked" ||
    s === "suspended" ||
    s === "locked" ||
    s === "failed" ||
    s === "stopped" ||
    s === "denied" ||
    s === "failure"
  ) {
    style =
      "bg-[#F9E8E6] dark:bg-[#35201E] text-[#9E382E] dark:text-[#F09A91] border-[#9E382E]/30";
    Icon = s === "revoked" || s === "denied" ? ShieldAlert : XCircle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-medium whitespace-nowrap ${style}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{text}</span>
    </span>
  );
}

export function AdminKpiCard({
  title,
  value,
  subtext,
  icon,
}: {
  title: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#858579] dark:text-[#9BA59B]">{title}</span>
        <span className="p-1.5 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
          {icon}
        </span>
      </div>
      <div className="font-serif text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] tabular-nums">
        {value}
      </div>
      {subtext && (
        <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] tabular-nums">{subtext}</p>
      )}
    </div>
  );
}

export function AdminLoadingState({ label = "Đang tải dữ liệu quản trị..." }: { label?: string }) {
  return (
    <div className="p-10 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col items-center justify-center gap-3 text-center">
      <Loader2 className="w-6 h-6 animate-spin text-[#087D60]" />
      <p className="text-xs font-medium text-[#858579] dark:text-[#9BA59B]">{label}</p>
    </div>
  );
}

export function AdminErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="p-5 rounded-2xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#9E382E]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#9E382E] dark:text-[#F09A91] shrink-0 mt-0.5" />
        <p className="text-xs text-[#9E382E] dark:text-[#F09A91]">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 rounded-xl bg-[#9E382E] text-white text-xs font-medium hover:opacity-90 cursor-pointer shrink-0"
        >
          Thử lại
        </button>
      )}
    </div>
  );
}

export function AdminEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="p-10 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-center space-y-1.5">
      <p className="text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">{title}</p>
      <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-md mx-auto">{description}</p>
    </div>
  );
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel = "Xác nhận",
  tone = "primary",
  requireReason = false,
  reasonLabel = "Lý do thực hiện",
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  requireReason?: boolean;
  reasonLabel?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setReason("");
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm(reason.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
      <div className="w-full max-w-md rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {title}
            </h3>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-1">{message}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg text-[#858579] hover:text-[#30342F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[#858579]">{reasonLabel}</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập ghi chú/lý do để lưu vào nhật ký kiểm toán..."
              className="w-full px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60]"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
              tone === "danger"
                ? "bg-[#9E382E] hover:bg-[#822c24]"
                : "bg-[#087D60] hover:bg-[#244B3B]"
            }`}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function formatViDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
