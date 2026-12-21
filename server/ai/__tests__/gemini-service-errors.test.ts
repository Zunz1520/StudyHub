import assert from "node:assert/strict";
import {
  callGeminiStructuredChat,
  GeminiServiceError,
  type GeminiContentMessage,
} from "../geminiService";
import {
  getStudyHubAiTutorModels,
  STUDYHUB_AI_MODEL,
} from "../studyhubAi";

const API_KEY = "PRIVATE_TEST_API_KEY";
const CONTENTS = [{ role: "user" as const, parts: [{ text: "PRIVATE_PROMPT_AND_DOCUMENT_CONTENT" }] }];
const TUTOR_MODELS = {
  primaryModel: "gemini-3.8-flash",
  fallbackModel: "gemini-3.5-flash-lite",
};
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: { answer: { type: "STRING" } },
  required: ["answer"],
};

function unavailableResponse(retryDelay = "0s"): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: 503,
        message: "The model is overloaded",
        status: "UNAVAILABLE",
        details: [
          {
            "@type": "type.googleapis.com/google.rpc.RetryInfo",
            retryDelay,
          },
        ],
      },
    }),
    {
      status: 503,
      headers: { "Content-Type": "application/json" },
    }
  );
}

function successResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text }],
          },
          finishReason: "STOP",
        },
      ],
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
}

function getRequestedModel(input: RequestInfo | URL): string {
  const url = input instanceof Request ? input.url : String(input);
  return decodeURIComponent(url.match(/\/models\/([^/:]+):generateContent/)?.[1] ?? "");
}

function callGemini(
  signal?: AbortSignal,
  modelSelection?: typeof TUTOR_MODELS,
  timeoutMs?: number,
  contents: GeminiContentMessage[] = CONTENTS,
  responseSchema?: typeof RESPONSE_SCHEMA
): Promise<string> {
  return callGeminiStructuredChat({
    apiKey: API_KEY,
    systemInstruction: "Test instruction that must not be logged.",
    contents,
    signal,
    timeoutMs,
    modelSelection,
    responseSchema,
  });
}

async function testGemini503DiagnosticsAreSafeAndUseful(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  const originalConsoleInfo = console.info;
  const logs: unknown[][] = [];
  globalThis.fetch = async () => unavailableResponse();
  console.error = (...args: unknown[]) => logs.push(args);
  console.warn = (...args: unknown[]) => logs.push(args);
  console.info = (...args: unknown[]) => logs.push(args);

  try {
    await assert.rejects(callGemini());
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    console.info = originalConsoleInfo;
  }

  const failureLog = logs.find(([message]) =>
    String(message).includes("Request failed")
  );
  assert.ok(failureLog);
  const details = failureLog?.[1] as Record<string, unknown>;
  assert.equal(details.stage, "generate_content");
  assert.equal(details.errorCategory, "upstream_unavailable");
  assert.equal(details.httpStatus, 503);
  assert.equal(details.attempts, 2);
  assert.equal(details.errorCode, 503);
  assert.equal(details.geminiStatus, "UNAVAILABLE");
  assert.equal(details.geminiMessage, "The model is overloaded");
  assert.match(details.errorMessage as string, /The model is overloaded/);

  const serializedLog = JSON.stringify(logs);
  assert.doesNotMatch(
    serializedLog,
    /PRIVATE_TEST_API_KEY|PRIVATE_PROMPT_AND_DOCUMENT_CONTENT|Test instruction/
  );
}

