import { GoogleGenAI, Type } from "@google/genai";
import {
  classifyAiIntent,
  generateLocalFallbackAiResponse,
  HYBRID_AI_LIVE_ATTRIBUTION,
  retrieveCuratedKnowledgeMatches,
  type HybridAiRequestInput,
  type HybridAiResponsePayload,
} from "../../src/ai/ClientHybridAiFallback";

export const HYBRID_AI_MODEL = "gemini-4-hydrogen";
const DEFAULT_TIMEOUT_MS = 10_000;

export interface HybridRouterDeps {
  apiKey?: string | null;
  timeoutMs?: number;
  maxRetries?: number;
  callGeminiFn?: (
    input: HybridAiRequestInput,
    intent: ReturnType<typeof classifyAiIntent>,
    knowledgeContext: string
  ) => Promise<{
    answer: string;
    suggestedQuestion?: string | null;
  }>;
}

function getConfiguredGeminiKey(overrideKey?: string | null): string | null {
  const key = (overrideKey !== undefined ? overrideKey : process.env.GEMINI_API_KEY) ?? "";
  const trimmed = key.trim();
  if (!trimmed || trimmed === "MY_GEMINI_API_KEY") {
    return null;
  }
  return trimmed;
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("HYBRID_AI_TIMEOUT")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function defaultCallGemini(
  apiKey: string,
  input: HybridAiRequestInput,
  intent: ReturnType<typeof classifyAiIntent>,
  knowledgeContext: string
): Promise<{ answer: string; suggestedQuestion?: string | null }> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const systemInstruction = [
    "Bạn là StudyHub AI Tutor hỗ trợ 6 môn GDPT 2018 (Toán học, Vật lý, Hóa học, Sinh học, Tin học, Tiếng Anh).",
    `Ý định người dùng đã phân loại: ${intent}.`,
    "Trả lời bằng tiếng Việt sư phạm, rõ ràng, từng bước, trung thực về nguồn kiến thức.",
    "Nếu sử dụng phần kiến thức nền đính kèm, giữ nguyên độ chính xác khoa học và đưa câu hỏi gợi mở.",
  ].join("\n");

  const userPayload = [
    knowledgeContext ? `<CURATED_KNOWLEDGE_CONTEXT>\n${knowledgeContext}\n</CURATED_KNOWLEDGE_CONTEXT>` : "",
    input.documentText ? `<USER_DOCUMENT>\n${input.documentText.slice(0, 12_000)}\n</USER_DOCUMENT>` : "",
    `Môn: ${input.subject || "Tổng hợp"} · Lớp: ${input.grade || 10}`,
    `Câu hỏi: ${input.prompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const response = await ai.models.generateContent({
    model: HYBRID_AI_MODEL,
    contents: [{ role: "user", parts: [{ text: userPayload }] }],
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: { type: Type.STRING },
          suggestedQuestion: { type: Type.STRING, nullable: true },
        },
        required: ["answer"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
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
  const intent = classifyAiIntent(input);
  const matches = retrieveCuratedKnowledgeMatches({
    prompt: input.prompt,
    subject: input.subject,
    grade: input.grade,
    lessonId: input.lessonId,
  });

  const knowledgeContext = matches
    .filter((m) => m.curr)
    .map(
      (m) =>
        `[${m.curr!.subject} Lớp ${m.curr!.grade}] ${m.lesson.title}: ${m.lesson.summary}`
    )
    .join("\n");

  const apiKey = getConfiguredGeminiKey(deps?.apiKey);
  if (!apiKey && !deps?.callGeminiFn) {
    return generateLocalFallbackAiResponse(input);
  }

  const timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.min(2, Math.max(0, deps?.maxRetries ?? 1));

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await runWithTimeout(
        deps?.callGeminiFn
          ? deps.callGeminiFn(input, intent, knowledgeContext)
          : defaultCallGemini(apiKey!, input, intent, knowledgeContext),
        timeoutMs
      );

      return {
        intent,
        aiEngineMode: "live_gemini",
        sourceAttribution: HYBRID_AI_LIVE_ATTRIBUTION,
        answer: result.answer,
        evidenceStatus: matches.length > 0 ? "supported" : "partially_supported",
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
    }
  }

  const reasonMsg =
    lastError instanceof Error && lastError.message === "HYBRID_AI_TIMEOUT"
      ? "Chú thích hệ thống: Kết nối Gemini quá thời gian phản hồi, hệ thống đã tự động chuyển sang Kho kiến thức có sẵn để đảm bảo trải nghiệm liên tục."
      : "Chú thích hệ thống: Không thể kết nối Gemini trực tiếp lúc này, phản hồi được tạo từ Kho kiến thức có sẵn nội bộ.";

  return generateLocalFallbackAiResponse(input, reasonMsg);
}
