import type { AiIntentType } from "../data/demoTypes";
import { BUILT_DEMO_CATALOG } from "../data/DemoSeedService";
import { inferSubjectFromText, isSameCanonicalSubject } from "../../server/learning/subjectTaxonomy";

export interface HybridAiRequestInput {
  prompt: string;
  subject?: string;
  grade?: number | null;
  mode?: string;
  sourceMode?: string;
  lessonId?: string | null;
  topicTitle?: string | null;
  documentText?: string;
  intentOverride?: AiIntentType;
}

export interface HybridAiCitation {
  chunkId: string;
  title: string;
  curriculumTitle: string;
  sourceReference: string | null;
  reason: string;
}

export interface HybridAiQuizItem {
  questionType: "multiple_choice" | "true_false" | "short_answer";
  prompt: string;
  options: Array<{ id: string; label: string; text: string }>;
  correctAnswer: string;
  explanation: string;
}

export interface HybridAiResponsePayload {
  intent: AiIntentType;
  aiEngineMode: "live_gemini" | "local_fallback";
  sourceAttribution: string;
  answer: string;
  evidenceStatus: "supported" | "partially_supported" | "no_sources";
  citations: HybridAiCitation[];
  suggestedQuestion: string | null;
  relatedTopics: string[];
  generatedQuiz?: HybridAiQuizItem[];
}

export const HYBRID_AI_FALLBACK_ATTRIBUTION =
  "Kho kiến thức có sẵn (Chế độ dự phòng nội bộ · Tham khảo GDPT 2018)";
export const HYBRID_AI_LIVE_ATTRIBUTION =
  "Gemini AI trực tiếp · Kết hợp học liệu StudyHub";

export function classifyAiIntent(input: HybridAiRequestInput): AiIntentType {
  if (input.intentOverride) return input.intentOverride;

  const text = `${input.prompt} ${input.mode ?? ""}`.toLowerCase();
  if (
    text.includes("tóm tắt") ||
    text.includes("summarize") ||
    text.includes("rút gọn tài liệu") ||
    (input.documentText && input.documentText.trim().length > 40 && !text.includes("câu hỏi") && !text.includes("trắc nghiệm"))
  ) {
    return "summarize";
  }
  if (
    text.includes("tạo câu hỏi") ||
    text.includes("tạo đề") ||
    text.includes("trắc nghiệm") ||
    text.includes("quiz") ||
    input.mode === "practice"
  ) {
    return "generate_quiz";
  }
  if (
    text.includes("chẩn đoán") ||
    text.includes("lỗ hổng") ||
    text.includes("điểm yếu") ||
    text.includes("diagnose")
  ) {
    return "diagnose_knowledge";
  }
  if (
    text.includes("lộ trình") ||
    text.includes("nên học gì") ||
    text.includes("recommend") ||
    text.includes("kế hoạch học")
  ) {
    return "recommend_learning";
  }
  if (
    text.includes("giải bài") ||
    text.includes("tính ") ||
    text.includes("tìm x") ||
    text.includes("ví dụ") ||
    text.includes("gợi ý") ||
    input.mode === "hint" ||
    input.mode === "socratic"
  ) {
    return "solve_exercise";
  }
  if (
    text.includes("giải thích") ||
    text.includes("là gì") ||
    text.includes("tại sao") ||
    text.includes("khái niệm") ||
    text.includes("công thức") ||
    input.mode === "explain"
  ) {
    return "explain_concept";
  }
  return "general_question";
}

