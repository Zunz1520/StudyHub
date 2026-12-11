import type {
  AssessmentAttempt,
  AvailableAssessmentSummary,
  Curriculum,
  DiagnosisDashboardSummaryPayload,
  DiagnosisReport,
  KnowledgeNode,
  KnowledgeNodeDetailPayload,
  KnowledgeNodeTreeItem,
  LearningResource,
} from "../types/diagnosis";
import type {
  ChapterLessonListItem,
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

export interface StudyHubDataProvider {
  readonly mode: "demo" | "supabase";

  // Learning Hub
  getLearningSubjects(): Promise<LearningSubjectsPayload>;
  getSubjectChapters(
    subjectOrCurriculumId: string,
    params?: { grade?: number; chapterId?: string; search?: string }
  ): Promise<SubjectChaptersPayload>;
  getLessonDetail(lessonOrNodeId: string): Promise<LessonDetailPayload>;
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
  }>;

  // Lesson Notes & Bookmarks
  listLessonNotes(
    lessonOrNodeId: string,
    params?: { search?: string; scope?: "all" | "lesson" | "chapter" | "subject" }
  ): Promise<LessonNoteItem[]>;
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
  ): Promise<LessonNoteItem>;
  deleteLessonNote(noteId: string): Promise<void>;
  createBookmark(
    lessonOrNodeId: string,
    payload: { sectionId?: string | null; label?: string | null }
  ): Promise<LessonBookmarkItem>;
  deleteBookmark(bookmarkId: string): Promise<void>;

  // Student Dashboard, Analytics, Map, Path, Goals, Achievements
  getStudentDashboardOverview(params?: {
    subject?: string;
    curriculumId?: string;
  }): Promise<StudentDashboardOverviewPayload>;
  getAnalyticsOverview(params?: {
    range?: "7d" | "30d" | "90d";
    subject?: string;
  }): Promise<AnalyticsOverviewPayload>;
  completeStudySession(payload: {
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
    newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
  }>;
  getKnowledgeMap(params?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<KnowledgeMapPayload>;
  getKnowledgeMapTopicDetail(topicId: string): Promise<KnowledgeMapTopicDetailPayload>;
  getLearningPath(curriculumId?: string): Promise<LearningPathPayload>;
  generateLearningPath(payload?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<LearningPathPayload>;
  updateLearningPathItemStatus(
    itemId: string,
    status: LearningPathItemStatus
  ): Promise<LearningPathStepItem>;
  listDailyGoals(): Promise<DailyGoalsPayload>;
  createDailyGoal(payload: {
    goalDate?: string;
    title: string;
    subject: string;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    targetMinutes: number;
    targetExercises?: number;
  }): Promise<DailyGoalItem>;
  updateDailyGoal(
    goalId: string,
    payload: { status?: DailyGoalStatus; completedMinutes?: number }
  ): Promise<DailyGoalItem>;
  deleteDailyGoal(goalId: string): Promise<void>;
  listAchievements(): Promise<AchievementsPayload>;

  // Diagnosis & Quiz Taking
  listCurricula(): Promise<Curriculum[]>;
  getKnowledgeNodes(curriculumId: string): Promise<{
    curriculum: Curriculum;
    nodes: KnowledgeNode[];
    tree: KnowledgeNodeTreeItem[];
  }>;
  getKnowledgeNodeDetail(nodeId: string): Promise<KnowledgeNodeDetailPayload>;
  getDiagnosisDashboard(curriculumId?: string): Promise<DiagnosisDashboardSummaryPayload>;
  getAssessmentForTaking(assessmentId: string): Promise<{
    assessment: DemoAssessmentDefinition;
    questions: DemoQuestionItem[];
  }>;
  submitAssessmentAttempt(payload: {
    assessmentId: string;
    answers: Array<{ questionId: string; userAnswer: string }>;
    durationSeconds: number;
  }): Promise<DemoAssessmentAttempt>;
  getDiagnosisAttemptHistory(curriculumId?: string): Promise<DemoAssessmentAttempt[]>;
  getLatestDiagnosisReport(curriculumId?: string): Promise<DiagnosisReport | null>;

  // Daily Quests, Todo, Notes, Calendar, AI History
  listDailyQuests(): Promise<DemoDailyQuest[]>;
  claimDailyQuest(questId: string): Promise<{ quest: DemoDailyQuest; xpAwarded: number }>;
  listTodos(): Promise<DemoTodoRecord[]>;
  upsertTodo(todo: Partial<DemoTodoRecord> & { title: string }): Promise<DemoTodoRecord>;
  deleteTodo(id: string): Promise<void>;
  listStandaloneNotes(): Promise<DemoNoteRecord[]>;
  upsertStandaloneNote(
    note: Partial<DemoNoteRecord> & { title: string; content: string }
  ): Promise<DemoNoteRecord>;
  deleteStandaloneNote(id: string): Promise<void>;
  listCalendarEvents(): Promise<DemoCalendarEventRecord[]>;
  upsertCalendarEvent(
    ev: Partial<DemoCalendarEventRecord> & { title: string; date: string; time: string }
  ): Promise<DemoCalendarEventRecord>;
  deleteCalendarEvent(id: string): Promise<void>;

  // AI Conversations (Demo local persistence)
  listAiConversations(subject?: string): Promise<DemoAiConversationRecord[]>;
  saveAiConversation(conv: DemoAiConversationRecord): Promise<DemoAiConversationRecord>;
  deleteAiConversation(id: string): Promise<void>;

  // Subscriptions & Family
  getSubscriptionState(): Promise<DemoSubscriptionState>;
  simulateSubscriptionCheckout(payload: {
    targetTier: SubscriptionTierId;
    outcome: "payment_success" | "payment_cancelled";
    paymentMethodLabel?: string;
  }): Promise<{ state: DemoSubscriptionState; activated: boolean }>;
  listFamilyProfiles(): Promise<DemoFamilySubProfile[]>;
  getActiveProfile(): Promise<DemoFamilySubProfile>;
  switchActiveProfile(profileId: string): Promise<DemoFamilySubProfile>;
  addFamilyProfile(input: {
    fullName: string;
    grade: number;
    preferredSubject: string;
  }): Promise<DemoFamilySubProfile>;
  getFamilyParentReport(): ReturnType<
    import("./DemoSubscriptionService").DemoSubscriptionService["getFamilyParentReport"]
  >;

  // Demo Admin Content Management & Resources
  listResources(): Promise<LearningResource[]>;
  listAllDemoLessons(): Promise<DemoStoredLesson[]>;
  upsertDemoLesson(lesson: DemoStoredLesson): Promise<DemoStoredLesson>;
  listAllDemoQuestions(): Promise<DemoQuestionItem[]>;
  upsertDemoQuestion(question: DemoQuestionItem): Promise<DemoQuestionItem>;
  deleteDemoQuestion(id: string): Promise<void>;
  getDemoAdminStats(): Promise<{
    curriculaCount: number;
    chaptersCount: number;
    lessonsCount: number;
    questionsCount: number;
    attemptsCount: number;
    studySessionsCount: number;
    userMutatedCount: number;
    storageEngine: "IndexedDB" | "Memory/LocalStorage";
  }>;
}

export type { AssessmentAttempt, AvailableAssessmentSummary, ChapterLessonListItem };
