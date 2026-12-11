import type {
  CognitiveLevel,
  EducationLevel,
  KnowledgeNodeType,
  VerificationStatus,
} from "../../src/types/diagnosis";

export class DiagnosisHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, string[]>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, string[]>
  ) {
    super(message);
    this.name = "DiagnosisHttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const SUPPORTED_SUBJECTS = new Set([
  "Toán",
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Tiếng Anh",
  "Sinh học",
  "Tin học",
  "Khoa học tự nhiên",
]);

export const SUPPORTED_NODE_TYPES = new Set<KnowledgeNodeType>([
  "domain",
  "chapter",
  "lesson",
  "topic",
  "concept",
  "learning_outcome",
  "skill",
]);

export const SUPPORTED_VERIFICATION_STATUSES = new Set<VerificationStatus>([
  "verified",
  "needs_review",
  "draft",
]);

export const SUPPORTED_COGNITIVE_LEVELS = new Set<CognitiveLevel>([
  "recognition",
  "comprehension",
  "application",
  "high_application",
]);

export interface CurriculaQueryParams {
  education_level?: EducationLevel;
  grade?: number;
  subject?: string;
  textbook_series?: string;
  curriculum_framework?: string;
  verification_status?: VerificationStatus;
  include_drafts: boolean;
}

export interface KnowledgeNodesQueryParams {
  curriculum_id: string;
  parent_id?: string | null;
  include_tree: boolean;
  node_type?: KnowledgeNodeType;
  verification_status?: VerificationStatus;
  chapter_id?: string;
  search?: string;
  include_drafts: boolean;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CODE_REGEX = /^[A-Z0-9_-]{2,80}$/;

const ALLOWED_CURRICULA_QUERY_KEYS = new Set([
  "education_level",
  "grade",
  "subject",
  "textbook_series",
  "curriculum_framework",
  "verification_status",
  "include_drafts",
]);

const ALLOWED_NODES_QUERY_KEYS = new Set([
  "curriculum_id",
  "parent_id",
  "include_tree",
  "node_type",
  "verification_status",
  "chapter_id",
  "search",
  "include_drafts",
]);

const ALLOWED_DASHBOARD_QUERY_KEYS = new Set(["curriculum_id"]);

export function validateDashboardSummaryQuery(
  query: Record<string, unknown>
): { curriculum_id?: string } {
  const errors: Record<string, string[]> = {};
  for (const key of Object.keys(query)) {
    if (!ALLOWED_DASHBOARD_QUERY_KEYS.has(key)) {
      errors[key] = [`Unsupported query parameter '${key}'.`];
    }
  }
  const curriculumId = readSingleQueryValue(
    query.curriculum_id,
    "curriculum_id",
    errors
  );
  if (curriculumId !== undefined && !UUID_REGEX.test(curriculumId)) {
    errors.curriculum_id = ["curriculum_id must be a valid UUID."];
  }
  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters for diagnosis dashboard.",
      errors
    );
  }
  return { curriculum_id: curriculumId };
}

export function validateUuidParam(raw: unknown, fieldName: string): string {
  if (typeof raw !== "string" || !UUID_REGEX.test(raw.trim())) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      `${fieldName} must be a valid UUID.`,
      { [fieldName]: [`${fieldName} must be a valid UUID.`] }
    );
  }
  return raw.trim();
}

