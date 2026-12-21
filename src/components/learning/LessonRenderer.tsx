import React, { useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Info,
  Lightbulb,
  Video,
} from "lucide-react";
import type {
  CalloutSectionContent,
  ExampleSectionContent,
  FormulaSectionContent,
  HeadingSectionContent,
  ImageSectionContent,
  InteractiveSectionContent,
  LessonSectionItem,
  QuestionSectionContent,
  SummarySectionContent,
  TableSectionContent,
  TextSectionContent,
  VideoSectionContent,
} from "../../types/learning";
import {
  extractVideoEmbed,
  isSafeTextContent,
  resolveSafeMediaUrl,
  sanitizeDisplayText,
} from "../../lib/safeContent";
import FormulaExplorer from "./interactive/FormulaExplorer";
import ConceptCards from "./interactive/ConceptCards";
import StepByStepExample from "./interactive/StepByStepExample";
import QuickCheckBlock from "./interactive/QuickCheckBlock";
import InteractiveDiagram from "./interactive/InteractiveDiagram";
import FlashcardsDeck from "./interactive/FlashcardsDeck";
import MathFormulaBlock from "./interactive/MathFormulaBlock";

interface LessonRendererProps {
  section: LessonSectionItem;
  onQuickCheckAnswered?: (summary: { answeredCount: number; correctCount: number }) => void;
}

