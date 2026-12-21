import assert from "node:assert/strict";
import {
  buildModePedagogicalInstruction,
  validateMultimodalImageInput,
  verifyPracticeAnswer,
} from "../tutorOrchestrator";
import {
  formatStudentContextForPrompt,
  resolveStudentTutorContext,
  type StudentTutorContext,
} from "../studentContextResolver";
import {
  createConversation,
  getConversationById,
  listUserConversations,
  recordLearningFeedback,
  storeMessage,
  updateConversation,
} from "../conversationService";
import { validateAndSanitizeAiResponse, type ApprovedKnowledgeChunk } from "../studyhubAi";

function testImageValidation(): void {
  const okPng = validateMultimodalImageInput("iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", "image/PNG");
  assert.equal(okPng.imageMimeType, "image/png");

  const okWebp = validateMultimodalImageInput("UklGRh4AAABXRUJQVlA4", "image/webp");
  assert.equal(okWebp.imageMimeType, "image/webp");

  assert.throws(
    () => validateMultimodalImageInput("abc==", "image/svg+xml"),
    /không được hỗ trợ/
  );
  assert.throws(
    () => validateMultimodalImageInput("not!valid@base64###", "image/jpeg"),
    /Base64 không hợp lệ/
  );
  assert.throws(
    () => validateMultimodalImageInput("A".repeat(10_000_005), "image/png"),
    /quá lớn/
  );
}

async function testStudentContextResolver(): Promise<void> {
  const capturedUserFilters: Array<{ table: string; userId: string }> = [];

  function makeTableBuilder(table: string, rows: any[], singleRow: any = null) {
    const state = { filters: [] as Array<{ col: string; val: any }> };
    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: any) {
        state.filters.push({ col, val });
        if (col === "user_id") {
          capturedUserFilters.push({ table, userId: String(val) });
        }
        return builder;
      },
      ilike() {
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      maybeSingle() {
        return Promise.resolve({ data: singleRow, error: null });
      },
      then(resolve: any) {
        return Promise.resolve({ data: rows, error: null }).then(resolve);
      },
    };
    return builder;
  }

  // Case 1: Student has NOT been assessed yet
  const unassessedSupabase = {
    from(table: string) {
      if (table === "student_learning_profiles") {
        return makeTableBuilder(table, [], { current_grade: 10 });
      }
      return makeTableBuilder(table, [], null);
    },
  } as any;

  const unassessedCtx = await resolveStudentTutorContext(unassessedSupabase, "student-1", {
    subject: "Vật lý",
    grade: 10,
  });
  assert.equal(unassessedCtx.topicMasteryStatus, "not_assessed");
  assert.equal(unassessedCtx.knowledgeGaps.length, 0);
  const unassessedPrompt = formatStudentContextForPrompt(unassessedCtx);
  assert.ok(unassessedPrompt.includes("NOT_ASSESSED"));

  // Case 2: Student has mastery gaps, prerequisites, and recent assessments
  const lessonId = "11111111-1111-4111-8111-111111111111";
  const prereqId = "22222222-2222-4222-8222-222222222222";
  const assessedSupabase = {
    from(table: string) {
      if (table === "student_learning_profiles") {
        return makeTableBuilder(table, [], { current_grade: 10 });
      }
      if (table === "knowledge_nodes") {
        return makeTableBuilder(table, [], {
          id: lessonId,
          code: "VL10-C2-B8",
          title: "Chuyển động thẳng biến đổi đều",
          summary: "Gia tốc không đổi theo thời gian.",
        });
      }
      if (table === "knowledge_mastery") {
        return makeTableBuilder(table, [
          {
            knowledge_node_id: prereqId,
            mastery_score: 42,
            status: "needs_review",
            attempts_count: 2,
            node: { id: prereqId, code: "VL10-C1-B4", title: "Độ dịch chuyển và vận tốc" },
          },
          {
            knowledge_node_id: "33333333-3333-4333-8333-333333333333",
            mastery_score: 90,
            status: "mastered",
            attempts_count: 3,
            node: { id: "33333333-3333-4333-8333-333333333333", code: "VL10-C1-B1", title: "Làm quen Vật lý" },
          },
        ]);
      }
      if (table === "knowledge_prerequisites") {
        return makeTableBuilder(table, [
          {
            prerequisite_node_id: prereqId,
            prereq: { id: prereqId, code: "VL10-C1-B4", title: "Độ dịch chuyển và vận tốc" },
          },
        ]);
      }
      if (table === "assessment_attempts") {
        return makeTableBuilder(table, [
          {
            id: "att-1",
            score: 6,
            max_score: 10,
            submitted_at: "2026-12-01T10:00:00Z",
            assessment: { title: "Kiểm tra Động học Chương 2" },
          },
        ]);
      }
      if (table === "document_external_links") {
        return makeTableBuilder(table, [
          {
            id: "ext-1",
            title: "Mô phỏng gia tốc thẳng",
            url: "https://example.edu.vn/physics-sim",
            source_name: "Thư viện Vật lý",
          },
        ]);
      }
      return makeTableBuilder(table, []);
    },
  } as any;

  const assessedCtx = await resolveStudentTutorContext(assessedSupabase, "student-2", {
    subject: "Vật lý",
    grade: 10,
    lessonId,
  });
  assert.equal(assessedCtx.topicMasteryStatus, "assessed");
  assert.equal(assessedCtx.currentLesson?.code, "VL10-C2-B8");
  assert.equal(assessedCtx.knowledgeGaps.length, 1);
  assert.equal(assessedCtx.masteredTopics.length, 1);
  assert.equal(assessedCtx.prerequisiteTopics[0].masteryStatus, "needs_review");
  assert.equal(assessedCtx.recentAssessments[0].score, 6);
  assert.equal(assessedCtx.approvedResources.length, 1);

  assert.ok(
    capturedUserFilters.some((f) => f.table === "knowledge_mastery" && f.userId === "student-2")
  );
  assert.ok(
    capturedUserFilters.some((f) => f.table === "assessment_attempts" && f.userId === "student-2")
  );

  const formatted = formatStudentContextForPrompt(assessedCtx);
  assert.ok(formatted.includes("VL10-C2-B8"));
  assert.ok(formatted.includes("needs_review"));
}

