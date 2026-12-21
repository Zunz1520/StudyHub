import React, { useState } from "react";
import { AlertCircle, BookCheck, BrainCircuit, Send, Sparkles } from "lucide-react";
import { learningApi, type LessonAiTutorResponse } from "../../lib/learningApi";
import type { LessonAiLearningMode } from "../../types/learning";
import type { SourceMode } from "../../lib/tutorApi";

interface LessonAiTutorPanelProps {
  subjectId: string;
  curriculumId: string;
  chapterId: string | null;
  lessonId: string;
  lessonTitle: string;
  currentSectionId: string | null;
  currentSectionTitle: string | null;
  currentTopicId: string;
}

interface ChatItem {
  role: "user" | "assistant";
  content: string;
  sources?: LessonAiTutorResponse["resolvedSources"];
  guidingQuestion?: string | null;
}

const LEARNING_MODES: Array<{ id: LessonAiLearningMode; label: string }> = [
  { id: "explain", label: "Giải thích mục này" },
  { id: "hint", label: "Gợi ý từng bước" },
  { id: "socratic", label: "Hỏi đáp Socratic" },
  { id: "example", label: "Ví dụ tương tự" },
  { id: "practice", label: "Bài tập luyện nhanh" },
];

export default function LessonAiTutorPanel({
  subjectId,
  curriculumId,
  chapterId,
  lessonId,
  lessonTitle,
  currentSectionId,
  currentSectionTitle,
  currentTopicId,
}: LessonAiTutorPanelProps) {
  const [learningMode, setLearningMode] = useState<LessonAiLearningMode>("explain");
  const [sourceMode, setSourceMode] = useState<SourceMode>("tutor");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryRequest, setRetryRequest] = useState<{
    prompt: string;
    mode: LessonAiLearningMode;
  } | null>(null);

  const sendPrompt = async (promptText: string, modeOverride?: LessonAiLearningMode) => {
    const activeMode = modeOverride ?? learningMode;
    const clean = promptText.trim();
    if (!clean) return;

    setMessages((prev) => [...prev, { role: "user", content: clean }]);
    setInput("");
    setSending(true);
    setError(null);
    setRetryRequest(null);

    try {
      const res = await learningApi.askLessonTutor({
        subjectId,
        curriculumId,
        chapterId,
        lessonId,
        currentSectionId,
        currentTopicId,
        learningMode: activeMode,
        sourceMode,
        message: clean,
        conversationId,
      });
      if (res.conversationId) {
        setConversationId(res.conversationId);
      }

      const content =
        activeMode === "hint"
          ? res.hint || res.answer || "Chưa có gợi ý trả về."
          : res.answer || "Chưa có nội dung phản hồi.";

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content,
          sources: res.resolvedSources ?? [],
          guidingQuestion: res.guidingQuestion ?? res.suggestedQuestion ?? null,
        },
      ]);
    } catch {
      setError("AI Tutor hiện chưa thể trả lời. Vui lòng thử lại.");
      setRetryRequest({ prompt: clean, mode: activeMode });
    } finally {
      setSending(false);
    }
  };

  const quickActions: Array<{ label: string; mode: LessonAiLearningMode; prompt: string }> = [
    {
      label: "Giải thích mục đang xem",
      mode: "explain",
      prompt: `Hãy giải thích rõ ràng và dễ hiểu mục "${currentSectionTitle || lessonTitle}".`,
    },
    {
      label: "Cho ví dụ tương tự",
      mode: "example",
      prompt: `Hãy đưa một ví dụ minh họa tương tự cho phần "${currentSectionTitle || lessonTitle}".`,
    },
    {
      label: "Luyện tập nhanh",
      mode: "practice",
      prompt: `Hãy ra một câu hỏi luyện tập vừa sức về "${currentSectionTitle || lessonTitle}".`,
    },
  ];

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Lesson Context Indicator */}
      <div className="p-3 rounded-xl bg-[#E4EEE9]/60 dark:bg-[#23382E]/70 border border-[#087D60]/25 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
          <BrainCircuit className="w-3.5 h-3.5 text-[#087D60]" />
          <span>AI Tutor bám sát bài học</span>
        </div>
        <p className="text-[11px] text-[#30342F] dark:text-[#D9DDD8] truncate">
          {subjectId} · {currentSectionTitle || lessonTitle}
        </p>
      </div>

      {/* Mode & Source Controls */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {LEARNING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setLearningMode(m.id)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                learningMode === m.id
                  ? "bg-[#087D60] border-[#087D60] text-white"
                  : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#E5E3DA]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          value={sourceMode}
          onChange={(e) => setSourceMode(e.target.value as SourceMode)}
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] text-[#30342F] dark:text-[#F1EFE6] outline-none"
        >
          <option value="grounded">Chỉ dựa trên học liệu đã duyệt (Grounded)</option>
          <option value="tutor">Học liệu đã duyệt + Giải thích sư phạm (Tutor)</option>
          <option value="general">Bổ sung kiến thức chuẩn hóa</option>
        </select>
      </div>

      {/* Quick Context Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {quickActions.map((qa) => (
          <button
            key={qa.label}
            type="button"
            disabled={sending}
            onClick={() => {
              setLearningMode(qa.mode);
              sendPrompt(qa.prompt, qa.mode);
            }}
            className="px-2.5 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-[11px] text-[#244B3B] dark:text-[#D5EBE1] inline-flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-[#087D60]" />
            <span>{qa.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] text-xs text-[#9E382E] dark:text-[#F09A91] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-2">
            <p>{error}</p>
            {retryRequest && (
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendPrompt(retryRequest.prompt, retryRequest.mode)}
                className="font-semibold underline underline-offset-2 disabled:opacity-50"
              >
                Thử lại
              </button>
            )}
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 min-h-[200px] max-h-[340px] overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
        {messages.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#858579] dark:text-[#9BA59B] text-center">
            Chọn nút tác vụ nhanh hoặc đặt câu hỏi về phần bạn đang học. AI sẽ chỉ trích dẫn nguồn tài liệu đã được duyệt.
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl text-xs leading-relaxed space-y-2 ${
                msg.role === "user"
                  ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#F1EFE6] ml-4"
                  : "bg-[#FCFCF9] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#E5E3DA]"
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.content}</div>

              {msg.role === "assistant" && msg.guidingQuestion && (
                <div className="p-2 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] text-[11px] text-[#244B3B] dark:text-[#D5EBE1]">
                  <strong>Gợi mở tiếp:</strong> {msg.guidingQuestion}
                </div>
              )}

              {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                <div className="pt-1 border-t border-[#E7E5DB] dark:border-[#2B3730] text-[10px] text-[#858579] dark:text-[#9BA59B] space-y-1">
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-1 font-semibold text-[#087D60] dark:text-[#55C7A6]">
                      <BookCheck className="w-3 h-3" />
                      <span>Trích nguồn học liệu đã duyệt ({msg.sources.length})</span>
                    </div>
                    {msg.sources.slice(0, 3).map((src, sIdx) => (
                      <div key={sIdx} className="truncate">
                        • {src.title}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="flex items-center gap-2 pt-1"
      >
        <input
          type="text"
          value={input}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Đặt câu hỏi về mục bài học này..."
          className="flex-1 px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white cursor-pointer"
          aria-label="Gửi câu hỏi tới AI Tutor"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