async function test503ThenSuccessRetriesOnceWithoutOverlap(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const models: string[] = [];
  let calls = 0;
  let activeRequests = 0;
  let maximumActiveRequests = 0;
  globalThis.fetch = async (input) => {
    calls += 1;
    models.push(getRequestedModel(input));
    activeRequests += 1;
    maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests);
    try {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return calls === 1
        ? unavailableResponse()
        : successResponse('{"answer":"success after retry"}');
    } finally {
      activeRequests -= 1;
    }
  };

  try {
    const result = await callGemini(undefined, TUTOR_MODELS);
    assert.equal(result, '{"answer":"success after retry"}');
    assert.equal(calls, 2);
    assert.deepEqual(models, [
      TUTOR_MODELS.primaryModel,
      TUTOR_MODELS.primaryModel,
    ]);
    assert.equal(maximumActiveRequests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testPrimarySuccessDoesNotCallFallback(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const models: string[] = [];
  globalThis.fetch = async (input) => {
    models.push(getRequestedModel(input));
    return successResponse('{"answer":"primary"}');
  };

  try {
    assert.equal(
      await callGemini(undefined, TUTOR_MODELS),
      '{"answer":"primary"}'
    );
    assert.deepEqual(models, [TUTOR_MODELS.primaryModel]);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testGenericGeminiCallKeepsExistingModel(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const models: string[] = [];
  globalThis.fetch = async (input) => {
    models.push(getRequestedModel(input));
    return successResponse('{"answer":"generic"}');
  };

  try {
    assert.equal(await callGemini(), '{"answer":"generic"}');
    assert.deepEqual(models, [STUDYHUB_AI_MODEL]);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testTutorModelsReadEnvironmentAtRequestTime(): Promise<void> {
  const originalPrimary = process.env.STUDYHUB_AI_PRIMARY_MODEL;
  const originalFallback = process.env.STUDYHUB_AI_FALLBACK_MODEL;
  process.env.STUDYHUB_AI_PRIMARY_MODEL = "primary-test-model";
  process.env.STUDYHUB_AI_FALLBACK_MODEL = "fallback-test-model";

  try {
    assert.deepEqual(getStudyHubAiTutorModels(), {
      primaryModel: "primary-test-model",
      fallbackModel: "fallback-test-model",
    });
  } finally {
    if (originalPrimary === undefined) delete process.env.STUDYHUB_AI_PRIMARY_MODEL;
    else process.env.STUDYHUB_AI_PRIMARY_MODEL = originalPrimary;
    if (originalFallback === undefined) delete process.env.STUDYHUB_AI_FALLBACK_MODEL;
    else process.env.STUDYHUB_AI_FALLBACK_MODEL = originalFallback;
  }
}

async function testFallbackPreservesTutorContextAndSchema(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const models: string[] = [];
  const requestBodies: unknown[] = [];
  let activeRequests = 0;
  let maximumActiveRequests = 0;
  let calls = 0;
  const tutorContents = [
    { role: "user" as const, parts: [{ text: "<APPROVED_DOCUMENTS_DATA_ONLY>RAG_CONTEXT</APPROVED_DOCUMENTS_DATA_ONLY>" }] },
    { role: "model" as const, parts: [{ text: "PRIOR_CONVERSATION_ASSISTANT" }] },
    { role: "user" as const, parts: [{ text: "SUBJECT=Physics; GRADE=10; LESSON=Newton" }] },
  ];

  globalThis.fetch = async (input, init) => {
    calls += 1;
    activeRequests += 1;
    maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests);
    models.push(getRequestedModel(input));
    if (typeof init?.body === "string") {
      requestBodies.push(JSON.parse(init.body));
    }

    try {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (calls <= 2) return unavailableResponse();
      return successResponse('{"answer":"fallback answer"}');
    } finally {
      activeRequests -= 1;
    }
  };

  try {
    const result = await callGemini(
      undefined,
      TUTOR_MODELS,
      undefined,
      tutorContents,
      RESPONSE_SCHEMA
    );
    assert.equal(result, '{"answer":"fallback answer"}');
    assert.deepEqual(models, [
      TUTOR_MODELS.primaryModel,
      TUTOR_MODELS.primaryModel,
      TUTOR_MODELS.fallbackModel,
    ]);
    assert.equal(maximumActiveRequests, 1);
    assert.equal(requestBodies.length, 3);
    assert.deepEqual(requestBodies[0], requestBodies[1]);
    assert.deepEqual(requestBodies[1], requestBodies[2]);
    assert.match(JSON.stringify(requestBodies[2]), /RAG_CONTEXT/);
    assert.match(JSON.stringify(requestBodies[2]), /PRIOR_CONVERSATION_ASSISTANT/);
    assert.match(JSON.stringify(requestBodies[2]), /SUBJECT=Physics; GRADE=10; LESSON=Newton/);
    assert.match(JSON.stringify(requestBodies[2]), /responseSchema/);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testLate503SkipsRetryToKeepFallbackBudget(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const models: string[] = [];
  let calls = 0;
  globalThis.fetch = async (input) => {
    calls += 1;
    models.push(getRequestedModel(input));
    if (calls === 1) {
      await new Promise((resolve) => setTimeout(resolve, 3_900));
      return unavailableResponse("10s");
    }
    return successResponse('{"answer":"fallback after late 503"}');
  };

  try {
    const result = await callGemini(undefined, TUTOR_MODELS, 5_000);
    assert.equal(result, '{"answer":"fallback after late 503"}');
    assert.deepEqual(models, [
      TUTOR_MODELS.primaryModel,
      TUTOR_MODELS.fallbackModel,
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testTwo503ResponsesReturnFriendlyOverloadError(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return unavailableResponse();
  };
  console.error = () => undefined;

  try {
    await assert.rejects(
      callGemini(undefined, TUTOR_MODELS),
      (error: unknown) =>
        error instanceof GeminiServiceError &&
        error.category === "upstream_unavailable" &&
        error.message === "Gemini đang quá tải. Vui lòng thử lại sau."
    );
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
}

async function testTotalDeadlineIncludesFallbackAttempt(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  const originalConsoleInfo = console.info;
  let calls = 0;
  const startedAt = Date.now();
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    if (calls <= 2) return unavailableResponse();
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal?.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true }
      );
    });
  };
  console.error = () => undefined;
  console.warn = () => undefined;
  console.info = () => undefined;

  try {
    await assert.rejects(
      callGemini(undefined, TUTOR_MODELS, 5_000),
      (error: unknown) =>
        error instanceof GeminiServiceError &&
        error.category === "timeout" &&
        error.timeoutScope === "overall_deadline"
    );
    assert.equal(calls, 3);
    assert.ok(Date.now() - startedAt <= 5_500);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    console.info = originalConsoleInfo;
  }
}

async function testPrimaryAttemptTimeoutFallsBackWithinDeadline(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  const originalConsoleInfo = console.info;
  const models: string[] = [];
  let calls = 0;
  let activeRequests = 0;
  let maximumActiveRequests = 0;
  const startedAt = Date.now();
  globalThis.fetch = async (input, init) => {
    calls += 1;
    const model = getRequestedModel(input);
    models.push(model);
    activeRequests += 1;
    maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests);
    try {
      if (model === TUTOR_MODELS.primaryModel) {
        return await new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        });
      }
      return successResponse('{"answer":"fallback after primary timeout"}');
    } finally {
      activeRequests -= 1;
    }
  };
  console.error = () => undefined;
  console.warn = () => undefined;
  console.info = () => undefined;

  try {
    const result = await callGemini(undefined, TUTOR_MODELS);
    assert.equal(result, '{"answer":"fallback after primary timeout"}');
    assert.deepEqual(models, [
      TUTOR_MODELS.primaryModel,
      TUTOR_MODELS.fallbackModel,
    ]);
    assert.equal(maximumActiveRequests, 1);
    assert.ok(Date.now() - startedAt < 45_000);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    console.info = originalConsoleInfo;
  }
}

async function testTimeoutIsNotRetried(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  const originalConsoleInfo = console.info;
  let calls = 0;
  const startedAt = Date.now();
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal?.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true }
      );
    });
  };
  console.error = () => undefined;
  console.warn = () => undefined;
  console.info = () => undefined;

  try {
    await assert.rejects(
      callGemini(undefined, undefined, 5_000),
      (error: unknown) =>
        error instanceof GeminiServiceError &&
        error.category === "timeout" &&
        error.timeoutScope === "overall_deadline"
    );
    assert.equal(calls, 1);
    assert.ok(Date.now() - startedAt <= 5_500);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
    console.info = originalConsoleInfo;
  }
}