function readSingleQueryValue(
  raw: unknown,
  fieldName: string,
  errors: Record<string, string[]>
): string | undefined {
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) {
    errors[fieldName] = [`Parameter '${fieldName}' must appear only once.`];
    return undefined;
  }
  if (typeof raw !== "string") {
    errors[fieldName] = [`Parameter '${fieldName}' must be a string.`];
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function validateCurriculaQuery(
  query: Record<string, unknown>
): CurriculaQueryParams {
  const errors: Record<string, string[]> = {};

  for (const key of Object.keys(query)) {
    if (!ALLOWED_CURRICULA_QUERY_KEYS.has(key)) {
      errors[key] = [`Unsupported query parameter '${key}'.`];
    }
  }

  const educationLevelRaw = readSingleQueryValue(
    query.education_level,
    "education_level",
    errors
  );
  let educationLevel: EducationLevel | undefined;
  if (educationLevelRaw !== undefined) {
    if (
      educationLevelRaw !== "middle_school" &&
      educationLevelRaw !== "high_school"
    ) {
      errors.education_level = [
        "education_level must be either 'middle_school' or 'high_school'.",
      ];
    } else {
      educationLevel = educationLevelRaw;
    }
  }

  const gradeRaw = readSingleQueryValue(query.grade, "grade", errors);
  let grade: number | undefined;
  if (gradeRaw !== undefined) {
    if (!/^\d+$/.test(gradeRaw)) {
      errors.grade = ["grade must be an integer between 6 and 12."];
    } else {
      const parsedGrade = Number.parseInt(gradeRaw, 10);
      if (parsedGrade < 6 || parsedGrade > 12) {
        errors.grade = ["grade must be between 6 and 12."];
      } else {
        grade = parsedGrade;
      }
    }
  }

  if (educationLevel && grade !== undefined) {
    const validMiddle =
      educationLevel === "middle_school" && grade >= 6 && grade <= 9;
    const validHigh =
      educationLevel === "high_school" && grade >= 10 && grade <= 12;
    if (!validMiddle && !validHigh) {
      errors.grade = [
        educationLevel === "middle_school"
          ? "Middle school grades must be between 6 and 9."
          : "High school grades must be between 10 and 12.",
      ];
    }
  }

  const subject = readSingleQueryValue(query.subject, "subject", errors);
  if (subject && subject.length > 100) {
    errors.subject = ["subject must not exceed 100 characters."];
  }

  const textbookSeries = readSingleQueryValue(
    query.textbook_series,
    "textbook_series",
    errors
  );
  if (textbookSeries && textbookSeries.length > 100) {
    errors.textbook_series = ["textbook_series must not exceed 100 characters."];
  }

  const curriculumFramework = readSingleQueryValue(
    query.curriculum_framework,
    "curriculum_framework",
    errors
  );
  if (curriculumFramework && curriculumFramework.length > 120) {
    errors.curriculum_framework = [
      "curriculum_framework must not exceed 120 characters.",
    ];
  }

  const verificationRaw = readSingleQueryValue(
    query.verification_status,
    "verification_status",
    errors
  );
  let verificationStatus: VerificationStatus | undefined;
  if (verificationRaw !== undefined) {
    if (!SUPPORTED_VERIFICATION_STATUSES.has(verificationRaw as VerificationStatus)) {
      errors.verification_status = [
        "verification_status must be 'verified', 'needs_review', or 'draft'.",
      ];
    } else {
      verificationStatus = verificationRaw as VerificationStatus;
    }
  }

  const includeDraftsRaw = readSingleQueryValue(
    query.include_drafts,
    "include_drafts",
    errors
  );
  let includeDrafts = false;
  if (includeDraftsRaw !== undefined) {
    if (includeDraftsRaw !== "true" && includeDraftsRaw !== "false") {
      errors.include_drafts = ["include_drafts must be 'true' or 'false'."];
    } else {
      includeDrafts = includeDraftsRaw === "true";
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters for curricula lookup.",
      errors
    );
  }

  return {
    education_level: educationLevel,
    grade,
    subject,
    textbook_series: textbookSeries,
    curriculum_framework: curriculumFramework,
    verification_status: verificationStatus,
    include_drafts: includeDrafts,
  };
}

export function validateKnowledgeNodesQuery(
  query: Record<string, unknown>
): KnowledgeNodesQueryParams {
  const errors: Record<string, string[]> = {};

  for (const key of Object.keys(query)) {
    if (!ALLOWED_NODES_QUERY_KEYS.has(key)) {
      errors[key] = [`Unsupported query parameter '${key}'.`];
    }
  }

  const curriculumId = readSingleQueryValue(
    query.curriculum_id,
    "curriculum_id",
    errors
  );
  if (!curriculumId) {
    errors.curriculum_id = ["curriculum_id is required."];
  } else if (!UUID_REGEX.test(curriculumId)) {
    errors.curriculum_id = ["curriculum_id must be a valid UUID."];
  }

  const parentIdRaw = readSingleQueryValue(query.parent_id, "parent_id", errors);
  let parentId: string | null | undefined = undefined;
  if (parentIdRaw !== undefined) {
    if (parentIdRaw === "root" || parentIdRaw === "null") {
      parentId = null;
    } else if (!UUID_REGEX.test(parentIdRaw)) {
      errors.parent_id = ["parent_id must be a valid UUID or 'root'."];
    } else {
      parentId = parentIdRaw;
    }
  }

  const includeTreeRaw = readSingleQueryValue(
    query.include_tree,
    "include_tree",
    errors
  );
  let includeTree = true;
  if (includeTreeRaw !== undefined) {
    if (includeTreeRaw !== "true" && includeTreeRaw !== "false") {
      errors.include_tree = ["include_tree must be 'true' or 'false'."];
    } else {
      includeTree = includeTreeRaw === "true";
    }
  }

  const nodeTypeRaw = readSingleQueryValue(query.node_type, "node_type", errors);
  let nodeType: KnowledgeNodeType | undefined;
  if (nodeTypeRaw !== undefined) {
    if (!SUPPORTED_NODE_TYPES.has(nodeTypeRaw as KnowledgeNodeType)) {
      errors.node_type = ["Unsupported node_type filter."];
    } else {
      nodeType = nodeTypeRaw as KnowledgeNodeType;
    }
  }

  const verificationRaw = readSingleQueryValue(
    query.verification_status,
    "verification_status",
    errors
  );
  let verificationStatus: VerificationStatus | undefined;
  if (verificationRaw !== undefined) {
    if (!SUPPORTED_VERIFICATION_STATUSES.has(verificationRaw as VerificationStatus)) {
      errors.verification_status = [
        "verification_status must be 'verified', 'needs_review', or 'draft'.",
      ];
    } else {
      verificationStatus = verificationRaw as VerificationStatus;
    }
  }

  const chapterId = readSingleQueryValue(query.chapter_id, "chapter_id", errors);
  if (chapterId !== undefined && !UUID_REGEX.test(chapterId)) {
    errors.chapter_id = ["chapter_id must be a valid UUID."];
  }

  const search = readSingleQueryValue(query.search, "search", errors);
  if (search !== undefined && search.length > 120) {
    errors.search = ["search must not exceed 120 characters."];
  }

  const includeDraftsRaw = readSingleQueryValue(
    query.include_drafts,
    "include_drafts",
    errors
  );
  let includeDrafts = false;
  if (includeDraftsRaw !== undefined) {
    if (includeDraftsRaw !== "true" && includeDraftsRaw !== "false") {
      errors.include_drafts = ["include_drafts must be 'true' or 'false'."];
    } else {
      includeDrafts = includeDraftsRaw === "true";
    }
  }

  if (Object.keys(errors).length > 0 || !curriculumId) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters for knowledge nodes lookup.",
      errors
    );
  }

  return {
    curriculum_id: curriculumId,
    parent_id: parentId,
    include_tree: includeTree,
    node_type: nodeType,
    verification_status: verificationStatus,
    chapter_id: chapterId,
    search,
    include_drafts: includeDrafts,
  };
}

