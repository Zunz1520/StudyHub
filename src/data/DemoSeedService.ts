import type { DemoDatabase } from "./DemoDatabase";
import { createDefaultDailyQuests } from "./DemoGamificationService";
import type {
  DemoAchievementStateEntity,
  DemoAdminResourceRecord,
  DemoBookmarkEntity,
  DemoCalendarEventRecord,
  DemoDailyGoalEntity,
  DemoFamilySubProfile,
  DemoLessonNoteEntity,
  DemoLessonProgressEntity,
  DemoMasteryRecord,
  DemoNoteRecord,
  DemoSeedMeta,
  DemoStudySessionRecord,
  DemoSubscriptionState,
  DemoTodoRecord,
} from "./demoTypes";
import { buildSeedCatalogFromBlueprints } from "./seeds/curriculumBuilder";
import { SUBJECTS_PART_1_BLUEPRINTS } from "./seeds/subjectsPart1";
import { SUBJECTS_PART_2_BLUEPRINTS } from "./seeds/subjectsPart2";

export const DEMO_SEED_VERSION = 2;
export const DEMO_PRIMARY_PROFILE_ID = "demo-profile-main";

const ALL_BLUEPRINTS = [
  ...SUBJECTS_PART_1_BLUEPRINTS,
  ...SUBJECTS_PART_2_BLUEPRINTS,
];

export const BUILT_DEMO_CATALOG = buildSeedCatalogFromBlueprints(ALL_BLUEPRINTS);

function daysAgoIso(daysAgo: number, hour = 19): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

export class DemoSeedService {
  constructor(private readonly db: DemoDatabase) {}

  async ensureSeeded(): Promise<DemoSeedMeta> {
    const existing = await this.db.get<DemoSeedMeta>("meta", "meta");
    if (existing && existing.seedVersion === DEMO_SEED_VERSION) {
      return existing;
    }
    return this.seedAll();
  }

  async seedAll(): Promise<DemoSeedMeta> {
    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);

    const primaryProfile: DemoFamilySubProfile = {
      id: DEMO_PRIMARY_PROFILE_ID,
      fullName: "Nguyễn Minh Anh (Demo)",
      grade: 10,
      educationLevel: "high_school",
      preferredSubject: "Toán học",
      xp: 240,
      level: 2,
      currentStreak: 4,
      petXp: 90,
      petLevel: 2,
      targetMinutesPerDay: 60,
      origin: "seed",
      createdAt: now,
    };

    const subscription: DemoSubscriptionState & { id: string } = {
      id: "demo-subscription-main",
      profileOwnerId: DEMO_PRIMARY_PROFILE_ID,
      activeTier: "FREE",
      activatedAt: null,
      billingCycleLabel: "Miễn phí trọn đời (Demo)",
      transactions: [],
    };

