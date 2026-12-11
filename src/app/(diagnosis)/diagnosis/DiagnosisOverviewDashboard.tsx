import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FolderTree,
  GraduationCap,
  Layers,
  Play,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import type { Profile } from "../../../lib/supabase";
import type {
  Curriculum,
  DiagnosisDashboardSummaryPayload,
  EducationLevel,
  KnowledgeNode,
} from "../../../types/diagnosis";
import { EDITORIAL_ASSETS } from "../../../lib/editorialAssets";
import DiagnosticQuizModal from "../../../components/diagnosis/DiagnosticQuizModal";
import type { DemoAssessmentAttempt } from "../../../data/demoTypes";

interface DiagnosisOverviewDashboardProps {
  profile: Profile | null;
  educationLevel: EducationLevel;
  grade: number;
  subject: string;
  selectedCurriculum: Curriculum | null;
  totalNodes: number;
  chapters: KnowledgeNode[];
  dashboardData: DiagnosisDashboardSummaryPayload;
  dashboardLoading: boolean;
  dashboardError: string | null;
  isSampleMode: boolean;
  isDemoMode?: boolean;
  onRetryDashboard: () => void;
  onOpenKnowledgeTree: (chapterId?: string) => void;
  onAssessmentCompleted?: (attempt: DemoAssessmentAttempt) => void;
  onOpenLearningPath?: () => void;
}