const ALLOWED_PROFILE_BODY_KEYS = new Set([
  "education_level",
  "current_grade",
  "preferred_curriculum_id",
  "selected_subjects",
  "learning_goals",
]);

export interface ValidatedStudentProfileInput {
  education_level: EducationLevel;
  current_grade: number;
  preferred_curriculum_id: string | null;
  selected_subjects: string[];
  learning_goals: string;
}

export function validateStudentProfileUpsert(
  rawBody: unknown
): ValidatedStudentProfileInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Request body must be a JSON object."
    );
  }

  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  for (const key of Object.keys(body)) {
    if (key === "user_id" || key === "userId") {
      errors[key] = [
        "Client-supplied user identifiers are not permitted; identity is derived from your verified session.",
      ];
    } else if (!ALLOWED_PROFILE_BODY_KEYS.has(key)) {
      errors[key] = [`Unsupported profile field '${key}'.`];
    }
  }

  const educationLevel = body.education_level;
  if (educationLevel !== "middle_school" && educationLevel !== "high_school") {
    errors.education_level = [
      "education_level must be 'middle_school' or 'high_school'.",
    ];
  }

  const currentGrade = body.current_grade;
  if (
    typeof currentGrade !== "number" ||
    !Number.isInteger(currentGrade) ||
    currentGrade < 6 ||
    currentGrade > 12
  ) {
    errors.current_grade = [
      "current_grade must be an integer between 6 and 12.",
    ];
  } else if (
    (educationLevel === "middle_school" &&
      (currentGrade < 6 || currentGrade > 9)) ||
    (educationLevel === "high_school" &&
      (currentGrade < 10 || currentGrade > 12))
  ) {
    errors.current_grade = [
      educationLevel === "middle_school"
        ? "Middle school grades must be between 6 and 9."
        : "High school grades must be between 10 and 12.",
    ];
  }

  let preferredCurriculumId: string | null = null;
  if (
    body.preferred_curriculum_id !== undefined &&
    body.preferred_curriculum_id !== null &&
    body.preferred_curriculum_id !== ""
  ) {
    if (
      typeof body.preferred_curriculum_id !== "string" ||
      !UUID_REGEX.test(body.preferred_curriculum_id.trim())
    ) {
      errors.preferred_curriculum_id = [
        "preferred_curriculum_id must be a valid UUID or null.",
      ];
    } else {
      preferredCurriculumId = body.preferred_curriculum_id.trim();
    }
  }

  let selectedSubjects: string[] = [];
  if (!Array.isArray(body.selected_subjects)) {
    errors.selected_subjects = ["selected_subjects must be an array of subjects."];
  } else if (body.selected_subjects.length === 0) {
    errors.selected_subjects = ["Select at least one subject."];
  } else if (body.selected_subjects.length > 10) {
    errors.selected_subjects = ["selected_subjects cannot exceed 10 items."];
  } else {
    const cleaned = new Set<string>();
    for (const item of body.selected_subjects) {
      if (typeof item !== "string" || !SUPPORTED_SUBJECTS.has(item.trim())) {
        errors.selected_subjects = [
          "selected_subjects contains an unsupported subject.",
        ];
        break;
      }
      cleaned.add(item.trim());
    }
    selectedSubjects = Array.from(cleaned);
  }

  let learningGoals = "";
  if (body.learning_goals !== undefined && body.learning_goals !== null) {
    if (typeof body.learning_goals !== "string") {
      errors.learning_goals = ["learning_goals must be a string."];
    } else {
      learningGoals = body.learning_goals.trim();
      if (learningGoals.length > 500) {
        errors.learning_goals = [
          "learning_goals must not exceed 500 characters.",
        ];
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid student learning profile payload.",
      errors
    );
  }

  return {
    education_level: educationLevel as EducationLevel,
    current_grade: currentGrade as number,
    preferred_curriculum_id: preferredCurriculumId,
    selected_subjects: selectedSubjects,
    learning_goals: learningGoals,
  };
}

