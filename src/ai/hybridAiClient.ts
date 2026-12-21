import { loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { APP_MODE } from "../config/appMode";
import { supabase } from "../lib/supabase";
import type {
  HybridAiRequestInput,
  HybridAiResponsePayload,
} from "./ClientHybridAiFallback";

const HYBRID_AI_REQUEST_TIMEOUT_MS = 60_000;
const AI_TUTOR_UNAVAILABLE_MESSAGE = "AI Tutor hiện chưa thể trả lời. Vui lòng thử lại.";
const GEMINI_OVERLOADED_MESSAGE = "Gemini đang quá tải. Vui lòng thử lại sau.";

class HybridAiRequestError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "HybridAiRequestError";
  }
}

async function resolveClientAuthToken(): Promise<string | null> {
  const demoSession = loadStoredDemoAuthSession();
  if (demoSession?.accessToken) {
    return demoSession.accessToken;
  }
  if (APP_MODE === "production" && supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  }
  return null;
}

export async function callHybridAiEngine(
  input: HybridAiRequestInput
): Promise<HybridAiResponsePayload> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    HYBRID_AI_REQUEST_TIMEOUT_MS
  );

  try {
    const token = await resolveClientAuthToken();
    const res = await fetch("/api/ai/hybrid", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });

    const body = await res.json().catch(() => null);
    if (res.status === 503 && body?.error?.code === "GEMINI_UNAVAILABLE") {
      throw new HybridAiRequestError(GEMINI_OVERLOADED_MESSAGE, null);
    }
    if (!res.ok || !body?.success || !body?.data) {
      throw new Error(AI_TUTOR_UNAVAILABLE_MESSAGE);
    }

    const result = body.data as HybridAiResponsePayload;
    if (result.aiEngineMode !== "live_gemini") {
      throw new Error(AI_TUTOR_UNAVAILABLE_MESSAGE);
    }
    return result;
  } catch (error) {
    if (error instanceof HybridAiRequestError) throw error;
    throw new HybridAiRequestError(
      controller.signal.aborted
        ? "AI Tutor đang phản hồi chậm. Vui lòng thử lại."
        : AI_TUTOR_UNAVAILABLE_MESSAGE,
      error
    );
  } finally {
    clearTimeout(timer);
  }
}
