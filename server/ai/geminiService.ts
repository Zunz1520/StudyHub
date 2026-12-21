import { GoogleGenAI } from "@google/genai";
import { STUDYHUB_AI_MODEL } from "./studyhubAi";

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiContentMessage {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiModelSelection {
  primaryModel: string;
  fallbackModel?: string | null;
}

export type GeminiErrorCategory =
  | "timeout"
  | "cancelled"
  | "configuration"
  | "authentication"
  | "model_unavailable"
  | "rate_limited"
  | "invalid_request"
  | "upstream_unavailable"
  | "upstream_server"
  | "network_or_sdk";

export type GeminiTimeoutScope = "internal_attempt" | "overall_deadline";

export class GeminiServiceError extends Error {
  constructor(
    readonly category: GeminiErrorCategory,
    readonly httpStatus: number | null,
    cause: unknown,
    readonly timeoutScope?: GeminiTimeoutScope
  ) {
    const message = {
      timeout: "Dịch vụ AI phản hồi chậm quá giới hạn. Vui lòng thử lại.",
      cancelled: "Yêu cầu Gemini đã bị hủy.",
      configuration: "GEMINI_API_KEY chưa được cấu hình trên máy chủ.",
      authentication: "API Key không hợp lệ hoặc đã bị vô hiệu hóa.",
      model_unavailable: "Mô hình Gemini hiện không khả dụng.",
      rate_limited: "Lỗi giới hạn lượt gọi AI (Rate Limit / Quota). Vui lòng thử lại sau 1 phút.",
      invalid_request: "Gemini không chấp nhận yêu cầu hiện tại.",
      upstream_unavailable: "Gemini đang quá tải. Vui lòng thử lại sau.",
      upstream_server: "Dịch vụ Gemini hiện đang gặp sự cố. Vui lòng thử lại.",
      network_or_sdk: "Đã xảy ra lỗi khi kết nối với dịch vụ Gemini AI.",
    }[category];
    super(message, { cause });
    this.name = "GeminiServiceError";
  }
}

function getHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const error = err as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
  };
  const status = error.status ?? error.statusCode ?? error.response?.status;
  return typeof status === "number" && Number.isInteger(status) ? status : null;
}

function getErrorBody(err: unknown): Record<string, unknown> | null {
  if (!err || typeof err !== "object") return null;
  const sdkError = err as { error?: unknown; body?: unknown; message?: unknown };
  const candidates = [sdkError.error, sdkError.body, sdkError.message];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const body = candidate as Record<string, unknown>;
      const nestedError = body.error;
      return nestedError && typeof nestedError === "object" && !Array.isArray(nestedError)
        ? (nestedError as Record<string, unknown>)
        : body;
    }

    if (typeof candidate === "string") {
      try {
        const parsed: unknown = JSON.parse(candidate);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const body = parsed as Record<string, unknown>;
        const nestedError = body.error;
        return nestedError && typeof nestedError === "object" && !Array.isArray(nestedError)
          ? (nestedError as Record<string, unknown>)
          : body;
      } catch {
        continue;
      }
    }
  }
  return null;
}

function isRetryableUnavailable(err: unknown): boolean {
  const bodyStatus = getErrorBody(err)?.status;
  return (
    getHttpStatus(err) === 503 &&
    (bodyStatus === undefined || bodyStatus === "UNAVAILABLE")
  );
}

