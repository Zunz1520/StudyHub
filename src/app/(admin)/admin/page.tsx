import React, { useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardList,
  FileText,
  FolderTree,
  HelpCircle,
  LayoutGrid,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { AuthMeSummary } from "../../../lib/adminApi";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import DemoAdminPanel from "../../../components/admin/DemoAdminPanel";
import AdminOverviewSection from "../../../components/admin/AdminOverviewSection";
import AdminUsersSection from "../../../components/admin/AdminUsersSection";
import AdminCurriculumSection from "../../../components/admin/AdminCurriculumSection";
import AdminDocumentsSection from "../../../components/admin/AdminDocumentsSection";
import AdminQuestionsSection from "../../../components/admin/AdminQuestionsSection";
import AdminLessonsSection from "../../../components/admin/AdminLessonsSection";
import AdminAiSection from "../../../components/admin/AdminAiSection";
import {
  AdminAuditSection,
  AdminSystemSection,
} from "../../../components/admin/AdminAuditSystemSection";

type AdminSectionId =
  | "overview"
  | "users"
  | "curriculum"
  | "lessons"
  | "documents"
  | "questions"
  | "ai"
  | "audit"
  | "system";

const ADMIN_SECTIONS: Array<{
  id: AdminSectionId;
  label: string;
  resource: string;
  icon: React.ReactNode;
}> = [
  { id: "overview", label: "Tổng quan", resource: "overview", icon: <LayoutGrid className="w-4 h-4" /> },
  { id: "users", label: "Người dùng & RBAC", resource: "users", icon: <Users className="w-4 h-4" /> },
  { id: "curriculum", label: "Chương trình học", resource: "curriculum", icon: <FolderTree className="w-4 h-4" /> },
  { id: "lessons", label: "Quản lý Bài học", resource: "lessons", icon: <BookOpen className="w-4 h-4" /> },
  { id: "documents", label: "Tài liệu & RAG", resource: "documents", icon: <FileText className="w-4 h-4" /> },
  { id: "questions", label: "Ngân hàng câu hỏi", resource: "questions", icon: <HelpCircle className="w-4 h-4" /> },
  { id: "ai", label: "Quản lý AI", resource: "ai", icon: <Bot className="w-4 h-4" /> },
  { id: "audit", label: "Nhật ký kiểm toán", resource: "audit", icon: <ClipboardList className="w-4 h-4" /> },
  { id: "system", label: "Sức khỏe hệ thống", resource: "system", icon: <Activity className="w-4 h-4" /> },
];

export default function AdminPage({
  authSummary: authSummaryProp,
  authLoading = false,
  onOpenAuth,
  onReturnDashboard,
}: {
  authSummary?: AuthMeSummary | null;
  authLoading?: boolean;
  onOpenAuth: () => void;
  onReturnDashboard: () => void;
}) {
  const {
    status: authStatus,
    isDemoMode,
    authSummary: ctxAuthSummary,
    authzVerified,
  } = useAuth();
  const authSummary = authSummaryProp ?? ctxAuthSummary;
  const userRole = authSummary?.user?.app_role ?? "student";
  const permissions = authSummary?.user?.permissions ?? {};
  const isStaff = Boolean(authSummary?.user?.is_staff && userRole !== "student");

  const hasPerm = (resource: string, action: string): boolean => {
    const allowed = permissions[resource];
    return Array.isArray(allowed) && allowed.includes(action);
  };

  const visibleSections = useMemo(() => {
    return ADMIN_SECTIONS.filter((sec) => {
      if (sec.id === "users") {
        return hasPerm("users", "read") || hasPerm("roles", "read");
      }
      return hasPerm(sec.resource, "read");
    });
  }, [permissions]);

  const [activeSection, setActiveSection] = useState<AdminSectionId>("overview");
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const effectiveSection = useMemo(() => {
    if (visibleSections.some((s) => s.id === activeSection)) return activeSection;
    return visibleSections[0]?.id ?? "overview";
  }, [activeSection, visibleSections]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  if (isDemoMode) {
    return <DemoAdminPanel />;
  }

  if (authLoading || isAuthBlockedStatus(authStatus)) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full">
          <AuthStateNotice
            onOpenAuth={onOpenAuth}
            title="Trung tâm Quản trị StudyHub 2.0"
            unauthenticatedMessage="Khu vực này được bảo vệ bởi Supabase JWT & phân quyền RBAC. Vui lòng đăng nhập bằng tài khoản quản trị hoặc kiểm duyệt viên."
          />
        </div>
      </div>
    );
  }

  if (!authSummary) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Trung tâm Quản trị StudyHub 2.0
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            Khu vực này được bảo vệ bởi Supabase JWT & phân quyền RBAC. Vui lòng đăng nhập bằng tài khoản quản trị hoặc kiểm duyệt viên.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer"
            >
              Đăng nhập tài khoản
            </button>
            <button
              type="button"
              onClick={onReturnDashboard}
              className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium cursor-pointer"
            >
              Về trang học tập
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authzVerified || !isStaff || visibleSections.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#9E382E]/30 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F9E8E6] dark:bg-[#35201E] text-[#9E382E] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            {authzVerified
              ? "Không có quyền truy cập Quản trị"
              : "Chưa xác minh được quyền Quản trị"}
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            {authzVerified
              ? `Tài khoản hiện tại có vai trò ${userRole} và không được cấp quyền vào Trung tâm Quản trị StudyHub 2.0.`
              : "Không thể xác minh phân quyền RBAC từ máy chủ (/api/auth/me). Vui lòng thử đồng bộ lại hoặc quay về Bảng điều khiển."}
          </p>
          <button
            type="button"
            onClick={onReturnDashboard}
            className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer"
          >
            Quay về Bảng điều khiển Học sinh
          </button>
        </div>
      </div>
    );
  }

  const currentSectionMeta =
    visibleSections.find((s) => s.id === effectiveSection) || visibleSections[0];

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F5F3E8] dark:bg-[#141A16]">
      {/* Admin Top Header */}
      <div className="bg-[#FCFCF9] dark:bg-[#1E2721] border-b border-[#E7E5DB] dark:border-[#2B3730] px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[11px] font-medium text-[#858579] uppercase tracking-wider">
            StudyHub Admin
          </span>
          <span className="text-[#858579]">/</span>
          <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
            {currentSectionMeta?.label}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#55C7A6] text-[10px] font-semibold uppercase">
            {userRole}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#087D60]" />
          <span>Làm mới dữ liệu</span>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-[#FCFCF9]/80 dark:bg-[#1E2721]/80 border-b border-[#E7E5DB] dark:border-[#2B3730] px-5 py-2 flex items-center gap-1.5 overflow-x-auto custom-scrollbar shrink-0">
        {visibleSections.map((sec) => {
          const active = sec.id === effectiveSection;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16]"
              }`}
            >
              {sec.icon}
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* Inline Toast Notification */}
      {toast && (
        <div className="mx-5 mt-3 px-4 py-2.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#858579] hover:text-[#30342F] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Scrollable Admin Content */}
      <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
        <div className="max-w-7xl mx-auto">
          {effectiveSection === "overview" && (
            <AdminOverviewSection refreshTick={refreshTick} />
          )}
          {effectiveSection === "users" && (
            <AdminUsersSection
              currentUserId={authSummary.user.id}
              currentUserRole={userRole}
              canAssignRoles={hasPerm("roles", "assign")}
              canUpdateUsers={hasPerm("users", "update")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "curriculum" && (
            <AdminCurriculumSection
              canManage={hasPerm("curriculum", "create") || hasPerm("curriculum", "update")}
              canDelete={hasPerm("curriculum", "delete")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "lessons" && (
            <AdminLessonsSection
              canCreate={hasPerm("lessons", "create")}
              canEdit={hasPerm("lessons", "update")}
              canSubmitReview={hasPerm("lessons", "submit_review")}
              canApprove={hasPerm("lessons", "approve")}
              canPublish={hasPerm("lessons", "publish")}
              canRevoke={hasPerm("lessons", "revoke")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "documents" && (
            <AdminDocumentsSection
              canApprove={hasPerm("documents", "approve")}
              canRevoke={hasPerm("documents", "revoke")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "questions" && (
            <AdminQuestionsSection
              canCreate={hasPerm("questions", "create")}
              canApprove={hasPerm("questions", "approve") || hasPerm("questions", "publish")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "ai" && (
            <AdminAiSection
              canManagePrompts={hasPerm("ai", "manage_prompts")}
              canManageConfig={hasPerm("ai", "manage_config")}
              refreshTick={refreshTick}
              onToast={showToast}
            />
          )}
          {effectiveSection === "audit" && (
            <AdminAuditSection refreshTick={refreshTick} />
          )}
          {effectiveSection === "system" && (
            <AdminSystemSection refreshTick={refreshTick} />
          )}
        </div>
      </div>
    </div>
  );
}
