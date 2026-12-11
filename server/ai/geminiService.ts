import { GoogleGenAI } from "@google/genai";
import { STUDYHUB_AI_MODEL } from "./studyhubAi";

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiContentMessage {
  role: "user" | "model";
  parts: GeminiPart[];
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    throw new Error(
      "GEMINI_API_KEY chưa được cấu hình trên máy chủ! Vui lòng kiểm tra lại biến môi trường GEMINI_API_KEY."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export async function callGeminiStructuredChat(options: {
  systemInstruction: string;
  contents: GeminiContentMessage[];
  responseSchema?: any;
  timeoutMs?: number;
}): Promise<string> {
  const ai = getGeminiClient();
  const timeoutMs = Math.max(5_000, Math.min(options.timeoutMs ?? 45_000, 90_000));

  const callPromise = ai.models.generateContent({
    model: STUDYHUB_AI_MODEL,
    contents: options.contents,
    config: {
      systemInstruction: options.systemInstruction,
      ...(options.responseSchema
        ? {
            responseMimeType: "application/json",
            responseSchema: options.responseSchema,
          }
        : {}),
    },
  });

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new Error("AI_TIMEOUT: Yêu cầu tới Gemini AI vượt quá thời gian chờ cho phép."));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([callPromise, timeoutPromise]);

    if (!response || !response.text) {
      throw new Error("Mô hình AI không trả về nội dung phản hồi.");
    }

    return response.text;
  } catch (err: any) {
    console.error("[GeminiService] Error calling Gemini API:", err?.message || err);
    const msg = (err.message || "").toLowerCase();
    if (msg.includes("ai_timeout")) {
      throw new Error("Dịch vụ AI phản hồi chậm quá giới hạn. Vui lòng thử lại.");
    }
    if (msg.includes("quota") || msg.includes("rate limit") || msg.includes("exhausted")) {
      throw new Error("Lỗi giới hạn lượt gọi AI (Rate Limit / Quota). Vui lòng thử lại sau 1 phút.");
    }
    if (msg.includes("api key") || msg.includes("key not valid")) {
      throw new Error("API Key không hợp lệ hoặc đã bị vô hiệu hóa.");
    }
    throw new Error(err.message || "Đã xảy ra lỗi khi kết nối với dịch vụ Gemini AI.");
  }
}