function getRetryDelayMs(err: unknown): number {
  const details = getErrorBody(err)?.details;
  const retryInfo = Array.isArray(details)
    ? details.find(
        (detail) =>
          detail &&
          typeof detail === "object" &&
          (detail as Record<string, unknown>)["@type"] ===
            "type.googleapis.com/google.rpc.RetryInfo"
      )
    : undefined;
  const retryDelay =
    retryInfo && typeof retryInfo === "object"
      ? (retryInfo as Record<string, unknown>).retryDelay
      : undefined;
  let upstreamDelayMs: number | null = null;

  if (typeof retryDelay === "string") {
    const match = /^(\d+(?:\.\d+)?)s$/.exec(retryDelay);
    if (match) upstreamDelayMs = Number(match[1]) * 1_000;
  } else if (retryDelay && typeof retryDelay === "object") {
    const duration = retryDelay as { seconds?: unknown; nanos?: unknown };
    const seconds = Number(duration.seconds ?? 0);
    const nanos = Number(duration.nanos ?? 0);
    if (Number.isFinite(seconds) && Number.isFinite(nanos)) {
      upstreamDelayMs = seconds * 1_000 + nanos / 1_000_000;
    }
  }

  const delayMs = upstreamDelayMs ?? 1_000;
  return Math.max(100, Math.min(delayMs, 5_000));
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error("Request cancelled"));
  }

  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(signal.reason ?? new Error("Request cancelled"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}

function getRequestContent(options: {
  systemInstruction: string;
  contents: GeminiContentMessage[];
}): string[] {
  return [
    options.systemInstruction,
    ...options.contents.flatMap((message) =>
      message.parts.flatMap((part) =>
        "text" in part ? [part.text] : [part.inlineData.data]
      )
    ),
  ].filter(Boolean);
}

function errorMessageContainsRequestContent(
  message: string,
  requestContent: string[]
): boolean {
  const normalizedMessage = message.replace(/\s+/g, " ").toLowerCase();
  return requestContent.some((content) => {
    const normalizedContent = content.replace(/\s+/g, " ").trim().toLowerCase();
    if (normalizedContent.length < 4) return false;
    if (normalizedMessage.includes(normalizedContent)) return true;

    const windowSize = Math.min(24, normalizedContent.length);
    const step = Math.max(1, Math.floor(windowSize / 2));
    for (let index = 0; index <= normalizedContent.length - windowSize; index += step) {
      if (normalizedMessage.includes(normalizedContent.slice(index, index + windowSize))) {
        return true;
      }
    }
    return false;
  });
}

function sanitizeErrorDetail(
  value: unknown,
  apiKey: string | null | undefined,
  requestContent: string[]
): string | number | null {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || !value) return null;

  let sanitized = value;
  const configuredKey = apiKey ?? process.env.GEMINI_API_KEY;
  if (configuredKey) sanitized = sanitized.split(configuredKey).join("[REDACTED]");
  sanitized = sanitized
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED]")
    .replace(
      /\b(x-goog-api-key|authorization)\s*[:=]\s*(?:bearer\s+)?[^\s,;]+/gi,
      "$1: [REDACTED]"
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|api-key)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(
      /(["']?(?:api[_-]?key|access[_-]?token|authorization)["']?\s*:\s*["'])[^"']+(["'])/gi,
      "$1[REDACTED]$2"
    );

  if (errorMessageContainsRequestContent(sanitized, requestContent)) {
    return "[REDACTED: error detail contains request content]";
  }
  return sanitized.slice(0, 500);
}

export function getGeminiErrorDiagnostics(err: unknown): {
  errorCategory: GeminiErrorCategory;
  httpStatus: number | null;
  timeoutScope?: GeminiTimeoutScope;
} {
  if (err instanceof GeminiServiceError) {
    return {
      errorCategory: err.category,
      httpStatus: err.httpStatus,
      ...(err.timeoutScope ? { timeoutScope: err.timeoutScope } : {}),
    };
  }

  const httpStatus = getHttpStatus(err);
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : "";
  const message = err instanceof Error ? err.message.toLowerCase() : "";

  let errorCategory: GeminiErrorCategory;
  if (/timeout|timed out|etimedout/.test(`${code} ${message}`)) {
    errorCategory = "timeout";
  } else if (err instanceof Error && err.name === "AbortError") {
    errorCategory = "cancelled";
  } else if (message.includes("gemini_api_key")) {
    errorCategory = "configuration";
  } else if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    message.includes("api key") ||
    message.includes("key not valid")
  ) {
    errorCategory = "authentication";
  } else if (httpStatus === 404 || message.includes("model not found")) {
    errorCategory = "model_unavailable";
  } else if (
    httpStatus === 429 ||
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("exhausted")
  ) {
    errorCategory = "rate_limited";
  } else if (httpStatus === 400) {
    errorCategory = "invalid_request";
  } else if (
    httpStatus === 503 &&
    (getErrorBody(err)?.status === undefined ||
      getErrorBody(err)?.status === "UNAVAILABLE")
  ) {
    errorCategory = "upstream_unavailable";
  } else if (httpStatus !== null && httpStatus >= 500) {
    errorCategory = "upstream_server";
  } else {
    errorCategory = "network_or_sdk";
  }

  return { errorCategory, httpStatus };
}