// =============================================================================
// PHASE 3: CURRICULUM, KNOWLEDGE TREE & IMPORT VALIDATORS
// =============================================================================

export interface ValidatedCreateCurriculumInput {
  code: string;
  title: string;
  education_level: EducationLevel;
  grade: number;
  subject: string;
  curriculum_framework: string;
  textbook_series: string;
  academic_year: string | null;
  description: string | null;
  source_reference: string | null;
  verification_status: VerificationStatus;
}

export function validateCreateCurriculum(
  rawBody: unknown
): ValidatedCreateCurriculumInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  for (const forbidden of ["id", "created_at", "updated_at"]) {
    if (forbidden in body) {
      errors[forbidden] = [`Field '${forbidden}' cannot be set by client.`];
    }
  }

  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!code || !CODE_REGEX.test(code)) {
    errors.code = ["code must be 2–80 uppercase letters, digits, '-' or '_'."];
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 200) {
    errors.title = ["title is required and must not exceed 200 characters."];
  }

  const educationLevel = body.education_level;
  if (educationLevel !== "middle_school" && educationLevel !== "high_school") {
    errors.education_level = ["education_level must be 'middle_school' or 'high_school'."];
  }

  const grade = body.grade;
  if (typeof grade !== "number" || !Number.isInteger(grade) || grade < 6 || grade > 12) {
    errors.grade = ["grade must be an integer between 6 and 12."];
  } else if (
    (educationLevel === "middle_school" && (grade < 6 || grade > 9)) ||
    (educationLevel === "high_school" && (grade < 10 || grade > 12))
  ) {
    errors.grade = ["grade does not match education_level range."];
  }

  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  if (!subject || !SUPPORTED_SUBJECTS.has(subject)) {
    errors.subject = ["subject must be one of the supported StudyHub subjects."];
  }

  const textbookSeries =
    typeof body.textbook_series === "string" ? body.textbook_series.trim() : "";
  if (!textbookSeries || textbookSeries.length > 120) {
    errors.textbook_series = ["textbook_series is required (max 120 chars)."];
  }

  const framework =
    typeof body.curriculum_framework === "string" && body.curriculum_framework.trim()
      ? body.curriculum_framework.trim().slice(0, 120)
      : "GDPT 2018";

  const verificationStatusRaw =
    typeof body.verification_status === "string"
      ? body.verification_status.trim()
      : "needs_review";
  if (
    verificationStatusRaw !== "draft" &&
    verificationStatusRaw !== "needs_review" &&
    verificationStatusRaw !== "verified"
  ) {
    errors.verification_status = ["verification_status must be 'draft', 'needs_review', or 'verified'."];
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid curriculum payload.",
      errors
    );
  }

  return {
    code,
    title,
    education_level: educationLevel as EducationLevel,
    grade: grade as number,
    subject,
    curriculum_framework: framework,
    textbook_series: textbookSeries,
    academic_year:
      typeof body.academic_year === "string" && body.academic_year.trim()
        ? body.academic_year.trim().slice(0, 40)
        : null,
    description:
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim().slice(0, 1000)
        : null,
    source_reference:
      typeof body.source_reference === "string" && body.source_reference.trim()
        ? body.source_reference.trim().slice(0, 250)
        : null,
    verification_status: verificationStatusRaw as VerificationStatus,
  };
}

