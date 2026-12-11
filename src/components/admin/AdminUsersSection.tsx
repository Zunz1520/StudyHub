import React, { useEffect, useState } from "react";
import { Search, Shield, UserCheck, UserCog } from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import type { UserRole } from "../../types/diagnosis";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  ConfirmActionModal,
  StatusBadge,
  formatViDateTime,
} from "./AdminShared";

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: "student", label: "Học sinh" },
  { value: "teacher", label: "Giáo viên" },
  { value: "reviewer", label: "Kiểm duyệt viên" },
  { value: "content_manager", label: "Quản lý học liệu" },
  { value: "admin", label: "Quản trị viên (Admin)" },
  { value: "super_admin", label: "Super Admin" },
];

export default function AdminUsersSection({
  currentUserId,
  currentUserRole,
  canAssignRoles,
  canUpdateUsers,
  refreshTick,
  onToast,
}: {
  currentUserId: string;
  currentUserRole: UserRole;
  canAssignRoles: boolean;
  canUpdateUsers: boolean;
  refreshTick: number;
  onToast: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [rbacMatrix, setRbacMatrix] = useState<any[]>([]);
  const [showMatrix, setShowMatrix] = useState(false);

  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    user: any;
    nextRole: UserRole;
  } | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    user: any;
    nextStatus: "active" | "suspended" | "locked";
  } | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        adminApi.listUsers({ search, role: roleFilter, status: statusFilter, page, pageSize: 15 }),
        canAssignRoles ? adminApi.getRolesMatrix().catch(() => null) : Promise.resolve(null),
      ]);
      setUsers(usersRes.users || []);
      setTotal(usersRes.total || 0);
      if (rolesRes?.roles) setRbacMatrix(rolesRes.roles);
    } catch (err: any) {
      setError(err.message || "Không thể tải danh sách người dùng.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [roleFilter, statusFilter, page, refreshTick]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    load();
  };

  const confirmRoleAssignment = async (reason: string) => {
    if (!pendingRoleChange) return;
    try {
      await adminApi.assignUserRole(
        pendingRoleChange.user.id,
        pendingRoleChange.nextRole,
        reason
      );
      onToast(
        `Đã cập nhật vai trò của ${pendingRoleChange.user.full_name || pendingRoleChange.user.email} thành ${pendingRoleChange.nextRole}.`
      );
      setPendingRoleChange(null);
      load();
    } catch (err: any) {
      onToast(err.message || "Không thể gán vai trò mới.");
      setPendingRoleChange(null);
    }
  };

  const confirmStatusUpdate = async (reason: string) => {
    if (!pendingStatusChange) return;
    try {
      await adminApi.updateUser(pendingStatusChange.user.id, {
        account_status: pendingStatusChange.nextStatus,
        status_reason: reason || null,
      });
      onToast(
        `Đã chuyển trạng thái tài khoản sang "${pendingStatusChange.nextStatus}".`
      );
      setPendingStatusChange(null);
      load();
    } catch (err: any) {
      onToast(err.message || "Không thể cập nhật trạng thái tài khoản.");
      setPendingStatusChange(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Quản lý Người dùng & Phân quyền RBAC
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            Quản lý trạng thái tài khoản và vai trò theo nguyên tắc tối thiểu đặc quyền (chống tự nâng quyền).
          </p>
        </div>
        {rbacMatrix.length > 0 && (
          <button
            type="button"
            onClick={() => setShowMatrix((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-1.5 cursor-pointer hover:bg-[#E4EEE9] dark:hover:bg-[#23382E]"
          >
            <Shield className="w-3.5 h-3.5 text-[#087D60]" />
            <span>{showMatrix ? "Ẩn ma trận quyền" : "Xem ma trận quyền RBAC"}</span>
          </button>
        )}
      </div>

      {showMatrix && rbacMatrix.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-x-auto">
          <p className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] mb-3">
            Ma trận phân quyền 6 cấp hệ thống StudyHub 2.0
          </p>
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]">
                <th className="py-2 pr-3 font-medium">Vai trò</th>
                <th className="py-2 px-2 font-medium">Người dùng / RBAC</th>
                <th className="py-2 px-2 font-medium">Chương trình</th>
                <th className="py-2 px-2 font-medium">Tài liệu</th>
                <th className="py-2 px-2 font-medium">Câu hỏi</th>
                <th className="py-2 px-2 font-medium">AI & Prompt</th>
                <th className="py-2 pl-2 font-medium">Audit & Hệ thống</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {rbacMatrix.map((row) => (
                <tr key={row.role}>
                  <td className="py-2 pr-3 font-semibold text-[#244B3B] dark:text-[#F1EFE6] whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-2 px-2 text-[#858579]">
                    {[...(row.permissions.users || []), ...(row.permissions.roles || [])].join(", ") || "—"}
                  </td>
                  <td className="py-2 px-2 text-[#858579]">
                    {(row.permissions.curriculum || []).join(", ") || "—"}
                  </td>
                  <td className="py-2 px-2 text-[#858579]">
                    {(row.permissions.documents || []).join(", ") || "—"}
                  </td>
                  <td className="py-2 px-2 text-[#858579]">
                    {(row.permissions.questions || []).join(", ") || "—"}
                  </td>
                  <td className="py-2 px-2 text-[#858579]">
                    {(row.permissions.ai || []).join(", ") || "—"}
                  </td>
                  <td className="py-2 pl-2 text-[#858579]">
                    {[...(row.permissions.audit || []), ...(row.permissions.system || [])].join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoặc email..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60]"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
        >
          <option value="all">Tất cả vai trò</option>
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
        >
          <option value="all">Mọi trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="suspended">Tạm đình chỉ</option>
          <option value="locked">Đã khóa</option>
          <option value="pending">Chờ duyệt</option>
        </select>
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer"
        >
          Tìm kiếm
        </button>
      </form>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : users.length === 0 ? (
        <AdminEmptyState
          title="Không tìm thấy người dùng phù hợp"
          description="Thử thay đổi bộ lọc vai trò, trạng thái hoặc từ khóa tìm kiếm."
        />
      ) : (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                  <th className="py-2.5 px-4 font-medium">Người dùng</th>
                  <th className="py-2.5 px-3 font-medium">Vai trò</th>
                  <th className="py-2.5 px-3 font-medium">Trạng thái</th>
                  <th className="py-2.5 px-3 font-medium">Tiến độ</th>
                  <th className="py-2.5 px-3 font-medium">Cập nhật</th>
                  <th className="py-2.5 px-4 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const targetIsSuperAdmin = u.role === "super_admin";
                  const disableRoleEdit =
                    !canAssignRoles ||
                    isSelf ||
                    (targetIsSuperAdmin && currentUserRole !== "super_admin");
                  const disableStatusEdit =
                    !canUpdateUsers ||
                    isSelf ||
                    (targetIsSuperAdmin && currentUserRole !== "super_admin");

                  return (
                    <tr key={u.id} className="hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                          {u.full_name} {isSelf && <span className="text-[10px] text-[#087D60]">(Bạn)</span>}
                        </p>
                        <p className="text-[11px] text-[#858579]">{u.email || u.id}</p>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          disabled={disableRoleEdit}
                          value={u.role === "content_reviewer" ? "reviewer" : u.role}
                          onChange={(e) =>
                            setPendingRoleChange({
                              user: u,
                              nextRole: e.target.value as UserRole,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] disabled:opacity-55"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              disabled={
                                opt.value === "super_admin" && currentUserRole !== "super_admin"
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge status={u.account_status} label={u.account_status} />
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-[#858579]">
                        Cấp {u.level} · {u.xp} XP
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[11px] text-[#858579]">
                        {formatViDateTime(u.updated_at || u.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const detail = await adminApi.getUserDetail(u.id);
                              setSelectedUser(detail);
                            } catch (err: any) {
                              onToast(err.message);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-medium hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] cursor-pointer"
                        >
                          Chi tiết
                        </button>
                        {!disableStatusEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingStatusChange({
                                user: u,
                                nextStatus: u.account_status === "active" ? "suspended" : "active",
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                              u.account_status === "active"
                                ? "bg-[#F9E8E6] text-[#9E382E] hover:opacity-90"
                                : "bg-[#E4EEE9] text-[#244B3B] hover:opacity-90"
                            }`}
                          >
                            {u.account_status === "active" ? "Đình chỉ" : "Kích hoạt"}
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
            <span>Tổng {total} người dùng</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <span>Trang {page}</span>
              <button
                type="button"
                disabled={page * 15 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Detail Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/65">
          <div className="w-full max-w-lg rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
              <div className="flex items-center gap-2">
                <UserCog className="w-4 h-4 text-[#087D60]" />
                <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Hồ sơ người dùng
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-xs text-[#858579] hover:text-[#30342F] cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-[#858579]">Họ tên</p>
                <p className="font-semibold">{selectedUser.user?.full_name || "—"}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#858579]">Email</p>
                <p className="font-medium break-all">{selectedUser.user?.email || "—"}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#858579]">Vai trò</p>
                <p className="font-semibold">{selectedUser.user?.role}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#858579]">Lượt làm bài đánh giá</p>
                <p className="font-mono tabular-nums">
                  {selectedUser.stats?.assessmentAttemptsCount ?? 0} lượt
                </p>
              </div>
              {selectedUser.learningProfile && (
                <>
                  <div>
                    <p className="text-[11px] text-[#858579]">Cấp học / Khối lớp</p>
                    <p>
                      {selectedUser.learningProfile.education_level} · Lớp{" "}
                      {selectedUser.learningProfile.current_grade}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#858579]">Môn học quan tâm</p>
                    <p>{(selectedUser.learningProfile.selected_subjects || []).join(", ") || "—"}</p>
                  </div>
                </>
              )}
            </div>
            {selectedUser.user?.status_reason && (
              <div className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] text-xs">
                <span className="text-[#858579]">Ghi chú trạng thái: </span>
                <span>{selectedUser.user.status_reason}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingRoleChange)}
        title="Xác nhận thay đổi vai trò"
        message={
          pendingRoleChange
            ? `Bạn sắp đổi vai trò của "${pendingRoleChange.user.full_name || pendingRoleChange.user.email}" từ "${pendingRoleChange.user.role}" sang "${pendingRoleChange.nextRole}". Hành động này sẽ được ghi nhận vào Audit Log.`
            : ""
        }
        confirmLabel="Cấp vai trò"
        requireReason
        onCancel={() => setPendingRoleChange(null)}
        onConfirm={confirmRoleAssignment}
      />

      <ConfirmActionModal
        open={Boolean(pendingStatusChange)}
        title="Xác nhận thay đổi trạng thái tài khoản"
        message={
          pendingStatusChange
            ? `Thay đổi trạng thái tài khoản "${pendingStatusChange.user.full_name || pendingStatusChange.user.email}" sang "${pendingStatusChange.nextStatus}"?`
            : ""
        }
        confirmLabel={
          pendingStatusChange?.nextStatus === "active" ? "Kích hoạt lại" : "Đình chỉ tài khoản"
        }
        tone={pendingStatusChange?.nextStatus === "active" ? "primary" : "danger"}
        requireReason
        onCancel={() => setPendingStatusChange(null)}
        onConfirm={confirmStatusUpdate}
      />
    </div>
  );
}
