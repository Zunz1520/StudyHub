import React, { useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DEMO_CREDENTIALS_HINT } from "../auth/DemoAuthAdapter";
import { useAuth } from "../contexts/AuthContext";

interface DemoLoginScreenProps {
  title?: string;
  subtitle?: string;
  onOpenSupabaseModal?: () => void;
  onSuccess?: () => void;
}

export default function DemoLoginScreen({
  title = "Đăng nhập StudyHub 2.0 (Demo Mode)",
  subtitle = "Trải nghiệm trọn vẹn 6 môn học GDPT 2018, AI Tutor Hybrid, Chẩn đoán kiến thức, Lộ trình cá nhân & Bảng giá gói học không cần Supabase.",
  onOpenSupabaseModal,
  onSuccess,
}: DemoLoginScreenProps) {
  const { signInDemoWithCredentials, supabaseConfigured } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await signInDemoWithCredentials(username, password);
      if (res.error) {
        setError(res.error);
      } else {
        onSuccess?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFillDemo = () => {
    setUsername(DEMO_CREDENTIALS_HINT.username);
    setPassword(DEMO_CREDENTIALS_HINT.password);
    setError(null);
  };

  const handleCopyDemo = async () => {
    try {
      await navigator.clipboard.writeText(
        `${DEMO_CREDENTIALS_HINT.username} / ${DEMO_CREDENTIALS_HINT.password}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 sm:p-7 space-y-5 shadow-[0_2px_12px_rgba(36,75,59,0.06)]">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
            <BookOpen className="w-4 h-4" />
            <span>StudyHub 2.0 · Phiên bản Demo</span>
          </div>
          <h2 className="font-serif text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] tracking-tight">
            {title}
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed">
            {subtitle}
          </p>
        </div>

        {/* Visible Demo Account Credentials Box */}
        <div className="rounded-xl bg-[#E4EEE9]/70 dark:bg-[#23382E]/80 border border-[#087D60]/30 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#244B3B] dark:text-[#D5EBE1] inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#087D60]" />
              Tài khoản Demo trải nghiệm
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDemo}
                className="text-[11px] font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copied ? "Đã chép" : "Sao chép"}</span>
              </button>
              <button
                type="button"
                onClick={handleFillDemo}
                className="text-[11px] font-semibold text-[#244B3B] dark:text-[#F1EFE6] bg-[#FCFCF9] dark:bg-[#141A16] border border-[#087D60]/30 px-2.5 py-1 rounded-lg hover:border-[#087D60] cursor-pointer"
              >
                Điền nhanh
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-[#FCFCF9] dark:bg-[#141A16] px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730]">
              <span className="block text-[10px] text-[#858579]">Tên đăng nhập</span>
              <span className="text-[#244B3B] dark:text-[#F1EFE6] font-semibold select-all">
                {DEMO_CREDENTIALS_HINT.username}
              </span>
            </div>
            <div className="bg-[#FCFCF9] dark:bg-[#141A16] px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730]">
              <span className="block text-[10px] text-[#858579]">Mật khẩu</span>
              <span className="text-[#244B3B] dark:text-[#F1EFE6] font-semibold select-all">
                {DEMO_CREDENTIALS_HINT.password}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#5D332E] text-xs text-[#9E382E] dark:text-[#F09A91] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="demo-login-username"
              className="block text-xs font-medium text-[#30342F] dark:text-[#E5E3DA]"
            >
              Tên đăng nhập Demo
            </label>
            <input
              id="demo-login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="studyhub.demo"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-sm text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="demo-login-password"
              className="block text-xs font-medium text-[#30342F] dark:text-[#E5E3DA]"
            >
              Mật khẩu Demo
            </label>
            <div className="relative">
              <input
                id="demo-login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="StudyHub@2026"
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-sm text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#858579] hover:text-[#30342F] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{submitting ? "Đang xác thực..." : "Đăng nhập tài khoản Demo"}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858579]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#087D60]" />
            Lưu cục bộ trên IndexedDB trình duyệt
          </span>
          {supabaseConfigured && onOpenSupabaseModal && (
            <button
              type="button"
              onClick={onOpenSupabaseModal}
              className="text-[#087D60] dark:text-[#55C7A6] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Dùng tài khoản Supabase</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
