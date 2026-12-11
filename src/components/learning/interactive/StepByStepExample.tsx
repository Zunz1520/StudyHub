import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, HelpCircle, ListOrdered } from "lucide-react";
import type { ExampleSectionContent } from "../../../types/learning";
import MathFormulaBlock from "./MathFormulaBlock";

interface StepByStepExampleProps {
  data: ExampleSectionContent;
}

export default function StepByStepExample({ data }: StepByStepExampleProps) {
  const totalSteps = data.steps?.length ?? 0;
  const [revealedCount, setRevealedCount] = useState<number>(totalSteps > 0 ? 1 : 0);
  const [whyOpen, setWhyOpen] = useState<Record<number, boolean>>({});

  const allRevealed = revealedCount >= totalSteps;

  return (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center">
            <ListOrdered className="w-4 h-4" />
          </div>
          <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
            {data.problemTitle || "Ví dụ minh họa từng bước"}
          </h4>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
          Đã mở {Math.min(revealedCount, totalSteps)}/{totalSteps} bước
        </span>
      </div>

      {/* Problem Statement */}
      <div className="p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
        <p className="text-sm font-medium text-[#30342F] dark:text-[#F1EFE6] leading-relaxed">
          {data.problemStatement}
        </p>
        {data.givenData && data.givenData.length > 0 && (
          <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] text-xs space-y-1">
            <div className="font-semibold text-[#858579] dark:text-[#9BA59B]">Dữ kiện đã cho:</div>
            <ul className="list-disc list-inside text-[#30342F] dark:text-[#D9DDD8] space-y-0.5">
              {data.givenData.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Steps */}
      <div className="space-y-3">
        {(data.steps ?? []).slice(0, revealedCount).map((step, idx) => (
          <div
            key={step.stepNumber ?? idx}
            className="p-4 rounded-xl bg-[#FCFCF9] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#087D60] dark:text-[#55C7A6]">
                Bước {step.stepNumber ?? idx + 1}: {step.title}
              </span>
              {step.why && (
                <button
                  type="button"
                  onClick={() => setWhyOpen((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="inline-flex items-center gap-1 text-[11px] text-[#858579] hover:text-[#087D60] cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{whyOpen[idx] ? "Ẩn lý do" : "Tại sao làm bước này?"}</span>
                </button>
              )}
            </div>

            {step.expression && (
              <div className="p-2.5 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <MathFormulaBlock latex={step.expression} displayMode={false} />
              </div>
            )}

            <p className="text-xs leading-relaxed text-[#30342F] dark:text-[#E5E3DA]">
              {step.explanation}
            </p>

            {step.why && whyOpen[idx] && (
              <div className="p-2.5 rounded-lg bg-[#E4EEE9]/60 dark:bg-[#23382E]/70 text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                {step.why}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Step Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!allRevealed && (
          <button
            type="button"
            onClick={() => setRevealedCount((c) => Math.min(totalSteps, c + 1))}
            className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>Hiện bước tiếp theo</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
        {!allRevealed && totalSteps > 1 && (
          <button
            type="button"
            onClick={() => setRevealedCount(totalSteps)}
            className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
          >
            Xem toàn bộ lời giải
          </button>
        )}
        {revealedCount > 1 && (
          <button
            type="button"
            onClick={() => setRevealedCount(1)}
            className="px-3 py-2 rounded-xl text-xs font-medium text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer"
          >
            Thu gọn về bước 1
          </button>
        )}
      </div>

      {/* Final Answer + Common Mistake (revealed when all steps shown) */}
      {allRevealed && (
        <div className="space-y-2.5 pt-1">
          <div className="p-3.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6] shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-[#244B3B] dark:text-[#D5EBE1]">Kết quả cuối cùng</div>
              <p className="text-[#30342F] dark:text-[#F1EFE6] font-medium">{data.finalAnswer}</p>
            </div>
          </div>

          {data.commonMistake && (
            <div className="p-3.5 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#7A5418] dark:text-[#E9C98E] shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <div className="font-semibold text-[#7A5418] dark:text-[#E9C98E]">Lỗi thường gặp cần tránh</div>
                <p className="text-[#30342F] dark:text-[#F1EFE6]">{data.commonMistake}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
