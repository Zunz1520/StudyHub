import React, { useEffect, useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";
import { adminApi } from "../../lib/adminApi";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  StatusBadge,
  formatViDateTime,
} from "./AdminShared";

export function AdminAuditSection({ refreshTick }: { refreshTick: number }) {
  const [actionFilter, setActionFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [resultFilter, setResultFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listAuditLogs({
        action: actionFilter,
        resourceType: resourceFilter,
        result: resultFilter,
        page,
        pageSize: 25,
      });
      setLogs(res.logs || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      setError(err.message || "Không thể tải nhật ký kiểm toán.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [resourceFilter, resultFilter, page, refreshTick]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
          Nhật ký Kiểm toán (Audit Log — Append-Only)
        </h2>
        <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
          Mọi thao tác quản trị, phân quyền, duyệt tài liệu và cấu hình AI được ghi nhận bất biến và tự động che thông tin nhạy cảm.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          load();
        }}
        className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]"
      >
        <input
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Lọc theo hành động (VD: role.assign, document.revoke)..."
          className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
        />
        <select
          value={resourceFilter}
          onChange={(e) => {
            setResourceFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
        >
          <option value="all">Mọi tài nguyên</option>
          <option value="user">Người dùng</option>
          <option value="user_role">Vai trò RBAC</option>
          <option value="curriculum">Chương trình</option>
          <option value="knowledge_node">Cây tri thức</option>
          <option value="document">Tài liệu</option>
          <option value="question">Câu hỏi</option>
          <option value="ai_prompt_version">AI Prompt</option>
          <option value="ai_system_settings">Cấu hình AI</option>
        </select>
        <select
          value={resultFilter}
          onChange={(e) => {
            setResultFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
        >
          <option value="all">Mọi kết quả</option>
          <option value="success">Thành công</option>
          <option value="denied">Bị từ chối</option>
          <option value="failure">Thất bại</option>
        </select>
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-xl bg-[#087D60] text-white text-xs font-medium cursor-pointer"
        >
          Lọc Log
        </button>
      </form>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : logs.length === 0 ? (
        <AdminEmptyState
          title="Chưa có bản ghi kiểm toán nào"
          description="Khi quản trị viên thực hiện các thao tác thay đổi hệ thống, nhật ký sẽ hiển thị tại đây."
        />
      ) : (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#141A16]/60 text-[11px] text-[#858579]">
                  <th className="py-2.5 px-4 font-medium">Thời gian</th>
                  <th className="py-2.5 px-3 font-medium">Tác nhân</th>
                  <th className="py-2.5 px-3 font-medium">Hành động</th>
                  <th className="py-2.5 px-3 font-medium">Tài nguyên</th>
                  <th className="py-2.5 px-3 font-medium">Kết quả</th>
                  <th className="py-2.5 px-4 font-medium">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F5F3E8]/40">
                    <td className="py-2.5 px-4 tabular-nums text-[11px] text-[#858579] whitespace-nowrap">
                      {formatViDateTime(log.created_at)}
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <p className="font-medium">{log.actor?.full_name || log.actor_role}</p>
                      <p className="text-[#858579]">{log.actor_role}</p>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      {log.resource_type}
                      {log.resource_id ? ` · ${String(log.resource_id).slice(0, 8)}…` : ""}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={log.result} label={log.result} />
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[10px] text-[#858579] max-w-xs truncate">
                      {JSON.stringify(log.metadata || {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-[#E7E5DB] flex items-center justify-between text-[11px] text-[#858579] tabular-nums">
            <span>Tổng {total} sự kiện</span>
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
                disabled={page * 25 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded-lg border border-[#E7E5DB] disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSystemSection({ refreshTick }: { refreshTick: number }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSystemHealth();
      setData(res);
    } catch (err: any) {
      setError(err.message || "Không thể kiểm tra sức khỏe hệ thống.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
          Giám sát Sức khỏe Hệ thống & Kiến trúc Module
        </h2>
        <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
          Kiểm tra trạng thái thực tế của API, PostgreSQL, Storage, Gemini, Embedding và Hybrid RAG.
        </p>
      </div>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {(data.health?.services || []).map((svc: any) => (
              <div
                key={svc.key}
                className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-[#087D60]" />
                    {svc.name}
                  </span>
                  <StatusBadge status={svc.status} label={svc.status} />
                </div>
                <p className="text-xs text-[#858579] dark:text-[#9BA59B]">{svc.summary}</p>
                <div className="text-[10px] font-mono tabular-nums text-[#858579] flex justify-between pt-1">
                  <span>{svc.latencyMs !== null ? `Độ trễ: ${svc.latencyMs}ms` : "Kiểm tra cấu hình"}</span>
                  <span>{formatViDateTime(svc.checkedAt)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#087D60]" />
                Danh mục các phân hệ StudyHub 2.0
              </span>
              <span className="text-[11px] text-[#858579] tabular-nums">
                {data.architecture?.implementedCount}/{data.architecture?.totalModules} phân hệ hoạt động
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {(data.architecture?.modules || []).map((m: any) => (
                <div
                  key={m.moduleName}
                  className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{m.moduleName}</span>
                    <StatusBadge status={m.status === "implemented" ? "healthy" : "degraded"} label={m.status} />
                  </div>
                  <p className="text-[11px] text-[#858579]">{m.description}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
