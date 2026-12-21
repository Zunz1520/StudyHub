import { apiFetch } from "./apiClient";
import { callHybridAiEngine } from "../ai/hybridAiClient";
import { isDemoDataModeActive } from "../data/DataMigrationAdapter";
import { localDataProvider } from "../data/LocalDataProvider";
import type { AiIntentType, DemoAiChatMessage, DemoAiConversationRecord } from "../data/demoTypes";

export type TutorMode = "tutor" | "socratic" | "explain" | "practice" | "general";
export type SourceMode = "grounded" | "tutor" | "general";
export type EvidenceStatus = "supported" | "partially_supported" | "no_sources";
export type AnswerType = "source_based" | "supplementary" | "mixed";

export interface ResolvedSourceCitation {
  chunkId: string;
  title: string;
  curriculumTitle: string;
  sourceReference: string | null;
  reason: string;
}

export interface PracticeItem {
  practiceId: string;
  questionType: "multiple_choice" | "true_false" | "short_answer";
  difficulty: "easy" | "medium" | "hard";
  questionText: string;
  options: Array<{ id: string; label: string; text: string }>;
  hint: string | null;
}

export interface SocraticStepInfo {
  currentStep: number;
  maxSteps: number;
  currentObjective: string;
  tutorStrategy: string;
  nextSuggestedAction: string;
}

export interface ExplanationBlocks {
  concept?: string;
  formula?: string;
  variables?: string;
  unit?: string;
  commonMistakes?: string;
  knowledgeCheck?: string;
}

export interface TutorChatResponse {
  conversationId: string;
  mode: TutorMode;
  sourceMode: SourceMode;
  answer: string;
  evidenceStatus: EvidenceStatus;
  answerType: AnswerType;
  aiEngineMode?: "live_gemini" | "local_fallback";
  sourceAttribution?: string;
  intent?: AiIntentType;
  resolvedSources: ResolvedSourceCitation[];
  relatedTopics: string[];
  suggestedQuestion: string | null;
  socraticStep?: SocraticStepInfo | null;
  explanationBlocks?: ExplanationBlocks | null;
  practiceItem?: PracticeItem | null;
  studentContextSummary?: {
    subject: string;
    grade: number | null;
    topicMasteryStatus: "assessed" | "not_assessed";
    currentLessonTitle: string | null;
    knowledgeGapsCount: number;
  };
}

export interface TutorConversationSummary {
  id: string;
  title: string;
  subject_id: string;
  grade: number | null;
  mode?: TutorMode;
  source_mode?: SourceMode;
  lesson_id?: string | null;
  topic_title?: string | null;
  updated_at: string;
}

const demoPracticeAnswers = new Map<
  string,
  { correctAnswer: string; explanation: string }
>();

