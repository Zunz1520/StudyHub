import { loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { APP_MODE } from "../config/appMode";
import { supabase } from "../lib/supabase";
import {
  generateLocalFallbackAiResponse,
  type HybridAiRequestInput,
  type HybridAiResponsePayload,
} from "./ClientHybridAiFallback";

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
  try {
    const token = await resolveClientAuthToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);

    try {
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
      if (res.ok && body?.success && body?.data) {
        return body.data as HybridAiResponsePayload;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Server offline, timeout, or network failure -> transparent client local fallback
  }

  return generateLocalFallbackAiResponse(input);
}
