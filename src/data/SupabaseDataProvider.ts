import { apiFetch } from "../lib/apiClient";
import { learningApi } from "../lib/learningApi";
import { studentApi } from "../lib/studentApi";
import type {
  Curriculum,
  DiagnosisDashboardSummaryPayload,
  DiagnosisReport,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeTreeItem,
  LearningResource,
} from "../types/diagnosis";
import type {
  LearningSubjectsPayload,
  LessonBookmarkItem,
  LessonDetailPayload,
  LessonNoteItem,
  LessonProgressRecord,
  SubjectChaptersPayload,
} from "../types/learning";
import type {
  AchievementsPayload,
  AnalyticsOverviewPayload,
  DailyGoalItem,
  DailyGoalsPayload,
  DailyGoalStatus,
  KnowledgeMapPayload,
  KnowledgeMapTopicDetailPayload,
  LearningPathItemStatus,
  LearningPathPayload,
  LearningPathStepItem,
  StudentDashboardOverviewPayload,
  StudySessionType,
} from "../types/student";
import type { StudyHubDataProvider } from "./DataProvider";
import type {
  DemoAiConversationRecord,
  DemoAssessmentAttempt,
  DemoAssessmentDefinition,
  DemoCalendarEventRecord,
  DemoDailyQuest,
  DemoFamilySubProfile,
  DemoNoteRecord,
  DemoQuestionItem,
  DemoStoredLesson,
  DemoSubscriptionState,
  DemoTodoRecord,
  SubscriptionTierId,
} from "./demoTypes";

/**
 * SupabaseDataProvider delegates to verified backend REST routes when authenticated via Supabase Auth.
 */
export class SupabaseDataProvider implements StudyHubDataProvider {
  readonly mode = "supabase" as const;

  getLearningSubjects(): Promise<LearningSubjectsPayload> {
    return learningApi.getSubjects();
  }

  getSubjectChapters(
    subjectOrCurriculumId: string,
    params?: { grade?: number; chapterId?: string; search?: string }
  ): Promise<SubjectChaptersPayload> {
    return learningApi.getSubjectChapters(subjectOrCurriculumId, params);
  }

  getLessonDetail(lessonOrNodeId: string): Promise<LessonDetailPayload> {
    return learningApi.getLessonDetail(lessonOrNodeId);
  }

  updateLessonProgress(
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
    newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
  }> {
    return learningApi.updateLessonProgress(lessonOrNodeId, payload);
  }

  listLessonNotes(
    lessonOrNodeId: string,
    params?: { search?: string; scope?: "all" | "lesson" | "chapter" | "subject" }
  ): Promise<LessonNoteItem[]> {
    return learningApi.listLessonNotes(lessonOrNodeId, params);
  }

  createLessonNote(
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
    return learningApi.createLessonNote(lessonOrNodeId, payload);
  }

  async deleteLessonNote(noteId: string): Promise<void> {
    await learningApi.deleteLessonNote(noteId);
  }

  createBookmark(
    lessonOrNodeId: string,
    payload: { sectionId?: string | null; label?: string | null }
  ): Promise<LessonBookmarkItem> {
    return learningApi.createBookmark(lessonOrNodeId, payload);
  }

  async deleteBookmark(bookmarkId: string): Promise<void> {
    await learningApi.deleteBookmark(bookmarkId);
  }

  getStudentDashboardOverview(params?: {
    subject?: string;
    curriculumId?: string;
  }): Promise<StudentDashboardOverviewPayload> {
    return studentApi.getDashboardOverview(params);
  }

  getAnalyticsOverview(params?: {
    range?: "7d" | "30d" | "90d";
    subject?: string;
  }): Promise<AnalyticsOverviewPayload> {
    return studentApi.getAnalyticsOverview(params);
  }

  completeStudySession(payload: {
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    durationSeconds: number;
    notes?: string;
    clientSessionKey?: string | null;
  }) {
    return studentApi.completeStudySession(payload);
  }

