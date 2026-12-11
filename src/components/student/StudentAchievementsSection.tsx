import React, { useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  Lock,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import type {
  AchievementCategory,
  AchievementsPayload,
} from "../../types/student";

interface StudentAchievementsSectionProps {
  achievements: AchievementsPayload | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

const CATEGORY_LABELS: Record<AchievementCategory | "all", string> = {
  all: "Tất cả",
  streak: "Chuỗi học tập",
  knowledge: "Kiến thức",
  milestone: "Cột mốc",
  subject: "Theo môn học",
};

function renderBadgeIcon(icon: string, unlocked: boolean) {
  const cls = `w-5 h-5 ${unlocked ? "text-[#087D60] dark:text-[#55C7A6]" : "text-[#858579]"}`;
  switch (icon) {
    case "flame":
    case "calendar-check":
      return <Flame className={cls} />;
    case "check-circle":
    case "trending-up":
      return <CheckCircle2 className={cls} />;
    case "compass":
      return <Compass className={cls} />;
    case "clock":
    case "timer":
      return <Clock className={cls} />;
    case "target":
      return <Target className={cls} />;
    case "sparkles":
    case "atom":
      return <Sparkles className={cls} />;
    default:
      return <Award className={cls} />;
  }
}

export default function StudentAchievementsSection({
  achievements,
  isLoading,
  error,
  onRetry,
}: StudentAchievementsSectionProps) {
  const [categoryFilter, setCategoryFilter] = useState<
    AchievementCategory | "all"
  >("all");

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-40 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-6 space-y-3">
        <p className="text-sm font-semibold text-[#9E382E]">
          Không thể tải Thành tích học tập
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

  const items = (achievements?.items ?? []).filter((item) =>
    categoryFilter === "all" ? true : item.category === categoryFilter
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6] font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Hệ thống xác thực từ máy chủ</span>
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            Thành tích & Cột mốc học tập
          </h2>
          <p className="text-xs text-[#858579]">
            Huy hiệu chỉ được mở khóa tự động ở phía máy chủ dựa trên phiên học, bài đánh giá và chủ đề thực sự hoàn thành.
          </p>
        </div>

        <div className="text-left md:text-right shrink-0">
          <span className="block text-[11px] text-[#858579]">Đã đạt được</span>
          <span className="font-mono tabular-nums text-2xl font-bold text-[#087D60]">
            {achievements?.unlockedCount ?? 0} / {achievements?.totalCount ?? 0}
          </span>
        </div>
      </section>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(CATEGORY_LABELS) as Array<AchievementCategory | "all">).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? "bg-[#087D60] text-white"
                  : "bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] hover:text-[#30342F]"
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          )
        )}
      </div>

      {/* Achievement Cards Grid */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-10 text-center text-xs text-[#858579]">
          Chưa có huy hiệu nào trong nhóm này.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((ach) => (
            <div
              key={ach.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                ach.isUnlocked
                  ? "border-[#087D60]/40 bg-[#FCFCF9] dark:bg-[#1E2721]"
                  : "border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8]/70 dark:bg-[#161D18] opacity-90"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      ach.isUnlocked
                        ? "bg-[#E4EEE9] dark:bg-[#23382E]"
                        : "bg-[#EAE7DA] dark:bg-[#1E2721]"
                    }`}
                  >
                    {renderBadgeIcon(ach.badgeIcon, ach.isUnlocked)}
                  </div>
                  <span className="text-[11px] font-medium text-[#858579]">
                    {CATEGORY_LABELS[ach.category]}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    {ach.title}
                  </h3>
                  <p className="text-xs text-[#858579] leading-relaxed">
                    {ach.description}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-[#858579]">
                    Tiến độ: {Math.min(ach.currentValue, ach.conditionThreshold)}/
                    {ach.conditionThreshold}
                  </span>
                  <span
                    className={
                      ach.isUnlocked
                        ? "text-[#087D60] font-semibold"
                        : "text-[#858579]"
                    }
                  >
                    {ach.progressPercent}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#EAE7DA] dark:bg-[#1E2721] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      ach.isUnlocked ? "bg-[#087D60]" : "bg-[#858579]/50"
                    }`}
                    style={{ width: `${ach.progressPercent}%` }}
                  />
                </div>

                {ach.isUnlocked && ach.unlockedAt ? (
                  <p className="text-[11px] text-[#087D60] font-medium flex items-center gap-1 pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Mở khóa ngày{" "}
                      {new Date(ach.unlockedAt).toLocaleDateString("vi-VN")}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-[#858579] flex items-center gap-1 pt-0.5">
                    <Lock className="w-3 h-3" />
                    <span>Chưa mở khóa</span>
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
