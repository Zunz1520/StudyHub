import React, { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Repeat, RotateCcw } from "lucide-react";
import type { FlashcardItem } from "../../../types/learning";

interface FlashcardsDeckProps {
  cards: FlashcardItem[];
}

export default function FlashcardsDeck({ cards }: FlashcardsDeckProps) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [statusMap, setStatusMap] = useState<Record<string, "known" | "review">>({});

  if (!cards || cards.length === 0) return null;

  const current = cards[index] ?? cards[0];
  const knownCount = Object.values(statusMap).filter((s) => s === "known").length;
  const currentStatus = statusMap[current.id];

  const goTo = (nextIdx: number) => {
    setIndex(nextIdx);
    setFlipped(false);
  };

  return (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center">
            <Repeat className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Bộ thẻ ghi nhớ nhanh
            </h4>
            <p className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
              Thẻ {index + 1}/{cards.length} · Đã nhớ {knownCount}/{cards.length}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setStatusMap({});
            setIndex(0);
            setFlipped(false);
          }}
          className="text-xs text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Học lại bộ thẻ</span>
        </button>
      </div>

      {/* Flip Card Stage */}
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className={`w-full min-h-[168px] rounded-xl border p-6 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer ${
          flipped
            ? "bg-[#E4EEE9]/60 dark:bg-[#23382E]/80 border-[#087D60]/40"
            : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/40"
        }`}
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
          {flipped ? "Mặt sau · Giải thích" : "Mặt trước · Nhấn để lật thẻ"}
        </span>
        <p className="font-serif text-base font-medium text-[#244B3B] dark:text-[#F1EFE6] leading-relaxed max-w-xl">
          {flipped ? current.back : current.front}
        </p>
        {!flipped && current.hint && (
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">Gợi ý: {current.hint}</p>
        )}
      </button>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setStatusMap((prev) => ({ ...prev, [current.id]: "review" }))
            }
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
              currentStatus === "review"
                ? "bg-[#F6EEDF] dark:bg-[#2B2418] border-[#DFC99B] text-[#7A5418] dark:text-[#E9C98E]"
                : "border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
            }`}
          >
            Cần ôn tập lại
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusMap((prev) => ({ ...prev, [current.id]: "known" }));
              if (index < cards.length - 1) goTo(index + 1);
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
              currentStatus === "known"
                ? "bg-[#087D60] border-[#087D60] text-white"
                : "border-[#087D60]/40 text-[#087D60] dark:text-[#55C7A6] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E]"
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Đã nhớ</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            className="p-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
            aria-label="Thẻ trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={index >= cards.length - 1}
            onClick={() => goTo(index + 1)}
            className="p-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] disabled:opacity-40 text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
            aria-label="Thẻ tiếp theo"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
