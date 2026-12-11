import React, { useState } from "react";
import {
  CheckCircle2,
  CheckSquare,
  Plus,
  Square,
  Target,
  Trash2,
} from "lucide-react";
import type {
  DailyGoalItem,
  DailyGoalsPayload,
  DailyGoalStatus,
} from "../../types/student";

interface StudentDailyGoalsSectionProps {
  goalsData: DailyGoalsPayload | null;
  isLoading: boolean;
  error: string | null;
  onCreateGoal: (payload: {
    goalDate?: string;
    title: string;
    subject: string;
    targetMinutes: number;
    targetExercises?: number;
  }) => Promise<void>;
  onUpdateGoal: (
    goalId: string,
    payload: {
      status?: DailyGoalStatus;
      completedMinutes?: number;
      completedExercises?: number;
    }
  ) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onRetry: () => void;
}

const STATUS_LABELS: Record<DailyGoalStatus, string> = {
  PENDING: "Chờ thực hiện",
  IN_PROGRESS: "Đang làm",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
};

export default function StudentDailyGoalsSection({
  goalsData,
  isLoading,
  error,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
  onRetry,
}: StudentDailyGoalsSectionProps) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Vật lý");
  const [targetMinutes, setTargetMinutes] = useState(30);
  const [targetExercises, setTargetExercises] = useState(5);
  const [viewMode, setViewMode] = useState<"today" | "history">("today");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreateGoal({
        title: title.trim(),
        subject,
        targetMinutes,
        targetExercises,
      });
      setTitle("");
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-32 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        <div className="h-64 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-6 space-y-3">
        <p className="text-sm font-semibold text-[#9E382E]">
          Không thể tải Mục tiêu học tập hằng ngày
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

  const displayedGoals: DailyGoalItem[] =
    viewMode === "today"
      ? goalsData?.todayGoals ?? []
      : goalsData?.historyGoals ?? [];
  const weekly = goalsData?.weeklyStats;

  return (
    <div className="space-y-6">
      {/* Weekly Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <span className="text-xs text-[#858579]">Tỷ lệ hoàn thành 7 ngày</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {weekly?.completionRatePercent !== null && weekly?.completionRatePercent !== undefined
              ? `${weekly.completionRatePercent}%`
              : "Chưa có dữ liệu"}
          </p>
          <p className="text-xs text-[#858579] font-mono tabular-nums">
            {weekly ? `${weekly.completedGoals}/${weekly.totalGoals} mục tiêu` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <span className="text-xs text-[#858579]">Tổng thời lượng mục tiêu đạt được</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {weekly?.totalCompletedMinutes ?? 0} phút
          </p>
          <p className="text-xs text-[#858579]">Trong 7 ngày gần nhất</p>
        </div>

        <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 space-y-1">
          <span className="text-xs text-[#858579]">Bài tập mục tiêu đã hoàn thành</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#30342F] dark:text-[#F1EFE6]">
            {weekly?.totalCompletedExercises ?? 0} bài
          </p>
          <p className="text-xs text-[#858579]">Xác nhận thủ công hoặc theo tiến độ thực</p>
        </div>
      </div>

      {/* Create Daily Goal Form */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
          <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
            <Target className="w-4 h-4 text-[#087D60]" />
            <span>Tạo mục tiêu học tập hôm nay</span>
          </h2>
          <span className="text-[11px] font-mono text-[#858579]">
            {goalsData?.todayDate}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-medium text-[#858579] mb-1">
              Tên mục tiêu
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Ôn lại Ba định luật Newton và giải 5 bài tập"
              className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-[#858579] mb-1">
              Môn học
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            >
              <option value="Vật lý">Vật lý</option>
              <option value="Toán học">Toán học</option>
              <option value="Hóa học">Hóa học</option>
              <option value="Tổng hợp">Tổng hợp</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-[#858579] mb-1">
              Thời lượng (phút)
            </label>
            <input
              type="number"
              min={5}
              max={600}
              value={targetMinutes}
              onChange={(e) => setTargetMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-[#858579] mb-1">
              Số bài tập
            </label>
            <input
              type="number"
              min={0}
              max={200}
              value={targetExercises}
              onChange={(e) => setTargetExercises(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            />
          </div>

          <div className="md:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={submitting || title.trim().length < 2}
              className="w-full py-2 px-3 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm</span>
            </button>
          </div>
        </form>
      </section>

      {/* Goals List */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5DB] dark:border-[#2B3730]">
          <div className="inline-flex rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("today")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                viewMode === "today"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              Hôm nay ({goalsData?.todayGoals.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("history")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                viewMode === "history"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              Lịch sử ({goalsData?.historyGoals.length ?? 0})
            </button>
          </div>

          <span className="text-[11px] text-[#858579]">
            Mục tiêu chỉ hoàn thành khi bạn xác nhận tiến độ thực tế.
          </span>
        </div>

        {displayedGoals.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-[#858579] mx-auto" />
            <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              {viewMode === "today"
                ? "Chưa có mục tiêu nào cho ngày hôm nay"
                : "Chưa có lịch sử mục tiêu từ các ngày trước"}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {displayedGoals.map((goal) => {
              const isCompleted = goal.status === "COMPLETED";
              return (
                <li
                  key={goal.id}
                  className="p-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGoal(goal.id, {
                          status: isCompleted ? "PENDING" : "COMPLETED",
                        })
                      }
                      className="mt-0.5 text-[#087D60] cursor-pointer shrink-0"
                      aria-label={isCompleted ? "Mở lại mục tiêu" : "Hoàn thành mục tiêu"}
                    >
                      {isCompleted ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4 text-[#858579]" />
                      )}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <p
                        className={`text-xs sm:text-sm font-semibold ${
                          isCompleted
                            ? "line-through text-[#858579]"
                            : "text-[#30342F] dark:text-[#F1EFE6]"
                        }`}
                      >
                        {goal.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#858579] font-mono tabular-nums">
                        <span>{goal.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{goal.goalDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {goal.completedMinutes}/{goal.targetMinutes} phút
                        </span>
                        {goal.targetExercises > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {goal.completedExercises}/{goal.targetExercises} bài tập
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={goal.status}
                      onChange={(e) =>
                        onUpdateGoal(goal.id, {
                          status: e.target.value as DailyGoalStatus,
                        })
                      }
                      aria-label="Trạng thái mục tiêu"
                      className="px-2.5 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]"
                    >
                      {(Object.keys(STATUS_LABELS) as DailyGoalStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal.id)}
                      className="p-1.5 rounded-lg text-[#858579] hover:text-[#9E382E] hover:bg-[#F9E8E6] cursor-pointer"
                      aria-label="Xóa mục tiêu"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
