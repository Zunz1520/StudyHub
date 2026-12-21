import assert from "node:assert/strict";
import { routeHybridAiRequest } from "../hybridAiRouter";
import { GeminiServiceError } from "../geminiService";

async function testSuccessfulGeminiResponse(): Promise<void> {
  const result = await routeHybridAiRequest(
    { prompt: "Giải thích định luật II Newton", subject: "Vật lý", grade: 10 },
    {
      apiKey: "unit-test-key",
      callGeminiFn: async () => ({
        answer: "Định luật II Newton mô tả mối liên hệ giữa lực và gia tốc.",
        suggestedQuestion: "Nếu lực tăng gấp đôi thì gia tốc thay đổi thế nào?",
      }),
    }
  );

  assert.equal(result.aiEngineMode, "live_gemini");
  assert.match(result.answer, /Định luật II Newton/);
  assert.equal(
    result.suggestedQuestion,
    "Nếu lực tăng gấp đôi thì gia tốc thay đổi thế nào?"
  );
}

async function testTimeoutCancelsAndDoesNotRetryByDefault(): Promise<void> {
  let callCount = 0;
  let wasAborted = false;
  const originalError = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => logs.push(args);

  try {
    const result = await routeHybridAiRequest(
      { prompt: "Giải thích vận tốc tức thời", subject: "Vật lý", grade: 10 },
      {
        apiKey: "unit-test-key",
        timeoutMs: 20,
        callGeminiFn: (_input, _intent, _knowledgeContext, signal) => {
          callCount += 1;
          signal?.addEventListener("abort", () => {
            wasAborted = true;
          });
          return new Promise(() => {});
        },
      }
    );

    assert.equal(result.aiEngineMode, "local_fallback");
    assert.match(result.answer, /Kết nối Gemini quá thời gian phản hồi/);
  } finally {
    console.error = originalError;
  }

  assert.equal(callCount, 1);
  assert.equal(wasAborted, true);
  const failureLog = logs.find(([message]) =>
    String(message).includes("Gemini request failed")
  );
  assert.ok(failureLog);
  assert.equal(
    (failureLog?.[1] as { errorCategory?: string }).errorCategory,
    "timeout"
  );
  assert.equal(
    (failureLog?.[1] as { httpStatus?: number | null }).httpStatus,
    null
  );
  assert.doesNotMatch(JSON.stringify(logs), /unit-test-key|vận tốc tức thời/i);
}

async function testCallerCancellationIsPreserved(): Promise<void> {
  const controller = new AbortController();
  const request = routeHybridAiRequest(
    { prompt: "Câu hỏi không cần ghi vào log", subject: "Vật lý" },
    {
      apiKey: "unit-test-key",
      signal: controller.signal,
      callGeminiFn: (_input, _intent, _knowledgeContext, signal) =>
        new Promise((_, reject) => {
          signal?.addEventListener(
            "abort",
            () => reject(signal.reason),
            { once: true }
          );
        }),
    }
  );
  controller.abort(new Error("CLIENT_DISCONNECTED"));

  await assert.rejects(request, /CLIENT_DISCONNECTED/);
}

async function testGemini503DoesNotReceiveRouterRetry(): Promise<void> {
  let callCount = 0;
  await assert.rejects(
    routeHybridAiRequest(
      { prompt: "Câu hỏi", subject: "Vật lý" },
      {
        apiKey: "unit-test-key",
        maxRetries: 2,
        callGeminiFn: async () => {
          callCount += 1;
          throw new GeminiServiceError(
            "upstream_unavailable",
            503,
            new Error("model overloaded")
          );
        },
      }
    ),
    (error: unknown) =>
      error instanceof GeminiServiceError &&
      error.category === "upstream_unavailable"
  );
  assert.equal(callCount, 1);
}

async function run(): Promise<void> {
  await testSuccessfulGeminiResponse();
  await testTimeoutCancelsAndDoesNotRetryByDefault();
  await testCallerCancellationIsPreserved();
  await testGemini503DoesNotReceiveRouterRetry();
  console.log("✅ Hybrid AI timeout tests passed.");
}

run().catch((err) => {
  console.error("❌ Hybrid AI timeout test failure:", err);
  process.exit(1);
});
