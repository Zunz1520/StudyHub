import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonAiLearningMode } from "../../src/types/learning";
import type { SourceMode, TutorMode } from "../ai/conversationService";
import { extractPlainTextFromLessonSection } from "../ai/hybridRetrieval";
import { generateTutorHint, runTutorChat } from "../ai/tutorOrchestrator";
import { LearningHttpError, assertSafeText, isUuidString } from "./contentValidator";
import { canonicalizeSubject, inferSubjectFromText } from "./subjectTaxonomy";

export interface LessonTutorRequestInput {
  subjectId: string;
  grade: number | null;
  curriculumId: string | null;
  chapterId: string | null;
  lessonId: string;
  currentSectionId: string | null;
  currentTopicId: string | null;
  learningMode: LessonAiLearningMode;
  sourceMode: SourceMode;
  message: string;
  conversationId: string | null;
  studentAttempt?: string;
}

export function buildLessonContextPromptPrefix(params: {
  lessonTitle: string;
  sectionTitle?: string | null;
  sectionExcerpt?: string | null;
  learningMode: LessonAiLearningMode;
  subjectId: string;
  grade: number | null;
}): string {
  const modeDesc: Record<LessonAiLearningMode, string> = {
    explain: "Chế độ GIẢI THÍCH: Giải thích trực quan nội dung mục đang học, làm rõ bản chất và kiến thức trọng tâm.",
    hint: "Chế độ GỢI Ý (Hint): Đưa gợi ý từng bước mà KHÔNG tiết lộ đáp án ngay.",
    socratic: "Chế độ SOCRATIC: Đặt câu hỏi dẫn dắt để học sinh tự suy luận ra kiến thức.",
    example: "Chế độ VÍ DỤ TƯƠNG TỰ: Tạo một ví dụ minh họa tương tự kèm hướng dẫn từng bước.",
    practice: "Chế độ LUYỆN TẬP: Tạo một câu hỏi luyện tập phù hợp với mục bài học hiện tại.",
  };

  const parts = [
    `[Ngữ cảnh bài học] Môn: ${params.subjectId || "tự nhận diện từ nội dung bài học"} (${params.grade === null ? "Chưa xác định lớp" : `Lớp ${params.grade}`}) | Bài: ${params.lessonTitle}`,
    modeDesc[params.learningMode],
  ];
  if (params.sectionTitle) {
    parts.push(`Mục đang mở: ${params.sectionTitle}`);
  }
  if (params.sectionExcerpt) {
    parts.push(
      `Nội dung đã xuất bản của bài học (chỉ tham chiếu đúng nội dung này, không tự nhận đã đọc tài liệu chưa được cung cấp):\n${params.sectionExcerpt}`
    );
  }
  return parts.join("\n");
}

function mapLearningModeToTutorMode(learningMode: LessonAiLearningMode): TutorMode {
  switch (learningMode) {
    case "socratic":
      return "socratic";
    case "practice":
      return "practice";
    case "explain":
    case "example":
      return "explain";
    case "hint":
    default:
      return "tutor";
  }
}