export default function DiagnosisOverviewDashboard({
  profile,
  educationLevel,
  grade,
  subject,
  selectedCurriculum,
  totalNodes,
  chapters,
  dashboardData,
  dashboardLoading,
  dashboardError,
  isSampleMode,
  isDemoMode = false,
  onRetryDashboard,
  onOpenKnowledgeTree,
  onAssessmentCompleted,
  onOpenLearningPath,
}: DiagnosisOverviewDashboardProps) {
  const [isAssessmentDrawerOpen, setIsAssessmentDrawerOpen] =
    useState<boolean>(false);
  const [selectedScopeChapterId, setSelectedScopeChapterId] =
    useState<string>("all");
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);

  const displayName =
    profile?.full_name && profile.id !== "offline-user"
      ? profile.full_name
      : "Học viên";

  const hasCompletedAssessments = dashboardData.total_assessments_completed > 0;
  const hasRecentActivity = dashboardData.recent_activity.length > 0;
  const selectedScopeChapter = chapters.find(
    (c) => c.id === selectedScopeChapterId
  );

  return (
    <div className="space-y-6">
      {/* Warm Editorial Welcome & Assessment Entry Point */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 shadow-[0_1px_2px_rgba(36,75,59,0.04)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6] font-medium">
                <span>StudyHub 2.0</span>
                <span aria-hidden="true">·</span>
                <span>Chẩn đoán kiến thức GDPT 2018</span>
                <span aria-hidden="true">·</span>
                <span>
                  {educationLevel === "middle_school" ? "THCS" : "THPT"} · Lớp {grade}
                </span>
              </div>

              <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6] leading-snug">
                Xin chào, {displayName}. Kiểm tra bản đồ kiến thức {subject} {grade}
              </h2>

              <p className="text-sm text-[#858579] dark:text-[#9BA59B] leading-relaxed max-w-2xl">
                {selectedCurriculum
                  ? `${selectedCurriculum.title} — ${selectedCurriculum.description ?? "Hệ thống đối chiếu từng chủ đề, khái niệm và mạch tiên quyết để xác định chính xác lỗ hổng kiến thức."}`
                  : `Hiện chưa có dữ liệu chương trình chuẩn hóa cho ${subject} lớp ${grade}. Bạn có thể chuyển về chương trình thí điểm Vật lý 10 - Kết nối tri thức để khám phá đầy đủ tính năng.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setIsAssessmentDrawerOpen(true)}
                disabled={!selectedCurriculum}
                className="px-4 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Bắt đầu bài đánh giá kiến thức</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenKnowledgeTree()}
                disabled={!selectedCurriculum}
                className="px-4 py-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#E4EEE9] hover:bg-[#d5e6dd] dark:bg-[#23382E] dark:hover:bg-[#2d473b] disabled:opacity-50 disabled:cursor-not-allowed text-[#244B3B] dark:text-[#D5EBE1] text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FolderTree className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
                <span>Khám phá Cây tri thức</span>
              </button>
            </div>
          </div>

          {/* Right Context Panel: Active Curriculum Readiness */}
          <div className="lg:col-span-5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-16 h-16 rounded-xl overflow-hidden border border-[#E7E5DB] dark:border-[#2B3730] shrink-0 bg-[#FCFCF9]">
                <img
                  src={EDITORIAL_ASSETS.knowledgeTree}
                  alt="Bản đồ tri thức"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center justify-between text-[11px] text-[#858579]">
                  <span>Chương trình chọn</span>
                  <span className="font-mono tabular-nums font-medium text-[#244B3B] dark:text-[#BCE2D1]">
                    {selectedCurriculum ? `${totalNodes} nút` : "Chưa có"}
                  </span>
                </div>
                <p className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
                  {selectedCurriculum
                    ? selectedCurriculum.title
                    : `${subject} · Lớp ${grade} (Chưa khả dụng)`}
                </p>
                <p className="text-xs text-[#858579]">
                  {selectedCurriculum
                    ? `${selectedCurriculum.curriculum_framework} · ${selectedCurriculum.textbook_series}`
                    : "Chọn THPT · Lớp 10 · Vật lý để mở cây tri thức thí điểm."}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#858579]">Trạng thái học liệu</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#7A5418] dark:text-[#E9C98E]">
                  {selectedCurriculum?.verification_status === "verified" ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-[#087D60]" />
                      <span className="text-[#087D60]">Đã xác minh</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5 text-[#B47D27]" />
                      <span>Cần rà soát học liệu gốc</span>
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#858579]">Đề chẩn đoán đã phát hành</span>
                <span className="font-mono tabular-nums font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  {dashboardData.available_assessments.length} bài
                </span>
              </div>
              {isSampleMode && (
                <p className="text-[11px] text-[#087D60] dark:text-[#55C7A6] pt-1">
                  Đang hiển thị cây tri thức mẫu phát triển (tách biệt khỏi dữ liệu sản xuất).
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip (Strictly Real Student Stats, Never Invented) */}
      <section aria-label="Tổng quan tiến độ chẩn đoán">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Bài đánh giá đã hoàn thành</span>
              <ClipboardCheck className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {dashboardLoading ? "…" : dashboardData.total_assessments_completed}
            </p>
            <p className="text-xs text-[#858579]">
              {hasCompletedAssessments
                ? "Ghi nhận từ lịch sử làm bài của bạn"
                : "Chưa có lượt nộp bài nào"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Tiến độ học tập tổng thể</span>
              <TrendingUp className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {dashboardLoading
                ? "…"
                : dashboardData.overall_progress_percent !== null
                  ? `${dashboardData.overall_progress_percent}%`
                  : "0%"}
            </p>
            <p className="text-xs text-[#858579] tabular-nums">
              {dashboardData.assessed_nodes_count > 0
                ? `Trên ${dashboardData.assessed_nodes_count} đơn vị đã kiểm tra`
                : "Chưa có dữ liệu mức độ làm chủ"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Vùng kiến thức vững</span>
              <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {dashboardLoading ? "…" : dashboardData.strong_areas.length}
            </p>
            <p className="text-xs text-[#858579]">
              {dashboardData.strong_areas.length > 0
                ? "Chủ đề đạt mức nắm vững"
                : "Chưa ghi nhận chủ đề đạt chuẩn"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#858579]">
              <span>Chủ đề cần ôn tập</span>
              <AlertTriangle className="w-4 h-4 text-[#B47D27] shrink-0" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
              {dashboardLoading ? "…" : dashboardData.review_topics.length}
            </p>
            <p className="text-xs text-[#858579]">
              {dashboardData.review_topics.length > 0
                ? "Ưu tiên củng cố theo mạch tiên quyết"
                : "Chưa phát hiện lỗ hổng kiến thức"}
            </p>
          </div>
        </div>
      </section>

      {dashboardError && (
        <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-4 flex items-center justify-between gap-3 text-xs text-[#9E382E]">
          <span>{dashboardError}</span>
          <button
            type="button"
            onClick={onRetryDashboard}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Thử tải lại
          </button>
        </div>
      )}

      {/* Main Analytics & Empty State Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <div className="space-y-0.5">
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Tổng quan tiến độ &amp; Năng lực theo chủ đề
              </h3>
              <p className="text-xs text-[#858579]">
                Phân tách vùng kiến thức vững và chủ đề cần ôn tập dựa trên kết quả chấm điểm thực tế
              </p>
            </div>
            {selectedCurriculum && (
              <button
                type="button"
                onClick={() => onOpenKnowledgeTree()}
                className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Xem toàn bộ cây</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {dashboardData.strong_areas.length === 0 &&
          dashboardData.review_topics.length === 0 ? (
            <div className="py-6 px-4 text-center space-y-4">
              <Target className="w-7 h-7 text-[#087D60] mx-auto" />
              <div className="space-y-1 max-w-md mx-auto">
                <p className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  Bạn chưa thực hiện bài đánh giá nào.
                </p>
                <p className="text-xs text-[#858579] leading-relaxed">
                  Hệ thống chỉ hiển thị vùng kiến thức vững và chủ đề cần ôn tập khi có dữ liệu bài làm thực tế. Hãy duyệt các chương bài học trong Cây tri thức để chuẩn bị đánh giá.
                </p>
              </div>
              {chapters.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] mb-2.5">
                    Cấu trúc {chapters.length} chương trong {selectedCurriculum?.title}:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                    {chapters.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => onOpenKnowledgeTree(ch.id)}
                        className="px-3.5 py-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:border-[#087D60]/50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="block text-[11px] font-mono text-[#087D60] dark:text-[#55C7A6]">
                            {ch.code}
                          </span>
                          <span className="block text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                            {ch.title}
                          </span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#858579] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#087D60] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Vùng kiến thức vững ({dashboardData.strong_areas.length})</span>
                </h4>
                {dashboardData.strong_areas.length === 0 ? (
                  <p className="text-xs text-[#858579]">
                    Chưa có chủ đề nào đạt ngưỡng nắm vững.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] border-t border-b border-[#E7E5DB] dark:border-[#2B3730]">
                    {dashboardData.strong_areas.map((item) => (
                      <li
                        key={item.knowledge_node_id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-[#858579] mr-1.5">
                            {item.code}
                          </span>
                          <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                            {item.title}
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-[#087D60] shrink-0">
                          {item.mastery_score}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#7A5418] dark:text-[#E9C98E] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Chủ đề cần ôn tập ({dashboardData.review_topics.length})</span>
                </h4>
                {dashboardData.review_topics.length === 0 ? (
                  <p className="text-xs text-[#858579]">
                    Không có chủ đề nào bị cảnh báo cần ôn tập.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730] border-t border-b border-[#E7E5DB] dark:border-[#2B3730]">
                    {dashboardData.review_topics.map((item) => (
                      <li
                        key={item.knowledge_node_id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-[#858579] mr-1.5">
                            {item.code}
                          </span>
                          <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                            {item.title}
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-[#B47D27] shrink-0">
                          {item.mastery_score}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right 5 cols: Recent Assessment History */}
        <section className="lg:col-span-5 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
            <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>Lịch sử đánh giá gần đây</span>
            </h3>
          </div>

          {!hasRecentActivity ? (
            <div className="py-8 px-3 text-center space-y-3">
              <GraduationCap className="w-8 h-8 text-[#858579] mx-auto" />
              <div className="space-y-1">
                <p className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                  Bạn chưa thực hiện bài đánh giá nào.
                </p>
                <p className="text-xs text-[#858579] leading-relaxed">
                  Các lần làm bài kiểm tra đầu vào, kiểm tra theo chủ đề và báo cáo chẩn đoán AI sẽ xuất hiện tại đây.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAssessmentDrawerOpen(true)}
                disabled={!selectedCurriculum}
                className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] disabled:opacity-50 text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] transition-colors cursor-pointer"
              >
                Kiểm tra bài đánh giá khả dụng
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {dashboardData.recent_activity.map((activity) => (
                <li key={activity.attempt_id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      {activity.assessment_title}
                    </span>
                    <span className="text-xs font-mono tabular-nums font-bold text-[#087D60] shrink-0">
                      {activity.score !== null && activity.max_score !== null
                        ? `${activity.score}/${activity.max_score}`
                        : activity.status === "in_progress"
                          ? "Đang làm"
                          : "Đã nộp"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#858579]">
                    <span>
                      {new Date(activity.submitted_at || activity.started_at).toLocaleDateString("vi-VN")}
                    </span>
                    {activity.overall_mastery !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Mức làm chủ {activity.overall_mastery}%
                        </span>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Assessment Entry Point Modal */}
      {isAssessmentDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70">
          <div className="w-full max-w-lg rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#087D60] shrink-0" />
                  <span>Cổng Đánh giá Kiến thức</span>
                </h3>
                <p className="text-xs text-[#858579]">
                  {selectedCurriculum?.title ?? `${subject} · Lớp ${grade}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAssessmentDrawerOpen(false)}
                className="p-1.5 rounded-lg text-[#858579] hover:text-[#30342F] hover:bg-[#F3F1E6] cursor-pointer"
                aria-label="Đóng hộp thoại đánh giá"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                Chọn phạm vi kiến thức muốn chẩn đoán:
              </label>
              <select
                value={selectedScopeChapterId}
                onChange={(e) => setSelectedScopeChapterId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                <option value="all">
                  Chẩn đoán tổng quát toàn chương trình ({chapters.length} chương)
                </option>
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.code} · {ch.title}
                  </option>
                ))}
              </select>
            </div>

            {dashboardData.available_assessments.length > 0 ? (
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {dashboardData.available_assessments.map((assm) => (
                  <div
                    key={assm.id}
                    className="p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                        {assm.title}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#087D60]">
                        {assm.question_count} câu
                        {assm.time_limit_minutes ? ` · ${assm.time_limit_minutes} phút` : ""}
                      </span>
                    </div>
                    {assm.description && (
                      <p className="text-xs text-[#858579]">{assm.description}</p>
                    )}
                    {isDemoMode && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAssessmentDrawerOpen(false);
                            setActiveAssessmentId(assm.id);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Bắt đầu làm bài</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-[#DFC99B] bg-[#F6EEDF] dark:bg-[#2B2418] space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5418] dark:text-[#E9C98E]">
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>Ngân hàng đề chẩn đoán đang trong giai đoạn chuẩn hóa</span>
                </div>
                <p className="text-xs text-[#6B5A3C] dark:text-[#C5B391] leading-relaxed">
                  Hiện chưa có bài đánh giá nào được phát hành cho phạm vi{" "}
                  <span className="font-semibold">
                    {selectedScopeChapter ? selectedScopeChapter.title : selectedCurriculum?.title}
                  </span>
                  . Hệ thống không tạo câu hỏi giả lập hay kết quả chẩn đoán ảo; bạn có thể xem chi tiết yêu cầu cần đạt và mạch tiên quyết trong Cây tri thức.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsAssessmentDrawerOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F3F1E6] cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetChapter =
                    selectedScopeChapterId === "all" ? undefined : selectedScopeChapterId;
                  setIsAssessmentDrawerOpen(false);
                  onOpenKnowledgeTree(targetChapter);
                }}
                className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Mở phạm vi trong Cây tri thức</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {activeAssessmentId && (
        <DiagnosticQuizModal
          assessmentId={activeAssessmentId}
          onClose={() => setActiveAssessmentId(null)}
          onCompleted={(attempt) => {
            onAssessmentCompleted?.(attempt);
          }}
          onOpenLearningPath={onOpenLearningPath}
        />
      )}
    </div>
  );
}