function testPedagogicalModesAndSourceRules(): void {
  const sampleCtx: StudentTutorContext = {
    grade: 10,
    subject: "Vật lý",
    textbookSeries: "GDPT 2018 – Kết nối tri thức",
    curriculumId: null,
    chapterId: null,
    currentLesson: {
      id: "lesson-1",
      code: "VL10-C3-B14",
      title: "Định luật II Newton",
      summary: "Gia tốc cùng hướng với hợp lực tác dụng lên vật.",
    },
    topicMasteryStatus: "assessed",
    masteredTopics: [],
    knowledgeGaps: [
      {
        nodeId: "gap-1",
        code: "VL10-C2-B8",
        title: "Gia tốc",
        masteryScore: 45,
        status: "needs_review",
        attemptsCount: 1,
      },
    ],
    prerequisiteTopics: [],
    recentAssessments: [],
    approvedResources: [],
  };

  const socraticPrompt = buildModePedagogicalInstruction({
    mode: "socratic",
    sourceMode: "tutor",
    studentContext: sampleCtx,
    hasApprovedDocuments: true,
    socraticState: { currentStep: 2, maxSteps: 5 },
  });
  assert.ok(socraticPrompt.includes("SOCRATIC LEARNING ENGINE (Step 2/5)"));
  assert.ok(socraticPrompt.includes("socraticMeta"));
  assert.ok(socraticPrompt.includes("Gia tốc (45%, needs_review)"));

  const explainPrompt = buildModePedagogicalInstruction({
    mode: "explain",
    sourceMode: "grounded",
    studentContext: sampleCtx,
    hasApprovedDocuments: true,
  });
  assert.ok(explainPrompt.includes("EXPLANATION ENGINE"));
  assert.ok(explainPrompt.includes("Đơn vị chuẩn SI"));
  assert.ok(explainPrompt.includes("explanationBlocks"));
  assert.ok(explainPrompt.includes("SOURCE MODE: GROUNDED"));

  const generalPrompt = buildModePedagogicalInstruction({
    mode: "tutor",
    sourceMode: "general",
    studentContext: sampleCtx,
    hasApprovedDocuments: false,
  });
  assert.ok(generalPrompt.includes("SOURCE MODE: GENERAL"));
  assert.ok(generalPrompt.includes('evidenceStatus = "no_sources"'));
}

