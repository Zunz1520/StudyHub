import type { SupabaseClient } from "@supabase/supabase-js";
import { DiagnosisHttpError } from "../diagnosis/validators";

export type TutorMode = "tutor" | "socratic" | "explain" | "practice" | "general";
export type SourceMode = "grounded" | "tutor" | "general";

export interface SocraticState {
  currentObjective?: string;
  currentStep: number;
  maxSteps: number;
  tutorStrategy?: string;
  nextSuggestedAction?: string;
  difficultyLevel?: "easy" | "medium" | "hard";
}

export interface AiConversation {
  id: string;
  user_id: string;
  title: string;
  subject_id: string;
  grade: number | null;
  mode?: TutorMode;
  source_mode?: SourceMode;
  lesson_id?: string | null;
  topic_title?: string | null;
  textbook_series?: string;
  socratic_state?: SocraticState;
  created_at: string;
  updated_at: string;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  mode?: string | null;
  evidence_status?: string | null;
  answer_type?: string | null;
  citations?: unknown[];
  metadata?: Record<string, unknown>;
  created_at: string;
}

export async function createConversation(
  supabase: SupabaseClient,
  userId: string,
  options: {
    title?: string;
    subjectId?: string;
    grade?: number | null;
    mode?: TutorMode;
    sourceMode?: SourceMode;
    lessonId?: string | null;
    topicTitle?: string | null;
    textbookSeries?: string;
    socraticState?: SocraticState;
  }
): Promise<AiConversation> {
  const payload: Record<string, unknown> = {
    user_id: userId,
    title: options.title?.trim() || "Cuộc trò chuyện mới",
    subject_id: options.subjectId?.trim() || "",
    grade: options.grade ?? null,
  };

  if (options.mode) payload.mode = options.mode;
  if (options.sourceMode) payload.source_mode = options.sourceMode;
  if (options.lessonId !== undefined) payload.lesson_id = options.lessonId;
  if (options.topicTitle !== undefined) payload.topic_title = options.topicTitle;
  if (options.textbookSeries) payload.textbook_series = options.textbookSeries;
  if (options.socraticState) payload.socratic_state = options.socraticState;

  const { data, error } = await supabase
    .from("ai_conversations")
    .insert(payload)
    .select("*")
    .single();

  if (error || !data) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to create conversation: ${error?.message}`);
  }

  return data as AiConversation;
}

export async function getConversationById(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string,
  isAdmin = false,
  messageLimit?: number
): Promise<{ conversation: AiConversation; messages: AiMessage[] }> {
  let query = supabase
    .from("ai_conversations")
    .select("*")
    .eq("id", conversationId);

  if (!isAdmin) {
    query = query.eq("user_id", userId);
  }

  const { data: conv, error: convErr } = await query.maybeSingle();

  if (convErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to fetch conversation: ${convErr.message}`);
  }
  if (!conv) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Conversation not found or access denied.");
  }

  const recentMessageLimit =
    Number.isInteger(messageLimit) && (messageLimit ?? 0) > 0
      ? messageLimit
      : null;
  let messagesQuery = supabase
    .from("ai_messages")
    .select("*")
    .eq("conversation_id", conversationId);
  if (recentMessageLimit) {
    messagesQuery = messagesQuery
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(recentMessageLimit);
  } else {
    messagesQuery = messagesQuery.order("created_at", { ascending: true });
  }
  const { data: msgs, error: msgErr } = await messagesQuery;

  if (msgErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to fetch conversation messages: ${msgErr.message}`);
  }

  const messages = (msgs ?? []) as AiMessage[];
  return {
    conversation: conv as AiConversation,
    messages: recentMessageLimit ? messages.reverse() : messages,
  };
}

export async function listUserConversations(
  supabase: SupabaseClient,
  userId: string,
  filters?: { subjectId?: string; mode?: string }
): Promise<AiConversation[]> {
  let query = supabase
    .from("ai_conversations")
    .select("*")
    .eq("user_id", userId);

  if (filters?.subjectId) {
    query = query.eq("subject_id", filters.subjectId);
  }
  if (filters?.mode) {
    query = query.eq("mode", filters.mode);
  }

  const { data, error } = await query.order("updated_at", { ascending: false });

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to list conversations: ${error.message}`);
  }

  return (data ?? []) as AiConversation[];
}

