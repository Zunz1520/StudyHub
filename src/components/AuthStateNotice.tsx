import React from "react";
import {
  AlertTriangle,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useAuth, type AuthStatus } from "../contexts/AuthContext";

interface AuthStateNoticeProps {
  onOpenAuth?: () => void;
  title?: string;
  unauthenticatedMessage?: string;
  expiredMessage?: string;
  requireSupabaseInDemo?: boolean;
  demoMessage?: string;
  forbiddenMessage?: string;
  isForbidden?: boolean;
  customError?: string | null;
  onRetryCustomError?: () => void;
  compact?: boolean;
  children?: React.ReactNode;
}

export default function AuthStateNotice({
  onOpenAuth,
  title,
  unauthenticatedMessage,
  expiredMessage,
  requireSupabaseInDemo = false,
  demoMessage,
  forbiddenMessage,
  isForbidden = false,
  customError = null,
  onRetryCustomError,
  compact = false,
  children,
}: AuthStateNoticeProps) {
  const {
    status,
    mode,
    isDemoMode,
    configurationError,
    profileError,
    error: authError,
    retryProfile,
  } = useAuth();

  if (status === "INITIALIZING") {
    return (
      <div
        className={`rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] ${
          compact ? "p-5" : "p-8"
        } flex flex-col items-center justify-center text-center gap-3`}
      >
        <Loader2 className="w-6 h-6 text-[#087D60] animate-spin" />
        <p className="text-sm font-medium text-[#30342F] dark:text-[#F1EFE6]">
          Đang khởi tạo phiên xác thực StudyHub...
        </p>
        <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-md">
          Hệ thống đang đồng bộ trạng thái tài khoản và cấu hình bảo mật.
        </p>
      </div>
    );
  }

  if (status === "CONFIGURATION_ERROR" || mode === "misconfigured") {
    return (
      <div
        className={`rounded-2xl border border-[#E8C5C0] dark:border-[#59322F] bg-[#F9E8E6] dark:bg-[#35201E] ${
          compact ? "p-5" : "p-7"
        } space-y-3`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#231413] text-[#9E382E] dark:text-[#F0ABA4] shrink-0">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-serif text-base font-semibold text-[#9E382E] dark:text-[#F0ABA4]">
              Lỗi cấu hình xác thực Supabase
            </h3>
            <p className="text-xs text-[#6B261E] dark:text-[#F0ABA4]/90 leading-relaxed">
              {configurationError ||
                authError ||
                "Biến môi trường Supabase trên trình duyệt hoặc máy chủ bị thiếu, không khớp hoặc sai loại khóa."}
            </p>
            <p className="text-[11px] text-[#8A443C] dark:text-[#D99B95] leading-relaxed">
              Vui lòng kiểm tra lại bộ 5 biến môi trường (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "PROFILE_LOADING") {
    return (
      <div
        className={`rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] ${
          compact ? "p-5" : "p-8"
        } flex flex-col items-center justify-center text-center gap-3`}
      >
        <Loader2 className="w-6 h-6 text-[#087D60] animate-spin" />
        <p className="text-sm font-medium text-[#30342F] dark:text-[#F1EFE6]">
          Đang đồng bộ hồ sơ học viên...
        </p>
        <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-md">
          Phiên đăng nhập đã được xác thực. Đang tải thông tin hồ sơ và phân quyền.
        </p>
      </div>
    );
  }

  if (status === "PROFILE_ERROR") {
    return (
      <div
        className={`rounded-2xl border border-[#DFC99B] dark:border-[#4B3D24] bg-[#F6EEDF] dark:bg-[#2B2418] ${
          compact ? "p-5" : "p-7"
        } space-y-4`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#1F1A11] text-[#9A6B21] dark:text-[#E9C98E] shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-serif text-base font-semibold text-[#7A5418] dark:text-[#E9C98E]">
              Không thể đồng bộ hồ sơ cá nhân
            </h3>
            <p className="text-xs text-[#6B5A3C] dark:text-[#D5C39F] leading-relaxed">
              {profileError ||
                "Phiên Supabase của bạn vẫn hợp lệ nhưng chưa thể đọc bảng hồ sơ (`profiles`)."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              void retryProfile();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#9A6B21] hover:bg-[#7A5418] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Thử đồng bộ lại hồ sơ</span>
          </button>
        </div>
      </div>
    );
  }

  if (status === "SESSION_EXPIRED" || status === "UNAUTHENTICATED") {
    const isExpired = status === "SESSION_EXPIRED";
    return (
      <div
        className={`rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] ${
          compact ? "p-5" : "p-8"
        } text-center space-y-4`}
      >
        <div className="w-11 h-11 rounded-2xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center mx-auto">
          <LogIn className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h3 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            {title ||
              (isExpired
                ? "Phiên đăng nhập đã hết hạn"
                : "Đăng nhập để truy cập đầy đủ tính năng")}
          </h3>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed">
            {isExpired
              ? expiredMessage ||
                authError ||
                "Phiên làm việc Supabase của bạn đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đồng bộ dữ liệu."
              : unauthenticatedMessage ||
                authError ||
                "Vui lòng đăng nhập tài khoản học viên Supabase để truy cập và đồng bộ dữ liệu học tập cá nhân."}
          </p>
        </div>
        {onOpenAuth && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{isExpired ? "Đăng nhập lại" : "Đăng nhập ngay"}</span>
          </button>
        )}
      </div>
    );
  }

  if (requireSupabaseInDemo && isDemoMode) {
    return (
      <div
        className={`rounded-2xl border border-[#DFC99B] dark:border-[#4B3D24] bg-[#F6EEDF] dark:bg-[#2B2418] ${
          compact ? "p-5" : "p-7"
        } space-y-4`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#1F1A11] text-[#9A6B21] dark:text-[#E9C98E] shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-serif text-base font-semibold text-[#7A5418] dark:text-[#E9C98E]">
              {title || "Phân khu yêu cầu tài khoản Supabase"}
            </h3>
            <p className="text-xs text-[#6B5A3C] dark:text-[#D5C39F] leading-relaxed">
              {demoMessage ||
                "Bạn đang sử dụng phiên Demo cục bộ (lưu Pomodoro, Kế hoạch và PomoPet trên trình duyệt). Dữ liệu máy chủ chỉ đồng bộ khi kết nối Supabase Auth."}
            </p>
          </div>
        </div>
        {onOpenAuth && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#9A6B21] hover:bg-[#7A5418] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Kết nối tài khoản</span>
          </button>
        )}
      </div>
    );
  }

  if (isForbidden) {
    return (
      <div
        className={`rounded-2xl border border-[#E8C5C0] dark:border-[#59322F] bg-[#F9E8E6] dark:bg-[#35201E] ${
          compact ? "p-5" : "p-7"
        } space-y-2`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#231413] text-[#9E382E] dark:text-[#F0ABA4] shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-serif text-base font-semibold text-[#9E382E] dark:text-[#F0ABA4]">
              Không đủ quyền truy cập (403)
            </h3>
            <p className="text-xs text-[#6B261E] dark:text-[#F0ABA4]/90 leading-relaxed">
              {forbiddenMessage ||
                "Tài khoản của bạn chưa được cấp quyền thực hiện chức năng này."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (customError) {
    return (
      <div
        className={`rounded-2xl border border-[#E8C5C0] dark:border-[#59322F] bg-[#F9E8E6] dark:bg-[#35201E] ${
          compact ? "p-5" : "p-7"
        } space-y-3`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#231413] text-[#9E382E] dark:text-[#F0ABA4] shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-serif text-base font-semibold text-[#9E382E] dark:text-[#F0ABA4]">
              Đã xảy ra lỗi khi tải dữ liệu
            </h3>
            <p className="text-xs text-[#6B261E] dark:text-[#F0ABA4]/90 leading-relaxed">
              {customError}
            </p>
          </div>
        </div>
        {onRetryCustomError && (
          <button
            type="button"
            onClick={onRetryCustomError}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#9E382E] hover:bg-[#7B2820] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Thử lại</span>
          </button>
        )}
      </div>
    );
  }

  return <>{children}</>;
}

export function isAuthBlockedStatus(status: AuthStatus): boolean {
  return (
    status === "INITIALIZING" ||
    status === "CONFIGURATION_ERROR" ||
    status === "PROFILE_LOADING" ||
    status === "PROFILE_ERROR" ||
    status === "SESSION_EXPIRED" ||
    status === "UNAUTHENTICATED"
  );
}
