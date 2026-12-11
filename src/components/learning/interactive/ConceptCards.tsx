import React, { useState } from "react";
import { ChevronDown, ChevronUp, Layers } from "lucide-react";
import type { ConceptCardItem } from "../../../types/learning";

interface ConceptCardsProps {
  cards: ConceptCardItem[];
}

export default function ConceptCards({ cards }: ConceptCardsProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    cards[0] ? { [cards[0].id]: true } : {}
  );

  const toggleCard = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (cards.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
          <Layers className="w-4 h-4 text-[#087D60]" />
          <span>Thẻ khái niệm trọng tâm ({cards.length} thẻ)</span>
        </div>
        <button
          type="button"
          onClick={() => {
            const allOpen = cards.every((c) => expandedIds[c.id]);
            const next: Record<string, boolean> = {};
            for (const c of cards) next[c.id] = !allOpen;
            setExpandedIds(next);
          }}
          className="text-xs text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
        >
          {cards.every((c) => expandedIds[c.id]) ? "Thu gọn tất cả" : "Mở tất cả"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {cards.map((card, idx) => {
          const expanded = Boolean(expandedIds[card.id]);
          return (
            <div
              key={card.id}
              className="rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleCard(card.id)}
                aria-expanded={expanded}
                className="w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-[#F5F3E8]/60 dark:hover:bg-[#141A16]/60 transition-colors cursor-pointer"
              >
                <div className="space-y-1">
                  <div className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                    Khái niệm #{idx + 1}
                  </div>
                  <h4 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                    {card.term}
                  </h4>
                </div>
                {expanded ? (
                  <ChevronUp className="w-4 h-4 text-[#858579] shrink-0 mt-1" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#858579] shrink-0 mt-1" />
                )}
              </button>

              {expanded && (
                <div className="px-4 pb-4 pt-1 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#244B3B] dark:text-[#D5EBE1]">Định nghĩa: </span>
                    <span className="text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
                      {card.definition}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                    <span className="font-semibold text-[#087D60] dark:text-[#55C7A6]">Ví dụ: </span>
                    <span className="text-[#30342F] dark:text-[#E5E3DA]">{card.example}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#E4EEE9]/60 dark:bg-[#23382E]/70 text-[#244B3B] dark:text-[#D5EBE1]">
                    <span className="font-semibold">Điểm cần nhớ: </span>
                    <span>{card.takeaway}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
