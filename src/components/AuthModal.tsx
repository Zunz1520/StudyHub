import React, { useState } from "react";
import {
  X,
  Mail,
  Lock,
  User,
  BookOpen,
  LogIn,
  UserPlus,
  Chrome,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  KeyRound,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { DEMO_CREDENTIALS_HINT } from "../auth/DemoAuthAdapter";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const {
    status: authStatus,
    mode: authMode,
    supabaseConfigured,
    demoAllowed,
    configurationError,
    signInWithPassword,
    signUpWithPassword,
    signInDemoWithCredentials,
  } = useAuth();

  const [isSignUp, setIsSignUp] = useState<boolean>(false);
  const [authTab, setAuthTab] = useState<"supabase" | "demo">(() =>
    !supabaseConfigured && demoAllowed ? "demo" : "supabase"
  );
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [fullName, setFullName] = useState<string>("");
  const [demoUsername, setDemoUsername] = useState<string>(DEMO_CREDENTIALS_HINT.username);
  const [demoPassword, setDemoPassword] = useState<string>(DEMO_CREDENTIALS_HINT.password);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const isMisconfigured =
    authStatus === "CONFIGURATION_ERROR" ||
    authMode === "misconfigured" ||
    Boolean(configurationError);

  const showDemoTab = demoAllowed && (!supabaseConfigured || authTab === "demo");

  const handleOAuthLogin = async () => {
    if (isMisconfigured) {
      setError(
        configurationError ||
          "Cấu hình Supabase chưa hợp lệ. Vui lòng kiểm tra lại biến môi trường."
      );
      return;
    }
    if (!supabaseConfigured || !supabase) {
      setError(
        "Tính năng Đăng nhập Google yêu cầu kết nối Supabase. Vui lòng thiết lập biến môi trường VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY."
      );
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err: any) {
      setError(err?.message || "Không thể đăng nhập bằng Google.");
      setIsLoading(false);
    }
  };

  const handleDemoCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoAllowed) {
      setError("Chế độ Demo hiện đang bị tắt.");
      return;
    }
    setIsLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await signInDemoWithCredentials(demoUsername, demoPassword);
      if (res.error) {
        setError(res.error);
        return;
      }
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err?.message || "Không thể khởi tạo phiên Demo.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      if (isMisconfigured) {
        setError(
          configurationError ||
            "Cấu hình Supabase không hợp lệ hoặc chưa đồng bộ giữa trình duyệt và máy chủ."
        );
        return;
      }

      if (!supabaseConfigured) {
        if (!demoAllowed) {
          setError(
            "Supabase chưa được cấu hình trên môi trường này nên không thể xác thực tài khoản."
          );
          return;
        }
        const res = await signInDemoWithCredentials(demoUsername, demoPassword);
        if (res.error) {
          setError(res.error);
          return;
        }
        onSuccess?.();
        onClose();
        return;
      }

      if (isSignUp) {
        const res = await signUpWithPassword(email, password, fullName);
        if (res.error) {
          setError(res.error);
          return;
        }
        if (res.needsEmailConfirmation) {
          setSuccessMsg(
            "Đăng ký thành công. Vui lòng kiểm tra email để xác nhận tài khoản rồi đăng nhập."
          );
          setIsSignUp(false);
          return;
        }
        onSuccess?.();
        onClose();
      } else {
        const res = await signInWithPassword(email, password);
        if (res.error) {
          setError(res.error);
          return;
        }
        onSuccess?.();
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Đã xảy ra lỗi trong quá trình xác thực.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70 backdrop-blur-xs">
      <AnimatePresence>
        <motion.div
          initial={{ scale: 0.97, opacity: 0, y: 10 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.97, opacity: 0, y: 10 }}
          transition={{ duration: 0.18 }}
          className="w-full max-w-md bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl overflow-hidden shadow-xl relative"
        >
          <div className="h-1 w-full bg-[#087D60]" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg bg-[#F3F1E6] dark:bg-[#253029] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] transition-colors cursor-pointer"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="p-6 md:p-8">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] border border-[#087D60]/15 mb-3">
                <BookOpen className="w-5 h-5" />
              </div>
              <h2 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tracking-tight">
                {showDemoTab
                  ? "Đăng nhập tài khoản Demo"
                  : isSignUp
                    ? "Tạo tài khoản StudyHub"
                    : "Chào mừng trở lại"}
              </h2>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-1.5 max-w-[300px] leading-relaxed">
                {showDemoTab
                  ? "Trải nghiệm đầy đủ 6 môn GDPT 2018, AI Tutor Hybrid, Chẩn đoán & Lộ trình trên IndexedDB cục bộ."
                  : isSignUp
                    ? "Lưu trữ hồ sơ năng lực, kết quả chẩn đoán kiến thức và kế hoạch học tập."
                    : "Đăng nhập để tiếp tục lộ trình học tập và đồng bộ hồ sơ cá nhân."}
              </p>
            </div>

            {supabaseConfigured && demoAllowed && !isMisconfigured && (
              <div className="mb-4 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("supabase");
                    setError(null);
                  }}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    authTab === "supabase"
                      ? "bg-[#087D60] text-white"
                      : "text-[#858579] hover:text-[#30342F]"
                  }`}
                >
                  Tài khoản Supabase
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("demo");
                    setError(null);
                  }}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    authTab === "demo"
                      ? "bg-[#087D60] text-white"
                      : "text-[#858579] hover:text-[#30342F]"
                  }`}
                >
                  Tài khoản Demo
                </button>
              </div>
            )}

            {isMisconfigured && (
              <div className="mb-5 p-3.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-xs space-y-1.5">
                <div className="flex items-center gap-2 text-[#9E382E] dark:text-[#F0ABA4] font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Lỗi cấu hình kết nối Supabase</span>
                </div>
                <p className="text-[#6B261E] dark:text-[#F0ABA4]/90 text-[11px] leading-relaxed">
                  {configurationError ||
                    "Biến môi trường Supabase bị thiếu, sai loại khóa hoặc không đồng bộ giữa trình duyệt và máy chủ."}
                </p>
              </div>
            )}

            {showDemoTab && !isMisconfigured && (
              <div className="mb-4 p-3.5 rounded-xl bg-[#E4EEE9]/70 dark:bg-[#23382E]/80 border border-[#087D60]/30 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#244B3B] dark:text-[#D5EBE1] font-semibold">
                    <KeyRound className="w-3.5 h-3.5 text-[#087D60]" />
                    <span>Thông tin đăng nhập Demo</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDemoUsername(DEMO_CREDENTIALS_HINT.username);
                      setDemoPassword(DEMO_CREDENTIALS_HINT.password);
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
                  >
                    Điền sẵn tài khoản Demo
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#FCFCF9] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                    <span className="block text-[10px] text-[#858579]">Tên đăng nhập</span>
                    <span className="font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      {DEMO_CREDENTIALS_HINT.username}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#FCFCF9] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                    <span className="block text-[10px] text-[#858579]">Mật khẩu</span>
                    <span className="font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      {DEMO_CREDENTIALS_HINT.password}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 p-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] flex items-start gap-2 text-[#9E382E] dark:text-[#F0ABA4] text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </motion.div>
            )}

            {successMsg && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 flex items-start gap-2 text-[#244B3B] dark:text-[#BCE2D1] text-xs leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </motion.div>
            )}

            {showDemoTab ? (
              <form onSubmit={handleDemoCredentialsSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Tên đăng nhập Demo
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-[#858579]">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      value={demoUsername}
                      onChange={(e) => setDemoUsername(e.target.value)}
                      placeholder="studyhub.demo"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Mật khẩu Demo
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-[#858579]">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type="password"
                      required
                      value={demoPassword}
                      onChange={(e) => setDemoPassword(e.target.value)}
                      placeholder="StudyHub@2026"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-2.5 bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Đăng nhập tài khoản Demo</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <>
                <form onSubmit={handleSubmit} className="space-y-4">
                  {isSignUp && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                        Họ và tên
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-[#858579]">
                          <User className="w-4 h-4" />
                        </span>
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Nguyễn Văn A"
                          className="w-full pl-10 pr-4 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                      Địa chỉ Email
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-[#858579]">
                        <Mail className="w-4 h-4" />
                      </span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="email@example.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-[#858579]">
                        <Lock className="w-4 h-4" />
                      </span>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-4 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-2.5 bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isSignUp ? (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Đăng Ký Tài Khoản</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>Đăng Nhập</span>
                      </>
                    )}
                  </button>
                </form>

                {supabaseConfigured && (
                  <>
                    <div className="relative my-5">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-[#E7E5DB] dark:border-[#2B3730]" />
                      </div>
                      <div className="relative flex justify-center text-[11px]">
                        <span className="bg-[#FCFCF9] dark:bg-[#1E2721] px-3 text-[#858579] font-medium">
                          Hoặc tiếp tục với
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={handleOAuthLogin}
                      disabled={isLoading}
                      type="button"
                      className="w-full py-2.5 bg-[#F5F3E8] hover:bg-[#ECE9DC] dark:bg-[#141A16] dark:hover:bg-[#253029] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Chrome className="w-4 h-4 text-[#087D60]" />
                      <span>Đăng nhập bằng Google</span>
                    </button>
                  </>
                )}

                <p className="text-center text-xs text-[#858579] mt-5">
                  {isSignUp ? "Đã có tài khoản StudyHub? " : "Chưa có tài khoản? "}
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignUp(!isSignUp);
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className="text-[#087D60] dark:text-[#55C7A6] font-semibold hover:underline cursor-pointer"
                  >
                    {isSignUp ? "Đăng nhập ngay" : "Đăng ký mới"}
                  </button>
                </p>
              </>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