export interface ValidatedCreateKnowledgeNodeInput {
  curriculum_id: string;
  parent_id: string | null;
  code: string;
  title: string;
  slug?: string;
  node_type: KnowledgeNodeType;
  sort_order: number;
  description: string | null;
  difficulty_level: number;
  cognitive_levels: CognitiveLevel[];
  learning_objectives: string[];
  source_reference: string | null;
  verification_status: VerificationStatus;
}

export function validateCreateKnowledgeNode(
  rawBody: unknown
): ValidatedCreateKnowledgeNodeInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  for (const forbidden of ["id", "created_at", "updated_at"]) {
    if (forbidden in body) {
      errors[forbidden] = [`Field '${forbidden}' cannot be set by client.`];
    }
  }

  const curriculumId =
    typeof body.curriculum_id === "string" ? body.curriculum_id.trim() : "";
  if (!UUID_REGEX.test(curriculumId)) {
    errors.curriculum_id = ["curriculum_id must be a valid UUID."];
  }

  let parentId: string | null = null;
  if (body.parent_id !== undefined && body.parent_id !== null && body.parent_id !== "") {
    if (typeof body.parent_id !== "string" || !UUID_REGEX.test(body.parent_id.trim())) {
      errors.parent_id = ["parent_id must be a valid UUID or null."];
    } else {
      parentId = body.parent_id.trim();
    }
  }

  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!code || !CODE_REGEX.test(code)) {
    errors.code = ["code must be 2–80 uppercase letters, digits, '-' or '_'."];
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 240) {
    errors.title = ["title is required and must not exceed 240 characters."];
  }

  const nodeType = body.node_type;
  if (typeof nodeType !== "string" || !SUPPORTED_NODE_TYPES.has(nodeType as KnowledgeNodeType)) {
    errors.node_type = ["Unsupported node_type."];
  }

  const sortOrder =
    body.sort_order === undefined
      ? 0
      : typeof body.sort_order === "number" &&
          Number.isInteger(body.sort_order) &&
          body.sort_order >= 0
        ? body.sort_order
        : -1;
  if (sortOrder < 0) {
    errors.sort_order = ["sort_order must be a non-negative integer."];
  }

  const difficultyLevel =
    body.difficulty_level === undefined
      ? 2
      : typeof body.difficulty_level === "number" &&
          Number.isInteger(body.difficulty_level) &&
          body.difficulty_level >= 1 &&
          body.difficulty_level <= 5
        ? body.difficulty_level
        : 0;
  if (difficultyLevel === 0) {
    errors.difficulty_level = ["difficulty_level must be an integer between 1 and 5."];
  }

  let cognitiveLevels: CognitiveLevel[] = [];
  if (body.cognitive_levels !== undefined) {
    if (!Array.isArray(body.cognitive_levels)) {
      errors.cognitive_levels = ["cognitive_levels must be an array."];
    } else {
      for (const item of body.cognitive_levels) {
        if (
          typeof item !== "string" ||
          !SUPPORTED_COGNITIVE_LEVELS.has(item as CognitiveLevel)
        ) {
          errors.cognitive_levels = ["cognitive_levels contains an invalid level."];
          break;
        }
        cognitiveLevels.push(item as CognitiveLevel);
      }
      cognitiveLevels = Array.from(new Set(cognitiveLevels));
    }
  }

  let learningObjectives: string[] = [];
  if (body.learning_objectives !== undefined) {
    if (!Array.isArray(body.learning_objectives)) {
      errors.learning_objectives = ["learning_objectives must be an array of strings."];
    } else {
      learningObjectives = body.learning_objectives
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter(Boolean)
        .slice(0, 30);
    }
  }

  const verificationStatusRaw =
    typeof body.verification_status === "string"
      ? body.verification_status.trim()
      : "needs_review";
  if (
    verificationStatusRaw !== "draft" &&
    verificationStatusRaw !== "needs_review" &&
    verificationStatusRaw !== "verified"
  ) {
    errors.verification_status = ["verification_status must be 'draft', 'needs_review', or 'verified'."];
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid knowledge node payload.",
      errors
    );
  }

  const descRaw =
    typeof body.description === "string"
      ? body.description.trim()
      : typeof body.summary === "string"
        ? body.summary.trim()
        : "";

  return {
    curriculum_id: curriculumId,
    parent_id: parentId,
    code,
    title,
    slug: typeof body.slug === "string" && body.slug.trim() ? body.slug.trim() : undefined,
    node_type: nodeType as KnowledgeNodeType,
    sort_order: sortOrder,
    description: descRaw ? descRaw.slice(0, 2000) : null,
    difficulty_level: difficultyLevel,
    cognitive_levels: cognitiveLevels,
    learning_objectives: learningObjectives,
    source_reference:
      typeof body.source_reference === "string" && body.source_reference.trim()
        ? body.source_reference.trim().slice(0, 250)
        : null,
    verification_status: verificationStatusRaw as VerificationStatus,
  };
}

