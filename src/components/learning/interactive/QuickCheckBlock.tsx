import React, { useState } from "react";
import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import type { QuickCheckQuestionItem } from "../../../types/learning";

interface QuickCheckBlockProps {
  questions: QuickCheckQuestionItem[];
  onAnswered?: (summary: { answeredCount: number; correctCount: number }) => void;
}

export default function QuickCheckBlock({ questions, onAnswered }: QuickCheckBlockProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  if (!questions || questions.length === 0) return null;

  const isAnswerCorrect = (q: QuickCheckQuestionItem, userAns: string) => {
    const cleanUser = userAns.trim().toLowerCase();
    const cleanTarget = q.correctAnswer.trim().toLowerCase();
    return cleanUser.length > 0 && cleanUser === cleanTarget;
  };

  const handleCheck = (q: QuickCheckQuestionItem) => {
    const nextChecked = { ...checked, [q.id]: true };
    setChecked(nextChecked);
    if (onAnswered) {
      const answeredItems = questions.filter((item) => nextChecked[item.id]);
      const correctCount = answeredItems.filter((item) =>
        isAnswerCorrect(item, answers[item.id] ?? "")
      ).length;
      onAnswered({ answeredCount: answeredItems.length, correctCount });
    }
  };

  const handleReset = (qId: string) => {
    setAnswers((prev) => {
      const copy = { ...prev };
      delete copy[qId];
      return copy;
    });
    setChecked((prev) => {
      const copy = { ...prev };
      delete copy[qId];
      return copy;
    });
  };

  return (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] flex items-center justify-center">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Kiểm tra nhanh trong bài học
            </h4>
            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
              Tự kiểm tra hiểu bài tức thì · Không làm thay đổi điểm Chẩn đoán năng lực chính thức
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {questions.map((q, idx) => {
          const userVal = answers[q.id] ?? "";
          const isChecked = Boolean(checked[q.id]);
          const correct = isChecked && isAnswerCorrect(q, userVal);

          return (
            <div
              key={q.id}
              className="p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-3"
            >
              <div className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] leading-relaxed">
                <span className="font-mono font-semibold text-[#087D60] dark:text-[#55C7A6] mr-1.5">
                  Câu {idx + 1}.
                </span>
                {q.prompt}
              </div>

              {q.questionType === "short_answer" || !q.options || q.options.length === 0 ? (
                <input
                  type="text"
                  value={userVal}
                  disabled={isChecked}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Nhập câu trả lời của bạn..."
                  className="w-full px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
                />
              ) : (
                <div className="space-y-1.5">
                  {q.options.map((opt) => {
                    const selected = userVal === opt.id || userVal === opt.label;
                    const isCorrectOpt =
                      opt.id.toLowerCase() === q.correctAnswer.trim().toLowerCase() ||
                      opt.label.toLowerCase() === q.correctAnswer.trim().toLowerCase();

                    let optionStyle =
                      "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]";
                    if (isChecked) {
                      if (isCorrectOpt) {
                        optionStyle =
                          "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1] font-medium";
                      } else if (selected && !isCorrectOpt) {
                        optionStyle =
                          "bg-[#F9E8E6] dark:bg-[#35201E] border-[#9E382E] text-[#9E382E] dark:text-[#F09A91]";
                      }
                    } else if (selected) {
                      optionStyle =
                        "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1] font-medium";
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isChecked}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${optionStyle}`}
                      >
                        <span className="font-mono font-semibold shrink-0">{opt.label}.</span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {!isChecked ? (
                  <button
                    type="button"
                    disabled={!userVal.trim()}
                    onClick={() => handleCheck(q)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium cursor-pointer transition-colors"
                  >
                    Kiểm tra đáp án
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleReset(q.id)}
                    className="px-3 py-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Làm lại câu này</span>
                  </button>
                )}
              </div>

              {isChecked && (
                <div
                  className={`p-3 rounded-xl border text-xs space-y-1 ${
                    correct
                      ? "bg-[#E4EEE9]/80 dark:bg-[#23382E]/80 border-[#087D60]/30 text-[#244B3B] dark:text-[#D5EBE1]"
                      : "bg-[#F9E8E6]/80 dark:bg-[#35201E]/80 border-[#9E382E]/30 text-[#9E382E] dark:text-[#F09A91]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {correct ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Chính xác!</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>Chưa chính xác · Đáp án đúng: {q.correctAnswer}</span>
                      </>
                    )}
                  </div>
                  <p className="text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
                    {q.explanation}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
