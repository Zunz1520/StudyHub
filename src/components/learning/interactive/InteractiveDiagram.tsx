import React, { useState } from "react";
import { Compass, ZoomIn, ZoomOut } from "lucide-react";
import type { DiagramHotspotItem } from "../../../types/learning";
import { resolveSafeMediaUrl } from "../../../lib/safeContent";

interface InteractiveDiagramProps {
  title: string;
  imageUrl?: string;
  caption?: string;
  hotspots: DiagramHotspotItem[];
}

export default function InteractiveDiagram({
  title,
  imageUrl,
  caption,
  hotspots,
}: InteractiveDiagramProps) {
  const [activeId, setActiveId] = useState<string>(hotspots[0]?.id ?? "");
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [imgFailed, setImgFailed] = useState<boolean>(false);
  const safeImgUrl = resolveSafeMediaUrl(imageUrl, "image");

  const activeHotspot = hotspots.find((h) => h.id === activeId) ?? hotspots[0] ?? null;

  return (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {title}
            </h4>
            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
              Nhấn vào các điểm đánh dấu để khám phá chi tiết thành phần
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomPercent((z) => Math.max(80, z - 20))}
            className="p-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
            aria-label="Thu nhỏ sơ đồ"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 text-xs font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => setZoomPercent((z) => Math.min(160, z + 20))}
            className="p-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
            aria-label="Phóng to sơ đồ"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div className="overflow-auto rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] custom-scrollbar">
        <div
          className="relative mx-auto min-h-[260px] transition-all duration-150"
          style={{ width: `${zoomPercent}%`, minWidth: "100%" }}
        >
          {safeImgUrl && !imgFailed ? (
            <img
              src={safeImgUrl}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-auto block object-contain max-h-[380px]"
            />
          ) : (
            <div className="w-full h-64 flex flex-col items-center justify-center gap-2 bg-[radial-gradient(#E7E5DB_1px,transparent_1px)] dark:bg-[radial-gradient(#2B3730_1px,transparent_1px)] [background-size:18px_18px]">
              <span className="text-xs font-medium text-[#858579] dark:text-[#9BA59B]">
                Sơ đồ điểm tương tác ({hotspots.length} điểm chú thích)
              </span>
            </div>
          )}

          {hotspots.map((spot, idx) => {
            const isSelected = spot.id === activeHotspot?.id;
            return (
              <button
                key={spot.id}
                type="button"
                onClick={() => setActiveId(spot.id)}
                style={{
                  left: `${spot.xPercent}%`,
                  top: `${spot.yPercent}%`,
                }}
                aria-label={`Điểm ${idx + 1}: ${spot.label}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full font-mono text-xs font-semibold flex items-center justify-center border transition-transform cursor-pointer ${
                  isSelected
                    ? "bg-[#087D60] border-white text-white scale-110 shadow-md z-10"
                    : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1] hover:scale-105"
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hotspot Detail */}
      {activeHotspot && (
        <div className="p-4 rounded-xl bg-[#E4EEE9]/60 dark:bg-[#23382E]/70 border border-[#087D60]/25 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
              {activeHotspot.label}
            </h5>
            <span className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
              ({activeHotspot.xPercent}%, {activeHotspot.yPercent}%)
            </span>
          </div>
          <p className="text-xs text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
            {activeHotspot.description}
          </p>
        </div>
      )}

      {caption && (
        <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] text-center">{caption}</p>
      )}
    </div>
  );
}