async function testCallerCancellationIsNotRetried(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const controller = new AbortController();
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal?.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true }
      );
    });
  };
  console.error = () => undefined;
  const abortTimer = setTimeout(() => controller.abort(), 20);

  try {
    await assert.rejects(
      callGemini(controller.signal, TUTOR_MODELS),
      (error: unknown) =>
        error instanceof GeminiServiceError && error.category === "cancelled"
    );
    assert.equal(calls, 1);
  } finally {
    clearTimeout(abortTimer);
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
}

async function test429IsNotRetried(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        error: {
          code: 429,
          message: "Quota exceeded",
          status: "RESOURCE_EXHAUSTED",
        },
      }),
      {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }
    );
  };
  console.error = () => undefined;

  try {
    await assert.rejects(
      callGemini(undefined, TUTOR_MODELS),
      (error: unknown) =>
        error instanceof GeminiServiceError &&
        error.category === "rate_limited"
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
}

async function testAuthenticationAndInvalidRequestsDoNotFallback(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  let calls = 0;
  const cases = [
    { status: 400, category: "invalid_request" },
    { status: 401, category: "authentication" },
    { status: 403, category: "authentication" },
  ] as const;
  console.error = () => undefined;
  console.warn = () => undefined;

  try {
    for (const testCase of cases) {
      calls = 0;
      globalThis.fetch = async () => {
        calls += 1;
        return new Response(
          JSON.stringify({
            error: {
              code: testCase.status,
              message: "Request rejected",
              status: testCase.status === 400 ? "INVALID_ARGUMENT" : "PERMISSION_DENIED",
            },
          }),
          {
            status: testCase.status,
            headers: { "Content-Type": "application/json" },
          }
        );
      };

      await assert.rejects(
        callGemini(undefined, TUTOR_MODELS),
        (error: unknown) =>
          error instanceof GeminiServiceError &&
          error.category === testCase.category
      );
      assert.equal(calls, 1);
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
  }
}

async function run(): Promise<void> {
  await testGemini503DiagnosticsAreSafeAndUseful();
  await testGenericGeminiCallKeepsExistingModel();
  await testTutorModelsReadEnvironmentAtRequestTime();
  await testPrimarySuccessDoesNotCallFallback();
  await test503ThenSuccessRetriesOnceWithoutOverlap();
  await testFallbackPreservesTutorContextAndSchema();
  await testLate503SkipsRetryToKeepFallbackBudget();
  await testTwo503ResponsesReturnFriendlyOverloadError();
  await testPrimaryAttemptTimeoutFallsBackWithinDeadline();
  await testTotalDeadlineIncludesFallbackAttempt();
  await testTimeoutIsNotRetried();
  await testCallerCancellationIsNotRetried();
  await test429IsNotRetried();
  await testAuthenticationAndInvalidRequestsDoNotFallback();
  console.log("✅ Gemini service error diagnostics and retry tests passed.");
}

run().catch((err) => {
  console.error("❌ Gemini service error diagnostics and retry test failure:", err);
  process.exit(1);
});
