import type {
  AssessmentType,
  CognitiveLevel,
  Curriculum,
  DiagnosisReport,
  EducationLevel,
  ErrorPatternDetail,
  KnowledgeMastery,
  KnowledgeNode,
  LearningResource,
  MasteryStatus,
} from "../types/diagnosis";
import type {
  LessonBookmarkItem,
  LessonNoteItem,
  LessonProgressRecord,
  LessonPublicationStatus,
  LessonSectionItem,
} from "../types/learning";
import type {
  AchievementProgressItem,
  DailyGoalItem,
  LearningPathPayload,
  StudySessionType,
} from "../types/student";

export type DemoRecordOrigin = "seed" | "user";

export type SubscriptionTierId = "FREE" | "PLUS" | "PRO" | "FAMILY";

export type SubscriptionFeatureKey =
  | "core_learning"
  | "basic_ai_tutor"
  | "unlimited_ai_tutor"
  | "document_summarizer"
  | "quiz_generator"
  | "advanced_analytics"
  | "adaptive_learning_path"
  | "family_profiles"
  | "parent_dashboard";

export interface DemoFamilySubProfile {
  id: string;
  fullName: string;
  grade: number;
  educationLevel: EducationLevel;
  preferredSubject: string;
  xp: number;
  level: number;
  currentStreak: number;
  petXp: number;
  petLevel: number;
  petName?: string;
  targetMinutesPerDay: number;
  origin: DemoRecordOrigin;
  createdAt: string;
}

export interface DemoDailyQuest {
  id: string;
  profileId: string;
  questDate: string;
  questKey: "complete_lesson" | "finish_pomodoro" | "take_quiz" | "add_note";
  title: string;
  description: string;
  targetCount: number;
  currentCount: number;
  xpReward: number;
  completed: boolean;
  claimed: boolean;
}

export interface DemoSubscriptionTransaction {
  id: string;
  tier: SubscriptionTierId;
  amountVnd: number;
  outcome: "payment_success" | "payment_cancelled";
  paymentMethodLabel: string;
  simulated: true;
  createdAt: string;
}

export interface DemoSubscriptionState {
  profileOwnerId: string;
  activeTier: SubscriptionTierId;
  activatedAt: string | null;
  billingCycleLabel: string;
  transactions: DemoSubscriptionTransaction[];
}

export interface DemoQuestionItem {
  id: string;
  curriculumId: string;
  knowledgeNodeId: string;
  subject: string;
  grade: number;
  questionType: "multiple_choice" | "true_false" | "short_answer";
  cognitiveLevel: CognitiveLevel;
  difficulty: number;
  prompt: string;
  options: Array<{ id: string; label: string; text: string }>;
  correctAnswer: string;
  acceptedAliases?: string[];
  explanation: string;
  hint?: string;
  errorTag: ErrorPatternDetail["category"];
  sourceAttribution: "GDPT 2018 · Tham khảo nội bộ";
  isPublished: boolean;
  origin: DemoRecordOrigin;
}

export interface DemoAssessmentDefinition {
  id: string;
  curriculumId: string;
  subject: string;
  grade: number;
  code: string;
  title: string;
  description: string;
  assessmentType: AssessmentType;
  timeLimitMinutes: number;
  questionIds: string[];
  isPublished: boolean;
  origin: DemoRecordOrigin;
}

export interface DemoAssessmentSubmissionItem {
  questionId: string;
  knowledgeNodeId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: string;
  errorTag: ErrorPatternDetail["category"];
}

