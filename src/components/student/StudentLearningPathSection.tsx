import React, { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Play,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Sparkles,
} from "lucide-react";
import type {
  LearningPathItemStatus,
  LearningPathPayload,
  LearningPathTaskType,
} from "../../types/student";

interface StudentLearningPathSectionProps {
  learningPath: LearningPathPayload | null;
  isLoading: boolean;
  error: string | null;
  onGeneratePath: () => Promise<void>;
  onUpdateItemStatus: (
    itemId: string,
    status: LearningPathItemStatus
  ) => Promise<void>;
  onRetry: () => void;
  onNavigateAppTab: (
    tab: "diagnosis" | "ai-assistant",
    diagnosisView?: "overview" | "tree"
  ) => void;
}

const TASK_TYPE_LABELS: Record<LearningPathTaskType, string> = {
  PREREQUISITE: "Tiên quyết",
  REVIEW: "Ôn tập củng cố",
  PRACTICE: "Luyện tập",
  LEARN: "Học mới",
  ASSESS: "Kiểm tra đánh giá",
};

export default function StudentLearningPathSection({
  learningPath,
  isLoading,
  error,
  onGeneratePath,
  onUpdateItemStatus,
  onRetry,
  onNavigateAppTab,
}: StudentLearningPathSectionProps) {
  const [generating, setGenerating] = useState<boolean>(false);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      await onGeneratePath();
    } finally {
      setGenerating(false);
    }
  };

  const handleStatusChange = async (
    itemId: string,
    status: LearningPathItemStatus
  ) => {
    setUpdatingItemId(itemId);
    try {
      await onUpdateItemStatus(itemId, status);
    } finally {
      setUpdatingItemId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-24 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
        <div className="h-64 rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-6 space-y-3">
        <p className="text-sm font-semibold text-[#9E382E]">
          Không thể tải Lộ trình học tập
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

  const hasPath = Boolean(learningPath?.hasPath && learningPath.path);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6] font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Tôn trọng cây kiến thức tiên quyết</span>
            </div>
            <h2 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Lộ trình học tập cá nhân hóa
            </h2>
            <p className="text-xs text-[#858579] max-w-2xl leading-relaxed">
              {learningPath?.generationMessage ??
                "Sắp xếp thứ tự học ưu tiên lỗ hổng kiến thức và đảm bảo các chủ đề tiên quyết được củng cố trước."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="px-4 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${generating ? "animate-spin" : ""}`} />
            <span>
              {generating
                ? "Đang xây dựng lộ trình..."
                : hasPath
                  ? "Tạo lại lộ trình theo năng lực mới"
                  : "Tạo lộ trình cá nhân hóa"}
            </span>
          </button>
        </div>

        {hasPath && learningPath?.path && (
          <div className="pt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#30342F] dark:text-[#F1EFE6] font-medium">
                {learningPath.path.curriculumTitle ?? `${learningPath.path.subject} Lớp ${learningPath.path.grade}`} ·{" "}
                <span className="text-[#858579]">{learningPath.path.textbookSeries}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#087D60]">
                {learningPath.path.completedSteps}/{learningPath.path.totalSteps} chặng (
                {learningPath.path.progressPercent}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] overflow-hidden">
              <div
                className="h-full bg-[#087D60] rounded-full transition-all duration-300"
                style={{ width: `${learningPath.path.progressPercent}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Path Steps List */}
      {!hasPath || learningPath?.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-10 text-center space-y-3">
          <Compass className="w-9 h-9 text-[#087D60] mx-auto" />
          <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            {hasPath
              ? "Không còn chủ đề tồn đọng trong lộ trình"
              : "Chưa có lộ trình học tập"}
          </h3>
          <p className="text-xs text-[#858579] max-w-md mx-auto leading-relaxed">
            Nhấn nút tạo lộ trình ở phía trên để hệ thống phân tích bản đồ kiến thức, điểm yếu từ Chẩn đoán và điều kiện tiên quyết để xếp lịch học phù hợp.
          </p>
        </div>
      ) : (
        <ol className="space-y-3">
          {learningPath!.items.map((item) => {
            const isCompleted = item.status === "COMPLETED";
            const isSkipped = item.status === "SKIPPED";
            const isUpdating = updatingItemId === item.id;

            return (
              <li
                key={item.id}
                className={`rounded-2xl border p-5 transition-colors ${
                  isCompleted
                    ? "border-[#087D60]/35 bg-[#E4EEE9]/50 dark:bg-[#1C2C24]"
                    : "border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721]"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-[#244B3B] text-white">
                        Chặng {item.priorityOrder}
                      </span>
                      <span className="font-medium px-2 py-0.5 rounded-md bg-[#F6EEDF] dark:bg-[#2B2418] text-[#7A5418] dark:text-[#E9C98E]">
                        {TASK_TYPE_LABELS[item.taskType]}
                      </span>
                      <span className="font-mono text-[#858579]">{item.nodeCode}</span>
                      {item.masteryScore !== null && (
                        <span className="font-mono tabular-nums text-[#087D60]">
                          Hiện tại: {item.masteryScore}%
                        </span>
                      )}
                    </div>

                    <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      {item.nodeTitle}
                    </h3>

                    <p className="text-xs text-[#858579] leading-relaxed">
                      {item.reason}
                    </p>

                    {item.prerequisiteNodes.length > 0 && (
                      <p className="text-[11px] text-[#858579]">
                        Tiên quyết:{" "}
                        {item.prerequisiteNodes.map((p) => p.title).join(", ")}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isCompleted && (
                      <>
                        {item.status === "PENDING" && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleStatusChange(item.id, "IN_PROGRESS")}
                            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 text-[#087D60]" />
                            <span>Bắt đầu</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleStatusChange(item.id, "COMPLETED")}
                          className="px-3 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Hoàn thành</span>
                        </button>
                        {!isSkipped && (
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleStatusChange(item.id, "SKIPPED")}
                            className="px-2.5 py-2 rounded-xl text-xs text-[#858579] hover:text-[#30342F] inline-flex items-center gap-1 cursor-pointer"
                            title="Tạm bỏ qua bước này"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}

                    {isCompleted && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(item.id, "PENDING")}
                        className="px-3 py-2 rounded-xl border border-[#087D60]/30 text-xs font-medium text-[#087D60] cursor-pointer"
                      >
                        Đã hoàn thành · Mở lại
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onNavigateAppTab(
                          item.taskType === "ASSESS" ? "diagnosis" : "ai-assistant",
                          "overview"
                        )
                      }
                      className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {item.taskType === "ASSESS" ? (
                        <>
                          <span>Làm kiểm tra</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-[#087D60]" />
                          <span>Học cùng AI</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