export async function runLessonAiTutor(
  supabase: SupabaseClient,
  userId: string,
  rawBody: unknown
) {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Yêu cầu AI Tutor bài học không hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const lessonId = isUuidString(body.lessonId) ? body.lessonId.trim() : null;
  if (!lessonId) {
    throw new LearningHttpError(400, "INVALID_LESSON_ID", "lessonId phải là UUID hợp lệ.");
  }

  const learningMode: LessonAiLearningMode =
    typeof body.learningMode === "string" &&
    ["explain", "hint", "socratic", "example", "practice"].includes(body.learningMode)
      ? (body.learningMode as LessonAiLearningMode)
      : "explain";

  const sourceMode: SourceMode =
    typeof body.sourceMode === "string" &&
    ["grounded", "tutor", "general"].includes(body.sourceMode)
      ? (body.sourceMode as SourceMode)
      : "tutor";

  const currentSectionId = isUuidString(body.currentSectionId)
    ? body.currentSectionId.trim()
    : null;
  let curriculumId = isUuidString(body.curriculumId) ? body.curriculumId.trim() : null;
  let chapterId = isUuidString(body.chapterId) ? body.chapterId.trim() : null;
  const currentTopicId = isUuidString(body.currentTopicId)
    ? body.currentTopicId.trim()
    : lessonId;
  const conversationId = isUuidString(body.conversationId)
    ? body.conversationId.trim()
    : null;

  const rawSubject = body.subjectId
    ? assertSafeText(body.subjectId, "subjectId", { maxLength: 80 })
    : "";
  let subjectId = canonicalizeSubject(rawSubject) || rawSubject;
  const gradeRaw = Number(body.grade ?? 0);
  let grade: number | null =
    Number.isInteger(gradeRaw) && gradeRaw >= 6 && gradeRaw <= 12 ? gradeRaw : null;
  let textbookSeries: string | undefined;

  const userMessage = assertSafeText(body.message ?? "", "message", { maxLength: 6000 });
  const studentAttempt = body.studentAttempt
    ? assertSafeText(body.studentAttempt, "studentAttempt", { maxLength: 3000 })
    : undefined;

  // Verify lesson / node exists and NEVER leak unpublished draft section text to AI
  let resolvedNodeId = lessonId;
  let lessonContentId: string | null = null;
  let lessonTitle = "Bài học hiện tại";
  let sectionTitle: string | null = null;
  let sectionExcerpt: string | null = null;

  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("id, curriculum_id, chapter_node_id, knowledge_node_id, title, status")
    .eq("id", lessonId)
    .maybeSingle();

  if (lessonRow) {
    if (lessonRow.status !== "published") {
      throw new LearningHttpError(
        403,
        "LESSON_NOT_PUBLISHED",
        "AI Tutor không được phép truy cập nội dung bài học chưa xuất bản."
      );
    }
    lessonContentId = String(lessonRow.id);
    resolvedNodeId = String(lessonRow.knowledge_node_id);
    lessonTitle = String(lessonRow.title);
    if (!curriculumId && lessonRow.curriculum_id) curriculumId = String(lessonRow.curriculum_id);
    if (!chapterId && lessonRow.chapter_node_id) chapterId = String(lessonRow.chapter_node_id);
  } else {
    const { data: kn } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, parent_id, title")
      .eq("id", lessonId)
      .maybeSingle();
    if (kn) {
      lessonTitle = String(kn.title);
      if (!curriculumId && kn.curriculum_id) curriculumId = String(kn.curriculum_id);
      if (!chapterId && kn.parent_id) chapterId = String(kn.parent_id);

      const { data: pubL } = await supabase
        .from("lessons")
        .select("id, title, chapter_node_id")
        .eq("knowledge_node_id", kn.id)
        .eq("status", "published")
        .maybeSingle();
      if (pubL) {
        lessonContentId = String(pubL.id);
        lessonTitle = String(pubL.title);
        if (!chapterId && pubL.chapter_node_id) chapterId = String(pubL.chapter_node_id);
      }
    }
  }

  // Resolve exact subject, grade, textbook_series from curriculum record
  if (curriculumId) {
    const { data: currRow } = await supabase
      .from("curricula")
      .select("subject, textbook_series")
      .eq("id", curriculumId)
      .maybeSingle();
    if (currRow) {
      if (!subjectId && currRow.subject) {
        subjectId = canonicalizeSubject(String(currRow.subject)) || String(currRow.subject);
      }
      if (currRow.textbook_series) {
        textbookSeries = String(currRow.textbook_series);
      }
    }
  }

  if (!subjectId) {
    subjectId =
      inferSubjectFromText([lessonTitle, sectionTitle ?? "", userMessage].filter(Boolean).join(" ")) ||
      "";
  }
  // Load ALL published sections of the active lesson for complete grounding (never draft!)
  if (lessonContentId) {
    const { data: pubSections } = await supabase
      .from("lesson_sections")
      .select("id, title, section_type, content_json, sort_order, is_published, status")
      .eq("lesson_id", lessonContentId)
      .eq("is_published", true)
      .eq("status", "published")
      .order("sort_order", { ascending: true });

    if (Array.isArray(pubSections) && pubSections.length > 0) {
      if (currentSectionId) {
        const activeSec = pubSections.find((s: any) => String(s.id) === currentSectionId);
        if (activeSec) sectionTitle = String(activeSec.title);
      }

      const combinedSummaries = pubSections
        .map((s: any) => {
          const prefix =
            currentSectionId && String(s.id) === currentSectionId ? "[ĐANG MỞ] " : "";
          return `${prefix}${extractPlainTextFromLessonSection(s)}`;
        })
        .filter(Boolean)
        .join("\n---\n");

      sectionExcerpt = combinedSummaries.slice(0, 2400);
    }
  } else if (currentSectionId) {
    const { data: secRow } = await supabase
      .from("lesson_sections")
      .select("id, title, section_type, content_json, is_published, status")
      .eq("id", currentSectionId)
      .maybeSingle();
    if (secRow && secRow.is_published && secRow.status === "published") {
      sectionTitle = String(secRow.title);
      sectionExcerpt = extractPlainTextFromLessonSection(secRow).slice(0, 1000);
    }
  }

  const contextPrefix = buildLessonContextPromptPrefix({
    lessonTitle,
    sectionTitle,
    sectionExcerpt,
    learningMode,
    subjectId,
    grade,
  });

  const composedMessage = userMessage
    ? `${contextPrefix}\n\nCâu hỏi của học sinh: ${userMessage}`
    : `${contextPrefix}\n\nHãy hỗ trợ học sinh theo chế độ ${learningMode}.`;

  const lessonContextEcho: LessonTutorRequestInput = {
    subjectId,
    grade,
    curriculumId,
    chapterId,
    lessonId,
    currentSectionId,
    currentTopicId,
    learningMode,
    sourceMode,
    message: userMessage,
    conversationId,
    studentAttempt,
  };

  if (learningMode === "hint") {
    const hintRes = await generateTutorHint(supabase, userId, {
      question: composedMessage,
      studentAttempt,
      subject: subjectId,
      grade: grade ?? undefined,
      lessonId: resolvedNodeId,
    });
    return {
      mode: "hint" as const,
      lessonContext: lessonContextEcho,
      ...hintRes,
    };
  }

  const tutorMode = mapLearningModeToTutorMode(learningMode);
  const chatRes = await runTutorChat(supabase, userId, {
    message: composedMessage,
    conversationId,
    mode: tutorMode,
    sourceMode,
    subject: subjectId,
    grade,
    textbookSeries,
    curriculumId,
    chapterId,
    lessonId: resolvedNodeId,
    topicTitle: lessonTitle,
  });

  if (chatRes.conversationId) {
    await supabase
      .from("ai_conversations")
      .update({
        curriculum_id: curriculumId,
        chapter_id: chapterId,
        lesson_content_id: lessonContentId,
        current_section_id: currentSectionId,
        learning_mode: learningMode,
      })
      .eq("id", chatRes.conversationId)
      .eq("user_id", userId);
  }

  return {
    lessonContext: lessonContextEcho,
    ...chatRes,
  };
}
