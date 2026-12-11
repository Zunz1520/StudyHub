import React, { useState } from "react";
import { Calculator, ChevronDown, ChevronUp, Info } from "lucide-react";
import type { FormulaSectionContent } from "../../../types/learning";
import MathFormulaBlock from "./MathFormulaBlock";

interface FormulaExplorerProps {
  data: FormulaSectionContent;
}

export default function FormulaExplorer({ data }: FormulaExplorerProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [showUsage, setShowUsage] = useState<boolean>(false);

  const variables = data.variables ?? [];
  const activeVar = variables[selectedIdx] ?? null;

  return (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center shrink-0">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {data.title || "Khám phá công thức"}
            </h4>
            {data.siUnit && (
              <p className="text-[11px] font-mono text-[#858579] dark:text-[#9BA59B]">
                Đơn vị chuẩn SI: {data.siUnit}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* KaTeX Main Formula Display */}
      <div className="rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] px-4 py-5 text-center">
        <MathFormulaBlock latex={data.latex} displayMode />
      </div>

      {data.description && (
        <p className="text-sm leading-relaxed text-[#30342F] dark:text-[#E5E3DA]">
          {data.description}
        </p>
      )}

      {/* Interactive Variable Selector */}
      {variables.length > 0 && (
        <div className="space-y-3 pt-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
            Chọn đại lượng để xem ý nghĩa & đơn vị
          </div>
          <div className="flex flex-wrap gap-2">
            {variables.map((v, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={`${v.symbol}-${idx}`}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
                    active
                      ? "bg-[#087D60] border-[#087D60] text-white font-semibold"
                      : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]/50"
                  }`}
                >
                  {v.symbol}
                </button>
              );
            })}
          </div>

          {activeVar && (
            <div className="p-3.5 rounded-xl bg-[#E4EEE9]/60 dark:bg-[#23382E]/70 border border-[#087D60]/25 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                  <span className="font-mono">{activeVar.symbol}</span> — {activeVar.name}
                </span>
                <span className="text-xs font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6]">
                  Đơn vị: {activeVar.unit}
                </span>
              </div>
              {activeVar.description && (
                <p className="text-xs text-[#30342F] dark:text-[#D9DDD8] leading-relaxed">
                  {activeVar.description}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Usage Example Drawer */}
      {data.usageExample && (
        <div className="border-t border-[#E7E5DB] dark:border-[#2B3730] pt-3">
          <button
            type="button"
            onClick={() => setShowUsage((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            <span>{showUsage ? "Ẩn ví dụ áp dụng nhanh" : "Xem ví dụ áp dụng nhanh"}</span>
            {showUsage ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showUsage && (
            <div className="mt-3 p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5 text-xs">
              <p className="font-medium text-[#244B3B] dark:text-[#F1EFE6]">
                Đề bài: {data.usageExample.problem}
              </p>
              {data.usageExample.solutionSteps.length > 0 && (
                <ol className="list-decimal list-inside space-y-1 text-[#30342F] dark:text-[#D9DDD8]">
                  {data.usageExample.solutionSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              )}
              <p className="font-mono font-semibold text-[#087D60] dark:text-[#55C7A6]">
                Kết quả: {data.usageExample.result}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