    // Baseline completed lesson + 1 in-progress lesson across subjects so Resume works immediately
    const baselineProgress: DemoLessonProgressEntity[] = [
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:lesson-toan10-b1-menh-de`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        knowledgeNodeId: "node-toan10-b1-menh-de",
        lessonId: "lesson-toan10-b1-menh-de",
        curriculumId: "curr-toan-10-kntt",
        status: "COMPLETED",
        progressPercent: 100,
        totalStudySeconds: 1500,
        totalStudyMinutes: 25,
        revisitCount: 2,
        lastSectionId: "lesson-toan10-b1-menh-de-sec-summary",
        lastOpenedAt: daysAgoIso(2, 20),
        lastStudiedAt: daysAgoIso(2, 20),
        completedAt: daysAgoIso(2, 20),
        viewedSectionIds: [
          "lesson-toan10-b1-menh-de-sec-theory",
          "lesson-toan10-b1-menh-de-sec-formula",
          "lesson-toan10-b1-menh-de-sec-example",
          "lesson-toan10-b1-menh-de-sec-flashcards",
          "lesson-toan10-b1-menh-de-sec-quickcheck",
          "lesson-toan10-b1-menh-de-sec-summary",
        ],
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:lesson-vl10-b4-do-dich-chuyen`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        knowledgeNodeId: "node-vl10-b4-do-dich-chuyen",
        lessonId: "lesson-vl10-b4-do-dich-chuyen",
        curriculumId: "curr-vatly-10-kntt",
        status: "IN_PROGRESS",
        progressPercent: 50,
        totalStudySeconds: 780,
        totalStudyMinutes: 13,
        revisitCount: 1,
        lastSectionId: "lesson-vl10-b4-do-dich-chuyen-sec-example",
        lastOpenedAt: daysAgoIso(0, 8),
        lastStudiedAt: daysAgoIso(0, 8),
        completedAt: null,
        viewedSectionIds: [
          "lesson-vl10-b4-do-dich-chuyen-sec-theory",
          "lesson-vl10-b4-do-dich-chuyen-sec-formula",
          "lesson-vl10-b4-do-dich-chuyen-sec-example",
        ],
        origin: "seed",
      },
    ];

    const baselineSessions: DemoStudySessionRecord[] = [
      {
        id: "seed-session-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        curriculumId: "curr-toan-10-kntt",
        knowledgeNodeId: "node-toan10-b1-menh-de",
        subject: "Toán học",
        sessionType: "lesson",
        durationSeconds: 1500,
        notes: "Hoàn thành bài Mệnh đề & làm bài tập phủ định",
        clientSessionKey: "seed-session-1",
        completedAt: daysAgoIso(3, 20),
        origin: "seed",
      },
      {
        id: "seed-session-2",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        curriculumId: "curr-vatly-10-kntt",
        knowledgeNodeId: "node-vl10-b4-do-dich-chuyen",
        subject: "Vật lý",
        sessionType: "pomodoro",
        durationSeconds: 1500,
        notes: "Pomodoro 25 phút phân biệt quãng đường & độ dịch chuyển",
        clientSessionKey: "seed-session-2",
        completedAt: daysAgoIso(1, 19),
        origin: "seed",
      },
      {
        id: "seed-session-3",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        curriculumId: "curr-anh-10-gs",
        knowledgeNodeId: "node-anh10-u1-present-tenses",
        subject: "Tiếng Anh",
        sessionType: "practice",
        durationSeconds: 1200,
        notes: "Ôn tập Present Simple vs Present Continuous",
        clientSessionKey: "seed-session-3",
        completedAt: daysAgoIso(0, 9),
        origin: "seed",
      },
    ];

    const baselineMastery: DemoMasteryRecord[] = [
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:node-toan10-b1-menh-de`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        user_id: DEMO_PRIMARY_PROFILE_ID,
        curriculum_id: "curr-toan-10-kntt",
        knowledge_node_id: "node-toan10-b1-menh-de",
        mastery_score: 85,
        confidence: 0.85,
        confidence_level: "high",
        status: "mastered",
        attempts_count: 1,
        correct_count: 2,
        last_assessed_at: daysAgoIso(2, 21),
        created_at: daysAgoIso(2, 21),
        updated_at: daysAgoIso(2, 21),
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:node-vl10-b4-do-dich-chuyen`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        user_id: DEMO_PRIMARY_PROFILE_ID,
        curriculum_id: "curr-vatly-10-kntt",
        knowledge_node_id: "node-vl10-b4-do-dich-chuyen",
        mastery_score: 52,
        confidence: 0.6,
        confidence_level: "medium",
        status: "needs_review",
        attempts_count: 1,
        correct_count: 1,
        last_assessed_at: daysAgoIso(1, 20),
        created_at: daysAgoIso(1, 20),
        updated_at: daysAgoIso(1, 20),
        origin: "seed",
      },
    ];

    const baselineGoals: DemoDailyGoalEntity[] = [
      {
        id: "seed-goal-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        userId: DEMO_PRIMARY_PROFILE_ID,
        goalDate: todayDate,
        title: "Hoàn thành bài Độ dịch chuyển và quãng đường",
        subject: "Vật lý",
        curriculumId: "curr-vatly-10-kntt",
        knowledgeNodeId: "node-vl10-b4-do-dich-chuyen",
        knowledgeNodeTitle: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
        targetMinutes: 25,
        completedMinutes: 13,
        targetExercises: 3,
        completedExercises: 1,
        status: "IN_PROGRESS",
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        origin: "seed",
      },
      {
        id: "seed-goal-2",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        userId: DEMO_PRIMARY_PROFILE_ID,
        goalDate: todayDate,
        title: "Làm 1 bài kiểm tra chẩn đoán môn Hóa học 10",
        subject: "Hóa học",
        curriculumId: "curr-hoa-10-kntt",
        knowledgeNodeId: "node-hoa10-b2-nguyen-to-hoa-hoc",
        knowledgeNodeTitle: "Bài 2. Nguyên tố hóa học và Số khối",
        targetMinutes: 15,
        completedMinutes: 0,
        targetExercises: 5,
        completedExercises: 0,
        status: "PENDING",
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        origin: "seed",
      },
    ];

    const baselineTodos: DemoTodoRecord[] = [
      {
        id: "seed-todo-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Ôn lại 3 dạng câu phủ định lượng từ ∀ / ∃ (Toán 10)",
        completed: true,
        priority: "high",
        subject: "Toán học",
        dueDate: todayDate,
        createdAt: daysAgoIso(1, 9),
        updatedAt: daysAgoIso(0, 8),
        origin: "seed",
      },
      {
        id: "seed-todo-2",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Làm bài tập quy đổi nhị phân sang thập phân (Tin 10)",
        completed: false,
        priority: "medium",
        subject: "Tin học",
        dueDate: todayDate,
        createdAt: now,
        updatedAt: now,
        origin: "seed",
      },
      {
        id: "seed-todo-3",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Luyện 5 câu phân biệt Present Simple & Continuous (Anh 10)",
        completed: false,
        priority: "low",
        subject: "Tiếng Anh",
        dueDate: todayDate,
        createdAt: now,
        updatedAt: now,
        origin: "seed",
      },
    ];

    const baselineNotes: DemoNoteRecord[] = [
      {
        id: "seed-note-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Mẹo phân biệt Quãng đường và Độ dịch chuyển",
        content:
          "- Quãng đường s ≥ 0 luôn tăng theo thời gian.\n- Độ dịch chuyển d là vectơ nối vị trí đầu -> vị trí cuối.\n- Chỉ khi đi thẳng 1 chiều thì |d| = s.",
        subject: "Vật lý",
        lessonId: "lesson-vl10-b4-do-dich-chuyen",
        lessonTitle: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
        tags: ["động học", "vật lý 10", "mẹo nhớ"],
        createdAt: daysAgoIso(1, 19),
        updatedAt: daysAgoIso(1, 19),
        origin: "seed",
      },
      {
        id: "seed-note-2",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Bảng quy tắc Octet & Liên kết hóa học",
        content:
          "- Δχ < 0,4: Cộng hóa trị không cực (Cl₂, H₂).\n- 0,4 ≤ Δχ < 1,7: Cộng hóa trị có cực (HCl, H₂O).\n- Δχ ≥ 1,7: Liên kết ion (NaCl, KCl).",
        subject: "Hóa học",
        lessonId: "lesson-hoa10-b12-lien-ket-hoa-hoc",
        lessonTitle: "Bài 12. Liên kết ion và Liên kết cộng hóa trị",
        tags: ["liên kết", "hóa 10"],
        createdAt: daysAgoIso(2, 16),
        updatedAt: daysAgoIso(2, 16),
        origin: "seed",
      },
    ];

    const baselineLessonNotes: DemoLessonNoteEntity[] = [
      {
        id: "seed-lnote-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        userId: DEMO_PRIMARY_PROFILE_ID,
        curriculumId: "curr-vatly-10-kntt",
        chapterNodeId: "node-curr-vatly-10-kntt-ch-1",
        lessonId: "lesson-vl10-b4-do-dich-chuyen",
        knowledgeNodeId: "node-vl10-b4-do-dich-chuyen",
        sectionId: "lesson-vl10-b4-do-dich-chuyen-sec-formula",
        noteScope: "lesson",
        scopeLabel: "Bài 4. Độ dịch chuyển",
        title: "Lưu ý đổi đơn vị km/h -> m/s",
        content: "Chia cho 3,6 để đổi từ km/h sang m/s (ví dụ 72 km/h = 20 m/s).",
        tags: ["đơn vị"],
        isImportant: true,
        createdAt: daysAgoIso(1, 19),
        updatedAt: daysAgoIso(1, 19),
        origin: "seed",
      },
    ];

    const baselineBookmarks: DemoBookmarkEntity[] = [
      {
        id: "seed-bookmark-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        userId: DEMO_PRIMARY_PROFILE_ID,
        lessonId: "lesson-vl10-b4-do-dich-chuyen",
        knowledgeNodeId: "node-vl10-b4-do-dich-chuyen",
        sectionId: null,
        label: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
        lessonTitle: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
        sectionTitle: null,
        createdAt: daysAgoIso(1, 19),
        origin: "seed",
      },
    ];

    const baselineEvents: DemoCalendarEventRecord[] = [
      {
        id: "seed-cal-1",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Kiểm tra nhanh 15 phút Toán 10 (Mệnh đề)",
        date: todayDate,
        time: "20:00",
        subject: "Toán học",
        eventType: "exam",
        completed: false,
        createdAt: now,
        origin: "seed",
      },
      {
        id: "seed-cal-2",
        profileId: DEMO_PRIMARY_PROFILE_ID,
        title: "Ôn tập Unit 1 Family Life & Passive Voice",
        date: daysAgoIso(-1).slice(0, 10),
        time: "19:30",
        subject: "Tiếng Anh",
        eventType: "study",
        completed: false,
        createdAt: now,
        origin: "seed",
      },
    ];

    const baselineAchievements: DemoAchievementStateEntity[] = [
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:ach-first-lesson`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        code: "FIRST_LESSON",
        category: "milestone",
        title: "Khởi động hành trình",
        description: "Hoàn thành bài học tương tác đầu tiên trên StudyHub.",
        badgeIcon: "book",
        conditionType: "lessons_completed",
        conditionThreshold: 1,
        subject: null,
        currentValue: 1,
        progressPercent: 100,
        isUnlocked: true,
        unlockedAt: daysAgoIso(2, 20),
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:ach-three-lessons`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        code: "THREE_LESSONS",
        category: "knowledge",
        title: "Người học bền bỉ",
        description: "Hoàn thành ít nhất 3 bài học thuộc 6 môn GDPT 2018.",
        badgeIcon: "award",
        conditionType: "lessons_completed",
        conditionThreshold: 3,
        subject: null,
        currentValue: 1,
        progressPercent: 33,
        isUnlocked: false,
        unlockedAt: null,
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:ach-focus-60`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        code: "FOCUS_60",
        category: "milestone",
        title: "60 phút tập trung sâu",
        description: "Tích lũy 60 phút tự học hoặc Pomodoro hợp lệ.",
        badgeIcon: "clock",
        conditionType: "study_minutes",
        conditionThreshold: 60,
        subject: null,
        currentValue: 70,
        progressPercent: 100,
        isUnlocked: true,
        unlockedAt: daysAgoIso(0, 9),
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:ach-diag-1`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        code: "DIAGNOSTIC_EXPLORER",
        category: "knowledge",
        title: "Nhà phân tích tri thức",
        description: "Hoàn thành bài kiểm tra chẩn đoán kiến thức đầu tiên.",
        badgeIcon: "target",
        conditionType: "assessments_completed",
        conditionThreshold: 1,
        subject: null,
        currentValue: 0,
        progressPercent: 0,
        isUnlocked: false,
        unlockedAt: null,
        origin: "seed",
      },
      {
        id: `${DEMO_PRIMARY_PROFILE_ID}:ach-streak-7`,
        profileId: DEMO_PRIMARY_PROFILE_ID,
        code: "STREAK_7",
        category: "streak",
        title: "Chuỗi 7 ngày liên tiếp",
        description: "Duy trì thói quen học tập 7 ngày liên tục.",
        badgeIcon: "flame",
        conditionType: "streak_days",
        conditionThreshold: 7,
        subject: null,
        currentValue: 4,
        progressPercent: 57,
        isUnlocked: false,
        unlockedAt: null,
        origin: "seed",
      },
    ];

    const baselineResources: DemoAdminResourceRecord[] = [
      {
        id: "demo-res-toan10",
        lesson_id: "node-toan10-b1-menh-de",
        source_name: "GDPT 2018 · Học liệu nội bộ",
        source_url: "https://studyhub.demo/resources/toan-10-menh-de",
        resource_type: "reference_article",
        verification_status: "verified",
        usage_notes: "Tóm tắt mệnh đề và bài tập mẫu đã biên soạn nội bộ (nội dung tham khảo).",
        content_mode: "AUTHORIZED_CONTENT",
        pipeline_status: "CONTENT_READY",
        last_checked_at: now,
        created_at: now,
        updated_at: now,
        origin: "seed",
        lesson: {
          id: "node-toan10-b1-menh-de",
          code: "TOAN10-B01",
          title: "Bài 1. Mệnh đề và Mệnh đề chứa biến",
          curriculum_id: "curr-toan-10-kntt",
          curriculum: {
            id: "curr-toan-10-kntt",
            title: "Toán học 10 · Kết nối tri thức với cuộc sống",
            subject: "Toán học",
            grade: 10,
            education_level: "high_school",
            textbook_series: "Kết nối tri thức với cuộc sống",
          },
        },
      },
      {
        id: "demo-res-vl10",
        lesson_id: "node-vl10-b4-do-dich-chuyen",
        source_name: "Loigiaihay (Tham khảo ngoài)",
        source_url: "https://loigiaihay.com/vat-li-10-bai-4-do-dich-chuyen-va-quang-duong-di-duoc-ket-noi-tri-thuc-a105525.html",
        resource_type: "textbook_solution",
        verification_status: "verified",
        usage_notes: "Liên kết tham khảo ngoài (EXTERNAL_REFERENCE); nội dung học tập chính được lưu trong StudyHub DemoDB.",
        content_mode: "EXTERNAL_REFERENCE",
        pipeline_status: "LINK_VERIFIED",
        last_checked_at: now,
        created_at: now,
        updated_at: now,
        origin: "seed",
        lesson: {
          id: "node-vl10-b4-do-dich-chuyen",
          code: "VL10-B04",
          title: "Bài 4. Độ dịch chuyển và Quãng đường đi được",
          curriculum_id: "curr-vatly-10-kntt",
          curriculum: {
            id: "curr-vatly-10-kntt",
            title: "Vật lý 10 · Kết nối tri thức với cuộc sống",
            subject: "Vật lý",
            grade: 10,
            education_level: "high_school",
            textbook_series: "Kết nối tri thức với cuộc sống",
          },
        },
      },
    ];

    const meta: DemoSeedMeta = {
      id: "meta",
      seedVersion: DEMO_SEED_VERSION,
      seededAt: now,
      activeProfileId: DEMO_PRIMARY_PROFILE_ID,
      lastActiveCurriculumId: "curr-toan-10-kntt",
    };

    await this.db.put("meta", meta);
    await this.db.put("profiles", primaryProfile);
    await this.db.put("subscription", subscription);
    await this.db.putMany("curricula", BUILT_DEMO_CATALOG.curricula);
    await this.db.putMany("knowledgeNodes", BUILT_DEMO_CATALOG.nodes);
    await this.db.putMany("lessons", BUILT_DEMO_CATALOG.lessons);
    await this.db.putMany("questions", BUILT_DEMO_CATALOG.questions);
    await this.db.putMany("assessments", BUILT_DEMO_CATALOG.assessments);
    await this.db.putMany("lessonProgress", baselineProgress);
    await this.db.putMany("studySessions", baselineSessions);
    await this.db.putMany("mastery", baselineMastery);
    await this.db.putMany("dailyGoals", baselineGoals);
    await this.db.putMany(
      "dailyQuests",
      createDefaultDailyQuests(DEMO_PRIMARY_PROFILE_ID, todayDate)
    );
    await this.db.putMany("todos", baselineTodos);
    await this.db.putMany("notes", baselineNotes);
    await this.db.putMany("lessonNotes", baselineLessonNotes);
    await this.db.putMany("bookmarks", baselineBookmarks);
    await this.db.putMany("calendarEvents", baselineEvents);
    await this.db.putMany("achievements", baselineAchievements);
    await this.db.putMany("resources", baselineResources);

    return meta;
  }
}
