import React from "react";
import { ArrowLeft, BookOpen, CheckCircle2, Clock, Compass, PlayCircle, Target } from "lucide-react";
import type { LessonDetailPayload } from "../../types/learning";
import MathFormulaBlock from "./interactive/MathFormulaBlock";

interface LessonOverviewCardProps {
  detail: LessonDetailPayload;
  onStartPlayer: () => void;
  onBackToExplorer: () => void;
}

export default function LessonOverviewCard({
  detail,
  onStartPlayer,
  onBackToExplorer,
}: LessonOverviewCardProps) {
  const title = detail.lesson?.title ?? detail.knowledgeNode.title;
  const summary = detail.lesson?.summary ?? detail.knowledgeNode.summary;
  const objectives =
    detail.lesson?.learningObjectives.length
      ? detail.lesson.learningObjectives
      : detail.knowledgeNode.learningObjectives;
  const estMinutes = detail.lesson?.estimatedMinutes ?? 20;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onBackToExplorer}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#858579] hover:text-[#244B3B] dark:hover:text-[#F1EFE6] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Quay lại danh sách chương & bài học</span>
      </button>

      <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 space-y-5">
        <div className="space-y-2">
          <div className="text-xs font-mono text-[#087D60] dark:text-[#55C7A6]">
            {detail.curriculum.subject} · Lớp {detail.curriculum.grade}
            {detail.chapter ? ` · ${detail.chapter.title}` : ""}
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            {title}
          </h1>
          {summary && (
            <p className="text-sm text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
              {summary}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
            <div className="text-[11px] text-[#858579] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Thời lượng dự kiến</span>
            </div>
            <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {estMinutes} phút
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
            <div className="text-[11px] text-[#858579] flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Số mục bài học</span>
            </div>
            <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {detail.sections.length} mục
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
            <div className="text-[11px] text-[#858579] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Tiến độ hiện tại</span>
            </div>
            <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {detail.progress.progressPercent}%
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
            <div className="text-[11px] text-[#858579] flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Trạng thái xuất bản</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {detail.hasPublishedContent ? "Đã xuất bản" : "Chờ biên soạn"}
            </div>
          </div>
        </div>

        {/* Objectives */}
        {objectives.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Mục tiêu cần đạt sau bài học</span>
            </h3>
            <ul className="space-y-1.5">
              {objectives.map((obj, idx) => (
                <li
                  key={idx}
                  className="text-xs text-[#30342F] dark:text-[#E5E3DA] flex items-start gap-2"
                >
                  <span className="font-mono text-[#087D60] font-semibold">•</span>
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Prerequisites */}
        {detail.prerequisites.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#858579]">
              Kiến thức tiên quyết liên quan
            </h3>
            <div className="flex flex-wrap gap-2">
              {detail.prerequisites.map((p) => (
                <span
                  key={p.id}
                  className="px-3 py-1.5 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#E5E3DA]"
                >
                  {p.code ? `${p.code} · ` : ""}
                  {p.title}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Key Formulas Preview */}
        {detail.keyFormulas.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#858579]">
              Công thức trọng tâm từ Cây tri thức
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {detail.keyFormulas.map((f) => (
                <div
                  key={f.code}
                  className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1"
                >
                  <div className="text-xs font-medium text-[#244B3B] dark:text-[#F1EFE6]">
                    {f.name}
                  </div>
                  {f.formulaLatex && (
                    <MathFormulaBlock latex={f.formulaLatex} displayMode={false} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStartPlayer}
            className="px-5 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <PlayCircle className="w-4 h-4" />
            <span>
              {detail.progress.status === "IN_PROGRESS"
                ? "Tiếp tục học bài này"
                : detail.hasPublishedContent
                  ? "Vào học bài tương tác"
                  : "Mở không gian học & AI Tutor"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
