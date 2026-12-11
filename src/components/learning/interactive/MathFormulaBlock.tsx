import React, { useMemo } from "react";
import katex from "katex";
import { isSafeTextContent } from "../../../lib/safeContent";

interface MathFormulaBlockProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export default function MathFormulaBlock({
  latex,
  displayMode = true,
  className = "",
}: MathFormulaBlockProps) {
  const rendered = useMemo(() => {
    if (!isSafeTextContent(latex)) {
      return { ok: false as const, html: "" };
    }
    try {
      const html = katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      return { ok: true as const, html };
    } catch {
      return { ok: false as const, html: "" };
    }
  }, [latex, displayMode]);

  if (!rendered.ok) {
    return (
      <code className={`font-mono text-xs text-[#9E382E] dark:text-[#F09A91] ${className}`}>
        {isSafeTextContent(latex) ? latex : "[Công thức không hợp lệ]"}
      </code>
    );
  }

  return (
    <div
      className={`overflow-x-auto custom-scrollbar text-[#244B3B] dark:text-[#F1EFE6] ${className}`}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
}