export const tutorApi = {
  async sendTutorMessage(payload: {
    message: string;
    conversationId?: string | null;
    mode: TutorMode;
    sourceMode: SourceMode;
    subject?: string;
    grade?: number | null;
    textbookSeries: string;
    lessonId?: string | null;
    topicTitle?: string | null;
    ocrText?: string;
    imageBase64?: string;
    imageMimeType?: string;
    difficulty?: "easy" | "medium" | "hard";
    intentOverride?: AiIntentType;
  }): Promise<TutorChatResponse> {
    if (isDemoDataModeActive()) {
      const hybrid = await callHybridAiEngine({
        prompt: payload.message,
        subject: payload.subject,
        grade: payload.grade ?? undefined,
        mode: payload.mode,
        sourceMode: payload.sourceMode,
        lessonId: payload.lessonId ?? null,
        topicTitle: payload.topicTitle ?? null,
        documentText: payload.ocrText,
        intentOverride: payload.intentOverride,
      });

      const convId =
        payload.conversationId ||
        `demo-conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existingConvs = await localDataProvider.listAiConversations();
      const existing = existingConvs.find((c) => c.id === convId);
      const now = new Date().toISOString();

      const userMsg: DemoAiChatMessage = {
        id: `msg-u-${Date.now()}`,
        role: "user",
        content: payload.message,
        createdAt: now,
      };
      const assistantMsg: DemoAiChatMessage = {
        id: `msg-a-${Date.now() + 1}`,
        role: "assistant",
        content: hybrid.answer,
        intent: hybrid.intent,
        aiEngineMode: hybrid.aiEngineMode,
        sourceAttribution: hybrid.sourceAttribution,
        evidenceStatus: hybrid.evidenceStatus,
        citations: hybrid.citations,
        createdAt: now,
      };

      const convRecord: DemoAiConversationRecord = {
        id: convId,
        profileId: existing?.profileId ?? "demo-profile-main",
        title: existing?.title ?? (payload.message.slice(0, 48) || "Cuộc trò chuyện AI"),
        subject: payload.subject,
        grade: payload.grade ?? null,
        mode: payload.mode,
        sourceMode: payload.sourceMode,
        lessonId: payload.lessonId ?? null,
        topicTitle: payload.topicTitle ?? null,
        messages: [...(existing?.messages ?? []), userMsg, assistantMsg],
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        origin: "user",
      };
      await localDataProvider.saveAiConversation(convRecord);

      let practiceItem: PracticeItem | null = null;
      if (payload.mode === "practice" && hybrid.generatedQuiz?.[0]) {
        const q = hybrid.generatedQuiz[0];
        const pid = `demo-prac-${Date.now()}`;
        demoPracticeAnswers.set(pid, {
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
        });
        practiceItem = {
          practiceId: pid,
          questionType: q.questionType,
          difficulty: payload.difficulty ?? "medium",
          questionText: q.prompt,
          options: q.options,
          hint: "Đọc kỹ dữ kiện và đối chiếu với kiến thức trọng tâm.",
        };
      }

      return {
        conversationId: convId,
        mode: payload.mode,
        sourceMode: payload.sourceMode,
        answer: hybrid.answer,
        evidenceStatus: hybrid.evidenceStatus,
        answerType:
          hybrid.evidenceStatus === "no_sources"
            ? "supplementary"
            : hybrid.aiEngineMode === "live_gemini"
              ? "mixed"
              : "source_based",
        aiEngineMode: hybrid.aiEngineMode,
        sourceAttribution: hybrid.sourceAttribution,
        intent: hybrid.intent,
        resolvedSources: hybrid.citations,
        relatedTopics: hybrid.relatedTopics,
        suggestedQuestion: hybrid.suggestedQuestion,
        socraticStep:
          payload.mode === "socratic"
            ? {
                currentStep: Math.min(4, Math.ceil(convRecord.messages.length / 2)),
                maxSteps: 4,
                currentObjective: "Phân tích dữ kiện & chọn phương pháp phù hợp",
                tutorStrategy: "Dẫn dắt từng bước bằng câu hỏi gợi mở",
                nextSuggestedAction: "Trả lời câu hỏi gợi ý bên dưới để bước tiếp",
              }
            : null,
        practiceItem,
      };
    }

    const endpoint =
      payload.mode === "explain"
        ? "/api/ai/tutor/explain"
        : payload.mode === "practice"
          ? "/api/ai/tutor/practice"
          : "/api/ai/tutor/chat";

    return apiFetch<TutorChatResponse>(endpoint, {
      method: "POST",
      body: JSON.stringify(payload),
      defaultErrorMessage: "Vui lòng đăng nhập tài khoản để sử dụng AI Tutor và lưu lịch sử học tập.",
    });
  },

  async requestHint(payload: {
    question: string;
    studentAttempt?: string;
    subject: string;
    grade?: number | null;
    lessonId?: string | null;
  }): Promise<{
    hint: string;
    guidingQuestion: string | null;
    evidenceStatus: EvidenceStatus;
    resolvedSources: ResolvedSourceCitation[];
  }> {
    if (isDemoDataModeActive()) {
      const hybrid = await callHybridAiEngine({
        prompt: `Gợi ý từng bước (không giải trọn vẹn): ${payload.question}. Học sinh thử: ${payload.studentAttempt ?? "chưa có"}`,
        subject: payload.subject,
        grade: payload.grade ?? undefined,
        mode: "hint",
        lessonId: payload.lessonId ?? null,
      });
      return {
        hint: hybrid.answer,
        guidingQuestion: hybrid.suggestedQuestion,
        evidenceStatus: hybrid.evidenceStatus,
        resolvedSources: hybrid.citations,
      };
    }
    return apiFetch("/api/ai/tutor/hint", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async verifyPracticeAnswer(payload: {
    practiceId: string;
    answer: string;
  }): Promise<{
    practiceId: string;
    isCorrect: boolean;
    correctAnswer: string;
    explanation: string;
    note: string;
  }> {
    if (isDemoDataModeActive()) {
      const saved = demoPracticeAnswers.get(payload.practiceId);
      const normUser = payload.answer.trim().toLowerCase();
      const normCorrect = (saved?.correctAnswer ?? "").trim().toLowerCase();
      const isCorrect = Boolean(normUser && normUser === normCorrect);
      return {
        practiceId: payload.practiceId,
        isCorrect,
        correctAnswer: saved?.correctAnswer ?? "A",
        explanation: saved?.explanation ?? "Đã đối chiếu với đáp án chuẩn.",
        note: isCorrect ? "Chính xác! Tiếp tục phát huy nhé." : "Hãy xem lại giải thích để củng cố kiến thức.",
      };
    }
    return apiFetch("/api/ai/tutor/practice/verify", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async submitFeedback(payload: {
    conversationId?: string | null;
    messageId?: string | null;
    topicId?: string | null;
    feedbackType: "helpful" | "unclear" | "too_hard" | "too_easy" | "incorrect_citation";
    citationsUsed?: ResolvedSourceCitation[];
    comment?: string;
  }): Promise<void> {
    if (isDemoDataModeActive()) return;
    await apiFetch("/api/ai/tutor/feedback", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async listConversations(subject?: string): Promise<TutorConversationSummary[]> {
    if (isDemoDataModeActive()) {
      const list = await localDataProvider.listAiConversations(subject);
      return list.map((c) => ({
        id: c.id,
        title: c.title,
        subject_id: c.subject,
        grade: c.grade,
        mode: c.mode as TutorMode,
        source_mode: c.sourceMode as SourceMode,
        lesson_id: c.lessonId,
        topic_title: c.topicTitle,
        updated_at: c.updatedAt,
      }));
    }
    const qs = subject ? `?subject=${encodeURIComponent(subject)}` : "";
    const data = await apiFetch<{ conversations: TutorConversationSummary[] }>(
      `/api/ai/tutor/conversations${qs}`
    );
    return data.conversations;
  },

  async getConversationDetail(conversationId: string): Promise<{
    conversation: TutorConversationSummary;
    messages: Array<{
      id: string;
      role: "user" | "assistant";
      content: string;
      mode?: TutorMode;
      evidence_status?: EvidenceStatus;
      answer_type?: AnswerType;
      citations?: ResolvedSourceCitation[];
      metadata?: Record<string, any>;
      created_at: string;
    }>;
  }> {
    if (isDemoDataModeActive()) {
      const list = await localDataProvider.listAiConversations();
      const found = list.find((c) => c.id === conversationId);
      if (!found) {
        throw new Error("Không tìm thấy cuộc trò chuyện Demo.");
      }
      return {
        conversation: {
          id: found.id,
          title: found.title,
          subject_id: found.subject,
          grade: found.grade,
          mode: found.mode as TutorMode,
          source_mode: found.sourceMode as SourceMode,
          lesson_id: found.lessonId,
          topic_title: found.topicTitle,
          updated_at: found.updatedAt,
        },
        messages: found.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          evidence_status: m.evidenceStatus,
          citations: m.citations,
          metadata: {
            intent: m.intent,
            aiEngineMode: m.aiEngineMode,
            sourceAttribution: m.sourceAttribution,
          },
          created_at: m.createdAt,
        })),
      };
    }
    return apiFetch(`/api/ai/tutor/conversations/${encodeURIComponent(conversationId)}`);
  },

  async renameConversation(conversationId: string, title: string): Promise<void> {
    if (isDemoDataModeActive()) {
      const list = await localDataProvider.listAiConversations();
      const found = list.find((c) => c.id === conversationId);
      if (found) {
        await localDataProvider.saveAiConversation({ ...found, title: title.trim() });
      }
      return;
    }
    await apiFetch(`/api/ai/tutor/conversations/${encodeURIComponent(conversationId)}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
  },

  async deleteConversation(conversationId: string): Promise<void> {
    if (isDemoDataModeActive()) {
      await localDataProvider.deleteAiConversation(conversationId);
      return;
    }
    await apiFetch(`/api/ai/tutor/conversations/${encodeURIComponent(conversationId)}`, {
      method: "DELETE",
    });
  },

  async getCurriculumLessons(
    subject: string,
    grade: number
  ): Promise<Array<{ id: string; code: string; title: string }>> {
    if (isDemoDataModeActive()) {
      const chaptersPayload = await localDataProvider.getSubjectChapters(subject, {
        grade,
      });
      return chaptersPayload.chapters.flatMap((ch) =>
        ch.lessons.map((l) => ({
          id: l.lessonId ?? l.knowledgeNodeId,
          code: l.code,
          title: l.title,
        }))
      );
    }
    try {
      const currData = await apiFetch<{ curricula?: Array<{ id: string }> }>(
        `/api/diagnosis/curricula?subject=${encodeURIComponent(subject)}&grade=${grade}`
      );
      const firstCurr = currData?.curricula?.[0];
      if (!firstCurr?.id) return [];

      const nodesData = await apiFetch<{
        nodes?: Array<{ id: string; code: string; title: string }>;
      }>(
        `/api/diagnosis/knowledge-nodes?curriculum_id=${encodeURIComponent(firstCurr.id)}&node_type=lesson`
      );
      return (nodesData?.nodes ?? []).map((n) => ({
        id: n.id,
        code: n.code,
        title: n.title,
      }));
    } catch {
      return [];
    }
  },
};
