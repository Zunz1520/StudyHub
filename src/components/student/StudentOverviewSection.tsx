import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  Play,
  Square,
  CheckSquare,
  Target,
  TrendingUp,
  Layers,
} from "lucide-react";
import type { Profile } from "../../lib/supabase";
import type {
  DailyGoalStatus,
  StudentDashboardOverviewPayload,
} from "../../types/student";
import type { StudentDashboardSubTab } from "./StudentDashboardShell";

interface StudentOverviewSectionProps {
  profile: Profile | null;
  overview: StudentDashboardOverviewPayload | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateSubTab: (subTab: StudentDashboardSubTab) => void;
  onNavigateAppTab: (
    tab:
      | "learning"
      | "pomodoro"
      | "diagnosis"
      | "whiteboard"
      | "ai-assistant"
      | "study-room"
      | "todo"
      | "calendar",
    diagnosisView?: "overview" | "tree"
  ) => void;
  onOpenLesson?: (lessonOrNodeId: string) => void;
  onToggleGoalStatus: (goalId: string, nextStatus: DailyGoalStatus) => Promise<void>;
  onRecordQuickSession: (minutes: number, notes: string) => Promise<void>;
}

export default function StudentOverviewSection({
  profile,
  overview,
  isLoading,
  error,
  onRetry,
  onNavigateSubTab,
  onNavigateAppTab,
  onOpenLesson,
  onToggleGoalStatus,
  onRecordQuickSession,
}: StudentOverviewSectionProps) {
  const [sessionMinutes, setSessionMinutes] = useState<number>(25);
  const [sessionNotes, setSessionNotes] = useState<string>("");
  const [recordingSession, setRecordingSession] = useState<boolean>(false);

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-44 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] dark:bg-[#2F1D1B] dark:border-[#5D332E] p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#9E382E] dark:text-[#F2A69F]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Không thể tải tổng quan bảng điều khiển</span>
        </div>
        <p className="text-xs text-[#6B3A35] dark:text-[#E5B8B2]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-[#9E382E] hover:bg-[#822c24] text-white text-xs font-medium cursor-pointer"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  if (!overview) {
    return null;
  }

  const handleLogSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recordingSession) return;
    setRecordingSession(true);
    try {
      await onRecordQuickSession(
        sessionMinutes,
        sessionNotes.trim() || `Phiên tự học ${overview.activeCurriculum?.subject ?? "Vật lý"}`
      );
      setSessionNotes("");
    } finally {
      setRecordingSession(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Welcome Hero & Today Goal Summary */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 shadow-[0_1px_2px_rgba(36,75,59,0.04)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 overflow-hidden flex items-center justify-center text-base font-semibold text-[#244B3B] dark:text-[#D5EBE1] shrink-0">
                {overview.profile.avatarUrl || profile?.avatar_url ? (
                  <img
                    src={overview.profile.avatarUrl || profile?.avatar_url || ""}
                    alt={overview.profile.fullName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span>{overview.profile.fullName.charAt(0).toUpperCase()}</span>
                )}
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#087D60] dark:text-[#55C7A6] uppercase tracking-[0.12em]">
                  {overview.greeting.todayLabelVi}
                  {overview.profile.grade ? ` · Lớp ${overview.profile.grade}` : ""}
                  {overview.activeCurriculum ? ` · ${overview.activeCurriculum.subject}` : ""}
                </p>
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tracking-tight truncate">
                  {overview.greeting.message}
                </h2>
              </div>
            </div>

            <p className="text-sm text-[#858579] dark:text-[#9BA59B] leading-relaxed max-w-2xl">
              {overview.activeCurriculum
                ? `Chương trình đang theo học: ${overview.activeCurriculum.title} (${overview.activeCurriculum.textbookSeries}). Tất cả số liệu bên dưới được tổng hợp trực tiếp từ phiên học và bài đánh giá thực tế.`
                : "Hãy chọn môn học và hoàn thành một phiên học hoặc bài đánh giá đầu vào để kích hoạt hồ sơ phân tích."}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigateAppTab("learning")}
                className="px-4 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4" />
                <span>Khám phá Môn học</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateSubTab("learning-path")}
                className="px-4 py-2.5 rounded-xl bg-[#E4EEE9] hover:bg-[#d5e6dd] dark:bg-[#23382E] dark:hover:bg-[#2d473b] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-4 h-4" />
                <span>Xem lộ trình học tập</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateAppTab("diagnosis", "overview")}
                className="px-4 py-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#EAE7DA] dark:hover:bg-[#1C241E] text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Target className="w-4 h-4 text-[#087D60]" />
                <span>Chẩn đoán kiến thức</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateAppTab("pomodoro")}
                className="px-4 py-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#EAE7DA] dark:hover:bg-[#1C241E] text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-4 h-4 text-[#087D60]" />
                <span>Mở Pomodoro</span>
              </button>
            </div>
          </div>

          {/* Right Panel: Today's Goal Snapshot + Log Valid Study Session */}
          <div className="lg:col-span-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Mục tiêu hôm nay
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6]">
                {overview.todayGoalSummary.completedCount}/{overview.todayGoalSummary.totalCount} xong
              </span>
            </div>

            {overview.todayGoalSummary.totalCount === 0 ? (
              <p className="text-xs text-[#858579] leading-relaxed">
                Chưa có mục tiêu nào cho ngày hôm nay. Bạn có thể đặt mục tiêu thời lượng hoặc bài tập ở mục Mục tiêu ngày.
              </p>
            ) : (
              <div className="space-y-1.5">
                <div className="w-full h-2 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden">
                  <div
                    className="h-full bg-[#087D60] dark:bg-[#17A17D] rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (overview.todayGoalSummary.completedCount /
                          Math.max(1, overview.todayGoalSummary.totalCount)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] font-mono tabular-nums text-[#858579]">
                  {overview.todayGoalSummary.completedMinutes} / {overview.todayGoalSummary.totalTargetMinutes} phút mục tiêu
                </p>
              </div>
            )}

            <form
              onSubmit={handleLogSession}
              className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5"
            >
              <label className="block text-[11px] font-medium text-[#858579]">
                Ghi nhận nhanh phiên tự học hợp lệ
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={sessionMinutes}
                  onChange={(e) => setSessionMinutes(Number(e.target.value))}
                  aria-label="Thời lượng phiên tự học"
                  className="px-2.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
                >
                  <option value={15}>15 phút</option>
                  <option value={25}>25 phút</option>
                  <option value={45}>45 phút</option>
                  <option value={60}>60 phút</option>
                </select>
                <input
                  type="text"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="Nội dung đã học..."
                  maxLength={140}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60]"
                />
              </div>
              <button
                type="submit"
                disabled={recordingSession}
                className="w-full py-2 px-3 rounded-xl bg-[#244B3B] hover:bg-[#087D60] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {recordingSession ? "Đang lưu phiên học..." : "Lưu phiên tự học"}
                </span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* 2. Learning Overview KPIs (Strictly real database counts, never invented) */}
      <section aria-label="Tổng quan số liệu học tập thực tế">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Tổng thời gian học</span>
              <Clock className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {overview.overview.completedSessionsCount > 0
                ? `${overview.overview.totalStudyHours} giờ`
                : "0 giờ"}
            </p>
            <p className="text-xs text-[#858579] font-mono tabular-nums">
              {overview.overview.completedSessionsCount > 0
                ? `${overview.overview.completedSessionsCount} phiên · ${overview.overview.totalStudyMinutes} phút`
                : "Chưa có phiên học hoàn thành"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Bài đánh giá đã hoàn thành</span>
              <ClipboardCheck className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {overview.overview.completedAssessmentsCount}
            </p>
            <p className="text-xs text-[#858579]">
              {overview.overview.completedAssessmentsCount > 0
                ? "Đã nộp và chấm điểm thực tế"
                : "Chưa làm bài đánh giá nào"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Chủ đề đã tiếp cận</span>
              <Layers className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {overview.overview.studiedTopicsCount}
            </p>
            <p className="text-xs text-[#858579] tabular-nums">
              {overview.overview.assessedTopicsCount > 0
                ? `${overview.overview.assessedTopicsCount} chủ đề có điểm làm chủ`
                : "Chưa có chủ đề được ghi nhận"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Mức làm chủ trung bình</span>
              <TrendingUp className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {overview.overview.overallProgressPercent !== null
                ? `${overview.overview.overallProgressPercent}%`
                : "Chưa đánh giá"}
            </p>
            <p className="text-xs text-[#858579]">
              {overview.overview.overallProgressPercent !== null
                ? "Tổng hợp từ kết quả Chẩn đoán"
                : "Cần làm bài đánh giá để đo lường"}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Continue Learning + Weakness Alert + Today's Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Continue Learning & Weakness Alerts (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Continue Learning */}
          <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#087D60]" />
                <span>Tiếp tục học tập</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateAppTab("learning")}
                className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Mở kho Bài học</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {overview.continueLearning.length === 0 ? (
              <div className="py-5 text-center space-y-2.5">
                <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có bài học nào đang học dở.
                </p>
                <p className="text-xs text-[#858579] max-w-md mx-auto leading-relaxed">
                  Mở một môn học trong phần Bài học để bắt đầu học và tự động lưu tiến độ quay lại.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateAppTab("learning")}
                  className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Chọn môn học ngay</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {overview.continueLearning.map((item) => {
                  const targetLessonId = item.lessonId ?? item.knowledgeNodeId;
                  return (
                    <div
                      key={item.knowledgeNodeId}
                      className="p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#858579]">
                          {item.code && <span className="font-mono text-[#087D60]">{item.code}</span>}
                          {item.code && <span aria-hidden="true">·</span>}
                          <span>
                            {item.subject}
                            {item.grade ? ` Lớp ${item.grade}` : ""}
                          </span>
                          {item.chapterTitle && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[180px]">{item.chapterTitle}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {item.progressPercent}% · {item.totalStudyMinutes} phút
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
                          {item.title}
                        </p>
                        <div className="w-full h-1.5 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden">
                          <div
                            className="h-full bg-[#087D60] rounded-full"
                            style={{ width: `${Math.min(100, Math.max(0, item.progressPercent))}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenLesson) {
                            onOpenLesson(targetLessonId);
                          } else {
                            onNavigateAppTab("learning");
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        Học tiếp
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active Subjects Progress Grid */}
            {Array.isArray(overview.activeSubjects) && overview.activeSubjects.length > 0 && (
              <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                  Tiến độ theo môn học
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {overview.activeSubjects.slice(0, 4).map((sub) => (
                    <div
                      key={sub.curriculumId}
                      className="p-3 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                          {sub.subject} Lớp {sub.grade}
                        </span>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6]">
                          {sub.progressPercent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden">
                        <div
                          className="h-full bg-[#087D60] rounded-full"
                          style={{ width: `${sub.progressPercent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#858579]">
                        <span className="font-mono tabular-nums">
                          {sub.completedLessonsCount}/{sub.totalLessons} bài xong
                        </span>
                        {sub.nextLesson && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLesson
                                ? onOpenLesson(
                                    sub.nextLesson!.lessonId ?? sub.nextLesson!.knowledgeNodeId
                                  )
                                : onNavigateAppTab("learning")
                            }
                            className="text-[#087D60] dark:text-[#55C7A6] hover:underline font-medium truncate max-w-[140px] cursor-pointer"
                          >
                            Mở bài tiếp
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Weakness Alert (Strictly from Sprint 4 Diagnosis) */}
          <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B47D27]" />
                <span>Cảnh báo lỗ hổng kiến thức</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateAppTab("diagnosis", "overview")}
                className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Đi tới Chẩn đoán</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {!overview.weaknessAlerts.hasAssessmentData ? (
              <div className="p-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] space-y-2">
                <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có dữ liệu chẩn đoán
                </p>
                <p className="text-xs text-[#858579] leading-relaxed">
                  {overview.weaknessAlerts.message}
                </p>
              </div>
            ) : overview.weaknessAlerts.weakTopics.length === 0 ? (
              <div className="p-4 rounded-xl border border-[#087D60]/25 bg-[#E4EEE9]/60 dark:bg-[#23382E] flex items-center gap-2.5 text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
                <span>{overview.weaknessAlerts.message}</span>
              </div>
            ) : (
              <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {overview.weaknessAlerts.weakTopics.map((topic) => (
                  <li key={topic.knowledgeNodeId} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] text-[#858579] mr-2">
                          {topic.code}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                          {topic.title}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#9E382E] dark:text-[#F2A69F] shrink-0">
                        {topic.masteryScore}%
                      </span>
                    </div>
                    <p className="text-xs text-[#858579]">{topic.recommendation}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Today's Learning Tasks & Recent Events (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Nhiệm vụ học tập hôm nay
              </h3>
              <button
                type="button"
                onClick={() => onNavigateSubTab("goals")}
                className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Quản lý mục tiêu</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {overview.todayTasks.length === 0 ? (
              <div className="py-6 text-center space-y-2.5">
                <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có mục tiêu học tập nào cho hôm nay.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateSubTab("goals")}
                  className="px-3.5 py-2 rounded-xl bg-[#E4EEE9] hover:bg-[#d5e6dd] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-medium cursor-pointer"
                >
                  Tạo mục tiêu hôm nay
                </button>
              </div>
            ) : (
              <ul className="space-y-2">
                {overview.todayTasks.map((goal) => {
                  const isDone = goal.status === "COMPLETED";
                  return (
                    <li
                      key={goal.id}
                      className="p-3 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onToggleGoalStatus(goal.id, isDone ? "PENDING" : "COMPLETED")
                        }
                        className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        {isDone ? (
                          <CheckSquare className="w-4 h-4 text-[#087D60] mt-0.5 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-[#858579] mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <span
                            className={`block text-xs font-medium truncate ${
                              isDone
                                ? "line-through text-[#858579]"
                                : "text-[#30342F] dark:text-[#F1EFE6]"
                            }`}
                          >
                            {goal.title}
                          </span>
                          <span className="block text-[11px] text-[#858579] font-mono tabular-nums">
                            {goal.subject} · {goal.targetMinutes} phút
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Hoạt động đã xác thực gần đây
              </h3>
              <button
                type="button"
                onClick={() => onNavigateSubTab("analytics")}
                className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
              >
                Phân tích
              </button>
            </div>

            {overview.recentActivity.length === 0 ? (
              <p className="text-xs text-[#858579] py-4 text-center">
                Chưa có hoạt động học tập nào được ghi nhận.
              </p>
            ) : (
              <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {overview.recentActivity.slice(0, 5).map((ev) => (
                  <li key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-[#858579]">
                        {ev.subject ?? "Chung"} ·{" "}
                        {new Date(ev.occurredAt).toLocaleDateString("vi-VN")}
                      </p>
                    </div>
                    {ev.durationMinutes > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-[#087D60] shrink-0">
                        +{ev.durationMinutes} phút
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
