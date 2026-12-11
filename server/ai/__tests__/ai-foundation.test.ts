import assert from "node:assert/strict";
import { getGeminiClient } from "../geminiService";
import { getActiveSystemPrompt } from "../promptManager";
import {
  createConversation,
  getConversationById,
  deleteConversation,
  storeMessage,
  listUserConversations,
} from "../conversationService";

function testGeminiClientConfig(): void {
  // If GEMINI_API_KEY is not set or placeholder, getGeminiClient throws.
  // We can test that it throws when key is missing/placeholder or succeeds when valid.
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "MY_GEMINI_API_KEY";
  assert.throws(() => getGeminiClient(), /chưa được cấu hình/);

  process.env.GEMINI_API_KEY = "AIzaSyTestKey123456789";
  const client = getGeminiClient();
  assert.ok(client);

  process.env.GEMINI_API_KEY = originalKey;
}

async function testPromptManagerFallback(): Promise<void> {
  // When no Supabase client is provided or DB query fails, prompt manager returns centralized V1 instruction
  const prompt = await getActiveSystemPrompt(null, {
    subject: "Vật lý",
    grade: 10,
    textbookSeries: "GDPT 2018 – Kết nối tri thức",
  });

  assert.ok(prompt.includes("StudyHub AI"));
  assert.ok(prompt.includes("Vật lý"));
  assert.ok(prompt.includes("10"));
}

async function testConversationServiceMockWorkflow(): Promise<void> {
  // Create mock Supabase client for conversation testing
  const mockConversations: any[] = [];
  const mockMessages: any[] = [];

  const mockSupabase = {
    from(table: string) {
      if (table === "ai_conversations") {
        return {
          insert(payload: any) {
            const newConv = {
              id: "conv-" + Math.random().toString(36).substring(2, 9),
              ...payload,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            mockConversations.push(newConv);
            return {
              select() {
                return {
                  single() {
                    return Promise.resolve({ data: newConv, error: null });
                  },
                };
              },
            };
          },
          select() {
            return {
              eq(col: string, val: any) {
                const filtered = mockConversations.filter((c) => c[col] === val);
                return {
                  eq(col2: string, val2: any) {
                    const doubleFiltered = filtered.filter((c) => c[col2] === val2);
                    return {
                      maybeSingle() {
                        return Promise.resolve({ data: doubleFiltered[0] || null, error: null });
                      },
                    };
                  },
                  maybeSingle() {
                    return Promise.resolve({ data: filtered[0] || null, error: null });
                  },
                  order() {
                    return Promise.resolve({ data: filtered, error: null });
                  },
                };
              },
            };
          },
          delete() {
            return {
              eq(col: string, val: any) {
                return {
                  eq(col2: string, val2: any) {
                    const idx = mockConversations.findIndex(
                      (c) => c[col] === val && c[col2] === val2
                    );
                    if (idx >= 0) mockConversations.splice(idx, 1);
                    return Promise.resolve({ error: null });
                  },
                };
              },
            };
          },
          update() {
            return {
              eq() {
                return Promise.resolve({ error: null });
              },
            };
          },
        };
      }
      if (table === "ai_messages") {
        return {
          insert(payload: any) {
            const newMsg = {
              id: "msg-" + Math.random().toString(36).substring(2, 9),
              ...payload,
              created_at: new Date().toISOString(),
            };
            mockMessages.push(newMsg);
            return {
              select() {
                return {
                  single() {
                    return Promise.resolve({ data: newMsg, error: null });
                  },
                };
              },
            };
          },
          select() {
            return {
              eq(col: string, val: any) {
                const filtered = mockMessages.filter((m) => m[col] === val);
                return {
                  order() {
                    return Promise.resolve({ data: filtered, error: null });
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as any;

  const userId = "user-abc-123";
  const otherUserId = "user-xyz-999";

  // 1. Create conversation
  const conv = await createConversation(mockSupabase, userId, {
    title: "Giải thích vận tốc trung bình",
    subjectId: "physics",
    grade: 10,
  });

  assert.equal(conv.user_id, userId);
  assert.equal(conv.title, "Giải thích vận tốc trung bình");

  // 2. Store messages
  const userMsg = await storeMessage(mockSupabase, conv.id, "user", "Vận tốc trung bình là gì?");
  assert.equal(userMsg.role, "user");
  assert.equal(userMsg.content, "Vận tốc trung bình là gì?");

  const aiMsg = await storeMessage(
    mockSupabase,
    conv.id,
    "assistant",
    "Vận tốc trung bình là đại lượng vectơ..."
  );
  assert.equal(aiMsg.role, "assistant");

  // 3. Retrieve conversation & messages
  const detail = await getConversationById(mockSupabase, userId, conv.id);
  assert.equal(detail.conversation.id, conv.id);
  assert.equal(detail.messages.length, 2);

  // 4. Ownership violation test (other user trying to access)
  await assert.rejects(
    async () => await getConversationById(mockSupabase, otherUserId, conv.id),
    /Conversation not found or access denied/
  );

  // 5. List user conversations
  const list = await listUserConversations(mockSupabase, userId);
  assert.equal(list.length, 1);

  // 6. Delete conversation
  const delResult = await deleteConversation(mockSupabase, userId, conv.id);
  assert.equal(delResult.success, true);
  const emptyList = await listUserConversations(mockSupabase, userId);
  assert.equal(emptyList.length, 0);
}

async function run() {
  testGeminiClientConfig();
  await testPromptManagerFallback();
  await testConversationServiceMockWorkflow();
  console.log("✅ All StudyHub AI Foundation tests passed successfully!");
}

run().catch((err) => {
  console.error("❌ AI Foundation test failure:", err);
  process.exit(1);
});