export interface ValidatedUpdateKnowledgeNodeInput {
  parent_id?: string | null;
  title?: string;
  slug?: string;
  node_type?: KnowledgeNodeType;
  sort_order?: number;
  description?: string | null;
  difficulty_level?: number;
  cognitive_levels?: CognitiveLevel[];
  learning_objectives?: string[];
  source_reference?: string | null;
  verification_status?: VerificationStatus;
  is_active?: boolean;
}

export function validateUpdateKnowledgeNode(
  rawBody: unknown
): ValidatedUpdateKnowledgeNodeInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  for (const forbidden of ["id", "curriculum_id", "created_at", "updated_at"]) {
    if (forbidden in body) {
      errors[forbidden] = [`Field '${forbidden}' cannot be modified directly.`];
    }
  }

  const result: ValidatedUpdateKnowledgeNodeInput = {};

  if ("parent_id" in body) {
    if (body.parent_id === null || body.parent_id === "") {
      result.parent_id = null;
    } else if (typeof body.parent_id === "string" && UUID_REGEX.test(body.parent_id.trim())) {
      result.parent_id = body.parent_id.trim();
    } else {
      errors.parent_id = ["parent_id must be a valid UUID or null."];
    }
  }

  if ("title" in body) {
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 240) {
      errors.title = ["title must be a non-empty string (max 240 chars)."];
    } else {
      result.title = body.title.trim();
    }
  }

  if ("slug" in body && typeof body.slug === "string" && body.slug.trim()) {
    result.slug = body.slug.trim();
  }

  if ("node_type" in body) {
    if (
      typeof body.node_type !== "string" ||
      !SUPPORTED_NODE_TYPES.has(body.node_type as KnowledgeNodeType)
    ) {
      errors.node_type = ["Unsupported node_type."];
    } else {
      result.node_type = body.node_type as KnowledgeNodeType;
    }
  }

  if ("sort_order" in body) {
    if (
      typeof body.sort_order !== "number" ||
      !Number.isInteger(body.sort_order) ||
      body.sort_order < 0
    ) {
      errors.sort_order = ["sort_order must be a non-negative integer."];
    } else {
      result.sort_order = body.sort_order;
    }
  }

  if ("description" in body || "summary" in body) {
    const rawDesc = "description" in body ? body.description : body.summary;
    if (rawDesc === null || rawDesc === "") {
      result.description = null;
    } else if (typeof rawDesc === "string") {
      result.description = rawDesc.trim().slice(0, 2000);
    } else {
      errors.description = ["description must be a string or null."];
    }
  }

  if ("difficulty_level" in body) {
    if (
      typeof body.difficulty_level !== "number" ||
      !Number.isInteger(body.difficulty_level) ||
      body.difficulty_level < 1 ||
      body.difficulty_level > 5
    ) {
      errors.difficulty_level = ["difficulty_level must be an integer between 1 and 5."];
    } else {
      result.difficulty_level = body.difficulty_level;
    }
  }

  if ("cognitive_levels" in body) {
    if (!Array.isArray(body.cognitive_levels)) {
      errors.cognitive_levels = ["cognitive_levels must be an array."];
    } else {
      const cleaned: CognitiveLevel[] = [];
      for (const item of body.cognitive_levels) {
        if (
          typeof item !== "string" ||
          !SUPPORTED_COGNITIVE_LEVELS.has(item as CognitiveLevel)
        ) {
          errors.cognitive_levels = ["Invalid cognitive level value."];
          break;
        }
        cleaned.push(item as CognitiveLevel);
      }
      result.cognitive_levels = Array.from(new Set(cleaned));
    }
  }

  if ("learning_objectives" in body) {
    if (!Array.isArray(body.learning_objectives)) {
      errors.learning_objectives = ["learning_objectives must be an array of strings."];
    } else {
      result.learning_objectives = body.learning_objectives
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter(Boolean)
        .slice(0, 30);
    }
  }

  if ("source_reference" in body) {
    if (body.source_reference === null || body.source_reference === "") {
      result.source_reference = null;
    } else if (typeof body.source_reference === "string") {
      result.source_reference = body.source_reference.trim().slice(0, 250);
    } else {
      errors.source_reference = ["source_reference must be a string or null."];
    }
  }

  if ("verification_status" in body) {
    if (
      body.verification_status !== "draft" &&
      body.verification_status !== "needs_review" &&
      body.verification_status !== "verified"
    ) {
      errors.verification_status = [
        "verification_status must be 'draft', 'needs_review', or 'verified'.",
      ];
    } else {
      result.verification_status = body.verification_status;
    }
  }

  if ("is_active" in body) {
    if (typeof body.is_active !== "boolean") {
      errors.is_active = ["is_active must be a boolean."];
    } else {
      result.is_active = body.is_active;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid node update payload.", errors);
  }

  if (Object.keys(result).length === 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "At least one updatable field must be provided."
    );
  }

  return result;
}

