import { Type } from "@google/genai";
import {
  classifyAiIntent,
  generateLocalFallbackAiResponse,
  HYBRID_AI_LIVE_ATTRIBUTION,
  retrieveCuratedKnowledgeMatches,
  type HybridAiRequestInput,
  type HybridAiResponsePayload,
} from "../../src/ai/ClientHybridAiFallback";
import { inferSubjectFromText } from "../learning/subjectTaxonomy";
import {
  callGeminiStructuredChat,
  getGeminiErrorDiagnostics,
} from "./geminiService";
import {
  getStudyHubAiTutorModels,
  STUDYHUB_AI_MODEL,
} from "./studyhubAi";

export const HYBRID_AI_MODEL = STUDYHUB_AI_MODEL;
const DEFAULT_TIMEOUT_MS = 45_000;

export interface HybridRouterDeps {
  apiKey?: string | null;
  timeoutMs?: number;
  maxRetries?: number;
  callGeminiFn?: (
    input: HybridAiRequestInput,
    intent: ReturnType<typeof classifyAiIntent>,
    knowledgeContext: string,
    signal?: AbortSignal
  ) => Promise<{
    answer: string;
    suggestedQuestion?: string | null;
  }>;
  signal?: AbortSignal;
}

function getConfiguredGeminiKey(overrideKey?: string | null): string | null {
  const key = (overrideKey !== undefined ? overrideKey : process.env.GEMINI_API_KEY) ?? "";
  const trimmed = key.trim();
  if (!trimmed || trimmed === "MY_GEMINI_API_KEY") {
    return null;
  }
  return trimmed;
}

function addMissingSourceDisclosure(answer: string): string {
  if (/kho (?:học liệu|nội bộ)|thư viện.{0,80}(?:chưa|không)|chưa có.{0,80}(?:học liệu|tài liệu)/i.test(answer)) {
    return answer;
  }
  return `Lưu ý nguồn: Kho học liệu đã xác minh của StudyHub hiện chưa có tài liệu phù hợp cho câu hỏi này. Nội dung dưới đây là kiến thức bổ trợ tham khảo, chưa được đối chiếu với học liệu nội bộ.\n\n${answer}`;
}

