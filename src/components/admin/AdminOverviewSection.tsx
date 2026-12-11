import React, { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  FileCheck2,
  FileText,
  HelpCircle,
  Users,
} from "lucide-react";
import { adminApi, type OverviewRange } from "../../lib/adminApi";
import {
  AdminErrorState,
  AdminKpiCard,
  AdminLoadingState,
  StatusBadge,
  formatViDateTime,
} from "./AdminShared";

export default function AdminOverviewSection({
  refreshTick,
}: {
  refreshTick: number;
}) {
  const [range, setRange] = useState<OverviewRange>("30d");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getOverview(range);
      setData(res);
    } catch (err: any) {
      setError(err.message || "Không thể tải tổng quan quản trị.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [range, refreshTick]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            Tổng quan vận hành StudyHub 2.0
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            Số liệu thống kê trực tiếp từ cơ sở dữ liệu và trạng thái sức khỏe các dịch vụ.
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-1">
          {(
            [
              { id: "7d", label: "7 ngày" },
              { id: "30d", label: "30 ngày" },
              { id: "all", label: "Toàn thời gian" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                range === opt.id
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F] dark:text-[#9BA59B]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState message={error} onRetry={load} />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <AdminKpiCard
              title="Tổng người dùng"
              value={data.kpis.totalUsers}
              subtext={`${data.kpis.studentsCount} học sinh · ${data.kpis.teachersCount} giáo viên · ${data.kpis.staffAdminsCount} quản trị`}
              icon={<Users className="w-4 h-4" />}
            />
            <AdminKpiCard
              title="Tài liệu học tập"
              value={data.kpis.documentsTotal}
              subtext={`${data.kpis.documentsPendingReview} chờ duyệt · ${data.kpis.documentsApproved} đã duyệt · ${data.kpis.documentsRevoked} thu hồi`}
              icon={<FileText className="w-4 h-4" />}
            />
            <AdminKpiCard
              title="Ngân hàng câu hỏi"
              value={data.kpis.questionsTotal}
              subtext={`${data.kpis.questionsPublished} đang phát hành · ${data.kpis.questionsDraft} nháp · ${data.kpis.assessmentsTotal} bài đánh giá`}
              icon={<HelpCircle className="w-4 h-4" />}
            />
            <AdminKpiCard
              title="Lượt tương tác AI"
              value={data.kpis.aiCallsCount}
              subtext={`${data.kpis.aiMessagesCount} hội thoại · ${data.kpis.aiPracticeCount} phiên luyện tập`}
              icon={<Bot className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* System Health Summary */}
            <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
              <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
                <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-[#087D60]" />
                  Trạng thái hạ tầng dịch vụ
                </span>
                <StatusBadge
                  status={data.systemHealth?.overallStatus || "UNKNOWN"}
                  label={data.systemHealth?.overallStatus || "UNKNOWN"}
                />
              </div>
              <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {(data.systemHealth?.services || []).map((svc: any) => (
                  <div key={svc.key} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                        {svc.name}
                      </p>
                      <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] truncate">
                        {svc.summary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {svc.latencyMs !== null && (
                        <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                          {svc.latencyMs}ms
                        </span>
                      )}
                      <StatusBadge status={svc.status} label={svc.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Audit Trail */}
            <div className="p-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
              <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
                <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-[#087D60]" />
                  Hoạt động quản trị gần đây
                </span>
                <span className="text-[11px] text-[#858579] tabular-nums">
                  {data.recentAuditLogs?.length || 0} bản ghi mới nhất
                </span>
              </div>
              {(!data.recentAuditLogs || data.recentAuditLogs.length === 0) ? (
                <p className="text-xs text-[#858579] py-6 text-center">
                  Chưa ghi nhận nhật ký hoạt động quản trị nào.
                </p>
              ) : (
                <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                  {data.recentAuditLogs.map((log: any) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                          {log.action} · <span className="text-[#858579]">{log.resource_type}</span>
                        </p>
                        <p className="text-[11px] text-[#858579] tabular-nums">
                          {log.actor_role} · {formatViDateTime(log.created_at)}
                        </p>
                      </div>
                      <StatusBadge status={log.result} label={log.result} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