export function getGeminiClient(apiKeyOverride?: string | null): GoogleGenAI {
  const apiKey =
    apiKeyOverride === undefined ? process.env.GEMINI_API_KEY : apiKeyOverride;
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
  apiKey?: string | null;
  signal?: AbortSignal;
  modelSelection?: GeminiModelSelection;
}): Promise<string> {
  const timeoutMs = Math.max(5_000, Math.min(options.timeoutMs ?? 45_000, 90_000));
  const startedAt = Date.now();
  const deadlineAt = startedAt + timeoutMs;
  const primaryModel =
    options.modelSelection?.primaryModel.trim() || STUDYHUB_AI_MODEL;
  const configuredFallbackModel = options.modelSelection?.fallbackModel?.trim();
  const fallbackModel =
    configuredFallbackModel && configuredFallbackModel !== primaryModel
      ? configuredFallbackModel
      : null;
  const fallbackReserveMs = fallbackModel
    ? Math.min(6_000, Math.floor((timeoutMs * 6) / 45))
    : 0;
  const primaryInitialBudgetMs = timeoutMs - fallbackReserveMs;
  const minimumRetryAttemptMs = Math.min(
    2_000,
    Math.max(100, Math.floor(timeoutMs / 20))
  );
  const minimumFallbackBudgetMs = Math.min(5_000, fallbackReserveMs);
  const controller = new AbortController();
  let timedOut = false;
  let callerCancelled = false;
  let currentModel = primaryModel;
  let requestCount = 0;
  let retryCount = 0;
  let fallbackAttempted = false;
  const onCallerAbort = () => {
    callerCancelled = true;
    controller.abort(options.signal?.reason);
  };
  if (options.signal?.aborted) {
    onCallerAbort();
  } else {
    options.signal?.addEventListener("abort", onCallerAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("AI_TIMEOUT"));
  }, timeoutMs);

  try {
    if (options.signal?.aborted) {
      throw new GeminiServiceError("cancelled", null, options.signal.reason);
    }
    const ai = getGeminiClient(options.apiKey);
    let response: Awaited<ReturnType<typeof ai.models.generateContent>>;
    while (true) {
      const remainingMs = Math.max(0, deadlineAt - Date.now());
      if (remainingMs <= 0) {
        timedOut = true;
        controller.abort(new Error("AI_TIMEOUT"));
        throw new GeminiServiceError(
          "timeout",
          null,
          new Error("AI_TIMEOUT"),
          "overall_deadline"
        );
      }
      const requestTimeoutMs =
        fallbackModel && currentModel === primaryModel
          ? retryCount === 0
            ? Math.min(remainingMs, primaryInitialBudgetMs)
            : Math.max(1, remainingMs - fallbackReserveMs)
          : remainingMs;
      const attemptStartedAt = Date.now();
      requestCount += 1;
      console.info("[GeminiService] Calling model:", {
        stage: "generate_content",
        model: currentModel,
        attempt: requestCount,
        timeoutBudgetMs: requestTimeoutMs,
      });

      const attemptController = new AbortController();
      const abortAttempt = () =>
        attemptController.abort(controller.signal.reason);
      if (controller.signal.aborted) {
        abortAttempt();
      } else {
        controller.signal.addEventListener("abort", abortAttempt, { once: true });
      }
      let attemptTimedOut = false;
      const attemptTimer = setTimeout(() => {
        attemptTimedOut = true;
        attemptController.abort(new Error("AI_TIMEOUT"));
      }, requestTimeoutMs);
      let attemptError: unknown = null;

      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents: options.contents,
          config: {
            systemInstruction: options.systemInstruction,
            ...(options.responseSchema
              ? {
                  responseMimeType: "application/json",
                  responseSchema: options.responseSchema,
                }
              : {}),
            httpOptions: {
              timeout: requestTimeoutMs + 1_000,
              retryOptions: { attempts: 1 },
            },
            abortSignal: attemptController.signal,
          },
        });
      } catch (err) {
        attemptError =
          attemptTimedOut && !timedOut && !callerCancelled
            ? new Error("AI_TIMEOUT", { cause: err })
            : err;
      } finally {
        clearTimeout(attemptTimer);
        controller.signal.removeEventListener("abort", abortAttempt);
      }

      if (!attemptError) {
        console.info("[GeminiService] Model attempt completed:", {
          stage: "generate_content",
          model: currentModel,
          attempt: requestCount,
          durationMs: Date.now() - attemptStartedAt,
          errorCategory: "none",
        });
        break;
      }

      const diagnostics = callerCancelled ||
        (attemptError instanceof Error && attemptError.name === "AbortError")
        ? {
            errorCategory: "cancelled" as const,
            httpStatus: getHttpStatus(attemptError),
          }
        : timedOut
        ? {
            errorCategory: "timeout" as const,
            httpStatus: getHttpStatus(attemptError),
            timeoutScope: "overall_deadline" as const,
          }
        : attemptTimedOut
          ? {
              errorCategory: "timeout" as const,
              httpStatus: getHttpStatus(attemptError),
              timeoutScope: "internal_attempt" as const,
            }
          : getGeminiErrorDiagnostics(attemptError);
      const errorBody = getErrorBody(attemptError);
      const requestContent = getRequestContent(options);
      console.warn("[GeminiService] Model attempt failed:", {
        stage: "generate_content",
        model: currentModel,
        attempt: requestCount,
        durationMs: Date.now() - attemptStartedAt,
        ...diagnostics,
        errorMessage: sanitizeErrorDetail(
          attemptError instanceof Error
            ? attemptError.message
            : String(attemptError),
          options.apiKey,
          requestContent
        ),
        errorCode: sanitizeErrorDetail(
          errorBody?.code,
          options.apiKey,
          requestContent
        ),
        geminiStatus: sanitizeErrorDetail(
          errorBody?.status,
          options.apiKey,
          requestContent
        ),
        geminiMessage: sanitizeErrorDetail(
          errorBody?.message,
          options.apiKey,
          requestContent
        ),
      });

      if (callerCancelled || (controller.signal.aborted && !timedOut)) {
        throw attemptError;
      }

      if (timedOut) {
        throw new GeminiServiceError(
          "timeout",
          getHttpStatus(attemptError),
          attemptError,
          "overall_deadline"
        );
      }

      if (attemptTimedOut) {
        const fallbackBudgetMs = deadlineAt - Date.now();
        if (
          currentModel === primaryModel &&
          fallbackModel &&
          !fallbackAttempted &&
          fallbackBudgetMs >= minimumFallbackBudgetMs
        ) {
          console.warn("[GeminiService] Switching to fallback model:", {
            stage: "generate_content",
            fromModel: primaryModel,
            toModel: fallbackModel,
            reason: "primary_attempt_timeout",
            remainingBudgetMs: fallbackBudgetMs,
          });
          currentModel = fallbackModel;
          fallbackAttempted = true;
          continue;
        }

        throw new GeminiServiceError(
          "timeout",
          getHttpStatus(attemptError),
          attemptError,
          "internal_attempt"
        );
      }

      if (!isRetryableUnavailable(attemptError) || controller.signal.aborted) {
        throw attemptError;
      }

      const retryDelayMs = getRetryDelayMs(attemptError);
      if (currentModel === primaryModel && retryCount === 0) {
        if (!fallbackModel) {
          console.warn("[GeminiService] Retrying unavailable request:", {
            stage: "generate_content",
            model: primaryModel,
            retryDelayMs,
            attempt: requestCount,
          });
          await waitForRetry(retryDelayMs, controller.signal);
          retryCount = 1;
          continue;
        }

        const retryBudgetMs =
          deadlineAt - Date.now() - retryDelayMs - fallbackReserveMs;
        if (retryBudgetMs >= minimumRetryAttemptMs) {
          console.warn("[GeminiService] Retrying primary after UNAVAILABLE:", {
            stage: "generate_content",
            model: primaryModel,
            retryDelayMs,
            retryBudgetMs,
            fallbackReserveMs,
          });
          await waitForRetry(retryDelayMs, controller.signal);
          if (
            deadlineAt - Date.now() - fallbackReserveMs >=
            minimumRetryAttemptMs
          ) {
            retryCount = 1;
            continue;
          }
        }
      }

      const fallbackBudgetMs = deadlineAt - Date.now();
      if (
        currentModel === primaryModel &&
        fallbackModel &&
        !fallbackAttempted &&
        fallbackBudgetMs >= minimumFallbackBudgetMs
      ) {
        const reason =
          retryCount > 0
            ? "primary_retry_unavailable"
            : "insufficient_budget_for_primary_retry";
        console.warn("[GeminiService] Switching to fallback model:", {
          stage: "generate_content",
          fromModel: primaryModel,
          toModel: fallbackModel,
          reason,
          remainingBudgetMs: fallbackBudgetMs,
        });
        currentModel = fallbackModel;
        fallbackAttempted = true;
        continue;
      }

      throw attemptError;
    }

    if (!response || !response.text) {
      throw new Error("Mô hình AI không trả về nội dung phản hồi.");
    }

    console.info("[GeminiService] Request completed:", {
      stage: "generate_content",
      model: currentModel,
      durationMs: Date.now() - startedAt,
      httpStatus: response.sdkHttpResponse?.responseInternal?.status ?? null,
      attempts: requestCount,
      errorCategory: "none",
    });
    return response.text;
  } catch (err) {
    const errorBody = getErrorBody(err);
    const requestContent = getRequestContent(options);
    const diagnostics = callerCancelled ||
      (err instanceof Error && err.name === "AbortError")
      ? {
          errorCategory: "cancelled" as const,
          httpStatus: getHttpStatus(err),
        }
      : timedOut
      ? {
          errorCategory: "timeout" as const,
          httpStatus: getHttpStatus(err),
          timeoutScope: "overall_deadline" as const,
        }
      : getGeminiErrorDiagnostics(err);
    console.error("[GeminiService] Request failed:", {
      stage: "generate_content",
      model: currentModel,
      durationMs: Date.now() - startedAt,
      attempts: requestCount,
      ...diagnostics,
      errorMessage: sanitizeErrorDetail(
        err instanceof Error ? err.message : String(err),
        options.apiKey,
        requestContent
      ),
      errorCode: sanitizeErrorDetail(
        errorBody?.code ??
          (err && typeof err === "object" && "code" in err
            ? (err as { code?: unknown }).code
            : null),
        options.apiKey,
        requestContent
      ),
      geminiStatus: sanitizeErrorDetail(
        errorBody?.status,
        options.apiKey,
        requestContent
      ),
      geminiMessage: sanitizeErrorDetail(
        errorBody?.message,
        options.apiKey,
        requestContent
      ),
    });
    throw new GeminiServiceError(
      diagnostics.errorCategory,
      diagnostics.httpStatus,
      err,
      diagnostics.timeoutScope
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  }
}