export interface ValidatedReorderNodesInput {
  curriculum_id: string;
  parent_id: string | null;
  ordered_node_ids: string[];
}

export function validateReorderKnowledgeNodes(
  rawBody: unknown
): ValidatedReorderNodesInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const curriculumId =
    typeof body.curriculum_id === "string" ? body.curriculum_id.trim() : "";
  if (!UUID_REGEX.test(curriculumId)) {
    errors.curriculum_id = ["curriculum_id must be a valid UUID."];
  }

  let parentId: string | null = null;
  if (body.parent_id !== undefined && body.parent_id !== null && body.parent_id !== "") {
    if (typeof body.parent_id !== "string" || !UUID_REGEX.test(body.parent_id.trim())) {
      errors.parent_id = ["parent_id must be a valid UUID or null."];
    } else {
      parentId = body.parent_id.trim();
    }
  }

  let orderedIds: string[] = [];
  if (!Array.isArray(body.ordered_node_ids) || body.ordered_node_ids.length === 0) {
    errors.ordered_node_ids = ["ordered_node_ids must be a non-empty array of UUIDs."];
  } else if (body.ordered_node_ids.length > 200) {
    errors.ordered_node_ids = ["Cannot reorder more than 200 siblings at once."];
  } else {
    const unique = new Set<string>();
    for (const id of body.ordered_node_ids) {
      if (typeof id !== "string" || !UUID_REGEX.test(id.trim())) {
        errors.ordered_node_ids = ["Every item in ordered_node_ids must be a valid UUID."];
        break;
      }
      unique.add(id.trim());
    }
    if (unique.size !== body.ordered_node_ids.length && !errors.ordered_node_ids) {
      errors.ordered_node_ids = ["ordered_node_ids must not contain duplicates."];
    }
    orderedIds = Array.from(unique);
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid reorder payload.", errors);
  }

  return {
    curriculum_id: curriculumId,
    parent_id: parentId,
    ordered_node_ids: orderedIds,
  };
}

export interface ValidatedPrerequisiteEdgeInput {
  prerequisite_node_id: string;
  dependency_type: "required" | "recommended";
  rationale: string | null;
}

export function validateUpdateNodePrerequisites(
  rawBody: unknown
): ValidatedPrerequisiteEdgeInput[] {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  if (!Array.isArray(body.prerequisites)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "prerequisites must be an array.", {
      prerequisites: ["prerequisites must be an array."],
    });
  }
  if (body.prerequisites.length > 50) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Maximum 50 prerequisites allowed.", {
      prerequisites: ["Maximum 50 prerequisites allowed."],
    });
  }

  const seen = new Set<string>();
  const edges: ValidatedPrerequisiteEdgeInput[] = [];
  for (let i = 0; i < body.prerequisites.length; i++) {
    const item = body.prerequisites[i];
    if (!item || typeof item !== "object") {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", `Invalid prerequisite at index ${i}.`);
    }
    const rec = item as Record<string, unknown>;
    const prereqId =
      typeof rec.prerequisite_node_id === "string" ? rec.prerequisite_node_id.trim() : "";
    if (!UUID_REGEX.test(prereqId)) {
      throw new DiagnosisHttpError(
        400,
        "VALIDATION_ERROR",
        `prerequisite_node_id at index ${i} must be a valid UUID.`
      );
    }
    if (seen.has(prereqId)) continue;
    seen.add(prereqId);

    const depType =
      rec.dependency_type === "recommended" ? "recommended" : "required";
    const rationale =
      typeof rec.rationale === "string" && rec.rationale.trim()
        ? rec.rationale.trim().slice(0, 300)
        : null;

    edges.push({
      prerequisite_node_id: prereqId,
      dependency_type: depType,
      rationale,
    });
  }

  return edges;
}

export interface ValidatedLearningObjectiveInput {
  id?: string;
  code?: string;
  description: string;
  action_verb: string;
  cognitive_level: CognitiveLevel;
  assessment_criteria: string[];
  sort_order: number;
  source_reference: string | null;
  verification_status: VerificationStatus;
}