export interface DemoAssessmentAttempt {
  id: string;
  profileId: string;
  assessmentId: string;
  curriculumId: string;
  subject: string;
  title: string;
  assessmentType: AssessmentType;
  score: number;
  maxScore: number;
  scorePercent: number;
  durationSeconds: number;
  answers: DemoAssessmentSubmissionItem[];
  report: DiagnosisReport;
  submittedAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoStudySessionRecord {
  id: string;
  profileId: string;
  curriculumId: string | null;
  knowledgeNodeId: string | null;
  subject: string;
  sessionType: StudySessionType;
  durationSeconds: number;
  notes: string;
  clientSessionKey: string;
  completedAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoTodoRecord {
  id: string;
  profileId: string;
  title: string;
  completed: boolean;
  priority: "low" | "medium" | "high";
  subject: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoNoteRecord {
  id: string;
  profileId: string;
  title: string;
  content: string;
  subject: string;
  lessonId: string | null;
  lessonTitle: string | null;
  tags: string[];
  updatedAt: string;
  createdAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoCalendarEventRecord {
  id: string;
  profileId: string;
  title: string;
  date: string;
  time: string;
  subject: string;
  eventType: "study" | "exam" | "deadline" | "review";
  completed: boolean;
  createdAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoStoredLesson {
  id: string;
  curriculumId: string;
  chapterNodeId: string;
  knowledgeNodeId: string;
  code: string;
  slug: string;
  title: string;
  summary: string;
  learningObjectives: string[];
  estimatedMinutes: number;
  difficultyLevel: number;
  status: LessonPublicationStatus;
  contentAttribution: "GDPT 2018 · Nội dung tham khảo biên soạn nội bộ";
  keyFormulas: Array<{
    code: string;
    name: string;
    formulaLatex: string | null;
    units: string | null;
    summary: string | null;
  }>;
  sections: LessonSectionItem[];
  updatedAt: string;
  origin: DemoRecordOrigin;
}

export type AiIntentType =
  | "explain_concept"
  | "solve_exercise"
  | "summarize"
  | "generate_quiz"
  | "diagnose_knowledge"
  | "recommend_learning"
  | "general_question";

export interface DemoAiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  intent?: AiIntentType;
  aiEngineMode?: "live_gemini" | "local_fallback";
  sourceAttribution?: string;
  evidenceStatus?: "supported" | "partially_supported" | "no_sources";
  citations?: Array<{
    chunkId: string;
    title: string;
    curriculumTitle: string;
    sourceReference: string | null;
    reason: string;
  }>;
  createdAt: string;
}

export interface DemoAiConversationRecord {
  id: string;
  profileId: string;
  title: string;
  subject: string;
  grade: number | null;
  mode: string;
  sourceMode: string;
  lessonId: string | null;
  topicTitle: string | null;
  messages: DemoAiChatMessage[];
  updatedAt: string;
  createdAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoSeedMeta {
  id: "meta";
  seedVersion: number;
  seededAt: string;
  activeProfileId: string;
  lastActiveCurriculumId: string;
}

export interface DemoMasteryRecord extends KnowledgeMastery {
  profileId: string;
  origin: DemoRecordOrigin;
}

export interface DemoLessonProgressEntity extends LessonProgressRecord {
  id: string;
  profileId: string;
  origin: DemoRecordOrigin;
}

export interface DemoDailyGoalEntity extends DailyGoalItem {
  profileId: string;
  origin: DemoRecordOrigin;
}

export interface DemoLessonNoteEntity extends LessonNoteItem {
  profileId: string;
  origin: DemoRecordOrigin;
}

export interface DemoBookmarkEntity extends LessonBookmarkItem {
  profileId: string;
  lessonTitle?: string;
  sectionTitle?: string | null;
  origin: DemoRecordOrigin;
}

export interface DemoLearningPathEntity {
  id: string;
  profileId: string;
  curriculumId: string;
  payload: LearningPathPayload;
  updatedAt: string;
  origin: DemoRecordOrigin;
}

export interface DemoAchievementStateEntity extends AchievementProgressItem {
  profileId: string;
  origin: DemoRecordOrigin;
}

export interface DemoAdminCurriculumRecord extends Curriculum {
  origin: DemoRecordOrigin;
}

export interface DemoAdminNodeRecord extends KnowledgeNode {
  origin: DemoRecordOrigin;
}

export interface DemoAdminResourceRecord extends LearningResource {
  origin: DemoRecordOrigin;
}

export type DemoStoreName =
  | "meta"
  | "profiles"
  | "subscription"
  | "curricula"
  | "knowledgeNodes"
  | "lessons"
  | "questions"
  | "assessments"
  | "assessmentAttempts"
  | "mastery"
  | "lessonProgress"
  | "lessonNotes"
  | "bookmarks"
  | "studySessions"
  | "dailyGoals"
  | "dailyQuests"
  | "todos"
  | "notes"
  | "calendarEvents"
  | "learningPaths"
  | "achievements"
  | "aiConversations"
  | "resources";

export type { MasteryStatus };
