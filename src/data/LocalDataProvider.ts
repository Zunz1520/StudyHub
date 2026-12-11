import type {
  Curriculum,
  DiagnosisDashboardSummaryPayload,
  DiagnosisReport,
  EducationLevel,
  ErrorPatternDetail,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeTreeItem,
  LearningResource,
  MasteryStatus,
  RecommendedNextStep,
  StudentLearningProfile,
} from "../types/diagnosis";
import type {
  ChapterExplorerItem,
  ChapterLessonListItem,
  LearningCurriculumSummary,
  LearningSubjectsPayload,
  LessonBookmarkItem,
  LessonDetailPayload,
  LessonNoteItem,
  LessonProgressRecord,
  SubjectChaptersPayload,
  SubjectNavigationGroup,
} from "../types/learning";
import type {
  AchievementsPayload,
  ActiveSubjectProgressItem,
  AnalyticsOverviewPayload,
  ContinueLearningItem,
  DailyGoalItem,
  DailyGoalsPayload,
  DailyGoalStatus,
  HeatmapDayCell,
  KnowledgeMapNodeItem,
  KnowledgeMapPayload,
  KnowledgeMapStatus,
  KnowledgeMapTopicDetailPayload,
  LearningPathItemStatus,
  LearningPathPayload,
  LearningPathStepItem,
  StudentDashboardOverviewPayload,
  StudentRecentActivityItem,
  StudySessionType,
} from "../types/student";
import type { StudyHubDataProvider } from "./DataProvider";
import { demoDatabase, type DemoDatabase } from "./DemoDatabase";
import { DemoGamificationService } from "./DemoGamificationService";
import { DemoResetService } from "./DemoResetService";
import {
  DEMO_PRIMARY_PROFILE_ID,
  DemoSeedService,
} from "./DemoSeedService";
import { DemoSubscriptionService } from "./DemoSubscriptionService";
import type {
  DemoAchievementStateEntity,
  DemoAdminCurriculumRecord,
  DemoAdminNodeRecord,
  DemoAdminResourceRecord,
  DemoAiConversationRecord,
  DemoAssessmentAttempt,
  DemoAssessmentDefinition,
  DemoAssessmentSubmissionItem,
  DemoBookmarkEntity,
  DemoCalendarEventRecord,
  DemoDailyGoalEntity,
  DemoDailyQuest,
  DemoFamilySubProfile,
  DemoLearningPathEntity,
  DemoLessonNoteEntity,
  DemoLessonProgressEntity,
  DemoMasteryRecord,
  DemoNoteRecord,
  DemoQuestionItem,
  DemoSeedMeta,
  DemoStoredLesson,
  DemoStudySessionRecord,
  DemoSubscriptionState,
  DemoTodoRecord,
  SubscriptionTierId,
} from "./demoTypes";

const SUBJECT_DESCRIPTIONS: Record<string, string> = {
  "Toán học": "Mệnh đề, tập hợp, hàm số, hằng đẳng thức và hình học GDPT 2018.",
  "Vật lý": "Động học, định luật Newton, áp suất và lực đẩy Archimedes.",
  "Hóa học": "Cấu tạo nguyên tử, liên kết hóa học, mol và dãy hoạt động kim loại.",
  "Sinh học": "Thành phần hóa học tế bào, bào quan, DNA và di truyền Mendel.",
  "Tin học": "Hệ nhị phân, bảng tính thông minh, thuật toán và lập trình Python.",
  "Tiếng Anh": "Từ vựng, thì động từ, câu bị động và cụm động từ Global Success.",
};

function mapMasteryStatusToMapStatus(
  rawStatus: MasteryStatus | undefined,
  attemptsCount: number
): KnowledgeMapStatus {
  if (!rawStatus || rawStatus === "not_assessed") return "NOT_ASSESSED";
  if (rawStatus === "insufficient_evidence" || attemptsCount === 0) {
    return "INSUFFICIENT_DATA";
  }
  if (rawStatus === "needs_review") return "NEEDS_REVIEW";
  if (rawStatus === "developing") return "DEVELOPING";
  return "PROFICIENT";
}

function normalizeAnswerText(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(",", ".");
}

function buildKnowledgeTree(nodes: KnowledgeNode[]): KnowledgeNodeTreeItem[] {
  const byId = new Map<string, KnowledgeNodeTreeItem>();
  for (const n of nodes) {
    byId.set(n.id, { ...n, children: [] });
  }
  const roots: KnowledgeNodeTreeItem[] = [];
  const sorted = [...byId.values()].sort((a, b) => a.sort_order - b.sort_order);
  for (const item of sorted) {
    if (item.parent_id && byId.has(item.parent_id)) {
      byId.get(item.parent_id)!.children.push(item);
    } else {
      roots.push(item);
    }
  }
  return roots;
}

function formatViDateLabel(d: Date): { todayLabelVi: string; timeOfDay: "morning" | "afternoon" | "evening" } {
  const hr = d.getHours();
  const timeOfDay = hr < 12 ? "morning" : hr < 18 ? "afternoon" : "evening";
  const weekday = d.toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return { todayLabelVi: weekday, timeOfDay };
}

export class LocalDataProvider implements StudyHubDataProvider {
  readonly mode = "demo" as const;
  private readonly seeder: DemoSeedService;
  readonly gamification: DemoGamificationService;
  readonly subscriptions: DemoSubscriptionService;
  readonly resetService: DemoResetService;

  constructor(private readonly db: DemoDatabase = demoDatabase) {
    this.seeder = new DemoSeedService(db);
    this.gamification = new DemoGamificationService(db);
    this.subscriptions = new DemoSubscriptionService(db);
    this.resetService = new DemoResetService(db);
  }

  private async ensureReady(): Promise<DemoSeedMeta> {
    return this.seeder.ensureSeeded();
  }

  private async getActiveProfileId(): Promise<string> {
    const meta = await this.ensureReady();
    return meta.activeProfileId || DEMO_PRIMARY_PROFILE_ID;
  }

  async getActiveProfile(): Promise<DemoFamilySubProfile> {
    const profileId = await this.getActiveProfileId();
    const profile = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    if (profile) return profile;
    const all = await this.db.getAll<DemoFamilySubProfile>("profiles");
    if (all[0]) return all[0];
    await this.seeder.seedAll();
    return (await this.db.get<DemoFamilySubProfile>(
      "profiles",
      DEMO_PRIMARY_PROFILE_ID
    ))!;
  }

  async performDemoCheckIn(): Promise<{
    alreadyCheckedInToday: boolean;
    xpAdded: number;
    profile: DemoFamilySubProfile;
  }> {
    const profile = await this.getActiveProfile();
    const todayKey = `studyhub_demo_checkin_${profile.id}`;
    const todayDate = new Date().toISOString().slice(0, 10);
    const prevDate =
      typeof window !== "undefined" ? localStorage.getItem(todayKey) : null;
    if (prevDate === todayDate) {
      return { alreadyCheckedInToday: true, xpAdded: 0, profile };
    }
    const nextXp = profile.xp + 15;
    const nextPetXp = profile.petXp + 10;
    const updated: DemoFamilySubProfile = {
      ...profile,
      xp: nextXp,
      level: Math.max(1, Math.floor(nextXp / 180) + 1),
      petXp: nextPetXp,
      petLevel: Math.max(1, Math.floor(nextPetXp / 75) + 1),
      currentStreak: profile.currentStreak + 1,
    };
    await this.db.put("profiles", updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(todayKey, todayDate);
    }
    await this.gamification.syncAchievements(profile.id);
    return { alreadyCheckedInToday: false, xpAdded: 15, profile: updated };
  }

  async updateDemoPetName(petName: string): Promise<DemoFamilySubProfile> {
    const profile = await this.getActiveProfile();
    const clean = petName.trim() || "Pomo";
    const updated: DemoFamilySubProfile = {
      ...profile,
      petName: clean,
    };
    await this.db.put("profiles", updated);
    return updated;
  }

  async feedDemoPet(xpAmount = 15): Promise<{
    profile: DemoFamilySubProfile;
    petLevelUp: boolean;
  }> {
    const profile = await this.getActiveProfile();
    const prevPetLevel = profile.petLevel;
    const nextXp = profile.xp + xpAmount;
    const nextPetXp = profile.petXp + xpAmount;
    const nextPetLevel = Math.max(1, Math.floor(nextPetXp / 75) + 1);
    const updated: DemoFamilySubProfile = {
      ...profile,
      xp: nextXp,
      level: Math.max(1, Math.floor(nextXp / 180) + 1),
      petXp: nextPetXp,
      petLevel: nextPetLevel,
    };
    await this.db.put("profiles", updated);
    await this.gamification.syncAchievements(profile.id);
    return {
      profile: updated,
      petLevelUp: nextPetLevel > prevPetLevel,
    };
  }

  async switchActiveProfile(profileId: string): Promise<DemoFamilySubProfile> {
    const meta = await this.ensureReady();
    const target = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    if (!target) {
      throw new Error("Không tìm thấy hồ sơ học sinh được chọn.");
    }
    await this.db.put("meta", { ...meta, activeProfileId: profileId });
    await this.gamification.ensureDailyQuests(profileId);
    return target;
  }

  async listFamilyProfiles(): Promise<DemoFamilySubProfile[]> {
    await this.ensureReady();
    return this.subscriptions.listFamilyProfiles();
  }

  async addFamilyProfile(input: {
    fullName: string;
    grade: number;
    preferredSubject: string;
  }): Promise<DemoFamilySubProfile> {
    await this.ensureReady();
    return this.subscriptions.addFamilyProfile(input);
  }

  async getFamilyParentReport() {
    await this.ensureReady();
    return this.subscriptions.getFamilyParentReport();
  }