export function retrieveCuratedKnowledgeMatches(input: {
  prompt: string;
  subject?: string;
  grade?: number;
  lessonId?: string | null;
  topicTitle?: string | null;
}) {
  if (input.grade == null && !input.lessonId) return [];

  const searchText = [input.prompt, input.topicTitle ?? ""].filter(Boolean).join(" ");
  const subject = input.subject?.trim() || inferSubjectFromText(searchText) || undefined;
  const queryWords = searchText
    .toLowerCase()
    .split(/[^a-zA-Z0-9àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+/i)
    .filter(
      (w) =>
        w.length >= 2 &&
        !["độ", "và", "là", "của", "trong", "phân", "biệt", "giải", "thích", "cho", "một", "các", "như", "nào"].includes(w)
    );

  const scoredLessons = BUILT_DEMO_CATALOG.lessons.flatMap((lesson) => {
    const curr = BUILT_DEMO_CATALOG.curricula.find(
      (c) => c.id === lesson.curriculumId
    );
    if (subject && !isSameCanonicalSubject(curr?.subject, subject)) return [];
    if (input.grade !== undefined && curr?.grade !== input.grade) return [];
    if (
      input.lessonId &&
      lesson.id !== input.lessonId &&
      lesson.knowledgeNodeId !== input.lessonId
    ) {
      return [];
    }

    let score = 0;
    let hasTopicMatch = false;

    if (subject && isSameCanonicalSubject(curr?.subject, subject)) {
      score += 20;
    }
    if (input.grade !== undefined && curr?.grade === input.grade) {
      score += 10;
    }

    const corpus = [
      lesson.title,
      lesson.summary,
      lesson.learningObjectives.join(" "),
      lesson.keyFormulas.map((f) => `${f.name} ${f.summary ?? ""}`).join(" "),
      lesson.sections.map((s) => JSON.stringify(s.contentJson)).join(" "),
    ]
      .join(" ")
      .toLowerCase();

    for (const w of queryWords) {
      if (corpus.includes(w)) {
        score += 3;
        hasTopicMatch = true;
      }
    }

    if (!hasTopicMatch && !input.lessonId) return [];
    return [{ lesson, curr, score }];
  });

  scoredLessons.sort((a, b) => b.score - a.score);
  if (input.lessonId) {
    const lessonMatch = scoredLessons.find(
      ({ lesson }) => lesson.id === input.lessonId || lesson.knowledgeNodeId === input.lessonId
    );
    if (lessonMatch) return [lessonMatch];
  }
  return scoredLessons.slice(0, 3);
}

function summarizeDocumentLocally(documentText: string, subject?: string): string {
  const clean = documentText.trim();
  const sentences = clean
    .split(/(?<=[.!?。\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);

  const topPoints = sentences.slice(0, 5);
  if (topPoints.length === 0) {
    return `Tài liệu ${subject ? `môn ${subject} ` : ""}đã được tiếp nhận. Ý chính: ${clean.slice(0, 260)}`;
  }
  return [
    `### Tóm tắt trọng tâm${subject ? ` (${subject})` : ""}`,
    ...topPoints.map((pt, idx) => `${idx + 1}. ${pt}`),
    "",
    "Gợi ý ôn tập: Hãy chuyển các ý trên thành 2–3 thẻ ghi nhớ hoặc làm câu hỏi kiểm tra nhanh.",
  ].join("\n");
}

export function generateLocalFallbackAiResponse(
  input: HybridAiRequestInput,
  reasonNote?: string
): HybridAiResponsePayload {
  const inferredSubject =
    input.subject?.trim() ||
    inferSubjectFromText([input.prompt, input.topicTitle ?? ""].filter(Boolean).join(" "));
  const contextualInput = { ...input, subject: inferredSubject || undefined };
  const intent = classifyAiIntent(contextualInput);
  const matches = retrieveCuratedKnowledgeMatches({
    prompt: contextualInput.prompt,
    subject: contextualInput.subject,
    grade: contextualInput.grade,
    lessonId: contextualInput.lessonId,
    topicTitle: contextualInput.topicTitle,
  });

  const primary = matches[0];
  const primaryLesson = primary?.lesson;
  const primaryCurr = primary?.curr;

  const citations: HybridAiCitation[] = matches
    .filter((m) => m.score > 0 && m.curr)
    .map((m) => ({
      chunkId: m.lesson.id,
      title: m.lesson.title,
      curriculumTitle: m.curr!.title,
      sourceReference: "GDPT 2018 · Nội dung tham khảo nội bộ",
      reason: `Phù hợp chủ đề ${m.curr!.subject} Lớp ${m.curr!.grade}`,
    }));

  const relatedQuestions = primaryLesson
    ? BUILT_DEMO_CATALOG.questions.filter(
        (q) => q.curriculumId === primaryLesson.curriculumId
      )
    : [];

  const generatedQuiz: HybridAiQuizItem[] = relatedQuestions.slice(0, 3).map((q) => ({
    questionType: q.questionType,
    prompt: q.prompt,
    options: q.options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
  }));

  let answer = "";
  let suggestedQuestion: string | null = null;

  if (intent === "summarize" && input.documentText?.trim()) {
    answer = summarizeDocumentLocally(input.documentText, contextualInput.subject);
    suggestedQuestion = "Bạn có muốn tạo 3 câu trắc nghiệm từ tài liệu vừa tóm tắt không?";
  } else if (intent === "generate_quiz") {
    const quizLines = generatedQuiz.map(
      (q, idx) =>
        `**Câu ${idx + 1}:** ${q.prompt}\n` +
        (q.options.length > 0
          ? q.options.map((o) => `- ${o.label}. ${o.text}`).join("\n") + "\n"
          : "") +
        `> Đáp án gợi ý: **${q.correctAnswer}** — ${q.explanation}`
    );
    answer = generatedQuiz.length > 0
      ? [
          `### Bộ câu hỏi luyện tập nhanh (${primaryCurr?.subject ?? contextualInput.subject ?? "Tổng hợp"})`,
          ...quizLines,
        ].join("\n\n")
      : `Chưa tìm thấy bài học phù hợp${contextualInput.subject ? ` cho môn ${contextualInput.subject}` : ""}${contextualInput.grade ? ` lớp ${contextualInput.grade}` : ""} để tạo câu hỏi trong kho học liệu. Bạn có thể hỏi Gemini với chế độ trực tiếp hoặc nêu rõ chủ đề/bài học cần ôn.`;
    suggestedQuestion = generatedQuiz.length > 0
      ? "Hãy thử trả lời trước khi xem giải thích hoặc chuyển sang mục Chẩn đoán để làm bài tính điểm."
      : "Bạn muốn luyện tập chủ đề hoặc bài học nào?";
  } else if (intent === "diagnose_knowledge") {
    answer = [
      `### Phân tích hướng chẩn đoán kiến thức (${primaryCurr?.subject ?? contextualInput.subject ?? "môn học được nhận diện từ câu hỏi"})`,
      primaryLesson
        ? `- Trọng tâm cần kiểm tra: **${primaryLesson.title}** (${primaryCurr?.title ?? ""}).`
        : "- Nên bắt đầu từ bài chẩn đoán nền tảng theo khối lớp hiện tại.",
      "- Các lỗi học sinh thường gặp: nhầm điều kiện áp dụng công thức, sai đơn vị đo, hoặc bỏ sót trường hợp biên.",
      "- Đề xuất: Mở tab **Chẩn đoán** để làm bài kiểm tra 15 phút và cập nhật ngay Bản đồ kiến thức.",
    ].join("\n");
    suggestedQuestion = "Bạn muốn làm ngay bài chẩn đoán kiến thức môn nào?";
  } else if (intent === "recommend_learning") {
    const nextTitles = matches.map((m) => `• **${m.lesson.title}** (${m.curr?.subject ?? ""})`).join("\n");
    answer = [
      "### Đề xuất lộ trình học tiếp theo",
      nextTitles,
      "- Bước 1: Đọc kỹ mục Lý thuyết & Ví dụ mẫu (15–20 phút).",
      "- Bước 2: Hoàn thành thẻ Flashcards và Quick Check cuối bài.",
      "- Bước 3: Làm bài kiểm tra chẩn đoán để hệ thống cập nhật mức làm chủ.",
    ].join("\n\n");
    suggestedQuestion = "Bạn muốn đặt mục tiêu hoàn thành bài đầu tiên trong 25 phút Pomodoro chứ?";
  } else if (intent === "solve_exercise" && primaryLesson) {
    const exampleSec = primaryLesson.sections.find((s) => s.sectionType === "EXAMPLE");
    const ex = exampleSec?.contentJson as any;
    const stepsText = Array.isArray(ex?.steps)
      ? ex.steps
          .map(
            (st: any) =>
              `**Bước ${st.stepNumber} — ${st.title}:** ${st.expression ? `\`${st.expression}\` — ` : ""}${st.explanation}`
          )
          .join("\n")
      : "- Xác định dữ kiện đề bài, chọn công thức/quy tắc phù hợp và kiểm tra đơn vị.";

    answer = [
      `### Hướng dẫn giải theo phương pháp Socratic (${primaryLesson.title})`,
      `**Câu hỏi của bạn:** ${input.prompt}`,
      stepsText,
      ex?.finalAnswer ? `**Ví dụ tham khảo kết luận:** ${ex.finalAnswer}` : "",
      ex?.commonMistake ? `**Lưu ý tránh sai sót:** ${ex.commonMistake}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    suggestedQuestion = "Ở bước 1, bạn đã xác định được đại lượng đã cho và đại lượng cần tìm chưa?";
  } else if (primaryLesson) {
    const theorySec = primaryLesson.sections.find((s) => s.sectionType === "TEXT");
    const theory = theorySec?.contentJson as any;
    const formula = primaryLesson.keyFormulas[0];
    answer = [
      `### ${primaryLesson.title} (${primaryCurr?.subject ?? ""}${contextualInput.grade === undefined ? "" : ` Lớp ${contextualInput.grade}`})`,
      primaryLesson.summary,
      Array.isArray(theory?.paragraphs) ? theory.paragraphs.join("\n\n") : "",
      formula
        ? `**Công thức / Quy tắc trọng tâm:** \`${formula.formulaLatex ?? formula.name}\` — ${formula.summary ?? ""}`
        : "",
      primaryLesson.learningObjectives.length > 0
        ? "**Mục tiêu cần nắm:**\n" +
          primaryLesson.learningObjectives.map((o) => `- ${o}`).join("\n")
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    suggestedQuestion = `Bạn có muốn xem một ví dụ minh họa từng bước cho bài "${primaryLesson.title}" không?`;
  } else {
    answer = `Chưa tìm thấy học liệu${contextualInput.subject ? ` môn ${contextualInput.subject}` : ""}${contextualInput.grade ? ` lớp ${contextualInput.grade}` : ""} phù hợp trong kho nội bộ. Hãy nêu rõ chủ đề, bài học hoặc gửi thêm ngữ cảnh để mình hỗ trợ chính xác hơn.`;
    suggestedQuestion = "Bạn muốn hỏi về chủ đề hoặc bài học cụ thể nào?";
  }

  if (reasonNote) {
    answer += `\n\n_${reasonNote}_`;
  }

  if (citations.length === 0 && !/kho nội bộ|kho học liệu|thư viện/i.test(answer)) {
    answer =
      `Lưu ý nguồn: Kho học liệu đã xác minh của StudyHub hiện chưa có tài liệu phù hợp cho câu hỏi này.${input.documentText?.trim() ? " Tài liệu bạn cung cấp chưa được đối chiếu với học liệu nội bộ." : " Nội dung dưới đây chỉ là hướng dẫn chung, không được đối chiếu với học liệu nội bộ."}\n\n` +
      answer;
  }

  return {
    intent,
    aiEngineMode: "local_fallback",
    sourceAttribution: HYBRID_AI_FALLBACK_ATTRIBUTION,
    answer,
    evidenceStatus: citations.length > 0 ? "supported" : "no_sources",
    citations,
    suggestedQuestion,
    relatedTopics: matches.map((m) => m.lesson.title),
    generatedQuiz: intent === "generate_quiz" ? generatedQuiz : undefined,
  };
}