  getKnowledgeMap(params?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<KnowledgeMapPayload> {
    return studentApi.getKnowledgeMap(params);
  }

  getKnowledgeMapTopicDetail(topicId: string): Promise<KnowledgeMapTopicDetailPayload> {
    return studentApi.getKnowledgeMapTopicDetail(topicId);
  }

  getLearningPath(curriculumId?: string): Promise<LearningPathPayload> {
    return studentApi.getLearningPath(curriculumId);
  }

  generateLearningPath(payload?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<LearningPathPayload> {
    return studentApi.generateLearningPath(payload);
  }

  updateLearningPathItemStatus(
    itemId: string,
    status: LearningPathItemStatus
  ): Promise<LearningPathStepItem> {
    return studentApi.updateLearningPathItemStatus(itemId, status);
  }

  listDailyGoals(): Promise<DailyGoalsPayload> {
    return studentApi.listDailyGoals();
  }

  createDailyGoal(payload: {
    goalDate?: string;
    title: string;
    subject: string;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    targetMinutes: number;
    targetExercises?: number;
  }): Promise<DailyGoalItem> {
    return studentApi.createDailyGoal(payload);
  }

  updateDailyGoal(
    goalId: string,
    payload: { status?: DailyGoalStatus; completedMinutes?: number }
  ): Promise<DailyGoalItem> {
    return studentApi.updateDailyGoal(goalId, payload);
  }

  async deleteDailyGoal(goalId: string): Promise<void> {
    await studentApi.deleteDailyGoal(goalId);
  }

  listAchievements(): Promise<AchievementsPayload> {
    return studentApi.listAchievements();
  }

  async listCurricula(): Promise<Curriculum[]> {
    const res = await apiFetch<{ curricula: Curriculum[] }>("/api/diagnosis/curricula", {
      requireAuth: true,
    });
    return res.curricula ?? [];
  }

  getKnowledgeNodes(curriculumId: string): Promise<{
    curriculum: Curriculum;
    nodes: KnowledgeNode[];
    tree: KnowledgeNodeTreeItem[];
  }> {
    return apiFetch(
      `/api/diagnosis/knowledge-nodes?curriculum_id=${encodeURIComponent(curriculumId)}`,
      { requireAuth: true }
    );
  }

  getKnowledgeNodeDetail(nodeId: string): Promise<KnowledgeNodeDetailPayload> {
    return apiFetch(`/api/diagnosis/knowledge-nodes/${encodeURIComponent(nodeId)}`, {
      requireAuth: true,
    });
  }

  getDiagnosisDashboard(curriculumId?: string): Promise<DiagnosisDashboardSummaryPayload> {
    const qs = curriculumId ? `?curriculum_id=${encodeURIComponent(curriculumId)}` : "";
    return apiFetch(`/api/diagnosis/dashboard${qs}`, { requireAuth: true });
  }

  async getAssessmentForTaking(): Promise<{
    assessment: DemoAssessmentDefinition;
    questions: DemoQuestionItem[];
  }> {
    throw new Error("Sử dụng trình làm bài trực tuyến trên Supabase backend.");
  }

  async submitAssessmentAttempt(): Promise<DemoAssessmentAttempt> {
    throw new Error("Sử dụng trình nộp bài Supabase backend.");
  }

  async getDiagnosisAttemptHistory(): Promise<DemoAssessmentAttempt[]> {
    return [];
  }

  async getLatestDiagnosisReport(): Promise<DiagnosisReport | null> {
    return null;
  }

  async listDailyQuests(): Promise<DemoDailyQuest[]> {
    return [];
  }

  async claimDailyQuest(): Promise<{ quest: DemoDailyQuest; xpAwarded: number }> {
    throw new Error("Daily Quests hiện hoạt động trong Demo Mode.");
  }

  async listTodos(): Promise<DemoTodoRecord[]> {
    return [];
  }

  async upsertTodo(): Promise<DemoTodoRecord> {
    throw new Error("Sử dụng Todo Service.");
  }

  async deleteTodo(): Promise<void> {}

  async listStandaloneNotes(): Promise<DemoNoteRecord[]> {
    return [];
  }

  async upsertStandaloneNote(): Promise<DemoNoteRecord> {
    throw new Error("Sử dụng Notes Service.");
  }

  async deleteStandaloneNote(): Promise<void> {}

  async listCalendarEvents(): Promise<DemoCalendarEventRecord[]> {
    return [];
  }

  async upsertCalendarEvent(): Promise<DemoCalendarEventRecord> {
    throw new Error("Sử dụng Calendar Service.");
  }

  async deleteCalendarEvent(): Promise<void> {}

  async listAiConversations(): Promise<DemoAiConversationRecord[]> {
    return [];
  }

  async saveAiConversation(
    conv: DemoAiConversationRecord
  ): Promise<DemoAiConversationRecord> {
    return conv;
  }

  async deleteAiConversation(): Promise<void> {}

  async getSubscriptionState(): Promise<DemoSubscriptionState> {
    return {
      profileOwnerId: "supabase",
      activeTier: "FREE",
      activatedAt: null,
      billingCycleLabel: "Miễn phí",
      transactions: [],
    };
  }

  async simulateSubscriptionCheckout(payload: {
    targetTier: SubscriptionTierId;
    outcome: "payment_success" | "payment_cancelled";
  }): Promise<{ state: DemoSubscriptionState; activated: boolean }> {
    return {
      state: {
        profileOwnerId: "supabase",
        activeTier: payload.targetTier,
        activatedAt: null,
        billingCycleLabel: "Mô phỏng",
        transactions: [],
      },
      activated: false,
    };
  }

  async listFamilyProfiles(): Promise<DemoFamilySubProfile[]> {
    return [];
  }

  async getActiveProfile(): Promise<DemoFamilySubProfile> {
    throw new Error("Sử dụng Supabase Profile.");
  }

  async switchActiveProfile(): Promise<DemoFamilySubProfile> {
    throw new Error("Chỉ khả dụng trong Demo Mode.");
  }

  async addFamilyProfile(): Promise<DemoFamilySubProfile> {
    throw new Error("Chỉ khả dụng trong Demo Mode.");
  }

  async getFamilyParentReport() {
    return {
      totalProfiles: 0,
      totalStudyMinutes: 0,
      averageMasteryPercent: null,
      members: [],
    };
  }

  async listResources(): Promise<LearningResource[]> {
    const res = await apiFetch<{ resources: LearningResource[] }>(
      "/api/learning-resources",
      { requireAuth: true }
    );
    return res.resources ?? [];
  }

  async listAllDemoLessons(): Promise<DemoStoredLesson[]> {
    return [];
  }

  async upsertDemoLesson(lesson: DemoStoredLesson): Promise<DemoStoredLesson> {
    return lesson;
  }

  async listAllDemoQuestions(): Promise<DemoQuestionItem[]> {
    return [];
  }

  async upsertDemoQuestion(question: DemoQuestionItem): Promise<DemoQuestionItem> {
    return question;
  }

  async deleteDemoQuestion(): Promise<void> {}

  async getDemoAdminStats() {
    return {
      curriculaCount: 0,
      chaptersCount: 0,
      lessonsCount: 0,
      questionsCount: 0,
      attemptsCount: 0,
      studySessionsCount: 0,
      userMutatedCount: 0,
      storageEngine: "Memory/LocalStorage" as const,
    };
  }
}

export const supabaseDataProvider = new SupabaseDataProvider();
