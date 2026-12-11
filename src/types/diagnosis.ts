export type EducationLevel = "middle_school" | "high_school";

export type UserRole =
  | "student"
  | "teacher"
  | "content_reviewer"
  | "reviewer"
  | "content_manager"
  | "admin"
  | "super_admin";

export type KnowledgeNodeType =
  | "domain"
  | "chapter"
  | "lesson"
  | "topic"
  | "concept"
  | "learning_outcome"
  | "skill";

export type VerificationStatus =
  | "verified"
  | "needs_review"
  | "draft"
  | "needs_manual_verification";

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "numeric"
  | "true_false"
  | "short_answer";

export type CognitiveLevel =
  | "recognition"
  | "comprehension"
  | "application"
  | "high_application";

export type ReviewStatus = "draft" | "in_review" | "approved" | "rejected";

export type AssessmentType = "diagnostic" | "topic_check" | "remedial";

export type AssessmentAttemptStatus =
  | "in_progress"
  | "submitted"
  | "graded"
  | "abandoned";

export type MasteryStatus =
  | "not_assessed"
  | "insufficient_evidence"
  | "needs_review"
  | "developing"
  | "mastered";

export type ConfidenceLevel = "low" | "medium" | "high";

export type ConceptCategory =
  | "physical_quantity"
  | "definition"
  | "law_principle"
  | "mathematical_relationship"
  | "phenomenon"
  | "experimental_method";

export type SkillCategory =
  | "formula_application"
  | "unit_conversion"
  | "graph_interpretation"
  | "experimental_reasoning"
  | "problem_solving"
  | "conceptual_analysis";

export interface StudentLearningProfile {
  id: string;
  user_id: string;
  education_level: EducationLevel;
  current_grade: number;
  preferred_curriculum_id: string | null;
  selected_subjects: string[];
  learning_goals: string;
  created_at: string;
  updated_at: string;
}

export interface StudentLearningProfileInput {
  education_level: EducationLevel;
  current_grade: number;
  preferred_curriculum_id: string | null;
  selected_subjects: string[];
  learning_goals: string;
}

export interface StudentLearningProfilePayload {
  profile: StudentLearningProfile | null;
}

