import type { EducationLevel, KnowledgeNodeType, MasteryStatus } from "./diagnosis";

export type KnowledgeMapStatus =
  | "NOT_ASSESSED"
  | "INSUFFICIENT_DATA"
  | "NEEDS_REVIEW"
  | "DEVELOPING"
  | "PROFICIENT";

export type DailyGoalStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type LearningPathTaskType =
  | "LEARN"
  | "REVIEW"
  | "PRACTICE"
  | "ASSESS"
  | "PREREQUISITE";

export type LearningPathItemStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "SKIPPED";

export type AchievementCategory =
  | "streak"
  | "knowledge"
  | "milestone"
  | "subject";

export type StudySessionType =
  | "lesson"
  | "pomodoro"
  | "practice"
  | "review"
  | "assessment";

export interface DailyGoalItem {
  id: string;
  userId: string;
  goalDate: string;
  title: string;
  subject: string;
  curriculumId: string | null;
  knowledgeNodeId: string | null;
  knowledgeNodeTitle: string | null;
  targetMinutes: number;
  completedMinutes: number;
  targetExercises: number;
  completedExercises: number;
  status: DailyGoalStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyGoalsPayload {
  todayDate: string;
  goals: DailyGoalItem[];
  todayGoals: DailyGoalItem[];
  historyGoals: DailyGoalItem[];
  weeklyStats: {
    totalGoals: number;
    completedGoals: number;
    completionRatePercent: number | null;
    totalCompletedMinutes: number;
    totalCompletedExercises: number;
  };
}

export interface ContinueLearningItem {
  knowledgeNodeId: string;
  lessonId: string | null;
  curriculumId: string | null;
  code: string;
  title: string;
  chapterTitle?: string | null;
  nodeType: KnowledgeNodeType;
  subject: string;
  grade?: number | null;
  progressPercent: number;
  status: "not_started" | "in_progress" | "completed";
  totalStudyMinutes: number;
  lastSectionId?: string | null;
  lastStudiedAt: string;
}

export interface ActiveSubjectProgressItem {
  subject: string;
  curriculumId: string;
  curriculumTitle: string;
  grade: number;
  thumbnailUrl: string | null;
  totalLessons: number;
  completedLessonsCount: number;
  inProgressLessonsCount: number;
  progressPercent: number;
  nextLesson: {
    knowledgeNodeId: string;
    lessonId: string | null;
    title: string;
  } | null;
}

export interface WeaknessAlertItem {
  knowledgeNodeId: string;
  curriculumId: string | null;
  code: string;
  title: string;
  masteryScore: number;
  rawStatus: MasteryStatus;
  statusLabel: KnowledgeMapStatus;
  recommendation: string;
  lastAssessedAt: string | null;
}

export interface StudentDashboardOverviewPayload {
  profile: {
    id: string;
    fullName: string;
    avatarUrl: string;
    educationLevel: EducationLevel;
    grade: number | null;
    preferredCurriculumId: string | null;
    selectedSubjects: string[];
    learningGoals: string;
  };
  greeting: {
    timeOfDay: "morning" | "afternoon" | "evening";
    message: string;
    todayIsoDate: string;
    todayLabelVi: string;
  };
  activeCurriculum: {
    id: string;
    code: string;
    title: string;
    subject: string;
    grade: number;
    textbookSeries: string;
  } | null;
  overview: {
    totalStudyMinutes: number;
    totalStudyHours: number;
    completedSessionsCount: number;
    completedAssessmentsCount: number;
    studiedTopicsCount: number;
    assessedTopicsCount: number;
    overallProgressPercent: number | null;
  };
  todayGoalSummary: {
    totalCount: number;
    completedCount: number;
    totalTargetMinutes: number;
    completedMinutes: number;
  };
  continueLearning: ContinueLearningItem[];
  incompleteLessons: ContinueLearningItem[];
  activeSubjects: ActiveSubjectProgressItem[];
  todayTasks: DailyGoalItem[];
  weaknessAlerts: {
    hasAssessmentData: boolean;
    weakTopics: WeaknessAlertItem[];
    message: string;
  };
  recentActivity: StudentRecentActivityItem[];
}

export interface StudentRecentActivityItem {
  id: string;
  eventType:
    | "study_session_completed"
    | "lesson_completed"
    | "assessment_completed"
    | "practice_completed"
    | "goal_completed"
    | "path_item_completed";
  title: string;
  subject: string | null;
  durationMinutes: number;
  occurredAt: string;
}

export interface StudyTimeSeriesPoint {
  date: string;
  label: string;
  minutes: number;
  sessionsCount: number;
}

export interface StudyTimeSubjectBreakdown {
  subject: string;
  minutes: number;
  sessionsCount: number;
  sharePercent: number;
}

export interface StudyTimeAnalyticsPayload {
  hasData: boolean;
  totalMinutes: number;
  totalHours: number;
  validSessionsCount: number;
  averageSessionMinutes: number | null;
  dailySeries: StudyTimeSeriesPoint[];
  weeklySeries: Array<{
    weekStart: string;
    label: string;
    minutes: number;
    sessionsCount: number;
  }>;
  bySubject: StudyTimeSubjectBreakdown[];
  periodComparison: {
    current7dMinutes: number;
    previous7dMinutes: number;
    deltaMinutes: number;
    deltaPercent: number | null;
    hasComparisonData: boolean;
  };
}

export interface AssessmentHistoryAnalyticsItem {
  attemptId: string;
  assessmentId: string;
  title: string;
  assessmentType: string;
  subject: string;
  score: number | null;
  maxScore: number | null;
  scorePercent: number | null;
  durationSeconds: number | null;
  submittedAt: string;
}

export interface AssessmentAnalyticsPayload {
  hasData: boolean;
  completedCount: number;
  averageScorePercent: number | null;
  latestScorePercent: number | null;
  bestScorePercent: number | null;
  trendDirection: "improving" | "stable" | "declining" | "insufficient_data";
  trendDeltaPercent: number | null;
  history: AssessmentHistoryAnalyticsItem[];
  bySubject: Array<{
    subject: string;
    attemptsCount: number;
    averageScorePercent: number | null;
  }>;
  byTopic: Array<{
    knowledgeNodeId: string;
    code: string;
    title: string;
    masteryScore: number;
    status: KnowledgeMapStatus;
    attemptsCount: number;
    lastAssessedAt: string | null;
  }>;
}

export interface HeatmapDayCell {
  date: string;
  eventsCount: number;
  studyMinutes: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface ActivityAnalyticsPayload {
  hasData: boolean;
  completedSessionsCount: number;
  completedLessonsCount: number;
  completedAssessmentsCount: number;
  practiceQuestionsCount: number;
  practiceCorrectCount: number;
  weeklyAverageSessions: number | null;
  activeDaysCount: number;
  currentStreakDays: number;
  longestStreakDays: number;
  heatmap: HeatmapDayCell[];
}

export interface AnalyticsOverviewPayload {
  subjectFilter: string | null;
  studyTime: StudyTimeAnalyticsPayload;
  assessments: AssessmentAnalyticsPayload;
  activity: ActivityAnalyticsPayload;
}

export interface KnowledgeMapNodeItem {
  id: string;
  curriculumId: string;
  parentId: string | null;
  code: string;
  title: string;
  nodeType: KnowledgeNodeType;
  depth: number;
  sortOrder: number;
  description: string | null;
  learningObjectives: string[];
  prerequisiteIds: string[];
  masteryScore: number | null;
  confidence: number | null;
  attemptsCount: number;
  rawMasteryStatus: MasteryStatus;
  mapStatus: KnowledgeMapStatus;
  lessonStatus: "not_started" | "in_progress" | "completed";
  lessonProgressPercent: number;
  lastAssessedAt: string | null;
  children: KnowledgeMapNodeItem[];
}

export interface KnowledgeMapPayload {
  curriculum: {
    id: string;
    code: string;
    title: string;
    subject: string;
    grade: number;
    textbookSeries: string;
  } | null;
  availableCurricula: Array<{
    id: string;
    code: string;
    title: string;
    subject: string;
    grade: number;
    textbookSeries: string;
  }>;
  summary: {
    totalNodes: number;
    notAssessed: number;
    insufficientData: number;
    needsReview: number;
    developing: number;
    proficient: number;
    averageMasteryPercent: number | null;
  };
  tree: KnowledgeMapNodeItem[];
  flatNodes: KnowledgeMapNodeItem[];
}

export interface KnowledgeMapTopicDetailPayload {
  node: KnowledgeMapNodeItem;
  prerequisites: Array<{
    id: string;
    code: string;
    title: string;
    mapStatus: KnowledgeMapStatus;
    masteryScore: number | null;
  }>;
  dependents: Array<{
    id: string;
    code: string;
    title: string;
    mapStatus: KnowledgeMapStatus;
  }>;
  structuredObjectives: Array<{
    id: string;
    code: string;
    description: string;
    cognitiveLevel: string;
  }>;
  recommendation: string;
}

export interface LearningPathStepItem {
  id: string;
  pathId: string;
  curriculumId: string | null;
  knowledgeNodeId: string;
  nodeCode: string;
  nodeTitle: string;
  nodeType: KnowledgeNodeType;
  taskType: LearningPathTaskType;
  priorityOrder: number;
  reason: string;
  prerequisiteNodeIds: string[];
  prerequisiteNodes: Array<{
    id: string;
    code: string;
    title: string;
    mapStatus: KnowledgeMapStatus;
  }>;
  status: LearningPathItemStatus;
  aiExplanation: string | null;
  mapStatus: KnowledgeMapStatus;
  masteryScore: number | null;
  completedAt: string | null;
}

export interface LearningPathPayload {
  hasPath: boolean;
  path: {
    id: string;
    curriculumId: string | null;
    curriculumTitle: string | null;
    subject: string;
    grade: number;
    textbookSeries: string;
    generatedAt: string;
    totalSteps: number;
    completedSteps: number;
    progressPercent: number;
  } | null;
  items: LearningPathStepItem[];
  prerequisitesEnforced: boolean;
  generationMessage: string;
}

export interface AchievementProgressItem {
  id: string;
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  badgeIcon: string;
  conditionType: string;
  conditionThreshold: number;
  subject: string | null;
  currentValue: number;
  progressPercent: number;
  isUnlocked: boolean;
  unlockedAt: string | null;
}

export interface AchievementsPayload {
  totalCount: number;
  unlockedCount: number;
  items: AchievementProgressItem[];
  newlyUnlocked: Array<{
    code: string;
    title: string;
    unlockedAt: string;
  }>;
}