function ResilientLessonImage({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption?: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium text-[#858579] dark:text-[#9BA59B]">
        <ImageIcon className="w-4 h-4 text-[#087D60]" />
        <span>Hình ảnh minh họa</span>
      </div>
      <div className="rounded-xl overflow-hidden border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16]">
        {failed ? (
          <div className="h-52 w-full flex flex-col items-center justify-center gap-2 px-4 text-center bg-gradient-to-br from-[#E4EEE9] to-[#F5F3E8] dark:from-[#23382E] dark:to-[#18201B]">
            <ImageIcon className="w-7 h-7 text-[#087D60] dark:text-[#55C7A6]" />
            <p className="text-xs font-medium text-[#244B3B] dark:text-[#F1EFE6]">{alt}</p>
            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
              Hình minh họa hiện không thể tải trực tiếp từ nguồn.
            </p>
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full max-h-[440px] object-contain mx-auto block"
            loading="lazy"
          />
        )}
      </div>
      {caption && (
        <figcaption className="text-xs text-[#858579] dark:text-[#9BA59B] text-center">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export default function LessonRenderer({
  section,
  onQuickCheckAnswered,
}: LessonRendererProps) {
  const payload = (section.contentJson ?? {}) as Record<string, any>;

  const renderFallback = (message: string) => (
    <div className="p-4 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#9E382E]/30 text-xs text-[#9E382E] dark:text-[#F09A91] flex items-center gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );

  switch (section.sectionType) {
    case "TEXT": {
      const data = payload as Partial<TextSectionContent>;
      const heading = sanitizeDisplayText(data.heading);
      const paragraphs = Array.isArray(data.paragraphs)
        ? data.paragraphs.filter((p) => isSafeTextContent(p))
        : [];
      const bullets = Array.isArray(data.bullets)
        ? data.bullets.filter((b) => isSafeTextContent(b))
        : [];
      const note = sanitizeDisplayText(data.note);

      if (paragraphs.length === 0 && bullets.length === 0) {
        return renderFallback("Nội dung văn bản không hợp lệ hoặc đang được cập nhật.");
      }

      return (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 space-y-4">
          {heading && (
            <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {heading}
            </h3>
          )}
          <div className="space-y-3">
            {paragraphs.map((p, idx) => (
              <p
                key={idx}
                className="text-sm leading-[1.75] text-[#30342F] dark:text-[#E5E3DA]"
              >
                {p}
              </p>
            ))}
          </div>
          {bullets.length > 0 && (
            <ul className="space-y-2 pt-1">
              {bullets.map((b, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-sm leading-relaxed text-[#30342F] dark:text-[#E5E3DA]"
                >
                  <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#087D60] shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
          {note && (
            <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#858579] dark:text-[#9BA59B] flex items-start gap-2">
              <FileText className="w-4 h-4 text-[#087D60] shrink-0 mt-0.5" />
              <span>{note}</span>
            </div>
          )}
        </div>
      );
    }

    case "HEADING": {
      const data = payload as Partial<HeadingSectionContent>;
      const text = sanitizeDisplayText(data.text, section.title);
      const subtitle = sanitizeDisplayText(data.subtitle);
      const level = data.level ?? 2;
      const headingClass =
        level === 1
          ? "font-serif text-2xl font-bold text-[#244B3B] dark:text-[#F1EFE6]"
          : level === 2
            ? "font-serif text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]"
            : "font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]";

      return (
        <div className="pt-2 pb-1 border-b border-[#E7E5DB] dark:border-[#2B3730] space-y-1">
          <h3 className={headingClass}>{text}</h3>
          {subtitle && (
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">{subtitle}</p>
          )}
        </div>
      );
    }

    case "TABLE": {
      const data = payload as Partial<TableSectionContent>;
      const title = sanitizeDisplayText(data.title);
      const headers = Array.isArray(data.headers) ? data.headers : [];
      const rows = Array.isArray(data.rows) ? data.rows : [];
      const caption = sanitizeDisplayText(data.caption);

      if (headers.length === 0 || rows.length === 0) {
        return renderFallback("Dữ liệu bảng chưa được cấu hình đầy đủ.");
      }

      return (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
          {title && (
            <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {title}
            </h4>
          )}
          <div className="overflow-x-auto rounded-xl border border-[#E7E5DB] dark:border-[#2B3730]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F5F3E8] dark:bg-[#141A16] border-b border-[#E7E5DB] dark:border-[#2B3730]">
                  {headers.map((header, hIdx) => (
                    <th
                      key={hIdx}
                      className="px-3.5 py-2.5 font-semibold text-[#244B3B] dark:text-[#F1EFE6]"
                    >
                      {sanitizeDisplayText(header)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                {rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/40 transition-colors"
                  >
                    {headers.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3.5 py-2.5 text-[#30342F] dark:text-[#E5E3DA] tabular-nums"
                      >
                        {sanitizeDisplayText(row?.[cIdx] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {caption && (
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">{caption}</p>
          )}
        </div>
      );
    }

    case "QUESTION": {
      const data = payload as Partial<QuestionSectionContent>;
      if (!isSafeTextContent(data.prompt) || !isSafeTextContent(data.correctAnswer)) {
        return renderFallback("Câu hỏi ôn tập chưa có nội dung hoặc đáp án hợp lệ.");
      }
      return (
        <div className="space-y-2">
          {data.hint && (
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
              Gợi ý: {sanitizeDisplayText(data.hint)}
            </p>
          )}
          <QuickCheckBlock
            questions={[
              {
                id: section.id,
                questionType:
                  data.questionType === "true_false" || data.questionType === "short_answer"
                    ? data.questionType
                    : "multiple_choice",
                prompt: sanitizeDisplayText(data.prompt),
                options: Array.isArray(data.options) ? data.options : undefined,
                correctAnswer: sanitizeDisplayText(data.correctAnswer),
                explanation: sanitizeDisplayText(data.explanation, ""),
              },
            ]}
            onAnswered={onQuickCheckAnswered}
          />
        </div>
      );
    }

    case "FORMULA": {
      const data = payload as Partial<FormulaSectionContent>;
      if (!isSafeTextContent(data.latex)) {
        return renderFallback("Công thức không hợp lệ hoặc chưa được cấu hình.");
      }
      return (
        <FormulaExplorer
          data={{
            title: sanitizeDisplayText(data.title) || section.title,
            latex: data.latex,
            description: sanitizeDisplayText(data.description) || undefined,
            siUnit: sanitizeDisplayText(data.siUnit) || undefined,
            variables: Array.isArray(data.variables) ? data.variables : [],
            usageExample: data.usageExample,
          }}
        />
      );
    }

    case "IMAGE": {
      const data = payload as Partial<ImageSectionContent>;
      const safeUrl = resolveSafeMediaUrl(data.url, "image");
      const alt = sanitizeDisplayText(data.alt, section.title);
      const caption = sanitizeDisplayText(data.caption);

      if (!safeUrl) {
        return renderFallback("Đường dẫn hình ảnh không hợp lệ hoặc không thuộc nguồn HTTPS an toàn.");
      }

      return <ResilientLessonImage src={safeUrl} alt={alt} caption={caption} />;
    }

    case "VIDEO": {
      const data = payload as Partial<VideoSectionContent>;
      const embed = typeof data.url === "string" ? extractVideoEmbed(data.url) : null;
      const title = sanitizeDisplayText(data.title, section.title);
      const caption = sanitizeDisplayText(data.caption);
      const durationLabel = sanitizeDisplayText(data.durationLabel);

      if (!embed) {
        return renderFallback("Nguồn video không được hỗ trợ hoặc không đảm bảo an toàn HTTPS.");
      }

      return (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-[#087D60]" />
              <h4 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                {title}
              </h4>
            </div>
            {durationLabel && (
              <span className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                Thời lượng: {durationLabel}
              </span>
            )}
          </div>

          <div className="aspect-video w-full rounded-xl overflow-hidden border border-[#E7E5DB] dark:border-[#2B3730] bg-black">
            {embed.type === "video" ? (
              <video controls className="w-full h-full" preload="metadata">
                <source src={embed.srcUrl} />
                Trình duyệt không hỗ trợ phát video trực tiếp.
              </video>
            ) : (
              <iframe
                src={embed.embedUrl}
                title={title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-none"
              />
            )}
          </div>

          {caption && (
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">{caption}</p>
          )}
        </div>
      );
    }

    case "EXAMPLE": {
      const data = payload as Partial<ExampleSectionContent>;
      if (!isSafeTextContent(data.problemStatement) || !Array.isArray(data.steps)) {
        return renderFallback("Cấu trúc ví dụ minh họa chưa hợp lệ.");
      }
      return (
        <StepByStepExample
          data={{
            problemTitle: sanitizeDisplayText(data.problemTitle) || section.title,
            problemStatement: data.problemStatement,
            givenData: Array.isArray(data.givenData) ? data.givenData : [],
            steps: data.steps,
            finalAnswer: sanitizeDisplayText(data.finalAnswer, ""),
            commonMistake: sanitizeDisplayText(data.commonMistake) || undefined,
          }}
        />
      );
    }

    case "CALLOUT": {
      const data = payload as Partial<CalloutSectionContent>;
      const variant = data.variant ?? "remember";
      const title = sanitizeDisplayText(data.title, section.title);
      const body = sanitizeDisplayText(data.body);
      const bullets = Array.isArray(data.bullets)
        ? data.bullets.filter((b) => isSafeTextContent(b))
        : [];

      const variantStyles: Record<
        CalloutSectionContent["variant"],
        { wrapper: string; iconWrap: string; icon: React.ReactNode; label: string }
      > = {
        remember: {
          wrapper: "bg-[#E4EEE9]/70 dark:bg-[#23382E]/80 border-[#087D60]/30",
          iconWrap: "bg-[#087D60] text-white",
          icon: <BookmarkCheck className="w-4 h-4" />,
          label: "Ghi nhớ trọng tâm",
        },
        key_point: {
          wrapper: "bg-[#E4EEE9]/70 dark:bg-[#23382E]/80 border-[#087D60]/30",
          iconWrap: "bg-[#244B3B] text-white",
          icon: <Lightbulb className="w-4 h-4" />,
          label: "Điểm mấu chốt",
        },
        note: {
          wrapper: "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730]",
          iconWrap: "bg-[#F5F3E8] dark:bg-[#141A16] text-[#087D60]",
          icon: <Info className="w-4 h-4" />,
          label: "Lưu ý mở rộng",
        },
        warning: {
          wrapper: "bg-[#F6EEDF] dark:bg-[#2B2418] border-[#DFC99B] dark:border-[#4B3D24]",
          iconWrap: "bg-[#7A5418] text-white",
          icon: <AlertTriangle className="w-4 h-4" />,
          label: "Cảnh báo nhầm lẫn",
        },
      };

      const style = variantStyles[variant] ?? variantStyles.remember;

      return (
        <div className={`rounded-2xl border p-5 space-y-3 ${style.wrapper}`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${style.iconWrap}`}>
              {style.icon}
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                {style.label}
              </div>
              <h4 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                {title}
              </h4>
            </div>
          </div>

          {body && (
            <p className="text-sm leading-relaxed text-[#30342F] dark:text-[#E5E3DA]">
              {body}
            </p>
          )}

          {bullets.length > 0 && (
            <ul className="space-y-1.5 text-xs text-[#30342F] dark:text-[#E5E3DA]">
              {bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#087D60] shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }

    case "INTERACTIVE": {
      const data = payload as Partial<InteractiveSectionContent>;
      const instructions = sanitizeDisplayText(data.instructions);

      return (
        <div className="space-y-3">
          {instructions && (
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">{instructions}</p>
          )}
          {data.widgetType === "formula_explorer" && data.formulaExplorer && (
            <FormulaExplorer data={data.formulaExplorer} />
          )}
          {data.widgetType === "concept_cards" && data.conceptCards && (
            <ConceptCards cards={data.conceptCards} />
          )}
          {data.widgetType === "step_example" && data.stepExample && (
            <StepByStepExample data={data.stepExample} />
          )}
          {data.widgetType === "quick_check" && data.quickCheck && (
            <QuickCheckBlock
              questions={data.quickCheck}
              onAnswered={onQuickCheckAnswered}
            />
          )}
          {data.widgetType === "interactive_diagram" && data.diagram && (
            <InteractiveDiagram
              title={data.diagram.title}
              imageUrl={data.diagram.imageUrl}
              caption={data.diagram.caption}
              hotspots={data.diagram.hotspots}
            />
          )}
          {data.widgetType === "flashcards" && data.flashcards && (
            <FlashcardsDeck cards={data.flashcards} />
          )}
        </div>
      );
    }

    case "SUMMARY": {
      const data = payload as Partial<SummarySectionContent>;
      const heading = sanitizeDisplayText(data.heading, "Tổng kết kiến thức trọng tâm");
      const takeaways = Array.isArray(data.keyTakeaways)
        ? data.keyTakeaways.filter((t) => isSafeTextContent(t))
        : [];
      const keyConcepts = Array.isArray(data.keyConcepts)
        ? data.keyConcepts.filter((concept) => isSafeTextContent(concept))
        : [];
      const formulas = Array.isArray(data.importantFormulas) ? data.importantFormulas : [];
      const nextFocus = sanitizeDisplayText(data.nextFocus);

      return (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#087D60]" />
            <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              {heading}
            </h3>
          </div>

          {keyConcepts.length > 0 && (
           <div className="space-y-2">
             <div className="text-xs font-semibold uppercase tracking-wider text-[#858579]">
               Khái niệm quan trọng
             </div>
             <div className="flex flex-wrap gap-2">
               {keyConcepts.map((concept, idx) => (
                 <span
                   key={idx}
                   className="px-2.5 py-1 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1]"
                 >
                   {concept}
                 </span>
               ))}
             </div>
           </div>
          )}

          <ul className="space-y-2.5">
            {takeaways.map((item, idx) => (
              <li
                key={idx}
                className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-sm text-[#30342F] dark:text-[#E5E3DA] flex items-start gap-2.5"
              >
                <span className="font-mono text-xs font-semibold text-[#087D60] mt-0.5">
                  {String(idx + 1).padStart(2, "0")}.
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {formulas.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#858579]">
                Công thức cần ghi nhớ
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {formulas.map((f, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#E4EEE9]/50 dark:bg-[#23382E]/60 border border-[#087D60]/25 space-y-1.5"
                  >
                    <div className="text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1]">
                      {f.label}
                    </div>
                    <MathFormulaBlock latex={f.latex} displayMode={false} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {nextFocus && (
            <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#E5E3DA]">
              <span className="font-semibold text-[#087D60] dark:text-[#55C7A6]">
                Bước tiếp theo gợi ý:{" "}
              </span>
              {nextFocus}
            </div>
          )}
        </div>
      );
    }

    default:
      return renderFallback(`Loại section "${String(section.sectionType)}" chưa được hỗ trợ.`);
  }
}
