export type LessonSectionType =
  | "TEXT"
  | "HEADING"
  | "FORMULA"
  | "IMAGE"
  | "VIDEO"
  | "EXAMPLE"
  | "TABLE"
  | "CALLOUT"
  | "QUESTION"
  | "INTERACTIVE"
  | "SUMMARY";

export interface HeadingSectionContent {
  level?: 1 | 2 | 3 | 4;
  text: string;
  subtitle?: string;
}

export interface TableSectionContent {
  title?: string;
  headers: string[];
  rows: string[][];
  caption?: string;
}

export interface QuestionSectionContent {
  questionType: "single_choice" | "multiple_choice" | "true_false" | "short_answer";
  prompt: string;
  options?: Array<{ id: string; label: string; text: string }>;
  correctAnswer: string;
  explanation: string;
  hint?: string;
}

export type LessonPublicationStatus =
  | "draft"
  | "in_review"
  | "approved"
  | "published"
  | "archived";

export type LessonProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export type LessonAiLearningMode =
  | "explain"
  | "hint"
  | "socratic"
  | "example"
  | "practice";

export interface FormulaVariableItem {
  symbol: string;
  name: string;
  unit: string;
  description?: string;
}

export interface TextSectionContent {
  heading?: string;
  paragraphs: string[];
  bullets?: string[];
  note?: string;
}

export interface FormulaSectionContent {
  title?: string;
  latex: string;
  description?: string;
  variables: FormulaVariableItem[];
  siUnit?: string;
  usageExample?: {
    problem: string;
    solutionSteps: string[];
    result: string;
  };
}

export interface ImageSectionContent {
  url: string;
  alt: string;
  caption?: string;
  aspectRatio?: "16:9" | "4:3" | "1:1";
}

export interface VideoSectionContent {
  url: string;
  title: string;
  provider?: "youtube" | "vimeo" | "mp4";
  durationLabel?: string;
  caption?: string;
}

export interface ExampleStepItem {
  stepNumber: number;
  title: string;
  expression?: string;
  explanation: string;
  why?: string;
}

export interface ExampleSectionContent {
  problemTitle?: string;
  problemStatement: string;
  givenData?: string[];
  steps: ExampleStepItem[];
  finalAnswer: string;
  commonMistake?: string;
}

export interface CalloutSectionContent {
  variant: "remember" | "note" | "warning" | "key_point";
  title: string;
  body: string;
  bullets?: string[];
}

export interface ConceptCardItem {
  id: string;
  term: string;
  definition: string;
  example: string;
  takeaway: string;
}

export interface QuickCheckQuestionItem {
  id: string;
  questionType: "multiple_choice" | "true_false" | "short_answer";
  prompt: string;
  options?: Array<{ id: string; label: string; text: string }>;
  correctAnswer: string;
  explanation: string;
}

export interface DiagramHotspotItem {
  id: string;
  label: string;
  xPercent: number;
  yPercent: number;
  description: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
}

export type InteractiveWidgetType =
  | "formula_explorer"
  | "concept_cards"
  | "step_example"
  | "quick_check"
  | "interactive_diagram"
  | "flashcards";

export interface InteractiveSectionContent {
  widgetType: InteractiveWidgetType;
  instructions?: string;
  formulaExplorer?: FormulaSectionContent;
  conceptCards?: ConceptCardItem[];
  stepExample?: ExampleSectionContent;
  quickCheck?: QuickCheckQuestionItem[];
  diagram?: {
    title: string;
    imageUrl?: string;
    caption?: string;
    hotspots: DiagramHotspotItem[];
  };
  flashcards?: FlashcardItem[];
}

export interface SummarySectionContent {
  heading?: string;
  keyTakeaways: string[];
  keyConcepts?: string[];
  importantFormulas?: Array<{ label: string; latex: string }>;
  nextFocus?: string;
}

export type StructuredSectionContent =
  | TextSectionContent
  | HeadingSectionContent
  | FormulaSectionContent
  | ImageSectionContent
  | VideoSectionContent
  | ExampleSectionContent
  | TableSectionContent
  | CalloutSectionContent
  | QuestionSectionContent
  | InteractiveSectionContent
  | SummarySectionContent;

export interface LessonSectionItem {
  id: string;
  lessonId: string;
  sectionKey: string;
  title: string;
  sectionType: LessonSectionType;
  sortOrder: number;
  contentJson: Record<string, unknown>;
  metadata: Record<string, unknown>;
  isPublished: boolean;
  status: "draft" | "published" | "archived";
  estimatedSeconds: number;
  isViewed?: boolean;
  viewedAt?: string | null;
}

export interface LearningCurriculumSummary {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  educationLevel: "middle_school" | "high_school";
  grade: number;
  subject: string;
  textbookSeries: string;
  chapterCount: number;
  lessonCount: number;
  publishedLessonsCount?: number;
  completedLessonsCount: number;
  progressPercent: number;
}

export interface SubjectNavigationGroup {
  subject: string;
  description: string;
  thumbnailUrl: string | null;
  totalChapters: number;
  totalLessons: number;
  publishedLessonsCount: number;
  completedLessonsCount: number;
  progressPercent: number;
  grades: Array<{
    grade: number;
    curricula: LearningCurriculumSummary[];
  }>;
}