  async getLearningSubjects(): Promise<LearningSubjectsPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, lessons, progressRows] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoStoredLesson>("lessons"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
    ]);

    const myProgress = progressRows.filter((p) => p.profileId === profileId);
    const progressByNode = new Map(myProgress.map((p) => [p.knowledgeNodeId, p]));

    const curriculumSummaries: LearningCurriculumSummary[] = curricula
      .filter((c) => c.is_active)
      .map((c) => {
        const cNodes = nodes.filter((n) => n.curriculum_id === c.id && n.is_active);
        const chapterCount = cNodes.filter((n) => n.node_type === "chapter").length;
        const lessonNodes = cNodes.filter((n) => n.node_type === "lesson");
        const cLessons = lessons.filter(
          (l) => l.curriculumId === c.id && l.status === "published"
        );
        const completedLessonsCount = lessonNodes.filter(
          (ln) => progressByNode.get(ln.id)?.status === "COMPLETED"
        ).length;
        const total = lessonNodes.length;
        return {
          id: c.id,
          code: c.code,
          title: c.title,
          description: c.description,
          thumbnailUrl: null,
          educationLevel: c.education_level,
          grade: c.grade,
          subject: c.subject,
          textbookSeries: c.textbook_series,
          chapterCount,
          lessonCount: total,
          publishedLessonsCount: cLessons.length,
          completedLessonsCount,
          progressPercent: total > 0 ? Math.round((completedLessonsCount / total) * 100) : 0,
        };
      });

    const subjectOrder = [
      "Toán học",
      "Vật lý",
      "Hóa học",
      "Sinh học",
      "Tin học",
      "Tiếng Anh",
    ];
    const subjectNames = Array.from(
      new Set([
        ...subjectOrder.filter((s) =>
          curriculumSummaries.some((c) => c.subject === s)
        ),
        ...curriculumSummaries.map((c) => c.subject),
      ])
    );

    const subjects: SubjectNavigationGroup[] = subjectNames.map((subj) => {
      const subCurricula = curriculumSummaries.filter((c) => c.subject === subj);
      const totalChapters = subCurricula.reduce((s, c) => s + c.chapterCount, 0);
      const totalLessons = subCurricula.reduce((s, c) => s + c.lessonCount, 0);
      const publishedLessonsCount = subCurricula.reduce(
        (s, c) => s + (c.publishedLessonsCount ?? 0),
        0
      );
      const completedLessonsCount = subCurricula.reduce(
        (s, c) => s + c.completedLessonsCount,
        0
      );

      const gradesMap = new Map<number, LearningCurriculumSummary[]>();
      for (const c of subCurricula) {
        const list = gradesMap.get(c.grade) ?? [];
        list.push(c);
        gradesMap.set(c.grade, list);
      }

      return {
        subject: subj,
        description:
          SUBJECT_DESCRIPTIONS[subj] || `Chương trình GDPT 2018 môn ${subj}`,
        thumbnailUrl: null,
        totalChapters,
        totalLessons,
        publishedLessonsCount,
        completedLessonsCount,
        progressPercent:
          totalLessons > 0
            ? Math.round((completedLessonsCount / totalLessons) * 100)
            : 0,
        grades: Array.from(gradesMap.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([grade, list]) => ({ grade, curricula: list })),
      };
    });

    // Determine most recent studied lesson
    const sortedRecent = [...myProgress]
      .filter((p) => p.lastStudiedAt)
      .sort((a, b) =>
        String(b.lastStudiedAt).localeCompare(String(a.lastStudiedAt))
      );
    let resumeLesson: LearningSubjectsPayload["resumeLesson"] = null;
    if (sortedRecent[0]) {
      const p = sortedRecent[0];
      const node = nodes.find((n) => n.id === p.knowledgeNodeId);
      const curr = curricula.find((c) => c.id === (p.curriculumId ?? node?.curriculum_id));
      if (node && curr) {
        resumeLesson = {
          knowledgeNodeId: node.id,
          lessonId: p.lessonId,
          curriculumId: curr.id,
          title: node.title,
          subject: curr.subject,
          grade: curr.grade,
          progressPercent: p.progressPercent,
          lastStudiedAt: p.lastStudiedAt!,
          lastSectionId: p.lastSectionId,
        };
      }
    }

    return {
      subjects,
      curricula: curriculumSummaries,
      resumeLesson,
    };
  }

  async getSubjectChapters(
    subjectOrCurriculumId: string,
    params?: { grade?: number; chapterId?: string; search?: string }
  ): Promise<SubjectChaptersPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, lessons, progressRows] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoStoredLesson>("lessons"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
    ]);

    const curr =
      curricula.find((c) => c.id === subjectOrCurriculumId) ??
      curricula.find(
        (c) =>
          c.subject === subjectOrCurriculumId &&
          (params?.grade === undefined || c.grade === params.grade)
      ) ??
      curricula[0];

    if (!curr) {
      throw new Error("Không tìm thấy chương trình học yêu cầu.");
    }

    const myProgress = progressRows.filter((p) => p.profileId === profileId);
    const progressByNode = new Map(myProgress.map((p) => [p.knowledgeNodeId, p]));

    const cNodes = nodes.filter((n) => n.curriculum_id === curr.id && n.is_active);
    const chapterNodes = cNodes
      .filter((n) => n.node_type === "chapter")
      .sort((a, b) => a.sort_order - b.sort_order);
    const lessonNodes = cNodes
      .filter((n) => n.node_type === "lesson")
      .sort((a, b) => a.sort_order - b.sort_order);

    const searchQ = params?.search?.trim().toLowerCase() || "";

    const chapters: ChapterExplorerItem[] = chapterNodes
      .filter((ch) => !params?.chapterId || ch.id === params.chapterId)
      .map((ch) => {
        const chLessonsRaw = lessonNodes.filter((l) => l.parent_id === ch.id);
        const mappedLessons: ChapterLessonListItem[] = chLessonsRaw
          .filter(
            (l) =>
              !searchQ ||
              `${l.code} ${l.title} ${l.summary ?? ""}`
                .toLowerCase()
                .includes(searchQ)
          )
          .map((ln) => {
            const storedLesson = lessons.find((l) => l.knowledgeNodeId === ln.id);
            const prog = progressByNode.get(ln.id);
            const hasPublished = storedLesson?.status === "published";
            return {
              knowledgeNodeId: ln.id,
              lessonId: storedLesson?.id ?? null,
              chapterNodeId: ch.id,
              code: ln.code,
              title: ln.title,
              summary: storedLesson?.summary ?? ln.summary,
              sortOrder: ln.sort_order,
              difficultyLevel: ln.difficulty_level ?? 2,
              estimatedMinutes: storedLesson?.estimatedMinutes ?? 25,
              hasPublishedContent: Boolean(hasPublished),
              publicationStatus: storedLesson?.status ?? "unauthored",
              progressStatus: prog?.status ?? "NOT_STARTED",
              progressPercent: prog?.progressPercent ?? 0,
              totalStudyMinutes: prog?.totalStudyMinutes ?? 0,
              lastStudiedAt: prog?.lastStudiedAt ?? null,
            };
          });

        const completedCount = mappedLessons.filter(
          (l) => l.progressStatus === "COMPLETED"
        ).length;
        const publishedCount = mappedLessons.filter(
          (l) => l.hasPublishedContent
        ).length;

        return {
          id: ch.id,
          curriculumId: curr.id,
          code: ch.code,
          title: ch.title,
          summary: ch.summary,
          sortOrder: ch.sort_order,
          lessonsCount: mappedLessons.length,
          completedLessonsCount: completedCount,
          publishedLessonsCount: publishedCount,
          progressPercent:
            mappedLessons.length > 0
              ? Math.round((completedCount / mappedLessons.length) * 100)
              : 0,
          lessons: mappedLessons,
        };
      });

    const totalLessons = lessonNodes.length;
    const completedLessonsCount = lessonNodes.filter(
      (ln) => progressByNode.get(ln.id)?.status === "COMPLETED"
    ).length;

    return {
      curriculum: {
        id: curr.id,
        code: curr.code,
        title: curr.title,
        description: curr.description,
        thumbnailUrl: null,
        educationLevel: curr.education_level,
        grade: curr.grade,
        subject: curr.subject,
        textbookSeries: curr.textbook_series,
        chapterCount: chapterNodes.length,
        lessonCount: totalLessons,
        publishedLessonsCount: lessons.filter(
          (l) => l.curriculumId === curr.id && l.status === "published"
        ).length,
        completedLessonsCount,
        progressPercent:
          totalLessons > 0
            ? Math.round((completedLessonsCount / totalLessons) * 100)
            : 0,
      },
      chapters,
    };
  }

  async getLessonDetail(lessonOrNodeId: string): Promise<LessonDetailPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, lessons, progressRows, bookmarks] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoStoredLesson>("lessons"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
      this.db.getAll<DemoBookmarkEntity>("bookmarks"),
    ]);

    const storedLesson =
      lessons.find(
        (l) => l.id === lessonOrNodeId || l.knowledgeNodeId === lessonOrNodeId
      ) ?? null;
    const node =
      nodes.find(
        (n) =>
          n.id === (storedLesson?.knowledgeNodeId ?? lessonOrNodeId)
      ) ?? null;

    if (!node) {
      throw new Error("Không tìm thấy bài học được yêu cầu.");
    }

    const curr = curricula.find((c) => c.id === node.curriculum_id)!;
    const chapter = nodes.find((n) => n.id === node.parent_id) ?? null;
    const myProgressMap = new Map(
      progressRows
        .filter((p) => p.profileId === profileId)
        .map((p) => [p.knowledgeNodeId, p])
    );

    const prog = myProgressMap.get(node.id) ?? {
      knowledgeNodeId: node.id,
      lessonId: storedLesson?.id ?? null,
      curriculumId: curr.id,
      status: "NOT_STARTED" as const,
      progressPercent: 0,
      totalStudySeconds: 0,
      totalStudyMinutes: 0,
      revisitCount: 0,
      lastSectionId: null,
      lastOpenedAt: null,
      lastStudiedAt: null,
      completedAt: null,
      viewedSectionIds: [],
    };

    const currChapters = nodes
      .filter((n) => n.curriculum_id === curr.id && n.node_type === "chapter")
      .sort((a, b) => a.sort_order - b.sort_order);
    const currLessons = nodes
      .filter((n) => n.curriculum_id === curr.id && n.node_type === "lesson")
      .sort((a, b) => a.sort_order - b.sort_order);

    const curriculumOutline = currChapters.map((ch) => ({
      id: ch.id,
      code: ch.code,
      title: ch.title,
      sortOrder: ch.sort_order,
      lessons: currLessons
        .filter((l) => l.parent_id === ch.id)
        .map((l) => {
          const sl = lessons.find((item) => item.knowledgeNodeId === l.id);
          const lp = myProgressMap.get(l.id);
          return {
            knowledgeNodeId: l.id,
            lessonId: sl?.id ?? null,
            code: l.code,
            title: l.title,
            sortOrder: l.sort_order,
            hasPublishedContent: sl?.status === "published",
            progressStatus: lp?.status ?? "NOT_STARTED",
            progressPercent: lp?.progressPercent ?? 0,
          };
        }),
    }));

    const flatOrdered = curriculumOutline.flatMap((c) => c.lessons);
    const currentIdx = flatOrdered.findIndex(
      (item) => item.knowledgeNodeId === node.id
    );
    const prev = currentIdx > 0 ? flatOrdered[currentIdx - 1] : null;
    const next =
      currentIdx >= 0 && currentIdx < flatOrdered.length - 1
        ? flatOrdered[currentIdx + 1]
        : null;

    const prerequisites = (node.prerequisite_node_ids ?? [])
      .map((pid) => nodes.find((n) => n.id === pid))
      .filter((n): n is DemoAdminNodeRecord => Boolean(n))
      .map((n) => ({
        id: n.id,
        code: n.code,
        title: n.title,
        dependencyType: "required",
      }));

    const lessonBookmarks = bookmarks.filter(
      (b) =>
        b.profileId === profileId &&
        (b.knowledgeNodeId === node.id || b.lessonId === storedLesson?.id)
    );

    const meta = await this.ensureReady();
    await this.db.put("meta", { ...meta, lastActiveCurriculumId: curr.id });

    return {
      curriculum: {
        id: curr.id,
        code: curr.code,
        title: curr.title,
        subject: curr.subject,
        grade: curr.grade,
        textbookSeries: curr.textbook_series,
      },
      chapter: chapter
        ? { id: chapter.id, code: chapter.code, title: chapter.title }
        : null,
      knowledgeNode: {
        id: node.id,
        code: node.code,
        title: node.title,
        summary: node.summary,
        difficultyLevel: node.difficulty_level ?? 2,
        learningObjectives: node.learning_objectives ?? [],
      },
      lesson: storedLesson
        ? {
            id: storedLesson.id,
            slug: storedLesson.slug,
            title: storedLesson.title,
            summary: storedLesson.summary,
            learningObjectives: storedLesson.learningObjectives,
            estimatedMinutes: storedLesson.estimatedMinutes,
            difficultyLevel: storedLesson.difficultyLevel,
            status: storedLesson.status,
            publishedVersion: 1,
            publishedAt: storedLesson.updatedAt,
          }
        : null,
      hasPublishedContent: storedLesson?.status === "published",
      sections: storedLesson?.sections ?? [],
      prerequisites,
      keyFormulas: storedLesson?.keyFormulas ?? [],
      progress: prog,
      bookmarks: lessonBookmarks,
      curriculumOutline,
      navigation: {
        previousLesson: prev
          ? {
              knowledgeNodeId: prev.knowledgeNodeId,
              lessonId: prev.lessonId,
              title: prev.title,
            }
          : null,
        nextLesson: next
          ? {
              knowledgeNodeId: next.knowledgeNodeId,
              lessonId: next.lessonId,
              title: next.title,
            }
          : null,
      },
    };
  }

  async updateLessonProgress(
    lessonOrNodeId: string,
    payload: {
      action:
        | "open"
        | "view_section"
        | "complete_section"
        | "unview_section"
        | "record_study"
        | "complete";
      sectionId?: string | null;
      durationSeconds?: number;
      clientSessionKey?: string | null;
    }
  ): Promise<{
    progress: LessonProgressRecord;
    deduplicated: boolean;
    newlyUnlockedAchievements: Array<{
      code: string;
      title: string;
      unlockedAt: string;
    }>;
  }> {
    const profileId = await this.getActiveProfileId();
    const [lessons, nodes] = await Promise.all([
      this.db.getAll<DemoStoredLesson>("lessons"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
    ]);

    const storedLesson = lessons.find(
      (l) => l.id === lessonOrNodeId || l.knowledgeNodeId === lessonOrNodeId
    );
    const nodeId = storedLesson?.knowledgeNodeId ?? lessonOrNodeId;
    const node = nodes.find((n) => n.id === nodeId);
    const curriculumId = storedLesson?.curriculumId ?? node?.curriculum_id ?? null;

    const entityId = `${profileId}:${storedLesson?.id ?? nodeId}`;
    const existing = await this.db.get<DemoLessonProgressEntity>(
      "lessonProgress",
      entityId
    );

    const now = new Date().toISOString();
    const totalSections = Math.max(1, storedLesson?.sections.length ?? 4);
    let viewed = new Set<string>(existing?.viewedSectionIds ?? []);
    let status = existing?.status ?? "NOT_STARTED";
    let totalStudySeconds = existing?.totalStudySeconds ?? 0;
    let revisitCount = existing?.revisitCount ?? 0;
    let lastSectionId = existing?.lastSectionId ?? null;
    let completedAt = existing?.completedAt ?? null;
    let newlyUnlockedAchievements: Array<{
      code: string;
      title: string;
      unlockedAt: string;
    }> = [];

    if (payload.action === "open") {
      revisitCount += 1;
      if (status === "NOT_STARTED") status = "IN_PROGRESS";
    } else if (
      (payload.action === "view_section" || payload.action === "complete_section") &&
      payload.sectionId
    ) {
      viewed.add(payload.sectionId);
      lastSectionId = payload.sectionId;
      if (status === "NOT_STARTED") status = "IN_PROGRESS";
    } else if (payload.action === "unview_section" && payload.sectionId) {
      viewed.delete(payload.sectionId);
      if (status === "COMPLETED") status = "IN_PROGRESS";
    } else if (payload.action === "record_study") {
      const addSecs = Math.max(0, Math.min(7200, payload.durationSeconds ?? 0));
      totalStudySeconds += addSecs;
      if (payload.sectionId) lastSectionId = payload.sectionId;
      if (status === "NOT_STARTED") status = "IN_PROGRESS";
    } else if (payload.action === "complete") {
      const wasCompleted = status === "COMPLETED";
      status = "COMPLETED";
      completedAt = completedAt ?? now;
      if (storedLesson) {
        for (const s of storedLesson.sections) {
          viewed.add(s.id);
        }
      }
      if (!wasCompleted) {
        const award = await this.gamification.recordActivity(
          profileId,
          "lesson_completed"
        );
        newlyUnlockedAchievements = award.newlyUnlockedAchievements;
      }
    }

    const progressPercent =
      status === "COMPLETED"
        ? 100
        : Math.min(95, Math.round((viewed.size / totalSections) * 100));

    const updated: DemoLessonProgressEntity = {
      id: entityId,
      profileId,
      knowledgeNodeId: nodeId,
      lessonId: storedLesson?.id ?? null,
      curriculumId,
      status,
      progressPercent,
      totalStudySeconds,
      totalStudyMinutes: Math.round(totalStudySeconds / 60),
      revisitCount,
      lastSectionId,
      lastOpenedAt: now,
      lastStudiedAt: now,
      completedAt,
      viewedSectionIds: Array.from(viewed),
      origin: "user",
    };

    await this.db.put("lessonProgress", updated);

    if (payload.action === "record_study" && (payload.durationSeconds ?? 0) >= 30) {
      const curriculums = await this.db.getAll<DemoAdminCurriculumRecord>("curricula");
      const curr = curriculums.find((c) => c.id === curriculumId);
      await this.completeStudySession({
        curriculumId,
        knowledgeNodeId: nodeId,
        subject: curr?.subject ?? "Toán học",
        sessionType: "lesson",
        durationSeconds: payload.durationSeconds!,
        notes: `Học bài ${storedLesson?.title ?? node?.title ?? ""}`,
        clientSessionKey: payload.clientSessionKey ?? undefined,
      });
    }

    return {
      progress: updated,
      deduplicated: false,
      newlyUnlockedAchievements,
    };
  }

  async listLessonNotes(
    lessonOrNodeId: string,
    params?: { search?: string; scope?: "all" | "lesson" | "chapter" | "subject" }
  ): Promise<LessonNoteItem[]> {
    const profileId = await this.getActiveProfileId();
    const [notes, lessons] = await Promise.all([
      this.db.getAll<DemoLessonNoteEntity>("lessonNotes"),
      this.db.getAll<DemoStoredLesson>("lessons"),
    ]);
    const lesson = lessons.find(
      (l) => l.id === lessonOrNodeId || l.knowledgeNodeId === lessonOrNodeId
    );
    const search = params?.search?.trim().toLowerCase() || "";

    return notes
      .filter((n) => {
        if (n.profileId !== profileId) return false;
        const matchesLesson =
          n.lessonId === lessonOrNodeId ||
          n.knowledgeNodeId === lessonOrNodeId ||
          (lesson && n.knowledgeNodeId === lesson.knowledgeNodeId);
        if (params?.scope === "subject" && lesson) {
          return n.curriculumId === lesson.curriculumId;
        }
        if (params?.scope === "chapter" && lesson) {
          return n.chapterNodeId === lesson.chapterNodeId;
        }
        return Boolean(matchesLesson);
      })
      .filter(
        (n) =>
          !search ||
          `${n.title ?? ""} ${n.content} ${n.tags.join(" ")}`
            .toLowerCase()
            .includes(search)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createLessonNote(
    lessonOrNodeId: string,
    payload: {
      title?: string | null;
      content: string;
      sectionId?: string | null;
      noteScope?: "lesson" | "chapter" | "subject";
      tags?: string[];
      isImportant?: boolean;
    }
  ): Promise<LessonNoteItem> {
    const profileId = await this.getActiveProfileId();
    const lessons = await this.db.getAll<DemoStoredLesson>("lessons");
    const lesson = lessons.find(
      (l) => l.id === lessonOrNodeId || l.knowledgeNodeId === lessonOrNodeId
    );
    const now = new Date().toISOString();
    const note: DemoLessonNoteEntity = {
      id: `lnote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      userId: profileId,
      curriculumId: lesson?.curriculumId ?? null,
      chapterNodeId: lesson?.chapterNodeId ?? null,
      lessonId: lesson?.id ?? null,
      knowledgeNodeId: lesson?.knowledgeNodeId ?? lessonOrNodeId,
      sectionId: payload.sectionId ?? null,
      noteScope: payload.noteScope ?? "lesson",
      scopeLabel: lesson?.title ?? "Ghi chú bài học",
      title: payload.title ?? null,
      content: payload.content.trim(),
      tags: payload.tags ?? [],
      isImportant: Boolean(payload.isImportant),
      createdAt: now,
      updatedAt: now,
      origin: "user",
    };
    await this.db.put("lessonNotes", note);
    await this.gamification.recordActivity(profileId, "note_created");
    return note;
  }

  async deleteLessonNote(noteId: string): Promise<void> {
    await this.db.delete("lessonNotes", noteId);
  }

  async createBookmark(
    lessonOrNodeId: string,
    payload: { sectionId?: string | null; label?: string | null }
  ): Promise<LessonBookmarkItem> {
    const profileId = await this.getActiveProfileId();
    const lessons = await this.db.getAll<DemoStoredLesson>("lessons");
    const lesson = lessons.find(
      (l) => l.id === lessonOrNodeId || l.knowledgeNodeId === lessonOrNodeId
    );
    const bookmark: DemoBookmarkEntity = {
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      userId: profileId,
      lessonId: lesson?.id ?? null,
      knowledgeNodeId: lesson?.knowledgeNodeId ?? lessonOrNodeId,
      sectionId: payload.sectionId ?? null,
      label: payload.label ?? lesson?.title ?? "Đánh dấu bài học",
      lessonTitle: lesson?.title,
      sectionTitle: null,
      createdAt: new Date().toISOString(),
      origin: "user",
    };
    await this.db.put("bookmarks", bookmark);
    return bookmark;
  }

  async deleteBookmark(bookmarkId: string): Promise<void> {
    await this.db.delete("bookmarks", bookmarkId);
  }

  async completeStudySession(payload: {
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    durationSeconds: number;
    notes?: string;
    clientSessionKey?: string | null;
  }): Promise<{
    session: Record<string, unknown>;
    deduplicated: boolean;
    newlyUnlockedAchievements: Array<{
      code: string;
      title: string;
      unlockedAt: string;
    }>;
  }> {
    const profileId = await this.getActiveProfileId();
    const existingSessions = await this.db.getAll<DemoStudySessionRecord>(
      "studySessions"
    );
    if (
      payload.clientSessionKey &&
      existingSessions.some(
        (s) =>
          s.profileId === profileId &&
          s.clientSessionKey === payload.clientSessionKey
      )
    ) {
      const dup = existingSessions.find(
        (s) =>
          s.profileId === profileId &&
          s.clientSessionKey === payload.clientSessionKey
      )!;
      return {
        session: dup as unknown as Record<string, unknown>,
        deduplicated: true,
        newlyUnlockedAchievements: [],
      };
    }

    const record: DemoStudySessionRecord = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      curriculumId: payload.curriculumId ?? null,
      knowledgeNodeId: payload.knowledgeNodeId ?? null,
      subject: payload.subject?.trim() || "Toán học",
      sessionType: payload.sessionType ?? "pomodoro",
      durationSeconds: Math.max(60, Math.round(payload.durationSeconds)),
      notes: payload.notes?.trim() || "Phiên tự học tập trung",
      clientSessionKey:
        payload.clientSessionKey ||
        `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      completedAt: new Date().toISOString(),
      origin: "user",
    };

    await this.db.put("studySessions", record);
    const award = await this.gamification.recordActivity(
      profileId,
      "study_session"
    );

    return {
      session: record as unknown as Record<string, unknown>,
      deduplicated: false,
      newlyUnlockedAchievements: award.newlyUnlockedAchievements,
    };
  }

  async getStudentDashboardOverview(params?: {
    subject?: string;
    curriculumId?: string;
  }): Promise<StudentDashboardOverviewPayload> {
    const profile = await this.getActiveProfile();
    const profileId = profile.id;
    const [
      curricula,
      nodes,
      lessons,
      progressRows,
      sessions,
      attempts,
      masteryRows,
      goals,
      learningSubjects,
    ] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoStoredLesson>("lessons"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
      this.db.getAll<DemoStudySessionRecord>("studySessions"),
      this.db.getAll<DemoAssessmentAttempt>("assessmentAttempts"),
      this.db.getAll<DemoMasteryRecord>("mastery"),
      this.db.getAll<DemoDailyGoalEntity>("dailyGoals"),
      this.getLearningSubjects(),
    ]);

    const mySessions = sessions.filter((s) => s.profileId === profileId);
    const myAttempts = attempts.filter((a) => a.profileId === profileId);
    const myMastery = masteryRows.filter((m) => m.profileId === profileId);
    const myProgress = progressRows.filter((p) => p.profileId === profileId);
    const myGoals = goals.filter((g) => g.profileId === profileId);

    const activeCurriculum =
      curricula.find((c) => c.id === params?.curriculumId) ??
      curricula.find(
        (c) =>
          c.subject ===
            (params?.subject && params.subject !== "all"
              ? params.subject
              : profile.preferredSubject) && c.grade === profile.grade
      ) ??
      curricula.find((c) => c.subject === profile.preferredSubject) ??
      curricula[0] ??
      null;

    const totalStudyMinutes = Math.round(
      mySessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
    );
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayGoals = myGoals.filter((g) => g.goalDate === todayIso);
    const completedTodayGoals = todayGoals.filter((g) => g.status === "COMPLETED");

    const overallMasteryAvg =
      myMastery.length > 0
        ? Math.round(
            myMastery.reduce((s, m) => s + m.mastery_score, 0) / myMastery.length
          )
        : null;

    const weakTopics = myMastery
      .filter((m) => m.mastery_score < 70)
      .sort((a, b) => a.mastery_score - b.mastery_score)
      .slice(0, 5)
      .map((m) => {
        const node = nodes.find((n) => n.id === m.knowledge_node_id);
        return {
          knowledgeNodeId: m.knowledge_node_id,
          curriculumId: m.curriculum_id,
          code: node?.code ?? "TOPIC",
          title: node?.title ?? "Chủ đề cần củng cố",
          masteryScore: m.mastery_score,
          rawStatus: m.status,
          statusLabel: mapMasteryStatusToMapStatus(m.status, m.attempts_count),
          recommendation: `Ôn lại phần lý thuyết trọng tâm và làm thêm 3 câu trắc nghiệm cho chủ đề ${node?.title ?? "này"}.`,
          lastAssessedAt: m.last_assessed_at,
        };
      });

    const continueLearning: ContinueLearningItem[] = myProgress
      .filter((p) => p.status !== "COMPLETED")
      .sort((a, b) =>
        (b.lastStudiedAt ?? "").localeCompare(a.lastStudiedAt ?? "")
      )
      .slice(0, 4)
      .map((p) => {
        const node = nodes.find((n) => n.id === p.knowledgeNodeId);
        const chapter = nodes.find((n) => n.id === node?.parent_id);
        const curr = curricula.find((c) => c.id === p.curriculumId);
        return {
          knowledgeNodeId: p.knowledgeNodeId,
          lessonId: p.lessonId,
          curriculumId: p.curriculumId,
          code: node?.code ?? "",
          title: node?.title ?? "Bài học đang học",
          chapterTitle: chapter?.title ?? null,
          nodeType: "lesson",
          subject: curr?.subject ?? "Toán học",
          grade: curr?.grade ?? null,
          progressPercent: p.progressPercent,
          status: p.status === "IN_PROGRESS" ? "in_progress" : "not_started",
          totalStudyMinutes: p.totalStudyMinutes,
          lastSectionId: p.lastSectionId,
          lastStudiedAt: p.lastStudiedAt ?? new Date().toISOString(),
        };
      });

    const activeSubjects: ActiveSubjectProgressItem[] =
      learningSubjects.subjects.map((sg) => {
        const firstCurr =
          sg.grades.find((g) => g.grade === profile.grade)?.curricula[0] ??
          sg.grades[0]?.curricula[0];
        const currId = firstCurr?.id ?? "";
        const currLessonNodes = nodes.filter(
          (n) => n.curriculum_id === currId && n.node_type === "lesson"
        );
        const nextLessonNode =
          currLessonNodes.find(
            (ln) =>
              myProgress.find((p) => p.knowledgeNodeId === ln.id)?.status !==
              "COMPLETED"
          ) ?? currLessonNodes[0];
        const nextStored = nextLessonNode
          ? lessons.find((l) => l.knowledgeNodeId === nextLessonNode.id)
          : null;

        return {
          subject: sg.subject,
          curriculumId: currId,
          curriculumTitle: firstCurr?.title ?? sg.subject,
          grade: firstCurr?.grade ?? profile.grade,
          thumbnailUrl: null,
          totalLessons: sg.totalLessons,
          completedLessonsCount: sg.completedLessonsCount,
          inProgressLessonsCount: myProgress.filter(
            (p) =>
              currLessonNodes.some((ln) => ln.id === p.knowledgeNodeId) &&
              p.status === "IN_PROGRESS"
          ).length,
          progressPercent: sg.progressPercent,
          nextLesson: nextLessonNode
            ? {
                knowledgeNodeId: nextLessonNode.id,
                lessonId: nextStored?.id ?? null,
                title: nextLessonNode.title,
              }
            : null,
        };
      });

    const recentActivity: StudentRecentActivityItem[] = [
      ...mySessions.map((s) => ({
        id: s.id,
        eventType: "study_session_completed" as const,
        title: s.notes || `Phiên tự học ${s.subject}`,
        subject: s.subject,
        durationMinutes: Math.round(s.durationSeconds / 60),
        occurredAt: s.completedAt,
      })),
      ...myAttempts.map((a) => ({
        id: a.id,
        eventType: "assessment_completed" as const,
        title: `${a.title} (${a.scorePercent}%)`,
        subject: a.subject,
        durationMinutes: Math.max(1, Math.round(a.durationSeconds / 60)),
        occurredAt: a.submittedAt,
      })),
    ]
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 8);

    const { todayLabelVi, timeOfDay } = formatViDateLabel(new Date());

    return {
      profile: {
        id: profile.id,
        fullName: profile.fullName,
        avatarUrl: "",
        educationLevel: profile.educationLevel,
        grade: profile.grade,
        preferredCurriculumId: activeCurriculum?.id ?? null,
        selectedSubjects: [
          "Toán học",
          "Vật lý",
          "Hóa học",
          "Sinh học",
          "Tin học",
          "Tiếng Anh",
        ],
        learningGoals: "Làm chủ 6 môn GDPT 2018",
      },
      greeting: {
        timeOfDay,
        message: `Chào ${profile.fullName.replace(" (Demo)", "")}, tiếp tục nhịp học hôm nay nhé!`,
        todayIsoDate: todayIso,
        todayLabelVi,
      },
      activeCurriculum: activeCurriculum
        ? {
            id: activeCurriculum.id,
            code: activeCurriculum.code,
            title: activeCurriculum.title,
            subject: activeCurriculum.subject,
            grade: activeCurriculum.grade,
            textbookSeries: activeCurriculum.textbook_series,
          }
        : null,
      overview: {
        totalStudyMinutes,
        totalStudyHours: Number((totalStudyMinutes / 60).toFixed(1)),
        completedSessionsCount: mySessions.length,
        completedAssessmentsCount: myAttempts.length,
        studiedTopicsCount: new Set([
          ...myProgress.map((p) => p.knowledgeNodeId),
          ...myMastery.map((m) => m.knowledge_node_id),
        ]).size,
        assessedTopicsCount: myMastery.length,
        overallProgressPercent: overallMasteryAvg,
      },
      todayGoalSummary: {
        totalCount: todayGoals.length,
        completedCount: completedTodayGoals.length,
        totalTargetMinutes: todayGoals.reduce((s, g) => s + g.targetMinutes, 0),
        completedMinutes: todayGoals.reduce((s, g) => s + g.completedMinutes, 0),
      },
      continueLearning,
      incompleteLessons: continueLearning,
      activeSubjects,
      todayTasks: todayGoals,
      weaknessAlerts: {
        hasAssessmentData: myMastery.length > 0,
        weakTopics,
        message:
          weakTopics.length > 0
            ? `Phát hiện ${weakTopics.length} chủ đề cần củng cố thêm.`
            : "Các chủ đề đã kiểm tra đang ở mức tốt!",
      },
      recentActivity,
    };
  }

  async getAnalyticsOverview(params?: {
    range?: "7d" | "30d" | "90d";
    subject?: string;
  }): Promise<AnalyticsOverviewPayload> {
    const profile = await this.getActiveProfile();
    const profileId = profile.id;
    const rangeDays = params?.range === "90d" ? 90 : params?.range === "30d" ? 30 : 7;
    const subjectFilter =
      params?.subject && params.subject !== "all" ? params.subject : null;

    const [sessions, attempts, progressRows, masteryRows, nodes] = await Promise.all([
      this.db.getAll<DemoStudySessionRecord>("studySessions"),
      this.db.getAll<DemoAssessmentAttempt>("assessmentAttempts"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
      this.db.getAll<DemoMasteryRecord>("mastery"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
    ]);

    const mySessions = sessions.filter(
      (s) =>
        s.profileId === profileId &&
        (!subjectFilter || s.subject === subjectFilter)
    );
    const myAttempts = attempts
      .filter(
        (a) =>
          a.profileId === profileId &&
          (!subjectFilter || a.subject === subjectFilter)
      )
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

    const totalMinutes = Math.round(
      mySessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
    );

    const dailySeries: Array<{
      date: string;
      label: string;
      minutes: number;
      sessionsCount: number;
    }> = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const daySessions = mySessions.filter(
        (s) => s.completedAt.slice(0, 10) === iso
      );
      dailySeries.push({
        date: iso,
        label: `${d.getDate()}/${d.getMonth() + 1}`,
        minutes: Math.round(
          daySessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
        ),
        sessionsCount: daySessions.length,
      });
    }

    const bySubjectMap = new Map<string, { minutes: number; count: number }>();
    for (const s of mySessions) {
      const cur = bySubjectMap.get(s.subject) ?? { minutes: 0, count: 0 };
      cur.minutes += Math.round(s.durationSeconds / 60);
      cur.count += 1;
      bySubjectMap.set(s.subject, cur);
    }

    const bySubject = Array.from(bySubjectMap.entries()).map(([subject, val]) => ({
      subject,
      minutes: val.minutes,
      sessionsCount: val.count,
      sharePercent:
        totalMinutes > 0 ? Math.round((val.minutes / totalMinutes) * 100) : 0,
    }));

    // 84-day heatmap
    const heatmap: HeatmapDayCell[] = [];
    for (let i = 83; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const daySess = mySessions.filter((s) => s.completedAt.slice(0, 10) === iso);
      const dayAtt = myAttempts.filter((a) => a.submittedAt.slice(0, 10) === iso);
      const mins = Math.round(
        daySess.reduce((s, x) => s + x.durationSeconds, 0) / 60
      );
      const evCount = daySess.length + dayAtt.length;
      const intensity: 0 | 1 | 2 | 3 | 4 =
        mins >= 60 ? 4 : mins >= 35 ? 3 : mins >= 15 ? 2 : evCount > 0 ? 1 : 0;
      heatmap.push({ date: iso, eventsCount: evCount, studyMinutes: mins, intensity });
    }

    const avgScore =
      myAttempts.length > 0
        ? Math.round(
            myAttempts.reduce((s, a) => s + a.scorePercent, 0) / myAttempts.length
          )
        : null;
    const latestScore = myAttempts[0]?.scorePercent ?? null;
    const bestScore =
      myAttempts.length > 0
        ? Math.max(...myAttempts.map((a) => a.scorePercent))
        : null;

    let trendDirection: "improving" | "stable" | "declining" | "insufficient_data" =
      "insufficient_data";
    let trendDeltaPercent: number | null = null;
    if (myAttempts.length >= 2) {
      trendDeltaPercent = myAttempts[0].scorePercent - myAttempts[1].scorePercent;
      trendDirection =
        trendDeltaPercent > 3
          ? "improving"
          : trendDeltaPercent < -3
            ? "declining"
            : "stable";
    }

    const myMastery = masteryRows.filter((m) => m.profileId === profileId);

    const last7dMinutes = dailySeries
      .slice(-7)
      .reduce((sum, d) => sum + d.minutes, 0);

    return {
      subjectFilter,
      studyTime: {
        hasData: mySessions.length > 0,
        totalMinutes,
        totalHours: Number((totalMinutes / 60).toFixed(1)),
        validSessionsCount: mySessions.length,
        averageSessionMinutes:
          mySessions.length > 0 ? Math.round(totalMinutes / mySessions.length) : null,
        dailySeries,
        weeklySeries: [],
        bySubject,
        periodComparison: {
          current7dMinutes: last7dMinutes,
          previous7dMinutes: 0,
          deltaMinutes: last7dMinutes,
          deltaPercent: null,
          hasComparisonData: mySessions.length > 0,
        },
      },
      assessments: {
        hasData: myAttempts.length > 0,
        completedCount: myAttempts.length,
        averageScorePercent: avgScore,
        latestScorePercent: latestScore,
        bestScorePercent: bestScore,
        trendDirection,
        trendDeltaPercent,
        history: myAttempts.map((a) => ({
          attemptId: a.id,
          assessmentId: a.assessmentId,
          title: a.title,
          assessmentType: a.assessmentType,
          subject: a.subject,
          score: a.score,
          maxScore: a.maxScore,
          scorePercent: a.scorePercent,
          durationSeconds: a.durationSeconds,
          submittedAt: a.submittedAt,
        })),
        bySubject: [],
        byTopic: myMastery.map((m) => {
          const n = nodes.find((node) => node.id === m.knowledge_node_id);
          return {
            knowledgeNodeId: m.knowledge_node_id,
            code: n?.code ?? "",
            title: n?.title ?? "Chủ đề",
            masteryScore: m.mastery_score,
            status: mapMasteryStatusToMapStatus(m.status, m.attempts_count),
            attemptsCount: m.attempts_count,
            lastAssessedAt: m.last_assessed_at,
          };
        }),
      },
      activity: {
        hasData: mySessions.length > 0 || myAttempts.length > 0,
        completedSessionsCount: mySessions.length,
        completedLessonsCount: progressRows.filter(
          (p) => p.profileId === profileId && p.status === "COMPLETED"
        ).length,
        completedAssessmentsCount: myAttempts.length,
        practiceQuestionsCount: myAttempts.reduce(
          (s, a) => s + a.answers.length,
          0
        ),
        practiceCorrectCount: myAttempts.reduce(
          (s, a) => s + a.answers.filter((ans) => ans.isCorrect).length,
          0
        ),
        weeklyAverageSessions: mySessions.length,
        activeDaysCount: new Set(
          mySessions.map((s) => s.completedAt.slice(0, 10))
        ).size,
        currentStreakDays: profile.currentStreak,
        longestStreakDays: Math.max(profile.currentStreak, 4),
        heatmap,
      },
    };
  }

  async getKnowledgeMap(params?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<KnowledgeMapPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, masteryRows, progressRows] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoMasteryRecord>("mastery"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
    ]);

    const curr =
      curricula.find((c) => c.id === params?.curriculumId) ??
      curricula.find(
        (c) =>
          (!params?.subject || params.subject === "all" || c.subject === params.subject) &&
          (!params?.grade || c.grade === params.grade)
      ) ??
      curricula[0] ??
      null;

    const myMastery = new Map(
      masteryRows
        .filter((m) => m.profileId === profileId)
        .map((m) => [m.knowledge_node_id, m])
    );
    const myProg = new Map(
      progressRows
        .filter((p) => p.profileId === profileId)
        .map((p) => [p.knowledgeNodeId, p])
    );

    const cNodes = curr
      ? nodes.filter((n) => n.curriculum_id === curr.id && n.is_active)
      : [];

    const mappedMap = new Map<string, KnowledgeMapNodeItem>();
    for (const n of cNodes) {
      const m = myMastery.get(n.id);
      const p = myProg.get(n.id);
      mappedMap.set(n.id, {
        id: n.id,
        curriculumId: n.curriculum_id,
        parentId: n.parent_id,
        code: n.code,
        title: n.title,
        nodeType: n.node_type,
        depth: n.depth,
        sortOrder: n.sort_order,
        description: n.summary,
        learningObjectives: n.learning_objectives ?? [],
        prerequisiteIds: n.prerequisite_node_ids ?? [],
        masteryScore: m?.mastery_score ?? null,
        confidence: m?.confidence ?? null,
        attemptsCount: m?.attempts_count ?? 0,
        rawMasteryStatus: m?.status ?? "not_assessed",
        mapStatus: mapMasteryStatusToMapStatus(m?.status, m?.attempts_count ?? 0),
        lessonStatus:
          p?.status === "COMPLETED"
            ? "completed"
            : p?.status === "IN_PROGRESS"
              ? "in_progress"
              : "not_started",
        lessonProgressPercent: p?.progressPercent ?? 0,
        lastAssessedAt: m?.last_assessed_at ?? null,
        children: [],
      });
    }

    const tree: KnowledgeMapNodeItem[] = [];
    const flatNodes = [...mappedMap.values()].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    for (const item of flatNodes) {
      if (item.parentId && mappedMap.has(item.parentId)) {
        mappedMap.get(item.parentId)!.children.push(item);
      } else {
        tree.push(item);
      }
    }

    const assessedScores = flatNodes
      .map((n) => n.masteryScore)
      .filter((s): s is number => s !== null);

    return {
      curriculum: curr
        ? {
            id: curr.id,
            code: curr.code,
            title: curr.title,
            subject: curr.subject,
            grade: curr.grade,
            textbookSeries: curr.textbook_series,
          }
        : null,
      availableCurricula: curricula.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        subject: c.subject,
        grade: c.grade,
        textbookSeries: c.textbook_series,
      })),
      summary: {
        totalNodes: flatNodes.length,
        notAssessed: flatNodes.filter((n) => n.mapStatus === "NOT_ASSESSED").length,
        insufficientData: flatNodes.filter(
          (n) => n.mapStatus === "INSUFFICIENT_DATA"
        ).length,
        needsReview: flatNodes.filter((n) => n.mapStatus === "NEEDS_REVIEW").length,
        developing: flatNodes.filter((n) => n.mapStatus === "DEVELOPING").length,
        proficient: flatNodes.filter((n) => n.mapStatus === "PROFICIENT").length,
        averageMasteryPercent:
          assessedScores.length > 0
            ? Math.round(
                assessedScores.reduce((a, b) => a + b, 0) / assessedScores.length
              )
            : null,
      },
      tree,
      flatNodes,
    };
  }

  async getKnowledgeMapTopicDetail(
    topicId: string
  ): Promise<KnowledgeMapTopicDetailPayload> {
    const profileId = await this.getActiveProfileId();
    const [nodes, masteryRows] = await Promise.all([
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoMasteryRecord>("mastery"),
    ]);
    const node = nodes.find((n) => n.id === topicId);
    if (!node) throw new Error("Không tìm thấy chủ đề kiến thức.");

    const map = await this.getKnowledgeMap({ curriculumId: node.curriculum_id });
    const item = map.flatNodes.find((n) => n.id === topicId)!;
    const myMastery = new Map(
      masteryRows
        .filter((m) => m.profileId === profileId)
        .map((m) => [m.knowledge_node_id, m])
    );

    return {
      node: item,
      prerequisites: (node.prerequisite_node_ids ?? [])
        .map((pid) => nodes.find((n) => n.id === pid))
        .filter((n): n is DemoAdminNodeRecord => Boolean(n))
        .map((n) => {
          const m = myMastery.get(n.id);
          return {
            id: n.id,
            code: n.code,
            title: n.title,
            mapStatus: mapMasteryStatusToMapStatus(m?.status, m?.attempts_count ?? 0),
            masteryScore: m?.mastery_score ?? null,
          };
        }),
      dependents: nodes
        .filter((n) => (n.prerequisite_node_ids ?? []).includes(topicId))
        .map((n) => {
          const m = myMastery.get(n.id);
          return {
            id: n.id,
            code: n.code,
            title: n.title,
            mapStatus: mapMasteryStatusToMapStatus(m?.status, m?.attempts_count ?? 0),
          };
        }),
      structuredObjectives: (node.learning_objectives ?? []).map((desc, idx) => ({
        id: `${node.id}-obj-${idx}`,
        code: `${node.code}-O${idx + 1}`,
        description: desc,
        cognitiveLevel: "comprehension",
      })),
      recommendation:
        item.masteryScore !== null && item.masteryScore < 70
          ? `Ưu tiên ôn lại bài giảng ${item.title} và làm lại bài kiểm tra nhanh.`
          : `Tiếp tục hoàn thành bài học và thực hành thêm bài tập vận dụng cho ${item.title}.`,
    };
  }

  async getLearningPath(curriculumId?: string): Promise<LearningPathPayload> {
    const profileId = await this.getActiveProfileId();
    const meta = await this.ensureReady();
    const targetCurrId = curriculumId || meta.lastActiveCurriculumId || "curr-toan-10-kntt";
    const stored = await this.db.get<DemoLearningPathEntity>(
      "learningPaths",
      `${profileId}:${targetCurrId}`
    );
    if (stored) return stored.payload;
    return this.generateLearningPath({ curriculumId: targetCurrId });
  }

  async generateLearningPath(payload?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<LearningPathPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, masteryRows, progressRows] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoMasteryRecord>("mastery"),
      this.db.getAll<DemoLessonProgressEntity>("lessonProgress"),
    ]);

    const curr =
      curricula.find((c) => c.id === payload?.curriculumId) ??
      curricula.find(
        (c) =>
          (!payload?.subject || c.subject === payload.subject) &&
          (!payload?.grade || c.grade === payload.grade)
      ) ??
      curricula[0];

    if (!curr) {
      return {
        hasPath: false,
        path: null,
        items: [],
        prerequisitesEnforced: true,
        generationMessage: "Chưa có chương trình học.",
      };
    }

    const lessonNodes = nodes
      .filter((n) => n.curriculum_id === curr.id && n.node_type === "lesson")
      .sort((a, b) => a.sort_order - b.sort_order);

    const myMastery = new Map(
      masteryRows
        .filter((m) => m.profileId === profileId)
        .map((m) => [m.knowledge_node_id, m])
    );
    const myProg = new Map(
      progressRows
        .filter((p) => p.profileId === profileId)
        .map((p) => [p.knowledgeNodeId, p])
    );

    const pathId = `path-${profileId}-${curr.id}`;
    const items: LearningPathStepItem[] = lessonNodes
      .sort((a, b) => {
        const ma = myMastery.get(a.id)?.mastery_score ?? 60;
        const mb = myMastery.get(b.id)?.mastery_score ?? 60;
        return ma - mb;
      })
      .map((ln, idx) => {
        const m = myMastery.get(ln.id);
        const p = myProg.get(ln.id);
        const score = m?.mastery_score ?? null;
        const isDone = p?.status === "COMPLETED" && (score === null || score >= 75);
        const taskType =
          score !== null && score < 65
            ? "REVIEW"
            : p?.status === "COMPLETED"
              ? "ASSESS"
              : "LEARN";

        return {
          id: `${pathId}-item-${ln.id}`,
          pathId,
          curriculumId: curr.id,
          knowledgeNodeId: ln.id,
          nodeCode: ln.code,
          nodeTitle: ln.title,
          nodeType: ln.node_type,
          taskType,
          priorityOrder: idx + 1,
          reason:
            score !== null && score < 65
              ? `Mức làm chủ hiện đạt ${score}% — cần ôn tập củng cố trước khi sang phần nâng cao.`
              : p?.status === "IN_PROGRESS"
                ? `Đang học dở (${p.progressPercent}%) — hoàn tất bài học để mở khóa luyện tập.`
                : `Chủ đề trọng tâm theo lộ trình ${curr.subject} Lớp ${curr.grade}.`,
          prerequisiteNodeIds: ln.prerequisite_node_ids ?? [],
          prerequisiteNodes: (ln.prerequisite_node_ids ?? [])
            .map((pid) => nodes.find((n) => n.id === pid))
            .filter((n): n is DemoAdminNodeRecord => Boolean(n))
            .map((n) => ({
              id: n.id,
              code: n.code,
              title: n.title,
              mapStatus: mapMasteryStatusToMapStatus(
                myMastery.get(n.id)?.status,
                myMastery.get(n.id)?.attempts_count ?? 0
              ),
            })),
          status: isDone ? "COMPLETED" : "PENDING",
          aiExplanation: `Gợi ý lộ trình dựa trên tiến độ thực tế và kết quả chẩn đoán của bạn ở môn ${curr.subject}.`,
          mapStatus: mapMasteryStatusToMapStatus(m?.status, m?.attempts_count ?? 0),
          masteryScore: score,
          completedAt: isDone ? p?.completedAt ?? null : null,
        };
      });

    const completedSteps = items.filter((i) => i.status === "COMPLETED").length;
    const pathPayload: LearningPathPayload = {
      hasPath: true,
      path: {
        id: pathId,
        curriculumId: curr.id,
        curriculumTitle: curr.title,
        subject: curr.subject,
        grade: curr.grade,
        textbookSeries: curr.textbook_series,
        generatedAt: new Date().toISOString(),
        totalSteps: items.length,
        completedSteps,
        progressPercent:
          items.length > 0 ? Math.round((completedSteps / items.length) * 100) : 0,
      },
      items,
      prerequisitesEnforced: true,
      generationMessage: `Đã tạo lộ trình thích ứng ${items.length} bước cho ${curr.title}.`,
    };

    await this.db.put("learningPaths", {
      id: `${profileId}:${curr.id}`,
      profileId,
      curriculumId: curr.id,
      payload: pathPayload,
      updatedAt: new Date().toISOString(),
      origin: "user",
    });

    return pathPayload;
  }

  async updateLearningPathItemStatus(
    itemId: string,
    status: LearningPathItemStatus
  ): Promise<LearningPathStepItem> {
    const profileId = await this.getActiveProfileId();
    const paths = await this.db.getAll<DemoLearningPathEntity>("learningPaths");
    for (const entity of paths) {
      if (entity.profileId !== profileId) continue;
      const idx = entity.payload.items.findIndex((i) => i.id === itemId);
      if (idx >= 0) {
        const updatedItem: LearningPathStepItem = {
          ...entity.payload.items[idx],
          status,
          completedAt: status === "COMPLETED" ? new Date().toISOString() : null,
        };
        const nextItems = [...entity.payload.items];
        nextItems[idx] = updatedItem;
        const completedSteps = nextItems.filter(
          (i) => i.status === "COMPLETED"
        ).length;
        const nextPayload: LearningPathPayload = {
          ...entity.payload,
          items: nextItems,
          path: entity.payload.path
            ? {
                ...entity.payload.path,
                completedSteps,
                progressPercent:
                  nextItems.length > 0
                    ? Math.round((completedSteps / nextItems.length) * 100)
                    : 0,
              }
            : null,
        };
        await this.db.put("learningPaths", {
          ...entity,
          payload: nextPayload,
          updatedAt: new Date().toISOString(),
        });
        return updatedItem;
      }
    }
    throw new Error("Không tìm thấy bước trong lộ trình.");
  }

  async listDailyGoals(): Promise<DailyGoalsPayload> {
    const profileId = await this.getActiveProfileId();
    const goals = (await this.db.getAll<DemoDailyGoalEntity>("dailyGoals")).filter(
      (g) => g.profileId === profileId
    );
    const todayDate = new Date().toISOString().slice(0, 10);
    const todayGoals = goals.filter((g) => g.goalDate === todayDate);
    const historyGoals = goals.filter((g) => g.goalDate !== todayDate);
    const completedGoals = goals.filter((g) => g.status === "COMPLETED").length;

    return {
      todayDate,
      goals,
      todayGoals,
      historyGoals,
      weeklyStats: {
        totalGoals: goals.length,
        completedGoals,
        completionRatePercent:
          goals.length > 0 ? Math.round((completedGoals / goals.length) * 100) : null,
        totalCompletedMinutes: goals.reduce((s, g) => s + g.completedMinutes, 0),
        totalCompletedExercises: goals.reduce(
          (s, g) => s + g.completedExercises,
          0
        ),
      },
    };
  }

  async createDailyGoal(payload: {
    goalDate?: string;
    title: string;
    subject: string;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    targetMinutes: number;
    targetExercises?: number;
  }): Promise<DailyGoalItem> {
    const profileId = await this.getActiveProfileId();
    const now = new Date().toISOString();
    const goal: DemoDailyGoalEntity = {
      id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      userId: profileId,
      goalDate: payload.goalDate || now.slice(0, 10),
      title: payload.title.trim(),
      subject: payload.subject || "Toán học",
      curriculumId: payload.curriculumId ?? null,
      knowledgeNodeId: payload.knowledgeNodeId ?? null,
      knowledgeNodeTitle: null,
      targetMinutes: Math.max(5, Math.round(payload.targetMinutes || 25)),
      completedMinutes: 0,
      targetExercises: Math.max(0, payload.targetExercises ?? 0),
      completedExercises: 0,
      status: "PENDING",
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      origin: "user",
    };
    await this.db.put("dailyGoals", goal);
    return goal;
  }

  async updateDailyGoal(
    goalId: string,
    payload: { status?: DailyGoalStatus; completedMinutes?: number }
  ): Promise<DailyGoalItem> {
    const profileId = await this.getActiveProfileId();
    const existing = await this.db.get<DemoDailyGoalEntity>("dailyGoals", goalId);
    if (!existing) throw new Error("Không tìm thấy mục tiêu.");
    const nextStatus = payload.status ?? existing.status;
    const wasCompleted = existing.status === "COMPLETED";
    const updated: DemoDailyGoalEntity = {
      ...existing,
      status: nextStatus,
      completedMinutes:
        payload.completedMinutes ??
        (nextStatus === "COMPLETED"
          ? existing.targetMinutes
          : existing.completedMinutes),
      completedAt:
        nextStatus === "COMPLETED"
          ? existing.completedAt ?? new Date().toISOString()
          : null,
      updatedAt: new Date().toISOString(),
      origin: "user",
    };
    await this.db.put("dailyGoals", updated);
    if (!wasCompleted && nextStatus === "COMPLETED") {
      await this.gamification.recordActivity(profileId, "daily_goal_completed");
    }
    return updated;
  }

  async deleteDailyGoal(goalId: string): Promise<void> {
    await this.db.delete("dailyGoals", goalId);
  }

  async listAchievements(): Promise<AchievementsPayload> {
    const profileId = await this.getActiveProfileId();
    const newlyUnlocked = await this.gamification.syncAchievements(profileId);
    const all = (
      await this.db.getAll<DemoAchievementStateEntity>("achievements")
    ).filter((a) => a.profileId === profileId);

    return {
      totalCount: all.length,
      unlockedCount: all.filter((a) => a.isUnlocked).length,
      items: all,
      newlyUnlocked,
    };
  }

  async listCurricula(): Promise<Curriculum[]> {
    await this.ensureReady();
    return this.db.getAll<DemoAdminCurriculumRecord>("curricula");
  }

  async getKnowledgeNodes(curriculumId: string): Promise<{
    curriculum: Curriculum;
    nodes: KnowledgeNode[];
    tree: KnowledgeNodeTreeItem[];
  }> {
    await this.ensureReady();
    const [curricula, allNodes] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
    ]);
    const curriculum =
      curricula.find((c) => c.id === curriculumId) ?? curricula[0];
    if (!curriculum) throw new Error("Không tìm thấy chương trình học.");
    const nodes = allNodes
      .filter((n) => n.curriculum_id === curriculum.id)
      .sort((a, b) => a.sort_order - b.sort_order);

    return {
      curriculum,
      nodes,
      tree: buildKnowledgeTree(nodes),
    };
  }

  async getKnowledgeNodeDetail(nodeId: string): Promise<KnowledgeNodeDetailPayload> {
    await this.ensureReady();
    const [curricula, nodes, resources] = await Promise.all([
      this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
      this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
      this.db.getAll<DemoAdminResourceRecord>("resources"),
    ]);
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) throw new Error("Không tìm thấy chủ đề kiến thức.");
    const curriculum = curricula.find((c) => c.id === node.curriculum_id)!;
    const parent = node.parent_id
      ? nodes.find((n) => n.id === node.parent_id) ?? null
      : null;

    return {
      node,
      curriculum,
      parent: parent
        ? {
            id: parent.id,
            code: parent.code,
            title: parent.title,
            node_type: parent.node_type,
          }
        : null,
      children: nodes
        .filter((n) => n.parent_id === node.id)
        .map((n) => ({
          id: n.id,
          code: n.code,
          title: n.title,
          node_type: n.node_type,
        })),
      structured_objectives: (node.learning_objectives ?? []).map((desc, idx) => ({
        id: `${node.id}-so-${idx}`,
        code: `${node.code}-O${idx + 1}`,
        description: desc,
        action_verb: "Vận dụng",
        cognitive_level: "comprehension",
        assessment_criteria: [desc],
      })),
      concepts: [],
      skills: [],
      prerequisites: (node.prerequisite_node_ids ?? [])
        .map((pid) => nodes.find((n) => n.id === pid))
        .filter((n): n is DemoAdminNodeRecord => Boolean(n))
        .map((n) => ({
          id: `pre-${node.id}-${n.id}`,
          curriculum_id: node.curriculum_id,
          knowledge_node_id: node.id,
          prerequisite_node_id: n.id,
          dependency_type: "required" as const,
          rationale: "Kiến thức nền tảng liên quan",
          node: {
            id: n.id,
            code: n.code,
            title: n.title,
            node_type: n.node_type,
          },
        })),
      dependents: [],
      sources: resources
        .filter((r) => r.lesson_id === node.id)
        .map((r) => ({
          id: r.id,
          curriculum_id: node.curriculum_id,
          title: r.source_name,
          source_type: "reference_doc",
          publisher: r.source_name,
          publication_year: 2026,
          isbn_or_code: null,
          url: r.source_url,
          notes: r.usage_notes,
          verification_status: r.verification_status,
          created_at: r.created_at,
          updated_at: r.updated_at,
        })),
    };
  }

  async getDiagnosisDashboard(
    curriculumId?: string
  ): Promise<DiagnosisDashboardSummaryPayload> {
    const profileId = await this.getActiveProfileId();
    const [curricula, nodes, masteryRows, assessments, attempts] =
      await Promise.all([
        this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
        this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
        this.db.getAll<DemoMasteryRecord>("mastery"),
        this.db.getAll<DemoAssessmentDefinition>("assessments"),
        this.db.getAll<DemoAssessmentAttempt>("assessmentAttempts"),
      ]);

    const curr = curricula.find((c) => c.id === curriculumId) ?? curricula[0] ?? null;
    const myMastery = masteryRows.filter(
      (m) => m.profileId === profileId && (!curr || m.curriculum_id === curr.id)
    );
    const myAttempts = attempts
      .filter((a) => a.profileId === profileId && (!curr || a.curriculumId === curr.id))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

    const currAssessments = assessments.filter(
      (a) => a.isPublished && (!curr || a.curriculumId === curr.id)
    );

    const areas = myMastery.map((m) => {
      const node = nodes.find((n) => n.id === m.knowledge_node_id);
      return {
        knowledge_node_id: m.knowledge_node_id,
        code: node?.code ?? "",
        title: node?.title ?? "Chủ đề",
        mastery_score: m.mastery_score,
        status: m.status,
        last_assessed_at: m.last_assessed_at,
      };
    });

    const overall =
      areas.length > 0
        ? Math.round(
            areas.reduce((s, a) => s + a.mastery_score, 0) / areas.length
          )
        : null;

    return {
      curriculum_id: curr?.id ?? null,
      total_assessments_completed: myAttempts.length,
      overall_progress_percent: overall,
      assessed_nodes_count: areas.length,
      strong_areas: areas.filter((a) => a.mastery_score >= 75),
      review_topics: areas.filter((a) => a.mastery_score < 75),
      recent_activity: myAttempts.slice(0, 6).map((a) => ({
        attempt_id: a.id,
        assessment_id: a.assessmentId,
        assessment_title: a.title,
        assessment_type: a.assessmentType,
        status: "graded",
        score: a.score,
        max_score: a.maxScore,
        submitted_at: a.submittedAt,
        started_at: a.submittedAt,
        overall_mastery: a.scorePercent,
        summary: a.report.summary,
      })),
      available_assessments: currAssessments.map((a) => ({
        id: a.id,
        code: a.code,
        title: a.title,
        description: a.description,
        assessment_type: a.assessmentType,
        time_limit_minutes: a.timeLimitMinutes,
        question_count: a.questionIds.length,
      })),
    };
  }

  async getAssessmentForTaking(assessmentId: string): Promise<{
    assessment: DemoAssessmentDefinition;
    questions: DemoQuestionItem[];
  }> {
    await this.ensureReady();
    const [assessments, questions] = await Promise.all([
      this.db.getAll<DemoAssessmentDefinition>("assessments"),
      this.db.getAll<DemoQuestionItem>("questions"),
    ]);
    const assessment = assessments.find((a) => a.id === assessmentId);
    if (!assessment) throw new Error("Không tìm thấy bài đánh giá.");
    const list = assessment.questionIds
      .map((qid) => questions.find((q) => q.id === qid))
      .filter((q): q is DemoQuestionItem => Boolean(q));
    return { assessment, questions: list };
  }

  async submitAssessmentAttempt(payload: {
    assessmentId: string;
    answers: Array<{ questionId: string; userAnswer: string }>;
    durationSeconds: number;
  }): Promise<DemoAssessmentAttempt> {
    const profileId = await this.getActiveProfileId();
    const { assessment, questions } = await this.getAssessmentForTaking(
      payload.assessmentId
    );
    const nodes = await this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes");
    const answerMap = new Map(
      payload.answers.map((a) => [a.questionId, a.userAnswer])
    );

    const gradedItems: DemoAssessmentSubmissionItem[] = [];
    let correctCount = 0;

    for (const q of questions) {
      const userAnswer = (answerMap.get(q.id) ?? "").trim();
      const normUser = normalizeAnswerText(userAnswer);
      const normCorrect = normalizeAnswerText(q.correctAnswer);
      const aliases = (q.acceptedAliases ?? []).map(normalizeAnswerText);
      const isCorrect =
        normUser.length > 0 &&
        (normUser === normCorrect || aliases.includes(normUser));
      if (isCorrect) correctCount += 1;

      gradedItems.push({
        questionId: q.id,
        knowledgeNodeId: q.knowledgeNodeId,
        userAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        explanation: q.explanation,
        errorTag: q.errorTag,
      });
    }

    const maxScore = Math.max(1, questions.length);
    const scorePercent = Math.round((correctCount / maxScore) * 100);
    const now = new Date().toISOString();

    // Update mastery per node
    const nodeStats = new Map<string, { total: number; correct: number }>();
    for (const item of gradedItems) {
      const cur = nodeStats.get(item.knowledgeNodeId) ?? { total: 0, correct: 0 };
      cur.total += 1;
      if (item.isCorrect) cur.correct += 1;
      nodeStats.set(item.knowledgeNodeId, cur);
    }

    const masteredNodeIds: string[] = [];
    const gapNodeIds: string[] = [];
    const weakNodes: DiagnosisReport["weak_nodes"] = [];
    const nextSteps: RecommendedNextStep[] = [];

    for (const [nodeId, st] of nodeStats.entries()) {
      const nodeScore = Math.round((st.correct / st.total) * 100);
      const masteryStatus: MasteryStatus =
        nodeScore >= 80
          ? "mastered"
          : nodeScore >= 60
            ? "developing"
            : "needs_review";
      const masteryId = `${profileId}:${nodeId}`;
      const existing = await this.db.get<DemoMasteryRecord>("mastery", masteryId);
      const updatedMastery: DemoMasteryRecord = {
        id: masteryId,
        profileId,
        user_id: profileId,
        curriculum_id: assessment.curriculumId,
        knowledge_node_id: nodeId,
        mastery_score: nodeScore,
        confidence: Math.min(0.95, 0.55 + st.total * 0.15),
        confidence_level: st.total >= 2 ? "high" : "medium",
        status: masteryStatus,
        attempts_count: (existing?.attempts_count ?? 0) + 1,
        correct_count: (existing?.correct_count ?? 0) + st.correct,
        scoring_algorithm_version: "studyhub-demo-irt-lite-v1",
        last_assessed_at: now,
        created_at: existing?.created_at ?? now,
        updated_at: now,
        origin: "user",
      };
      await this.db.put("mastery", updatedMastery);

      const node = nodes.find((n) => n.id === nodeId);
      if (nodeScore >= 75) {
        masteredNodeIds.push(nodeId);
      } else {
        gapNodeIds.push(nodeId);
        weakNodes.push({
          knowledge_node_id: nodeId,
          code: node?.code ?? "",
          title: node?.title ?? "Chủ đề cần ôn",
          mastery_score: nodeScore,
          reason: `Trả lời đúng ${st.correct}/${st.total} câu trong bài kiểm tra.`,
        });
        nextSteps.push({
          knowledge_node_id: nodeId,
          action: `Ôn tập lại bài "${node?.title ?? ""}" và làm lại câu hỏi tương tự`,
          priority: nodeScore < 50 ? "high" : "medium",
          rationale: `Điểm thành phần hiện là ${nodeScore}%.`,
        });
      }
    }

    // Aggregate error patterns from missed questions
    const errorCounts = new Map<ErrorPatternDetail["category"], number>();
    for (const item of gradedItems) {
      if (!item.isCorrect) {
        errorCounts.set(item.errorTag, (errorCounts.get(item.errorTag) ?? 0) + 1);
      }
    }
    const errorPatterns: ErrorPatternDetail[] = Array.from(
      errorCounts.entries()
    ).map(([category, evidence_count]) => ({
      category,
      evidence_count,
      description:
        category === "calculation_error"
          ? "Sai sót khi tính toán hoặc làm tròn số học."
          : category === "unit_conversion"
            ? "Nhầm lẫn quy đổi đơn vị đo lường."
            : category === "incorrect_formula"
              ? "Chọn hoặc biến đổi sai công thức áp dụng."
              : "Cần củng cố lại khái niệm nền tảng của chủ đề.",
    }));

    const attemptId = `attempt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const report: DiagnosisReport = {
      id: `report-${attemptId}`,
      attempt_id: attemptId,
      user_id: profileId,
      curriculum_id: assessment.curriculumId,
      overall_mastery: scorePercent,
      confidence_level: questions.length >= 3 ? "high" : "medium",
      scoring_algorithm_version: "studyhub-demo-irt-lite-v1",
      mastered_node_ids: masteredNodeIds,
      gap_node_ids: gapNodeIds,
      weak_nodes: weakNodes,
      error_patterns: errorPatterns,
      recommended_next_steps: nextSteps,
      summary:
        gapNodeIds.length === 0
          ? `Xuất sắc! Bạn đạt ${correctCount}/${maxScore} câu (${scorePercent}%) và làm chủ các chủ đề kiểm tra.`
          : `Hoàn thành ${correctCount}/${maxScore} câu (${scorePercent}%). Hệ thống phát hiện ${gapNodeIds.length} chủ đề cần củng cố trong Lộ trình học.`,
      generated_by_model: "StudyHub Diagnostic Engine (Demo)",
      created_at: now,
      updated_at: now,
    };

    const attempt: DemoAssessmentAttempt = {
      id: attemptId,
      profileId,
      assessmentId: assessment.id,
      curriculumId: assessment.curriculumId,
      subject: assessment.subject,
      title: assessment.title,
      assessmentType: assessment.assessmentType,
      score: correctCount,
      maxScore,
      scorePercent,
      durationSeconds: Math.max(10, payload.durationSeconds),
      answers: gradedItems,
      report,
      submittedAt: now,
      origin: "user",
    };

    await this.db.put("assessmentAttempts", attempt);
    await this.gamification.recordActivity(profileId, "quiz_submitted", {
      bonusXp: correctCount * 10,
    });
    await this.generateLearningPath({ curriculumId: assessment.curriculumId });

    return attempt;
  }

  async getDiagnosisAttemptHistory(
    curriculumId?: string
  ): Promise<DemoAssessmentAttempt[]> {
    const profileId = await this.getActiveProfileId();
    const all = await this.db.getAll<DemoAssessmentAttempt>("assessmentAttempts");
    return all
      .filter(
        (a) =>
          a.profileId === profileId &&
          (!curriculumId || a.curriculumId === curriculumId)
      )
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  async getLatestDiagnosisReport(
    curriculumId?: string
  ): Promise<DiagnosisReport | null> {
    const history = await this.getDiagnosisAttemptHistory(curriculumId);
    return history[0]?.report ?? null;
  }

  async listDailyQuests(): Promise<DemoDailyQuest[]> {
    const profileId = await this.getActiveProfileId();
    return this.gamification.ensureDailyQuests(profileId);
  }

  async claimDailyQuest(
    questId: string
  ): Promise<{ quest: DemoDailyQuest; xpAwarded: number }> {
    const profileId = await this.getActiveProfileId();
    return this.gamification.claimQuestReward(profileId, questId);
  }

  async listTodos(): Promise<DemoTodoRecord[]> {
    const profileId = await this.getActiveProfileId();
    return (await this.db.getAll<DemoTodoRecord>("todos"))
      .filter((t) => t.profileId === profileId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async upsertTodo(
    todo: Partial<DemoTodoRecord> & { title: string }
  ): Promise<DemoTodoRecord> {
    const profileId = await this.getActiveProfileId();
    const now = new Date().toISOString();
    const existing = todo.id
      ? await this.db.get<DemoTodoRecord>("todos", todo.id)
      : null;

    const record: DemoTodoRecord = {
      id: existing?.id ?? todo.id ?? `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      title: todo.title.trim(),
      completed: todo.completed ?? existing?.completed ?? false,
      priority: todo.priority ?? existing?.priority ?? "medium",
      subject: todo.subject ?? existing?.subject ?? "Toán học",
      dueDate: todo.dueDate !== undefined ? todo.dueDate : existing?.dueDate ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      origin: "user",
    };

    await this.db.put("todos", record);
    if (!existing?.completed && record.completed) {
      await this.gamification.recordActivity(profileId, "todo_completed");
    }
    return record;
  }

  async deleteTodo(id: string): Promise<void> {
    await this.db.delete("todos", id);
  }

  async listStandaloneNotes(): Promise<DemoNoteRecord[]> {
    const profileId = await this.getActiveProfileId();
    return (await this.db.getAll<DemoNoteRecord>("notes"))
      .filter((n) => n.profileId === profileId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertStandaloneNote(
    note: Partial<DemoNoteRecord> & { title: string; content: string }
  ): Promise<DemoNoteRecord> {
    const profileId = await this.getActiveProfileId();
    const now = new Date().toISOString();
    const existing = note.id
      ? await this.db.get<DemoNoteRecord>("notes", note.id)
      : null;

    const record: DemoNoteRecord = {
      id: existing?.id ?? note.id ?? `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      title: note.title.trim(),
      content: note.content,
      subject: note.subject ?? existing?.subject ?? "Toán học",
      lessonId: note.lessonId !== undefined ? note.lessonId : existing?.lessonId ?? null,
      lessonTitle:
        note.lessonTitle !== undefined
          ? note.lessonTitle
          : existing?.lessonTitle ?? null,
      tags: note.tags ?? existing?.tags ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      origin: "user",
    };

    await this.db.put("notes", record);
    if (!existing) {
      await this.gamification.recordActivity(profileId, "note_created");
    }
    return record;
  }

  async deleteStandaloneNote(id: string): Promise<void> {
    await this.db.delete("notes", id);
  }

  async listCalendarEvents(): Promise<DemoCalendarEventRecord[]> {
    const profileId = await this.getActiveProfileId();
    return (await this.db.getAll<DemoCalendarEventRecord>("calendarEvents"))
      .filter((e) => e.profileId === profileId)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }

  async upsertCalendarEvent(
    ev: Partial<DemoCalendarEventRecord> & { title: string; date: string; time: string }
  ): Promise<DemoCalendarEventRecord> {
    const profileId = await this.getActiveProfileId();
    const existing = ev.id
      ? await this.db.get<DemoCalendarEventRecord>("calendarEvents", ev.id)
      : null;

    const record: DemoCalendarEventRecord = {
      id: existing?.id ?? ev.id ?? `cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId,
      title: ev.title.trim(),
      date: ev.date,
      time: ev.time,
      subject: ev.subject ?? existing?.subject ?? "Toán học",
      eventType: ev.eventType ?? existing?.eventType ?? "study",
      completed: ev.completed ?? existing?.completed ?? false,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      origin: "user",
    };

    await this.db.put("calendarEvents", record);
    return record;
  }

  async deleteCalendarEvent(id: string): Promise<void> {
    await this.db.delete("calendarEvents", id);
  }

  async listAiConversations(subject?: string): Promise<DemoAiConversationRecord[]> {
    const profileId = await this.getActiveProfileId();
    return (await this.db.getAll<DemoAiConversationRecord>("aiConversations"))
      .filter(
        (c) =>
          c.profileId === profileId &&
          (!subject || subject === "all" || c.subject === subject)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveAiConversation(
    conv: DemoAiConversationRecord
  ): Promise<DemoAiConversationRecord> {
    const profileId = await this.getActiveProfileId();
    const record: DemoAiConversationRecord = {
      ...conv,
      profileId,
      origin: "user",
      updatedAt: new Date().toISOString(),
    };
    await this.db.put("aiConversations", record);
    return record;
  }

  async deleteAiConversation(id: string): Promise<void> {
    await this.db.delete("aiConversations", id);
  }

  async getSubscriptionState(): Promise<DemoSubscriptionState> {
    await this.ensureReady();
    return this.subscriptions.getSubscriptionState();
  }

  async simulateSubscriptionCheckout(payload: {
    targetTier: SubscriptionTierId;
    outcome: "payment_success" | "payment_cancelled";
    paymentMethodLabel?: string;
  }): Promise<{ state: DemoSubscriptionState; activated: boolean }> {
    await this.ensureReady();
    const result = await this.subscriptions.simulateCheckout(payload);
    return { state: result.state, activated: result.activated };
  }

  async listResources(): Promise<LearningResource[]> {
    await this.ensureReady();
    return this.db.getAll<DemoAdminResourceRecord>("resources");
  }

  async listAllDemoLessons(): Promise<DemoStoredLesson[]> {
    await this.ensureReady();
    return this.db.getAll<DemoStoredLesson>("lessons");
  }

  async upsertDemoLesson(lesson: DemoStoredLesson): Promise<DemoStoredLesson> {
    await this.ensureReady();
    const record: DemoStoredLesson = {
      ...lesson,
      updatedAt: new Date().toISOString(),
      origin: "user",
    };
    await this.db.put("lessons", record);
    return record;
  }

  async listAllDemoQuestions(): Promise<DemoQuestionItem[]> {
    await this.ensureReady();
    return this.db.getAll<DemoQuestionItem>("questions");
  }

  async upsertDemoQuestion(question: DemoQuestionItem): Promise<DemoQuestionItem> {
    await this.ensureReady();
    const record: DemoQuestionItem = { ...question, origin: "user" };
    await this.db.put("questions", record);

    // Ensure question is attached to matching curriculum assessment
    const assessments = await this.db.getAll<DemoAssessmentDefinition>(
      "assessments"
    );
    const matching = assessments.find(
      (a) => a.curriculumId === record.curriculumId
    );
    if (matching && !matching.questionIds.includes(record.id)) {
      await this.db.put("assessments", {
        ...matching,
        questionIds: [...matching.questionIds, record.id],
        origin: "user",
      });
    }
    return record;
  }

  async deleteDemoQuestion(id: string): Promise<void> {
    await this.db.delete("questions", id);
  }

  async listBookmarks(): Promise<
    Array<
      LessonBookmarkItem & {
        lessonTitle: string;
        sectionTitle: string | null;
      }
    >
  > {
    await this.ensureReady();
    const profileId = await this.getActiveProfileId();
    const bookmarks = await this.db.getAll<DemoBookmarkEntity>("bookmarks");
    const lessons = await this.db.getAll<DemoStoredLesson>("lessons");
    const lessonMap = new Map(lessons.map((l) => [l.id, l.title]));
    return bookmarks
      .filter((b) => b.profileId === profileId)
      .map((b) => ({
        id: b.id,
        profileId: b.profileId,
        userId: b.userId,
        lessonId: b.lessonId,
        knowledgeNodeId: b.knowledgeNodeId,
        sectionId: b.sectionId,
        label: b.label,
        lessonTitle:
          b.lessonTitle || (b.lessonId ? lessonMap.get(b.lessonId) : undefined) || "Bài học",
        sectionTitle: b.sectionTitle ?? null,
        createdAt: b.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getStudentLearningProfile(): Promise<StudentLearningProfile> {
    await this.ensureReady();
    const profile = await this.getActiveProfile();
    return {
      id: profile.id,
      user_id: profile.id,
      education_level: profile.educationLevel,
      current_grade: profile.grade,
      preferred_curriculum_id: null,
      selected_subjects: [profile.preferredSubject || "Vật lý"],
      learning_goals: "Củng cố kiến thức trọng tâm GDPT 2018 theo lộ trình cá nhân hóa.",
      created_at: profile.createdAt,
      updated_at: profile.createdAt,
    };
  }

  async saveStudentLearningProfile(input: {
    education_level: EducationLevel;
    current_grade: number;
    preferred_curriculum_id?: string | null;
    selected_subjects: string[];
    learning_goals: string;
  }): Promise<StudentLearningProfile> {
    await this.ensureReady();
    const profile = await this.getActiveProfile();
    const updated: DemoFamilySubProfile = {
      ...profile,
      educationLevel: input.education_level,
      grade: input.current_grade,
      preferredSubject: input.selected_subjects[0] || profile.preferredSubject || "Vật lý",
    };
    await this.db.put("profiles", updated);
    const now = new Date().toISOString();
    return {
      id: profile.id,
      user_id: profile.id,
      education_level: input.education_level,
      current_grade: input.current_grade,
      preferred_curriculum_id: input.preferred_curriculum_id ?? null,
      selected_subjects: input.selected_subjects,
      learning_goals: input.learning_goals,
      created_at: profile.createdAt,
      updated_at: now,
    };
  }

  async getDemoAdminStats() {
    await this.ensureReady();
    const [curricula, nodes, lessons, questions, attempts, sessions, userMutatedCount] =
      await Promise.all([
        this.db.getAll<DemoAdminCurriculumRecord>("curricula"),
        this.db.getAll<DemoAdminNodeRecord>("knowledgeNodes"),
        this.db.getAll<DemoStoredLesson>("lessons"),
        this.db.getAll<DemoQuestionItem>("questions"),
        this.db.getAll<DemoAssessmentAttempt>("assessmentAttempts"),
        this.db.getAll<DemoStudySessionRecord>("studySessions"),
        this.resetService.countUserMutatedRecords(),
      ]);

    return {
      curriculaCount: curricula.length,
      chaptersCount: nodes.filter((n) => n.node_type === "chapter").length,
      lessonsCount: lessons.length,
      questionsCount: questions.length,
      attemptsCount: attempts.length,
      studySessionsCount: sessions.length,
      userMutatedCount,
      storageEngine: this.db.isUsingIndexedDB()
        ? ("IndexedDB" as const)
        : ("Memory/LocalStorage" as const),
    };
  }
}

export const localDataProvider = new LocalDataProvider();
