import assert from "node:assert/strict";
import {
  DEMO_ACCOUNT_EMAIL,
  DEMO_ACCOUNT_USER_ID,
  DEMO_ACCOUNT_USERNAME,
  issueDemoSessionToken,
  requireDemoSession,
  revokeDemoSessionToken,
  validateDemoCredentials,
  verifyDemoSessionToken,
  type DemoAuthenticatedRequest,
} from "../../auth/demoAuth";
import { routeHybridAiRequest } from "../../ai/hybridAiRouter";
import {
  classifyAiIntent,
  HYBRID_AI_FALLBACK_ATTRIBUTION,
  HYBRID_AI_LIVE_ATTRIBUTION,
} from "../../../src/ai/ClientHybridAiFallback";
import { DemoDatabase } from "../../../src/data/DemoDatabase";
import {
  calculateLevelFromXp,
  calculatePetLevelFromXp,
  DemoGamificationService,
} from "../../../src/data/DemoGamificationService";
import { DemoResetService } from "../../../src/data/DemoResetService";
import { DemoSeedService } from "../../../src/data/DemoSeedService";
import { isFeatureEnabledForTier } from "../../../src/data/DemoSubscriptionService";
import { LocalDataProvider } from "../../../src/data/LocalDataProvider";

function createMockResponse() {
  const res: {
    statusCode: number;
    body: any;
    status: (code: number) => typeof res;
    json: (payload: any) => typeof res;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function runTests() {
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  // 1. Demo Auth: credentials, token issuance/verification, revocation, middleware & non-admin isolation
  await test("1. Demo Auth validates credentials, verifies tokens, revokes, and never grants super_admin", () => {
    const okUser = validateDemoCredentials("studyhub.demo", "StudyHub@2026");
    assert.equal(okUser.valid, true);

    const okEmail = validateDemoCredentials(DEMO_ACCOUNT_EMAIL, "StudyHub@2026");
    assert.equal(okEmail.valid, true);

    const badPass = validateDemoCredentials(DEMO_ACCOUNT_USERNAME, "WrongPass123");
    assert.equal(badPass.valid, false);

    const badUser = validateDemoCredentials("admin", "StudyHub@2026");
    assert.equal(badUser.valid, false);

    const empty = validateDemoCredentials("", "");
    assert.equal(empty.valid, false);

    const issued = issueDemoSessionToken();
    const verified = verifyDemoSessionToken(issued.token);
    assert.ok(verified);
    assert.equal(verified.sub, DEMO_ACCOUNT_USER_ID);
    assert.equal(verified.username, DEMO_ACCOUNT_USERNAME);
    assert.equal(verified.role, "demo_student");
    assert.equal(verified.isDemo, true);
    assert.notEqual((verified.role as string), "super_admin");
    assert.notEqual((verified.role as string), "admin");

    // Middleware check: valid token passes, missing or revoked token fails with 401
    {
      const req = {
        headers: { authorization: `Bearer ${issued.token}` },
      } as DemoAuthenticatedRequest;
      const res = createMockResponse();
      let nextCalled = false;
      requireDemoSession(req, res as any, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, true);
      assert.equal(req.demoSession?.sub, DEMO_ACCOUNT_USER_ID);
    }

    assert.equal(revokeDemoSessionToken(issued.token), true);
    assert.equal(verifyDemoSessionToken(issued.token), null);

    {
      const req = {
        headers: { authorization: `Bearer ${issued.token}` },
      } as DemoAuthenticatedRequest;
      const res = createMockResponse();
      let nextCalled = false;
      requireDemoSession(req, res as any, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.error.code, "DEMO_UNAUTHORIZED");
    }
  });

  // 2. Seed 6 Subjects (THCS & THPT) + LocalDataProvider CRUD persistence + DemoResetService
  await test("2. DemoSeedService seeds 6 GDPT 2018 subjects (THCS/THPT), CRUD persists, and Reset restores cleanly", async () => {
    const db = new DemoDatabase();
    const provider = new LocalDataProvider(db);

    const subjectsPayload = await provider.getLearningSubjects();
    const subjectNames = subjectsPayload.subjects.map((s) => s.subject);
    for (const expected of ["Toán học", "Vật lý", "Hóa học", "Sinh học", "Tin học", "Tiếng Anh"]) {
      assert.ok(subjectNames.includes(expected), `Missing seeded subject: ${expected}`);
    }

    const curricula = await provider.listCurricula();
    const hasThcs = curricula.some((c) => c.education_level === "middle_school");
    const hasThpt = curricula.some((c) => c.education_level === "high_school");
    assert.equal(hasThcs, true, "Expected THCS (middle_school) curricula");
    assert.equal(hasThpt, true, "Expected THPT (high_school) curricula");

    // Verify lesson sections are rich & full (not title-only)
    const mathChapters = await provider.getSubjectChapters("curr-toan-10-kntt");
    const firstLessonNodeId = mathChapters.chapters[0].lessons[0].knowledgeNodeId;
    const lessonDetail = await provider.getLessonDetail(firstLessonNodeId);
    assert.ok(lessonDetail.sections.length >= 4);
    assert.equal(lessonDetail.hasPublishedContent, true);

    // CRUD persistence across a second LocalDataProvider sharing the same DemoDatabase
    const createdTodo = await provider.upsertTodo({
      title: "Giải 5 bài mệnh đề Toán 10",
      subject: "Toán học",
      priority: "high",
    });
    const createdNote = await provider.upsertStandaloneNote({
      title: "Ghi nhớ phủ định ∀/∃",
      content: "Phủ định của ∀ là ∃ và ngược lại.",
      subject: "Toán học",
      tags: ["logic", "demo"],
    });
    const createdBm = await provider.createBookmark(firstLessonNodeId, {
      label: "Ôn lại trước kiểm tra",
    });

    const freshProvider = new LocalDataProvider(db);
    const todosAfter = await freshProvider.listTodos();
    const notesAfter = await freshProvider.listStandaloneNotes();
    const detailAfter = await freshProvider.getLessonDetail(firstLessonNodeId);

    assert.ok(todosAfter.some((t) => t.id === createdTodo.id && t.origin === "user"));
    assert.ok(notesAfter.some((n) => n.id === createdNote.id && n.origin === "user"));
    assert.ok(detailAfter.bookmarks.some((b) => b.id === createdBm.id));

    // Reset Demo removes user mutations & restores baseline
    const resetSvc = new DemoResetService(db);
    const userMutatedBefore = await resetSvc.countUserMutatedRecords();
    assert.ok(userMutatedBefore >= 3);

    const resetReport = await resetSvc.resetAllDemoData();
    assert.ok(resetReport.userModifiedRecordsRemoved >= 3);
    assert.equal(await resetSvc.countUserMutatedRecords(), 0);

    const todosReset = await freshProvider.listTodos();
    assert.equal(todosReset.some((t) => t.id === createdTodo.id), false);
    assert.ok(todosReset.length >= 3, "Baseline seed todos restored");
  });

  // 3. Quiz / Assessment grading (MC, TF, short_answer + aliases), mastery, error_patterns, & Learning Path regeneration
  await test("3. submitAssessmentAttempt grades MC/TF/short_answer, updates mastery, error_patterns, and Learning Path", async () => {
    const db = new DemoDatabase();
    const provider = new LocalDataProvider(db);

    const dash = await provider.getDiagnosisDashboard("curr-toan-10-kntt");
    assert.ok(dash.available_assessments.length >= 1);
    const assessmentId = dash.available_assessments[0].id;

    const { questions } = await provider.getAssessmentForTaking(assessmentId);
    const mcQ = questions.find((q) => q.questionType === "multiple_choice");
    const tfQ = questions.find((q) => q.questionType === "true_false");
    const saQ = questions.find((q) => q.questionType === "short_answer");
    assert.ok(mcQ && tfQ && saQ, "Expected multiple_choice, true_false, and short_answer questions in Toán 10 assessment");

    // Answer MC correctly, SA with accepted alias ("2 phần tử"), TF intentionally wrong to verify error_patterns
    const answers = questions.map((q) => {
      if (q.id === mcQ.id) return { questionId: q.id, userAnswer: mcQ.correctAnswer };
      if (q.id === saQ.id) {
        return { questionId: q.id, userAnswer: saQ.acceptedAliases?.[0] ?? saQ.correctAnswer };
      }
      if (q.id === tfQ.id) {
        return { questionId: q.id, userAnswer: tfQ.correctAnswer === "true" ? "false" : "true" };
      }
      return { questionId: q.id, userAnswer: q.correctAnswer };
    });

    const attempt = await provider.submitAssessmentAttempt({
      assessmentId,
      answers,
      durationSeconds: 180,
    });

    const mcResult = attempt.answers.find((a) => a.questionId === mcQ.id);
    const saResult = attempt.answers.find((a) => a.questionId === saQ.id);
    const tfResult = attempt.answers.find((a) => a.questionId === tfQ.id);

    assert.equal(mcResult?.isCorrect, true);
    assert.equal(saResult?.isCorrect, true, "Short answer acceptedAliases should grade as correct");
    assert.equal(tfResult?.isCorrect, false);

    assert.ok(attempt.report.error_patterns.length >= 1, "Missed question must generate error_patterns");
    assert.ok(attempt.report.recommended_next_steps.length >= 1 || attempt.scorePercent === 100);

    // Mastery & Learning Path updated
    const map = await provider.getKnowledgeMap({ curriculumId: "curr-toan-10-kntt" });
    const assessedNodes = map.flatNodes.filter((n) => n.masteryScore !== null);
    assert.ok(assessedNodes.length >= 2);

    const learningPath = await provider.getLearningPath("curr-toan-10-kntt");
    assert.equal(learningPath.hasPath, true);
    assert.ok(learningPath.items.length >= 3);
  });

  // 4. Hybrid AI Intent Router (all 7 intents, fallback honesty, live Gemini branch, timeout fallback)
  await test("4. Hybrid AI classifies all 7 intents and never mislabels fallback responses as Gemini", async () => {
    assert.equal(
      classifyAiIntent({ prompt: "Giải thích định luật II Newton là gì?" }),
      "explain_concept"
    );
    assert.equal(
      classifyAiIntent({ prompt: "Giải bài tập tìm x biết 2x + 4 = 10" }),
      "solve_exercise"
    );
    assert.equal(
      classifyAiIntent({
        prompt: "Tóm tắt giúp mình nội dung bài này",
        documentText: "Nước là phân tử phân cực gồm một nguyên tử O và hai nguyên tử H liên kết cộng hóa trị.",
      }),
      "summarize"
    );
    assert.equal(
      classifyAiIntent({ prompt: "Tạo bộ câu hỏi trắc nghiệm ôn tập Hóa 10" }),
      "generate_quiz"
    );
    assert.equal(
      classifyAiIntent({ prompt: "Chẩn đoán lỗ hổng kiến thức Vật lý của mình" }),
      "diagnose_knowledge"
    );
    assert.equal(
      classifyAiIntent({ prompt: "Gợi ý lộ trình học tiếp theo cho môn Tin học" }),
      "recommend_learning"
    );
    assert.equal(
      classifyAiIntent({ prompt: "Chào bạn, hôm nay học gì nhỉ?" }),
      "general_question"
    );

    // Fallback when GEMINI_API_KEY is missing/empty
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const explainRes = await routeHybridAiRequest(
        { prompt: "Giải thích mệnh đề kéo theo", subject: "Toán học", grade: 10 },
        { apiKey: null }
      );
      assert.equal(explainRes.intent, "explain_concept");
      assert.equal(explainRes.aiEngineMode, "local_fallback");
      assert.equal(explainRes.sourceAttribution, HYBRID_AI_FALLBACK_ATTRIBUTION);
      assert.equal(explainRes.sourceAttribution.includes("Gemini"), false);
      assert.ok(explainRes.answer.length > 20);

      const quizRes = await routeHybridAiRequest(
        { prompt: "Tạo câu hỏi trắc nghiệm Toán 10", subject: "Toán học", grade: 10 },
        { apiKey: null }
      );
      assert.equal(quizRes.intent, "generate_quiz");
      assert.equal(quizRes.aiEngineMode, "local_fallback");
      assert.ok(Array.isArray(quizRes.generatedQuiz) && quizRes.generatedQuiz.length > 0);

      const sumRes = await routeHybridAiRequest(
        {
          prompt: "Tóm tắt tài liệu",
          subject: "Sinh học",
          documentText:
            "Tế bào nhân thực có màng nhân hoàn chỉnh. Ti thể tổng hợp ATP cho mọi hoạt động sống. Ribosome chịu trách nhiệm tổng hợp protein.",
        },
        { apiKey: null }
      );
      assert.equal(sumRes.intent, "summarize");
      assert.equal(sumRes.aiEngineMode, "local_fallback");
      assert.ok(sumRes.answer.includes("Tóm tắt trọng tâm"));

      // Live Gemini injected branch
      const liveRes = await routeHybridAiRequest(
        { prompt: "Giải thích khái niệm mol", subject: "Hóa học", grade: 10 },
        {
          apiKey: "test-fake-live-key-for-unit-test",
          callGeminiFn: async () => ({
            answer: "1 mol chứa 6,022 × 10²³ hạt vi mô (hằng số Avogadro).",
            suggestedQuestion: "Bạn thử tính số mol của 11,2g Fe nhé?",
          }),
        }
      );
      assert.equal(liveRes.aiEngineMode, "live_gemini");
      assert.equal(liveRes.sourceAttribution, HYBRID_AI_LIVE_ATTRIBUTION);
      assert.ok(liveRes.answer.includes("Avogadro"));

      // Timeout fallback branch -> must degrade transparently to local_fallback
      const timeoutRes = await routeHybridAiRequest(
        { prompt: "Giải thích vận tốc tức thời", subject: "Vật lý", grade: 10 },
        {
          apiKey: "test-fake-live-key-for-unit-test",
          timeoutMs: 25,
          maxRetries: 0,
          callGeminiFn: () => new Promise(() => {}),
        }
      );
      assert.equal(timeoutRes.aiEngineMode, "local_fallback");
      assert.equal(timeoutRes.sourceAttribution, HYBRID_AI_FALLBACK_ATTRIBUTION);
      assert.ok(timeoutRes.answer.includes("Kho kiến thức có sẵn"));
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  // 5. Monetization (FREE/PLUS/PRO/FAMILY) & Family Mode (max 3 profiles, switch isolation, Parent Dashboard)
  await test("5. Monetization tiers gate features, checkout simulation handles success/cancel, and Family Mode isolates up to 3 profiles", async () => {
    assert.equal(isFeatureEnabledForTier("FREE", "core_learning"), true);
    assert.equal(isFeatureEnabledForTier("FREE", "document_summarizer"), false);
    assert.equal(isFeatureEnabledForTier("PLUS", "document_summarizer"), true);
    assert.equal(isFeatureEnabledForTier("PLUS", "quiz_generator"), true);
    assert.equal(isFeatureEnabledForTier("PLUS", "unlimited_ai_tutor"), false);
    assert.equal(isFeatureEnabledForTier("PRO", "unlimited_ai_tutor"), true);
    assert.equal(isFeatureEnabledForTier("PRO", "family_profiles"), false);
    assert.equal(isFeatureEnabledForTier("FAMILY", "family_profiles"), true);
    assert.equal(isFeatureEnabledForTier("FAMILY", "parent_dashboard"), true);

    const db = new DemoDatabase();
    const provider = new LocalDataProvider(db);

    const initialSub = await provider.getSubscriptionState();
    assert.equal(initialSub.activeTier, "FREE");

    // Cancelled checkout preserves current tier and logs transaction
    const cancelled = await provider.simulateSubscriptionCheckout({
      targetTier: "PRO",
      outcome: "payment_cancelled",
    });
    assert.equal(cancelled.activated, false);
    assert.equal(cancelled.state.activeTier, "FREE");
    assert.equal(cancelled.state.transactions[0].outcome, "payment_cancelled");

    // Cannot add family profile while FREE
    await assert.rejects(() =>
      provider.addFamilyProfile({
        fullName: "Học sinh 4",
        grade: 9,
        preferredSubject: "Toán học",
      })
    );

    // Upgrade to FAMILY -> seeds 2 sibling profiles -> total 3 profiles (max 3 enforced!)
    const familyUpgraded = await provider.simulateSubscriptionCheckout({
      targetTier: "FAMILY",
      outcome: "payment_success",
    });
    assert.equal(familyUpgraded.activated, true);
    assert.equal(familyUpgraded.state.activeTier, "FAMILY");

    const profiles = await provider.listFamilyProfiles();
    assert.equal(profiles.length, 3);

    // Adding a 4th profile must fail
    await assert.rejects(
      () =>
        provider.addFamilyProfile({
          fullName: "Học sinh thứ 4",
          grade: 8,
          preferredSubject: "Vật lý",
        }),
      /tối đa 3 hồ sơ/i
    );

    // Switch active profile & verify isolated todos/sessions
    const sibling = profiles.find((p) => p.id !== "demo-profile-main")!;
    await provider.switchActiveProfile(sibling.id);
    const activeAfterSwitch = await provider.getActiveProfile();
    assert.equal(activeAfterSwitch.id, sibling.id);

    await provider.completeStudySession({
      subject: "Toán học",
      sessionType: "pomodoro",
      durationSeconds: 1500,
      notes: "Phiên học của em",
    });

    const parentReport = await provider.getFamilyParentReport();
    assert.equal(parentReport.totalProfiles, 3);
    assert.ok(parentReport.totalStudyMinutes >= 25);
    const siblingMember = parentReport.members.find((m) => m.profile.id === sibling.id);
    assert.ok(siblingMember && siblingMember.studyMinutes >= 25);
  });

  // 6. Gamification: XP/Level, Pet XP/Level, Daily Quests, Claim once, Achievements
  await test("6. DemoGamificationService updates XP/Pet, completes quests, prevents double-claim, and unlocks achievements", async () => {
    const db = new DemoDatabase();
    const seeder = new DemoSeedService(db);
    await seeder.seedAll();
    const gamification = new DemoGamificationService(db);
    const profileId = "demo-profile-main";

    assert.equal(calculateLevelFromXp(0), 1);
    assert.equal(calculateLevelFromXp(180), 2);
    assert.equal(calculatePetLevelFromXp(75), 2);

    const beforeProfile = await db.get<any>("profiles", profileId);
    const questsBefore = await gamification.ensureDailyQuests(profileId);
    const pomodoroQuest = questsBefore.find((q) => q.questKey === "finish_pomodoro")!;
    assert.equal(pomodoroQuest.completed, false);
    assert.equal(pomodoroQuest.claimed, false);

    // Record study_session -> awards XP, Pet XP, and completes finish_pomodoro quest
    const award = await gamification.recordActivity(profileId, "study_session");
    assert.equal(award.xpAdded, 25);
    assert.equal(award.petXpAdded, 12);
    assert.equal(award.totalXp, beforeProfile.xp + 25);
    assert.equal(award.petXp, beforeProfile.petXp + 12);

    const updatedPomodoroQuest = award.updatedQuests.find(
      (q) => q.questKey === "finish_pomodoro"
    )!;
    assert.equal(updatedPomodoroQuest.completed, true);

    // Claim quest reward once
    const firstClaim = await gamification.claimQuestReward(profileId, updatedPomodoroQuest.id);
    assert.equal(firstClaim.quest.claimed, true);
    assert.equal(firstClaim.xpAwarded, updatedPomodoroQuest.xpReward);

    // Second claim attempt must NOT award XP again
    const secondClaim = await gamification.claimQuestReward(profileId, updatedPomodoroQuest.id);
    assert.equal(secondClaim.xpAwarded, 0);

    // Completing an assessment unlocks DIAGNOSTIC_EXPLORER achievement
    const provider = new LocalDataProvider(db);
    const dash = await provider.getDiagnosisDashboard("curr-toan-10-kntt");
    const { questions } = await provider.getAssessmentForTaking(dash.available_assessments[0].id);
    await provider.submitAssessmentAttempt({
      assessmentId: dash.available_assessments[0].id,
      answers: questions.map((q) => ({ questionId: q.id, userAnswer: q.correctAnswer })),
      durationSeconds: 90,
    });
    const achievements = await provider.listAchievements();
    const diagAch = achievements.items.find((a) => a.code === "DIAGNOSTIC_EXPLORER");
    assert.equal(diagAch?.isUnlocked, true);
  });

  console.log(`\nALL ${passed} STUDYHUB DEMO MODE TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