export function validateUpsertLearningObjective(
  rawBody: unknown
): ValidatedLearningObjectiveInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  let id: string | undefined;
  if (body.id !== undefined && body.id !== null && body.id !== "") {
    if (typeof body.id !== "string" || !UUID_REGEX.test(body.id.trim())) {
      errors.id = ["id must be a valid UUID."];
    } else {
      id = body.id.trim();
    }
  }

  let code: string | undefined;
  if (body.code !== undefined && body.code !== null && body.code !== "") {
    if (typeof body.code !== "string" || !CODE_REGEX.test(body.code.trim().toUpperCase())) {
      errors.code = ["code must be 2–80 uppercase letters, digits, '-' or '_'."];
    } else {
      code = body.code.trim().toUpperCase();
    }
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!description || description.length > 500) {
    errors.description = ["description is required (max 500 chars)."];
  }

  const actionVerb = typeof body.action_verb === "string" ? body.action_verb.trim() : "";
  if (!actionVerb || actionVerb.length > 60) {
    errors.action_verb = ["action_verb is required (max 60 chars)."];
  }

  const cognitiveLevel = body.cognitive_level;
  if (
    typeof cognitiveLevel !== "string" ||
    !SUPPORTED_COGNITIVE_LEVELS.has(cognitiveLevel as CognitiveLevel)
  ) {
    errors.cognitive_level = ["cognitive_level is invalid."];
  }

  let criteria: string[] = [];
  if (body.assessment_criteria !== undefined) {
    if (!Array.isArray(body.assessment_criteria)) {
      errors.assessment_criteria = ["assessment_criteria must be an array of strings."];
    } else {
      criteria = body.assessment_criteria
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter(Boolean)
        .slice(0, 10);
    }
  }

  const sortOrder =
    body.sort_order === undefined
      ? 0
      : typeof body.sort_order === "number" &&
          Number.isInteger(body.sort_order) &&
          body.sort_order >= 0
        ? body.sort_order
        : -1;
  if (sortOrder < 0) {
    errors.sort_order = ["sort_order must be a non-negative integer."];
  }

  const verificationRaw =
    typeof body.verification_status === "string"
      ? body.verification_status.trim()
      : "needs_review";
  if (
    verificationRaw !== "draft" &&
    verificationRaw !== "needs_review" &&
    verificationRaw !== "verified"
  ) {
    errors.verification_status = ["Invalid verification_status."];
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid learning objective payload.",
      errors
    );
  }

  return {
    id,
    code,
    description,
    action_verb: actionVerb,
    cognitive_level: cognitiveLevel as CognitiveLevel,
    assessment_criteria: criteria,
    sort_order: sortOrder,
    source_reference:
      typeof body.source_reference === "string" && body.source_reference.trim()
        ? body.source_reference.trim().slice(0, 250)
        : null,
    verification_status: verificationRaw as VerificationStatus,
  };
}

export interface ValidatedCurriculumImportInput {
  source_format: "json" | "csv" | "xlsx";
  raw_content: string;
  default_verification_status: "draft" | "needs_review";
  confirmed: boolean;
}

export function validateCurriculumImportBody(
  rawBody: unknown,
  requireConfirm: boolean
): ValidatedCurriculumImportInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Body must be an object.");
  }
  const body = rawBody as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const sourceFormat = body.source_format;
  if (sourceFormat !== "json" && sourceFormat !== "csv" && sourceFormat !== "xlsx") {
    errors.source_format = ["source_format must be 'json', 'csv', or 'xlsx'."];
  }

  const rawContent = typeof body.raw_content === "string" ? body.raw_content : "";
  if (!rawContent.trim()) {
    errors.raw_content = ["raw_content is required."];
  } else if (rawContent.length > 1_000_000) {
    errors.raw_content = ["raw_content must not exceed 1MB."];
  }

  let defaultVerificationStatus: "draft" | "needs_review" = "needs_review";
  if (body.default_verification_status !== undefined) {
    if (body.default_verification_status === "verified") {
      errors.default_verification_status = [
        "Imported curriculum nodes cannot be automatically marked as 'verified'; they must be 'draft' or 'needs_review'.",
      ];
    } else if (
      body.default_verification_status === "draft" ||
      body.default_verification_status === "needs_review"
    ) {
      defaultVerificationStatus = body.default_verification_status;
    } else {
      errors.default_verification_status = [
        "default_verification_status must be 'draft' or 'needs_review'.",
      ];
    }
  }

  const confirmed = body.confirmed === true;
  if (requireConfirm && !confirmed) {
    errors.confirmed = [
      "Explicit admin confirmation (confirmed: true) is required before importing curriculum nodes.",
    ];
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid curriculum import payload.",
      errors
    );
  }

  return {
    source_format: sourceFormat as "json" | "csv" | "xlsx",
    raw_content: rawContent,
    default_verification_status: defaultVerificationStatus,
    confirmed,
  };
}