async function runWithTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout>;
  let rejectAbort: ((reason: unknown) => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  const onParentAbortWithRejection = () => {
    onParentAbort();
    rejectAbort?.(parentSignal?.reason ?? new Error("Request cancelled"));
  };
  if (parentSignal?.aborted) {
    onParentAbortWithRejection();
  } else {
    parentSignal?.addEventListener("abort", onParentAbortWithRejection, {
      once: true,
    });
  }
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      const timeoutError = new Error("HYBRID_AI_TIMEOUT");
      controller.abort(timeoutError);
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      operation(controller.signal),
      timeoutPromise,
      abortPromise,
    ]);
  } catch (err) {
    if (timedOut) {
      throw new Error("HYBRID_AI_TIMEOUT", { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onParentAbortWithRejection);
  }
}

async function defaultCallGemini(
  apiKey: string,
  input: HybridAiRequestInput,
  intent: ReturnType<typeof classifyAiIntent>,
  knowledgeContext: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ answer: string; suggestedQuestion?: string | null }> {
  const systemInstruction = [
    "Bạn là StudyHub AI Tutor, hỗ trợ các môn học trong chương trình phổ thông và các chủ đề học thuật khác.",
    "Ưu tiên chính xác môn, khối lớp, bài học do người học chọn. Nếu chưa chọn môn, hãy nhận diện môn từ câu hỏi; nếu không đủ căn cứ, nêu rõ sự chưa chắc chắn thay vì mặc định một môn. Nếu chưa chọn lớp, tuyệt đối không suy luận lớp từ câu hỏi, tên bài hay học liệu.",
    `Ý định người dùng đã phân loại: ${intent}.`,
    "Trả lời bằng tiếng Việt sư phạm, rõ ràng, từng bước, trung thực về nguồn kiến thức.",
    knowledgeContext
      ? "Ưu tiên học liệu nội bộ phù hợp được cung cấp; phân biệt rõ phần mở rộng bằng kiến thức nền."
      : "Kho học liệu đã xác minh của StudyHub không có tài liệu phù hợp cho câu hỏi này. Phải nói rõ giới hạn nguồn trong câu trả lời và ghi nhãn kiến thức từ mô hình là “Kiến thức bổ trợ tham khảo”; không được trình bày kiến thức nền như nội dung đã được kho StudyHub xác minh.",
    "Nếu sử dụng phần kiến thức nền đính kèm, giữ nguyên độ chính xác khoa học và đưa câu hỏi gợi mở.",
  ].join("\n");

  const userPayload = [
    knowledgeContext ? `<CURATED_KNOWLEDGE_CONTEXT>\n${knowledgeContext}\n</CURATED_KNOWLEDGE_CONTEXT>` : "",
    input.documentText ? `<USER_DOCUMENT>\n${input.documentText.slice(0, 12_000)}\n</USER_DOCUMENT>` : "",
    `Môn: ${input.subject || "Chưa chọn — hãy nhận diện từ câu hỏi"} · Lớp: ${input.grade ?? "Chưa chọn"} · Bài học: ${input.topicTitle || "Chưa chọn"}`,
    `Câu hỏi: ${input.prompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const responseText = await callGeminiStructuredChat({
    apiKey,
    timeoutMs,
    signal,
    systemInstruction,
    contents: [{ role: "user", parts: [{ text: userPayload }] }],
    modelSelection: getStudyHubAiTutorModels(),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        answer: { type: Type.STRING },
        suggestedQuestion: { type: Type.STRING, nullable: true },
      },
      required: ["answer"],
    },
  });

  const parsed = JSON.parse(responseText || "{}") as {
    answer?: string;
    suggestedQuestion?: string | null;
  };
  if (!parsed.answer || !parsed.answer.trim()) {
    throw new Error("EMPTY_GEMINI_RESPONSE");
  }
  return {
    answer: parsed.answer.trim(),
    suggestedQuestion: parsed.suggestedQuestion ?? null,
  };
}

export async function routeHybridAiRequest(
  input: HybridAiRequestInput,
  deps?: HybridRouterDeps
): Promise<HybridAiResponsePayload> {
  const subject =
    input.subject?.trim() ||
    inferSubjectFromText([input.prompt, input.topicTitle ?? ""].filter(Boolean).join(" ")) ||
    undefined;
  const contextualInput = { ...input, subject };
  const intent = classifyAiIntent(contextualInput);
  const matches = subject
    ? retrieveCuratedKnowledgeMatches({
        prompt: contextualInput.prompt,
        subject,
        grade: contextualInput.grade,
        lessonId: contextualInput.lessonId,
        topicTitle: contextualInput.topicTitle,
      })
    : [];

  const knowledgeContext = matches
    .filter((m) => m.curr)
    .map(
      (m) =>
        `[${m.curr!.subject}${contextualInput.grade === undefined ? "" : ` Lớp ${m.curr!.grade}`}] ${m.lesson.title}: ${m.lesson.summary}`
    )
    .join("\n");

  const apiKey = getConfiguredGeminiKey(deps?.apiKey);
  if (!apiKey && !deps?.callGeminiFn) {
    console.warn(
      "[Hybrid AI] GEMINI_API_KEY is missing. Using local fallback."
    );
    return generateLocalFallbackAiResponse(contextualInput);
  }

  const timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.min(2, Math.max(0, deps?.maxRetries ?? 0));

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const attemptStartedAt = Date.now();
    try {
      const result = deps?.callGeminiFn
        ? await runWithTimeout(
            (signal) =>
              deps.callGeminiFn!(
                contextualInput,
                intent,
                knowledgeContext,
                signal
              ),
            timeoutMs,
            deps.signal
          )
        : await defaultCallGemini(
            apiKey!,
            contextualInput,
            intent,
            knowledgeContext,
            timeoutMs,
            deps?.signal
          );

      return {
        intent,
        aiEngineMode: "live_gemini",
        sourceAttribution: HYBRID_AI_LIVE_ATTRIBUTION,
        answer: matches.length > 0 ? result.answer : addMissingSourceDisclosure(result.answer),
        evidenceStatus: matches.length > 0 ? "supported" : "no_sources",
        citations: matches
          .filter((m) => m.curr)
          .map((m) => ({
            chunkId: m.lesson.id,
            title: m.lesson.title,
            curriculumTitle: m.curr!.title,
            sourceReference: "GDPT 2018 · Tham khảo nội bộ",
            reason: `Ngữ cảnh liên quan (${m.curr!.subject} Lớp ${m.curr!.grade})`,
          })),
        suggestedQuestion: result.suggestedQuestion ?? null,
        relatedTopics: matches.map((m) => m.lesson.title),
      };
    } catch (err) {
      lastError = err;
      const diagnostics = deps?.signal?.aborted
        ? { errorCategory: "cancelled", httpStatus: null }
        : getGeminiErrorDiagnostics(err);
      console.error("[Hybrid AI] Gemini request failed:", {
        stage: "generate_content",
        attempt: attempt + 1,
        durationMs: Date.now() - attemptStartedAt,
        ...diagnostics,
      });
      if (deps?.signal?.aborted) {
        throw err;
      }
      if (diagnostics.errorCategory === "upstream_unavailable") throw err;
      if (diagnostics.errorCategory !== "network_or_sdk") break;
    }
  }

  const reasonMsg =
    getGeminiErrorDiagnostics(lastError).errorCategory === "timeout"
      ? "Chú thích hệ thống: Kết nối Gemini quá thời gian phản hồi, hệ thống đã tự động chuyển sang Kho kiến thức có sẵn để đảm bảo trải nghiệm liên tục."
      : "Chú thích hệ thống: Không thể kết nối Gemini trực tiếp lúc này, phản hồi được tạo từ Kho kiến thức có sẵn nội bộ.";

  return generateLocalFallbackAiResponse(contextualInput, reasonMsg);
}
