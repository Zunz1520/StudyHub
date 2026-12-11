import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import { localDataProvider } from "../../data/LocalDataProvider";
import type {
  DemoAssessmentAttempt,
  DemoAssessmentDefinition,
  DemoQuestionItem,
} from "../../data/demoTypes";

interface DiagnosticQuizModalProps {
  assessmentId: string;
  onClose: () => void;
  onCompleted: (attempt: DemoAssessmentAttempt) => void;
  onOpenLearningPath?: () => void;
}

export default function DiagnosticQuizModal({
  assessmentId,
  onClose,
  onCompleted,
  onOpenLearningPath,
}: DiagnosticQuizModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<DemoAssessmentDefinition | null>(null);
  const [questions, setQuestions] = useState<DemoQuestionItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DemoAssessmentAttempt | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    localDataProvider
      .getAssessmentForTaking(assessmentId)
      .then((res) => {
        if (!active) return;
        setAssessment(res.assessment);
        setQuestions(res.questions);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || "Không thể tải đề kiểm tra.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assessmentId]);

  useEffect(() => {
    if (loading || result || questions.length === 0) return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, questions.length, result]);

  const answeredCount = questions.filter((q) => (answers[q.id] ?? "").trim().length > 0).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessment || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const attempt = await localDataProvider.submitAssessmentAttempt({
        assessmentId: assessment.id,
        answers: questions.map((q) => ({
          questionId: q.id,
          userAnswer: answers[q.id] ?? "",
        })),
        durationSeconds: Math.max(10, elapsedSeconds),
      });
      setResult(attempt);
      onCompleted(attempt);
    } catch (err: any) {
      setError(err?.message || "Không thể chấm điểm bài làm.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90vh] rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
              {assessment ? `${assessment.subject} · Lớp ${assessment.grade}` : "Đánh giá kiến thức"}
            </div>
            <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
              {assessment?.title ?? "Đang tải bài kiểm tra..."}
            </h3>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!result && questions.length > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-mono tabular-nums text-[#30342F] dark:text-[#E5E3DA] inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#087D60]" />
                <span>
                  {String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:
                  {String(elapsedSeconds % 60).padStart(2, "0")}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] text-[#858579] cursor-pointer"
              aria-label="Đóng cửa sổ làm bài"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 custom-scrollbar space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-[#858579]">
              <Loader2 className="w-6 h-6 animate-spin text-[#087D60]" />
              <span>Đang chuẩn bị bộ câu hỏi chẩn đoán...</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] text-xs text-[#9E382E] dark:text-[#F09A91] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : result ? (
            <div className="space-y-5">
              {/* Result Summary Banner */}
              <div className="rounded-2xl bg-[#E4EEE9]/70 dark:bg-[#23382E]/80 border border-[#087D60]/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
                      Kết quả chẩn đoán kiến thức
                    </div>
                    <h4 className="font-serif text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      Đạt {result.score}/{result.maxScore} câu ({result.scorePercent}%)
                    </h4>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                    Thời gian: {Math.max(1, Math.round(result.durationSeconds / 60))} phút
                  </div>
                </div>
                <p className="text-xs text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
                  {result.report.summary}
                </p>

                {result.report.weak_nodes.length > 0 && (
                  <div className="pt-2 border-t border-[#087D60]/20 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#9E382E] dark:text-[#F09A91]">
                      Lỗ hổng kiến thức cần củng cố:
                    </div>
                    {result.report.weak_nodes.map((wn) => (
                      <div
                        key={wn.knowledge_node_id}
                        className="text-xs text-[#30342F] dark:text-[#E5E3DA] flex items-center justify-between gap-2"
                      >
                        <span>• {wn.title}</span>
                        <span className="font-mono font-semibold text-[#9E382E]">
                          {wn.mastery_score}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {result.report.error_patterns && result.report.error_patterns.length > 0 && (
                  <div className="pt-2 border-t border-[#087D60]/20 space-y-1">
                    <div className="text-[11px] font-semibold text-[#9A6B21] dark:text-[#E9BE73]">
                      Mẫu lỗi thường gặp được phát hiện:
                    </div>
                    {result.report.error_patterns.map((ep, idx) => (
                      <p key={idx} className="text-xs text-[#30342F] dark:text-[#D9DDD8]">
                        • {ep.description} ({ep.evidence_count} câu)
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Per-question graded breakdown */}
              <div className="space-y-3">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-[#858579]">
                  Đáp án & Giải thích chi tiết từng câu
                </h5>
                {questions.map((q, idx) => {
                  const graded = result.answers.find((a) => a.questionId === q.id);
                  const isCorrect = Boolean(graded?.isCorrect);
                  return (
                    <div
                      key={q.id}
                      className={`p-4 rounded-xl border space-y-2 ${
                        isCorrect
                          ? "bg-[#E4EEE9]/35 dark:bg-[#1B2B23] border-[#087D60]/30"
                          : "bg-[#F9E8E6]/45 dark:bg-[#2F1D1B]/60 border-[#9E382E]/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                          Câu {idx + 1}: {q.prompt}
                        </p>
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[#9E382E] shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#858579] dark:text-[#9BA59B]">
                        Bạn chọn: <strong>{graded?.userAnswer || "Bỏ trống"}</strong> · Đáp án đúng:{" "}
                        <strong className="text-[#087D60] dark:text-[#55C7A6]">
                          {q.correctAnswer}
                        </strong>
                      </div>
                      <p className="text-xs text-[#30342F] dark:text-[#E5E3DA] leading-relaxed">
                        <strong>Giải thích:</strong> {q.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <form id="diagnostic-quiz-form" onSubmit={handleSubmit} className="space-y-5">
              <div className="text-xs text-[#858579] dark:text-[#9BA59B] flex items-center justify-between">
                <span>
                  {assessment?.description ||
                    "Hoàn thành các câu hỏi bên dưới để AI chấm điểm và cập nhật bản đồ tri thức."}
                </span>
                <span className="font-mono tabular-nums shrink-0 ml-2">
                  Đã trả lời {answeredCount}/{questions.length}
                </span>
              </div>

              {questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="p-4 rounded-2xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-[#244B3B] dark:text-[#F1EFE6]">
                      <span className="font-mono text-[#087D60] mr-1.5">Câu {idx + 1}.</span>
                      {q.prompt}
                    </p>
                    <span className="text-[10px] font-mono text-[#858579] shrink-0">
                      {q.questionType === "true_false"
                        ? "Đúng/Sai"
                        : q.questionType === "short_answer"
                          ? "Trả lời ngắn"
                          : "Trắc nghiệm"}
                    </span>
                  </div>

                  {q.questionType === "short_answer" ? (
                    <input
                      type="text"
                      value={answers[q.id] ?? ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Nhập đáp án ngắn gọn (ví dụ: 20 hoặc 0.1)..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-mono text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const selected = answers[q.id] === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                            }
                            className={`p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer flex items-start gap-2 ${
                              selected
                                ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#F1EFE6] font-semibold"
                                : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#E5E3DA] hover:border-[#087D60]/50"
                            }`}
                          >
                            <span className="font-mono text-[#087D60] shrink-0">
                              {opt.label}.
                            </span>
                            <span>{opt.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.hint && (
                    <p className="text-[11px] text-[#858579] inline-flex items-center gap-1">
                      <HelpCircle className="w-3 h-3" />
                      <span>Gợi ý: {q.hint}</span>
                    </p>
                  )}
                </div>
              ))}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-3 shrink-0 bg-[#FCFCF9] dark:bg-[#1E2721]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer"
          >
            {result ? "Đóng kết quả" : "Hủy làm bài"}
          </button>

          {result ? (
            onOpenLearningPath && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLearningPath();
                }}
                className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Xem lộ trình khắc phục</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )
          ) : (
            <button
              type="submit"
              form="diagnostic-quiz-form"
              disabled={submitting || questions.length === 0}
              className="px-5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              {submitting ? "Đang chấm điểm..." : "Nộp bài & Chẩn đoán"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