export interface LearningSubjectsPayload {
  subjects: SubjectNavigationGroup[];
  curricula: LearningCurriculumSummary[];
  resumeLesson: {
    knowledgeNodeId: string;
    lessonId: string | null;
    curriculumId: string | null;
    title: string;
    subject: string;
    grade: number | null;
    progressPercent: number;
    lastStudiedAt: string;
    lastSectionId: string | null;
  } | null;
}

export interface ChapterLessonListItem {
  knowledgeNodeId: string;
  lessonId: string | null;
  chapterNodeId: string | null;
  code: string;
  title: string;
  summary: string | null;
  sortOrder: number;
  difficultyLevel: number;
  estimatedMinutes: number;
  hasPublishedContent: boolean;
  publicationStatus: LessonPublicationStatus | "unauthored";
  progressStatus: LessonProgressStatus;
  progressPercent: number;
  totalStudyMinutes: number;
  lastStudiedAt: string | null;
}

export interface ChapterExplorerItem {
  id: string;
  curriculumId: string;
  code: string;
  title: string;
  summary: string | null;
  sortOrder: number;
  lessonsCount: number;
  completedLessonsCount: number;
  publishedLessonsCount: number;
  progressPercent: number;
  lessons: ChapterLessonListItem[];
}

export interface SubjectChaptersPayload {
  curriculum: LearningCurriculumSummary;
  chapters: ChapterExplorerItem[];
}

export interface LessonProgressRecord {
  knowledgeNodeId: string;
  lessonId: string | null;
  curriculumId: string | null;
  status: LessonProgressStatus;
  progressPercent: number;
  totalStudySeconds: number;
  totalStudyMinutes: number;
  revisitCount: number;
  lastSectionId: string | null;
  lastOpenedAt: string | null;
  lastStudiedAt: string | null;
  completedAt: string | null;
  viewedSectionIds: string[];
}

export type LessonNoteScope = "lesson" | "chapter" | "subject";

export interface LessonNoteItem {
  id: string;
  userId: string;
  curriculumId?: string | null;
  chapterNodeId?: string | null;
  lessonId: string | null;
  knowledgeNodeId: string | null;
  sectionId: string | null;
  noteScope: LessonNoteScope;
  scopeLabel?: string | null;
  title: string | null;
  content: string;
  tags: string[];
  isImportant: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LessonBookmarkItem {
  id: string;
  userId: string;
  lessonId: string | null;
  knowledgeNodeId: string;
  sectionId: string | null;
  label: string | null;
  createdAt: string;
}

export interface LessonDetailPayload {
  curriculum: {
    id: string;
    code: string;
    title: string;
    subject: string;
    grade: number;
    textbookSeries: string;
  };
  chapter: {
    id: string;
    code: string;
    title: string;
  } | null;
  knowledgeNode: {
    id: string;
    code: string;
    title: string;
    summary: string | null;
    difficultyLevel: number;
    learningObjectives: string[];
  };
  lesson: {
    id: string;
    slug: string;
    title: string;
    summary: string | null;
    learningObjectives: string[];
    estimatedMinutes: number;
    difficultyLevel: number;
    status: LessonPublicationStatus;
    publishedVersion: number | null;
    publishedAt: string | null;
  } | null;
  hasPublishedContent: boolean;
  sections: LessonSectionItem[];
  prerequisites: Array<{
    id: string;
    code: string;
    title: string;
    dependencyType: string;
  }>;
  keyFormulas: Array<{
    code: string;
    name: string;
    formulaLatex: string | null;
    units: string | null;
    summary: string | null;
  }>;
  progress: LessonProgressRecord;
  bookmarks: LessonBookmarkItem[];
  curriculumOutline: Array<{
    id: string;
    code: string;
    title: string;
    sortOrder: number;
    lessons: Array<{
      knowledgeNodeId: string;
      lessonId: string | null;
      code: string;
      title: string;
      sortOrder: number;
      hasPublishedContent: boolean;
      progressStatus: LessonProgressStatus;
      progressPercent: number;
    }>;
  }>;
  navigation: {
    previousLesson: { knowledgeNodeId: string; lessonId: string | null; title: string } | null;
    nextLesson: { knowledgeNodeId: string; lessonId: string | null; title: string } | null;
  };
}

export interface LessonAiContextPayload {
  subjectId: string;
  grade: number;
  curriculumId: string;
  chapterId: string | null;
  lessonId: string;
  currentSectionId: string | null;
  currentTopicId: string | null;
  learningMode: LessonAiLearningMode;
}

export interface AdminLessonSummary {
  id: string;
  curriculumId: string;
  curriculumTitle: string;
  subject: string;
  grade: number;
  chapterNodeId: string | null;
  chapterTitle: string | null;
  knowledgeNodeId: string;
  knowledgeNodeCode: string;
  knowledgeNodeTitle: string;
  slug: string;
  title: string;
  summary: string | null;
  estimatedMinutes: number;
  difficultyLevel: number;
  status: LessonPublicationStatus;
  currentVersion: number;
  publishedVersion: number | null;
  publishedAt: string | null;
  sectionsCount: number;
  updatedAt: string;
}
