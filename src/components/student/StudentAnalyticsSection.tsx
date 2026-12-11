import React from "react";
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  ClipboardCheck,
  Clock,
  Flame,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { AnalyticsOverviewPayload } from "../../types/student";

interface StudentAnalyticsSectionProps {
  analytics: AnalyticsOverviewPayload | null;
  isLoading: boolean;
  error: string | null;
  range: "7d" | "30d" | "90d";
  subjectFilter: string;
  onRangeChange: (nextRange: "7d" | "30d" | "90d") => void;
  onSubjectFilterChange: (nextSubject: string) => void;
  onRetry: () => void;
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-[#EAE7DA] dark:bg-[#19221C]",
  1: "bg-[#C2E3D8] dark:bg-[#1E4738]",
  2: "bg-[#7EC6AF] dark:bg-[#1B6A50]",
  3: "bg-[#2C9F7D] dark:bg-[#158A68]",
  4: "bg-[#087D60] dark:bg-[#1BB98C]",
};

export default function StudentAnalyticsSection({
  analytics,
  isLoading,
  error,
  range,
  subjectFilter,
  onRangeChange,
  onSubjectFilterChange,
  onRetry,
}: StudentAnalyticsSectionProps) {
  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-14 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
          <div className="h-72 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-6 space-y-3">
        <p className="text-sm font-semibold text-[#9E382E]">
          Không thể tải dữ liệu Phân tích học tập
        </p>
        <p className="text-xs text-[#6B3A35]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-[#9E382E] text-white text-xs font-medium cursor-pointer"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  if (!analytics) return null;

  const { studyTime, assessments, activity } = analytics;
  const maxDailyMinutes = Math.max(
    1,
    ...studyTime.dailySeries.map((point) => point.minutes)
  );

  // Organize 84 heatmap days into 12 columns of 7 days
  const heatmapWeeks: Array<typeof activity.heatmap> = [];
  for (let i = 0; i < activity.heatmap.length; i += 7) {
    heatmapWeeks.push(activity.heatmap.slice(i, i + 7));
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            Phân tích tiến độ & Thói quen học tập
          </h2>
          <p className="text-xs text-[#858579]">
            Chỉ thống kê các phiên học đã hoàn thành hợp lệ và bài đánh giá đã chấm điểm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={subjectFilter}
            onChange={(e) => onSubjectFilterChange(e.target.value)}
            aria-label="Lọc phân tích theo môn học"
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          >
            <option value="all">Tất cả môn học</option>
            <option value="Toán học">Toán học</option>
            <option value="Vật lý">Vật lý</option>
            <option value="Hóa học">Hóa học</option>
            <option value="Sinh học">Sinh học</option>
            <option value="Tin học">Tin học</option>
            <option value="Tiếng Anh">Tiếng Anh</option>
          </select>

          <div className="inline-flex rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] p-0.5">
            {(["7d", "30d", "90d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRangeChange(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  range === r
                    ? "bg-[#087D60] text-white"
                    : "text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
                }`}
              >
                {r === "7d" ? "7 ngày" : r === "30d" ? "30 ngày" : "90 ngày"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#858579]">
            <span>Thời gian học hợp lệ</span>
            <Clock className="w-4 h-4 text-[#087D60]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {studyTime.hasData ? `${studyTime.totalHours} giờ` : "0 giờ"}
          </p>
          <p className="text-xs text-[#858579] font-mono tabular-nums">
            {studyTime.validSessionsCount > 0
              ? `${studyTime.totalMinutes} phút · TB ${studyTime.averageSessionMinutes ?? 0} phút/phiên`
              : "Chưa có phiên học hoàn thành"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#858579]">
            <span>Điểm đánh giá trung bình</span>
            <ClipboardCheck className="w-4 h-4 text-[#087D60]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {assessments.averageScorePercent !== null
              ? `${assessments.averageScorePercent}%`
              : "Chưa có dữ liệu"}
          </p>
          <p className="text-xs text-[#858579]">
            {assessments.completedCount > 0
              ? `Trên ${assessments.completedCount} bài đánh giá đã nộp`
              : "Chưa có bài đánh giá nào được chấm"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#858579]">
            <span>Chuỗi ngày học liên tiếp</span>
            <Flame className="w-4 h-4 text-[#B47D27]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {activity.currentStreakDays} ngày
          </p>
          <p className="text-xs text-[#858579] font-mono tabular-nums">
            Kỷ lục: {activity.longestStreakDays} ngày · {activity.activeDaysCount} ngày hoạt động
          </p>
        </div>

        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#858579]">
            <span>Luyện tập AI đã làm</span>
            <Activity className="w-4 h-4 text-[#087D60]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {activity.practiceQuestionsCount} câu
          </p>
          <p className="text-xs text-[#858579] font-mono tabular-nums">
            {activity.practiceQuestionsCount > 0
              ? `Đúng ${activity.practiceCorrectCount}/${activity.practiceQuestionsCount} câu`
              : "Chưa ghi nhận lượt luyện tập nào"}
          </p>
        </div>
      </div>

      {/* Study Time Charts + Period Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <div>
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#087D60]" />
                <span>Thời gian học theo ngày</span>
              </h3>
              <p className="text-xs text-[#858579]">
                Không tính thời gian mở trang thụ động; chỉ tính phiên hoàn thành thực tế.
              </p>
            </div>

            {studyTime.periodComparison.hasComparisonData && (
              <div className="text-xs font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
                7 ngày qua:{" "}
                <strong className="text-[#087D60]">
                  {studyTime.periodComparison.current7dMinutes} phút
                </strong>{" "}
                {studyTime.periodComparison.deltaPercent !== null ? (
                  <span
                    className={
                      studyTime.periodComparison.deltaMinutes >= 0
                        ? "text-[#087D60]"
                        : "text-[#9E382E]"
                    }
                  >
                    ({studyTime.periodComparison.deltaMinutes >= 0 ? "+" : ""}
                    {studyTime.periodComparison.deltaPercent}% so với tuần trước)
                  </span>
                ) : (
                  <span className="text-[#858579]">(chưa có dữ liệu tuần trước)</span>
                )}
              </div>
            )}
          </div>

          {!studyTime.hasData ? (
            <div className="py-12 text-center space-y-2">
              <Clock className="w-7 h-7 text-[#858579] mx-auto" />
              <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Chưa có dữ liệu thời gian học
              </p>
              <p className="text-xs text-[#858579] max-w-md mx-auto">
                Hãy hoàn thành phiên Pomodoro hoặc ghi nhận một phiên tự học tại trang Tổng quan để xem biểu đồ phân bố theo ngày.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-44 flex items-end gap-1 pt-4">
                {studyTime.dailySeries.slice(-21).map((day) => {
                  const pct = Math.max(
                    day.minutes > 0 ? 8 : 2,
                    Math.round((day.minutes / maxDailyMinutes) * 100)
                  );
                  return (
                    <div
                      key={day.date}
                      className="flex-1 flex flex-col items-center gap-1.5 group min-w-0"
                      title={`${day.label}: ${day.minutes} phút (${day.sessionsCount} phiên)`}
                    >
                      <div className="w-full h-36 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            day.minutes > 0
                              ? "bg-[#087D60] group-hover:bg-[#244B3B]"
                              : "bg-[#EAE7DA] dark:bg-[#19221C]"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-[#858579] truncate w-full text-center">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {studyTime.bySubject.length > 0 && (
                <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
                  <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                    Phân bổ theo môn học
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {studyTime.bySubject.map((subj) => (
                      <div key={subj.subject} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#30342F] dark:text-[#F1EFE6]">
                            {subj.subject}
                          </span>
                          <span className="font-mono tabular-nums text-[#858579]">
                            {subj.minutes} phút ({subj.sharePercent}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden">
                          <div
                            className="h-full bg-[#087D60] rounded-full"
                            style={{ width: `${subj.sharePercent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Consistency Calendar Heatmap (12 Weeks) */}
        <section className="lg:col-span-4 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#087D60]" />
              <span>Nhịp độ chuyên cần (12 tuần)</span>
            </h3>
            <p className="text-xs text-[#858579] mt-0.5">
              Dựa trên sự kiện học tập thực tế đã chống trùng lặp.
            </p>
          </div>

          <div className="flex items-center justify-between gap-1 overflow-x-auto py-1">
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((cell) => (
                  <div
                    key={cell.date}
                    title={`${cell.date}: ${cell.studyMinutes} phút · ${cell.eventsCount} hoạt động`}
                    className={`w-3.5 h-3.5 rounded-[3px] ${HEATMAP_COLORS[cell.intensity]}`}
                  />
                ))}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#858579] pt-1">
            <span>Ít hơn</span>
            <div className="flex items-center gap-1">
              {([0, 1, 2, 3, 4] as const).map((level) => (
                <span
                  key={level}
                  className={`w-3 h-3 rounded-[3px] ${HEATMAP_COLORS[level]}`}
                />
              ))}
            </div>
            <span>Nhiều hơn</span>
          </div>

          <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="block text-[11px] text-[#858579]">Tần suất TB/tuần</span>
              <span className="font-mono tabular-nums font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                {activity.weeklyAverageSessions !== null
                  ? `${activity.weeklyAverageSessions} phiên`
                  : "Chưa có dữ liệu"}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#858579]">Bài học hoàn thành</span>
              <span className="font-mono tabular-nums font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                {activity.completedLessonsCount} bài
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Assessment Analytics & Topic Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <div>
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Lịch sử & Xu hướng điểm đánh giá
              </h3>
              <p className="text-xs text-[#858579]">
                Tổng hợp từ các bài kiểm tra đầu vào và chẩn đoán đã nộp.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium">
              {assessments.trendDirection === "improving" ? (
                <>
                  <TrendingUp className="w-4 h-4 text-[#087D60]" />
                  <span className="text-[#087D60]">
                    Tiến bộ ({assessments.trendDeltaPercent !== null ? `+${assessments.trendDeltaPercent}%` : ""})
                  </span>
                </>
              ) : assessments.trendDirection === "declining" ? (
                <>
                  <TrendingDown className="w-4 h-4 text-[#9E382E]" />
                  <span className="text-[#9E382E]">
                    Giảm ({assessments.trendDeltaPercent}%)
                  </span>
                </>
              ) : assessments.trendDirection === "stable" ? (
                <span className="text-[#244B3B] dark:text-[#BCE2D1]">Ổn định</span>
              ) : (
                <span className="text-[#858579]">Chưa đủ dữ liệu xu hướng</span>
              )}
            </div>
          </div>

          {assessments.history.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Award className="w-7 h-7 text-[#858579] mx-auto" />
              <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Chưa có lịch sử làm bài đánh giá
              </p>
              <p className="text-xs text-[#858579]">
                Hoàn thành ít nhất 2 bài đánh giá để hệ thống phân tích xu hướng tiến bộ.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]">
                    <th className="py-2 pr-3 font-medium">Bài đánh giá</th>
                    <th className="py-2 px-3 font-medium">Môn</th>
                    <th className="py-2 px-3 font-medium text-right">Điểm</th>
                    <th className="py-2 pl-3 font-medium text-right">Ngày nộp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                  {assessments.history.map((item) => (
                    <tr key={item.attemptId}>
                      <td className="py-2.5 pr-3 font-medium text-[#30342F] dark:text-[#F1EFE6]">
                        {item.title}
                      </td>
                      <td className="py-2.5 px-3 text-[#858579]">{item.subject}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#087D60]">
                        {item.score !== null && item.maxScore !== null
                          ? `${item.score}/${item.maxScore} (${item.scorePercent ?? 0}%)`
                          : "—"}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#858579]">
                        {new Date(item.submittedAt).toLocaleDateString("vi-VN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Năng lực theo chủ đề đã kiểm tra
            </h3>
            <p className="text-xs text-[#858579]">
              Dữ liệu đọc trực tiếp từ bảng knowledge_mastery (Sprint 4).
            </p>
          </div>

          {assessments.byTopic.length === 0 ? (
            <p className="text-xs text-[#858579] py-8 text-center">
              Chưa có chủ đề nào được đánh giá mức độ làm chủ.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {assessments.byTopic.slice(0, 8).map((t) => (
                <li key={t.knowledgeNodeId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] text-[#858579] mr-1.5">
                      {t.code}
                    </span>
                    <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                      {t.title}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-[#087D60] shrink-0">
                    {t.masteryScore}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