export async function updateConversation(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string,
  updates: {
    title?: string;
    mode?: TutorMode;
    sourceMode?: SourceMode;
    subjectId?: string;
    grade?: number | null;
    textbookSeries?: string;
    curriculumId?: string | null;
    chapterId?: string | null;
    lessonId?: string | null;
    topicTitle?: string | null;
    socraticState?: SocraticState;
  }
): Promise<AiConversation> {
  const { data: existing } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!existing) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Conversation not found or access denied.");
  }

  const patch: Record<string, unknown> = {};
  if (updates.title !== undefined && updates.title.trim()) {
    patch.title = updates.title.trim().slice(0, 120);
  }
  if (updates.mode !== undefined) patch.mode = updates.mode;
  if (updates.sourceMode !== undefined) patch.source_mode = updates.sourceMode;
  if (updates.subjectId !== undefined) patch.subject_id = updates.subjectId.trim();
  if (updates.grade !== undefined) patch.grade = updates.grade;
  if (updates.textbookSeries !== undefined) patch.textbook_series = updates.textbookSeries.trim();
  if (updates.curriculumId !== undefined) patch.curriculum_id = updates.curriculumId;
  if (updates.chapterId !== undefined) patch.chapter_id = updates.chapterId;
  if (updates.lessonId !== undefined) patch.lesson_id = updates.lessonId;
  if (updates.topicTitle !== undefined) patch.topic_title = updates.topicTitle;
  if (updates.socraticState !== undefined) patch.socratic_state = updates.socraticState;

  if (Object.keys(patch).length === 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "No valid update fields provided.");
  }

  const { data, error } = await supabase
    .from("ai_conversations")
    .update(patch)
    .eq("id", conversationId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to update conversation: ${error?.message}`);
  }

  return data as AiConversation;
}

export async function deleteConversation(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string,
  isAdmin = false
): Promise<{ success: boolean; id: string }> {
  let checkQuery = supabase
    .from("ai_conversations")
    .select("id")
    .eq("id", conversationId);

  if (!isAdmin) {
    checkQuery = checkQuery.eq("user_id", userId);
  }

  const { data: conv } = await checkQuery.maybeSingle();

  if (!conv) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Conversation not found or access denied.");
  }

  let delQuery = supabase
    .from("ai_conversations")
    .delete()
    .eq("id", conversationId);

  if (!isAdmin) {
    delQuery = delQuery.eq("user_id", userId);
  }

  const { error } = await delQuery;

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to delete conversation: ${error.message}`);
  }

  return { success: true, id: conversationId };
}

export async function storeMessage(
  supabase: SupabaseClient,
  conversationId: string,
  role: "user" | "assistant",
  content: string,
  rich?: {
    mode?: string;
    evidenceStatus?: string;
    answerType?: string;
    citations?: unknown[];
    metadata?: Record<string, unknown>;
  }
): Promise<AiMessage> {
  const insertPayload: Record<string, unknown> = {
    conversation_id: conversationId,
    role,
    content,
  };

  if (rich?.mode) insertPayload.mode = rich.mode;
  if (rich?.evidenceStatus) insertPayload.evidence_status = rich.evidenceStatus;
  if (rich?.answerType) insertPayload.answer_type = rich.answerType;
  if (rich?.citations) insertPayload.citations = rich.citations;
  if (rich?.metadata) insertPayload.metadata = rich.metadata;

  const { data, error } = await supabase
    .from("ai_messages")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error || !data) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to store message: ${error?.message}`);
  }

  await supabase
    .from("ai_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  return data as AiMessage;
}

export async function recordLearningFeedback(
  supabase: SupabaseClient,
  userId: string,
  input: {
    conversationId?: string | null;
    messageId?: string | null;
    topicId?: string | null;
    feedbackType: "helpful" | "unclear" | "too_hard" | "too_easy" | "incorrect_citation" | "note";
    rating?: number | null;
    comment?: string | null;
    citationsUsed?: unknown[];
    metadata?: Record<string, unknown>;
  }
) {
  const { data, error } = await supabase
    .from("ai_learning_feedback")
    .insert({
      user_id: userId,
      conversation_id: input.conversationId ?? null,
      message_id: input.messageId ?? null,
      topic_id: input.topicId ?? null,
      feedback_type: input.feedbackType,
      rating: input.rating ?? null,
      comment: input.comment?.trim() || null,
      citations_used: input.citationsUsed ?? [],
      metadata: input.metadata ?? {},
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to record learning feedback: ${error?.message}`);
  }

  return data;
}
