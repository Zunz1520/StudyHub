import assert from "node:assert/strict";
import { callHybridAiEngine } from "../hybridAiClient";

function responseFetch(payload: unknown, status = 200): typeof fetch {
  return async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    });
}

async function testLiveGeminiResponseIsReturned(): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = responseFetch({
    success: true,
    data: {
      aiEngineMode: "live_gemini",
      answer: "Câu trả lời từ Gemini.",
    },
  });

  try {
    const result = await callHybridAiEngine({ prompt: "Giải thích nội dung này" });
    assert.equal(result.aiEngineMode, "live_gemini");
    assert.equal(result.answer, "Câu trả lời từ Gemini.");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testFallbackAndNetworkFailuresAreNotReturnedAsAnswers(): Promise<void> {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = responseFetch({
      success: true,
      data: {
        aiEngineMode: "local_fallback",
        answer: "Nội dung fallback không được hiển thị.",
      },
    });
    await assert.rejects(
      callHybridAiEngine({ prompt: "Câu hỏi" }),
      /AI Tutor hiện chưa thể trả lời/
    );

    globalThis.fetch = async () => {
      throw new Error("private upstream diagnostic");
    };
    await assert.rejects(
      callHybridAiEngine({ prompt: "Câu hỏi" }),
      (error: unknown) =>
        error instanceof Error &&
        error.message === "AI Tutor hiện chưa thể trả lời. Vui lòng thử lại." &&
        !error.message.includes("private upstream diagnostic")
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testGeminiUnavailableMessageCanBeRetriedByTheStudent(): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = responseFetch(
    {
      success: false,
      error: {
        code: "GEMINI_UNAVAILABLE",
        message: "private server diagnostic",
      },
    },
    503
  );

  try {
    await assert.rejects(
      callHybridAiEngine({ prompt: "Câu hỏi" }),
      (error: unknown) =>
        error instanceof Error &&
        error.message === "Gemini đang quá tải. Vui lòng thử lại sau." &&
        !error.message.includes("private server diagnostic")
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function run(): Promise<void> {
  await testLiveGeminiResponseIsReturned();
  await testFallbackAndNetworkFailuresAreNotReturnedAsAnswers();
  await testGeminiUnavailableMessageCanBeRetriedByTheStudent();
  console.log("✅ Hybrid AI client tests passed.");
}

run().catch((err) => {
  console.error("❌ Hybrid AI client test failure:", err);
  process.exit(1);
});