export interface Curriculum {
  id: string;
  code: string;
  title: string;
  education_level: EducationLevel;
  grade: number;
  subject: string;
  curriculum_framework: string;
  textbook_series: string;
  academic_year: string | null;
  description: string | null;
  version?: number;
  verification_status?: VerificationStatus;
  source_reference?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CurriculumSource {
  id: string;
  curriculum_id: string;
  title: string;
  source_type: "official_curriculum" | "textbook" | "teacher_guide" | "reference_doc";
  publisher: string | null;
  publication_year: number | null;
  isbn_or_code: string | null;
  url: string | null;
  notes: string | null;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

export interface StructuredLearningObjective {
  id: string;
  curriculum_id?: string;
  knowledge_node_id?: string;
  code?: string;
  description: string;
  action_verb: string;
  cognitive_level: CognitiveLevel;
  assessment_criteria: string[];
  sort_order?: number;
  verification_status?: VerificationStatus;
  source_reference?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface KnowledgeConceptSummary {
  id?: string;
  code: string;
  name: string;
  category: ConceptCategory;
  summary?: string | null;
  formula_latex?: string | null;
  units?: string | null;
}

export interface KnowledgeSkillSummary {
  id?: string;
  code: string;
  name: string;
  category: SkillCategory;
  description?: string | null;
  assessment_criteria?: string[];
}

export interface KnowledgeNode {
  id: string;
  curriculum_id: string;
  parent_id: string | null;
  code: string;
  name?: string | null;
  title: string;
  slug?: string | null;
  node_type: KnowledgeNodeType;
  depth: number;
  sort_order: number;
  summary: string | null;
  description?: string | null;
  learning_objectives: string[];
  key_concepts?: KnowledgeConceptSummary[];
  required_skills?: KnowledgeSkillSummary[];
  difficulty_level?: number;
  cognitive_levels?: CognitiveLevel[];
  prerequisite_node_ids: string[];
  verification_status?: VerificationStatus;
  source_reference?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeNodeTreeItem extends KnowledgeNode {
  children: KnowledgeNodeTreeItem[];
}

export interface KnowledgePrerequisiteLink {
  id: string;
  curriculum_id: string;
  knowledge_node_id: string;
  prerequisite_node_id: string;
  dependency_type: "required" | "recommended";
  rationale: string | null;
  node?: {
    id: string;
    code: string;
    title: string;
    node_type: KnowledgeNodeType;
  };
}

export interface KnowledgeNodeDetailPayload {
  node: KnowledgeNode;
  curriculum: Curriculum;
  parent: { id: string; code: string; title: string; node_type: KnowledgeNodeType } | null;
  children: Array<{ id: string; code: string; title: string; node_type: KnowledgeNodeType }>;
  structured_objectives: StructuredLearningObjective[];
  concepts: KnowledgeConceptSummary[];
  skills: KnowledgeSkillSummary[];
  prerequisites: KnowledgePrerequisiteLink[];
  dependents: KnowledgePrerequisiteLink[];
  sources: CurriculumSource[];
}

export interface CurriculumImportNodePreview {
  rowNumber: number;
  code: string;
  title: string;
  slug: string;
  node_type: KnowledgeNodeType;
  parent_code: string | null;
  sort_order: number;
  description: string;
  difficulty_level: number;
  cognitive_levels: CognitiveLevel[];
  prerequisite_codes: string[];
  learning_objectives: Array<{
    description: string;
    action_verb: string;
    cognitive_level: CognitiveLevel;
    assessment_criteria: string[];
  }>;
  source_reference: string | null;
  status: "new" | "update" | "error";
  errors: string[];
}

export interface CurriculumImportPreviewPayload {
  curriculum_id: string;
  source_format: "json" | "csv" | "xlsx";
  valid: boolean;
  summary: {
    total_rows: number;
    new_nodes: number;
    updated_nodes: number;
    error_count: number;
    duplicate_codes: string[];
    missing_parents: string[];
    circular_dependencies: string[];
  };
  errors: string[];
  rows: CurriculumImportNodePreview[];
}

export interface CurriculumImportConfirmPayload {
  batch_id: string;
  curriculum_id: string;
  created_count: number;
  updated_count: number;
  verification_status: "draft" | "needs_review";
}

export interface AuthSessionSummaryPayload {
  user: {
    id: string;
    email: string | null;
    app_role: UserRole;
  };
  profile: Record<string, unknown> | null;
  learning_profile: StudentLearningProfile | null;
}

export interface MediaAttachment {
  type: "image" | "diagram" | "formula";
  url?: string;
  alt?: string;
  caption?: string;
  latex?: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  option_label: string;
  option_text: string;
  option_media: MediaAttachment[];
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: string;
  curriculum_id: string;
  knowledge_node_id: string;
  question_type: QuestionType;
  cognitive_level: CognitiveLevel;
  difficulty: number;
  difficulty_level?: number | null;
  prompt: string;
  prompt_media: MediaAttachment[];
  estimated_seconds: number;
  source_reference?: string | null;
  review_status?: ReviewStatus;
  misconception_tags?: string[];
  is_published: boolean;
  options?: QuestionOption[];
  created_at: string;
  updated_at: string;
}

export interface AssessmentQuestion {
  id: string;
  assessment_id: string;
  question_id: string;
  position: number;
  points: number;
  created_at: string;
  question?: Question;
}

export interface Assessment {
  id: string;
  curriculum_id: string;
  code: string;
  title: string;
  description: string | null;
  assessment_type: AssessmentType;
  time_limit_minutes: number | null;
  question_count: number;
  is_published: boolean;
  created_by: string | null;
  questions?: AssessmentQuestion[];
  created_at: string;
  updated_at: string;
}

export interface AssessmentAttempt {
  id: string;
  assessment_id: string;
  user_id: string;
  status: AssessmentAttemptStatus;
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
  duration_seconds: number | null;
  scoring_algorithm_version?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  user_id: string;
  selected_option_id: string | null;
  selected_option_ids: string[];
  text_answer: string | null;
  is_correct: boolean | null;
  points_earned: number | null;
  time_spent_seconds: number | null;
  answered_at: string;
  created_at: string;
  updated_at: string;
}

export interface WeakNodeDetail {
  knowledge_node_id: string;
  code: string;
  title: string;
  mastery_score: number;
  reason?: string;
}

export interface ErrorPatternDetail {
  category:
    | "conceptual_misunderstanding"
    | "incorrect_formula"
    | "unit_conversion"
    | "mathematical_transformation"
    | "calculation_error"
    | "phenomenon_misunderstanding"
    | "insufficient_evidence";
  evidence_count: number;
  description: string;
}

export interface RecommendedNextStep {
  knowledge_node_id: string;
  action: string;
  priority: "high" | "medium" | "low";
  rationale?: string;
}

export interface DiagnosisReport {
  id: string;
  attempt_id: string;
  user_id: string;
  curriculum_id: string;
  overall_mastery: number;
  confidence_level?: ConfidenceLevel | null;
  scoring_algorithm_version?: string | null;
  mastered_node_ids: string[];
  gap_node_ids: string[];
  weak_nodes: WeakNodeDetail[];
  error_patterns?: ErrorPatternDetail[];
  recommended_next_steps: RecommendedNextStep[];
  summary: string;
  generated_by_model: string | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeMastery {
  id: string;
  user_id: string;
  curriculum_id: string;
  knowledge_node_id: string;
  mastery_score: number;
  confidence: number;
  confidence_level?: ConfidenceLevel;
  status: MasteryStatus;
  attempts_count: number;
  correct_count: number;
  scoring_algorithm_version?: string | null;
  last_assessed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DiagnosisApiError {
  code: string;
  message: string;
  details?: Record<string, string[]>;
}

export interface DiagnosisApiResponse<T> {
  success: boolean;
  data?: T;
  error?: DiagnosisApiError;
}

export interface CurriculaListPayload {
  curricula: Curriculum[];
  total: number;
}

export interface KnowledgeNodesPayload {
  curriculum: Curriculum;
  nodes: KnowledgeNode[];
  tree: KnowledgeNodeTreeItem[];
  total: number;
}

export interface DiagnosisMasteryAreaSummary {
  knowledge_node_id: string;
  code: string;
  title: string;
  mastery_score: number;
  status: MasteryStatus;
  last_assessed_at: string | null;
}

export interface DiagnosisRecentActivityItem {
  attempt_id: string;
  assessment_id: string;
  assessment_title: string;
  assessment_type: AssessmentType;
  status: AssessmentAttemptStatus;
  score: number | null;
  max_score: number | null;
  submitted_at: string | null;
  started_at: string;
  overall_mastery: number | null;
  summary: string | null;
}

export interface AvailableAssessmentSummary {
  id: string;
  code: string;
  title: string;
  description: string | null;
  assessment_type: AssessmentType;
  time_limit_minutes: number | null;
  question_count: number;
}

export interface DiagnosisDashboardSummaryPayload {
  curriculum_id: string | null;
  total_assessments_completed: number;
  overall_progress_percent: number | null;
  assessed_nodes_count: number;
  strong_areas: DiagnosisMasteryAreaSummary[];
  review_topics: DiagnosisMasteryAreaSummary[];
  recent_activity: DiagnosisRecentActivityItem[];
  available_assessments: AvailableAssessmentSummary[];
}

export type ResourceType =
  | "textbook_solution"
  | "video_lecture"
  | "practice_quiz"
  | "reference_article";

export interface LearningResource {
  id: string;
  lesson_id: string;
  source_name: string;
  source_url: string;
  resource_type: ResourceType;
  verification_status: VerificationStatus;
  usage_notes: string | null;
  canonical_url?: string | null;
  fetched_page_title?: string | null;
  verified_domain?: string | null;
  http_status?: number | null;
  content_mode?: "AUTHORIZED_CONTENT" | "EXTERNAL_REFERENCE";
  pipeline_status?: string | null;
  verification_error_code?: string | null;
  verification_details?: Record<string, unknown> | null;
  last_verified_at?: string | null;
  last_checked_at: string;
  created_at: string;
  updated_at: string;
  lesson?: {
    id: string;
    code: string;
    title: string;
    curriculum_id: string;
    curriculum?: {
      id: string;
      title: string;
      subject: string;
      grade: number;
      education_level: EducationLevel;
      textbook_series: string;
    };
  };
}