async function testConversationExtensionsAndPracticeVerification(): Promise<void> {
  const conversations: any[] = [];
  const messages: any[] = [];
  const practiceSessions: any[] = [
    {
      id: "prac-1",
      user_id: "user-a",
      question_type: "multiple_choice",
      correct_answer: "B",
      options: [
        { id: "A", label: "A", text: "m/s" },
        { id: "B", label: "B", text: "m/s^2" },
        { id: "C", label: "C", text: "N" },
        { id: "D", label: "D", text: "kg" },
      ],
      explanation: "Đơn vị chuẩn SI của gia tốc là m/s^2.",
      student_answer: null,
      is_correct: null,
      attempted_at: null,
    },
  ];
  const feedbacks: any[] = [];

  function filterRows(rows: any[], filters: Array<{ col: string; val: any }>) {
    return rows.filter((row) => filters.every((f) => row[f.col] === f.val));
  }

  const mockDb = {
    from(table: string) {
      const store =
        table === "ai_conversations"
          ? conversations
          : table === "ai_messages"
          ? messages
          : table === "ai_practice_sessions"
          ? practiceSessions
          : feedbacks;

      const makeChain = (filters: Array<{ col: string; val: any }> = []) => ({
        select() {
          return makeChain(filters);
        },
        eq(col: string, val: any) {
          return makeChain([...filters, { col, val }]);
        },
        order() {
          const matched = filterRows(store, filters);
          return Promise.resolve({ data: matched, error: null });
        },
        maybeSingle() {
          const matched = filterRows(store, filters);
          return Promise.resolve({ data: matched[0] || null, error: null });
        },
        insert(payload: any) {
          const newRow = {
            id: `${table}-${store.length + 1}`,
            ...payload,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          store.push(newRow);
          return {
            select() {
              return {
                single() {
                  return Promise.resolve({ data: newRow, error: null });
                },
              };
            },
          };
        },
        update(patch: any) {
          const buildUpdate = (uFilters: Array<{ col: string; val: any }>) => ({
            eq(col: string, val: any) {
              return buildUpdate([...uFilters, { col, val }]);
            },
            select() {
              return {
                single() {
                  const row = filterRows(store, uFilters)[0];
                  if (!row) return Promise.resolve({ data: null, error: { message: "Not found" } });
                  Object.assign(row, patch);
                  return Promise.resolve({ data: row, error: null });
                },
              };
            },
            then(resolve: any) {
              const matched = filterRows(store, uFilters);
              for (const row of matched) Object.assign(row, patch);
              return Promise.resolve({ error: null }).then(resolve);
            },
          });
          return buildUpdate([]);
        },
      });

      return makeChain();
    },
  } as any;

  // Create & filter conversations
  const c1 = await createConversation(mockDb, "user-a", {
    title: "Hỏi về gia tốc",
    subjectId: "Vật lý",
    grade: 10,
    mode: "socratic",
    sourceMode: "tutor",
  });
  await createConversation(mockDb, "user-a", {
    title: "Giải thích định luật Newton",
    subjectId: "Vật lý",
    grade: 10,
    mode: "explain",
    sourceMode: "grounded",
  });

  const socraticOnly = await listUserConversations(mockDb, "user-a", { mode: "socratic" });
  assert.equal(socraticOnly.length, 1);
  assert.equal(socraticOnly[0].id, c1.id);

  // Store rich assistant message
  const richMsg = await storeMessage(mockDb, c1.id, "assistant", "Gia tốc đo độ biến thiên vận tốc.", {
    mode: "socratic",
    evidenceStatus: "supported",
    answerType: "source_based",
    citations: [{ chunkId: "chunk-1", title: "SGK Vật lý 10" }],
    metadata: { socraticStep: { currentStep: 1, maxSteps: 5 } },
  });
  assert.equal(richMsg.evidence_status, "supported");

  // Update conversation title for owner succeeds; other user fails
  const renamed = await updateConversation(mockDb, "user-a", c1.id, {
    title: "Ôn tập gia tốc tức thời",
    subjectId: "Hóa học",
    grade: null,
    textbookSeries: "Chân trời sáng tạo",
    lessonId: "lesson-chemistry",
    topicTitle: "Phản ứng hóa học",
  });
  assert.equal(renamed.title, "Ôn tập gia tốc tức thời");
  assert.equal(renamed.subject_id, "Hóa học");
  assert.equal(renamed.grade, null);
  assert.equal(renamed.textbook_series, "Chân trời sáng tạo");
  assert.equal(renamed.lesson_id, "lesson-chemistry");
  assert.equal(renamed.topic_title, "Phản ứng hóa học");

  await assert.rejects(
    async () => updateConversation(mockDb, "user-b", c1.id, { title: "Hack" }),
    /Conversation not found or access denied/
  );

  // Admin override can read user-a conversation
  const adminRead = await getConversationById(mockDb, "admin-1", c1.id, true);
  assert.equal(adminRead.conversation.id, c1.id);
  assert.equal(adminRead.messages.length, 1);

  // Practice answer verification (backend grading + ownership)
  const correctByOptionText = await verifyPracticeAnswer(mockDb, "user-a", "prac-1", " m/s^2 ");
  assert.equal(correctByOptionText.isCorrect, true);
  assert.equal(correctByOptionText.correctAnswer, "B");

  const wrongResult = await verifyPracticeAnswer(mockDb, "user-a", "prac-1", "A");
  assert.equal(wrongResult.isCorrect, false);

  await assert.rejects(
    async () => verifyPracticeAnswer(mockDb, "user-b", "prac-1", "B"),
    /Không tìm thấy bài luyện tập/
  );

  // Feedback recording
  const savedFb = await recordLearningFeedback(mockDb, "user-a", {
    conversationId: c1.id,
    messageId: richMsg.id,
    feedbackType: "helpful",
    rating: 5,
    comment: "Gợi ý dễ hiểu",
  });
  assert.equal(savedFb.feedback_type, "helpful");
  assert.equal(feedbacks.length, 1);
}

function testCitationSanitizationInTutorFlow(): void {
  const realDocChunk: ApprovedKnowledgeChunk = {
    chunkId: "doc:1111:0",
    title: "Bài 8: Chuyển động biến đổi. Gia tốc",
    curriculumTitle: "Vật lý 10 — Kết nối tri thức",
    subject: "Vật lý",
    grade: 10,
    textbookSeries: "Kết nối tri thức",
    nodeType: "document_chunk",
    content: "Gia tốc đặc trưng cho sự thay đổi nhanh hay chậm của vận tốc: a = delta_v / delta_t.",
    sourceReference: "SGK Vật lý 10 KNTT",
    verificationStatus: "verified",
  };

  const rawAi = JSON.stringify({
    answer: "Công thức gia tốc trung bình là $a = \\frac{\\Delta v}{\\Delta t}$ (đơn vị $\\text{m/s}^2$).",
    evidenceStatus: "supported",
    answerType: "source_based",
    sourceReferences: [
      { chunkId: "doc:1111:0", reason: "Định nghĩa gia tốc" },
      { chunkId: "doc:invented:99", reason: "Nguồn không tồn tại" },
    ],
    relatedTopics: ["Đồ thị vận tốc - thời gian"],
    suggestedQuestion: "Nếu vận tốc tăng từ 2 m/s lên 10 m/s trong 4 s thì gia tốc bằng bao nhiêu?",
  });

  const sanitized = validateAndSanitizeAiResponse(rawAi, [realDocChunk]);
  assert.equal(sanitized.resolvedSources.length, 1);
  assert.equal(sanitized.resolvedSources[0].chunkId, "doc:1111:0");
  assert.equal(sanitized.evidenceStatus, "supported");
}

async function testLatestTutorHistoryLimitPreservesOrder(): Promise<void> {
  const conversationId = "conversation-1";
  const allMessages = Array.from({ length: 20 }, (_, index) => ({
    id: `message-${String(index).padStart(2, "0")}`,
    conversation_id: conversationId,
    role: index % 2 === 0 ? "user" : "assistant",
    content: `message-content-${index}`,
    created_at: `2026-12-20T00:00:${String(index).padStart(2, "0")}.000Z`,
  }));
  const requestedOrders: Array<{ column: string; ascending?: boolean }> = [];
  let requestedLimit = 0;
  const supabase = {
    from(table: string) {
      if (table === "ai_conversations") {
        const builder = {
          select() {
            return builder;
          },
          eq() {
            return builder;
          },
          maybeSingle() {
            return Promise.resolve({
              data: { id: conversationId },
              error: null,
            });
          },
        };
        return builder;
      }

      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        order(column: string, options?: { ascending?: boolean }) {
          requestedOrders.push({ column, ascending: options?.ascending });
          return builder;
        },
        limit(value: number) {
          requestedLimit = value;
          return builder;
        },
        then(resolve: (result: { data: typeof allMessages; error: null }) => unknown) {
          const descending = requestedOrders[0]?.ascending === false;
          const sortedMessages = [...allMessages].sort((left, right) => {
            const order = left.created_at.localeCompare(right.created_at);
            return descending ? -order : order;
          });
          return Promise.resolve({
            data: sortedMessages.slice(0, requestedLimit),
            error: null,
          }).then(resolve);
        },
      };
      return builder;
    },
  } as any;

  const result = await getConversationById(
    supabase,
    "student-1",
    conversationId,
    false,
    12
  );

  assert.equal(requestedLimit, 12);
  assert.deepEqual(requestedOrders, [
    { column: "created_at", ascending: false },
    { column: "id", ascending: false },
  ]);
  assert.deepEqual(
    result.messages.map((message) => message.id),
    allMessages.slice(-12).map((message) => message.id)
  );
}

async function run(): Promise<void> {
  testImageValidation();
  await testStudentContextResolver();
  testPedagogicalModesAndSourceRules();
  await testConversationExtensionsAndPracticeVerification();
  await testLatestTutorHistoryLimitPreservesOrder();
  testCitationSanitizationInTutorFlow();
  console.log("✅ All Sprint 5 AI Tutor & Socratic Learning Engine tests passed!");
}

run().catch((err) => {
  console.error("❌ Sprint 5 test failure:", err);
  process.exit(1);
});
