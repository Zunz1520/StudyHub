import type {
  DailyGoalStatus,
  LearningPathItemStatus,
  StudySessionType,
} from "../../src/types/student";

export class StudentHttpError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "StudentHttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || !UUID_REGEX.test(value.trim())) {
    throw new StudentHttpError(
      400,
      "INVALID_UUID",
      `Tham số ${fieldName} không phải UUID hợp lệ.`
    );
  }
  return value.trim();
}

export function optionalUuid(value: unknown, fieldName: string): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  return assertValidUuid(value, fieldName);
}

export function parseSubjectFilter(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (!cleaned || cleaned.toLowerCase() === "all") return null;
  if (cleaned.length > 80) {
    throw new StudentHttpError(400, "INVALID_SUBJECT", "Tên môn học không hợp lệ.");
  }
  return cleaned;
}

export function parseStudyRangeDays(raw: unknown): number {
  if (raw === undefined || raw === null || raw === "") return 30;
  if (raw === "7d") return 7;
  if (raw === "30d") return 30;
  if (raw === "90d") return 90;
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 365) {
    return parsed;
  }
  throw new StudentHttpError(400, "INVALID_RANGE", "Khoảng thời gian thống kê không hợp lệ.");
}

const VALID_GOAL_STATUSES = new Set<DailyGoalStatus>([
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

export interface ValidatedCreateGoalInput {
  goal_date: string;
  title: string;
  subject: string;
  curriculum_id: string | null;
  knowledge_node_id: string | null;
  target_minutes: number;
  target_exercises: number;
}

export function validateCreateGoalInput(rawBody: unknown): ValidatedCreateGoalInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new StudentHttpError(400, "INVALID_PAYLOAD", "Dữ liệu mục tiêu không hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 2 || title.length > 200) {
    throw new StudentHttpError(
      400,
      "INVALID_GOAL_TITLE",
      "Tiêu đề mục tiêu phải từ 2 đến 200 ký tự."
    );
  }

  const subject =
    typeof body.subject === "string" && body.subject.trim()
      ? body.subject.trim().slice(0, 80)
      : "Vật lý";

  let goalDate = new Date().toISOString().slice(0, 10);
  if (typeof body.goalDate === "string" && body.goalDate.trim()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.goalDate.trim())) {
      throw new StudentHttpError(400, "INVALID_GOAL_DATE", "Ngày mục tiêu phải theo định dạng YYYY-MM-DD.");
    }
    goalDate = body.goalDate.trim();
  }

  const targetMinutesRaw =
    body.targetMinutes !== undefined ? Number(body.targetMinutes) : 30;
  if (!Number.isInteger(targetMinutesRaw) || targetMinutesRaw < 5 || targetMinutesRaw > 600) {
    throw new StudentHttpError(
      400,
      "INVALID_TARGET_MINUTES",
      "Thời lượng mục tiêu phải từ 5 đến 600 phút."
    );
  }

  const targetExercisesRaw =
    body.targetExercises !== undefined ? Number(body.targetExercises) : 0;
  if (!Number.isInteger(targetExercisesRaw) || targetExercisesRaw < 0 || targetExercisesRaw > 200) {
    throw new StudentHttpError(
      400,
      "INVALID_TARGET_EXERCISES",
      "Số bài tập mục tiêu phải từ 0 đến 200."
    );
  }

  return {
    goal_date: goalDate,
    title,
    subject,
    curriculum_id: optionalUuid(body.curriculumId, "curriculumId"),
    knowledge_node_id: optionalUuid(body.knowledgeNodeId, "knowledgeNodeId"),
    target_minutes: targetMinutesRaw,
    target_exercises: targetExercisesRaw,
  };
}

export interface ValidatedUpdateGoalInput {
  title?: string;
  subject?: string;
  target_minutes?: number;
  completed_minutes?: number;
  target_exercises?: number;
  completed_exercises?: number;
  status?: DailyGoalStatus;
}

export function validateUpdateGoalInput(rawBody: unknown): ValidatedUpdateGoalInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new StudentHttpError(400, "INVALID_PAYLOAD", "Dữ liệu cập nhật mục tiêu không hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const patch: ValidatedUpdateGoalInput = {};

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || body.title.trim().length < 2 || body.title.trim().length > 200) {
      throw new StudentHttpError(400, "INVALID_GOAL_TITLE", "Tiêu đề mục tiêu phải từ 2 đến 200 ký tự.");
    }
    patch.title = body.title.trim();
  }

  if (body.subject !== undefined) {
    if (typeof body.subject !== "string" || !body.subject.trim() || body.subject.trim().length > 80) {
      throw new StudentHttpError(400, "INVALID_SUBJECT", "Môn học không hợp lệ.");
    }
    patch.subject = body.subject.trim();
  }

  if (body.targetMinutes !== undefined) {
    const val = Number(body.targetMinutes);
    if (!Number.isInteger(val) || val < 5 || val > 600) {
      throw new StudentHttpError(400, "INVALID_TARGET_MINUTES", "Thời lượng mục tiêu phải từ 5 đến 600 phút.");
    }
    patch.target_minutes = val;
  }

  if (body.completedMinutes !== undefined) {
    const val = Number(body.completedMinutes);
    if (!Number.isInteger(val) || val < 0 || val > 1440) {
      throw new StudentHttpError(400, "INVALID_COMPLETED_MINUTES", "Số phút hoàn thành phải từ 0 đến 1440.");
    }
    patch.completed_minutes = val;
  }

  if (body.targetExercises !== undefined) {
    const val = Number(body.targetExercises);
    if (!Number.isInteger(val) || val < 0 || val > 200) {
      throw new StudentHttpError(400, "INVALID_TARGET_EXERCISES", "Số bài tập mục tiêu phải từ 0 đến 200.");
    }
    patch.target_exercises = val;
  }

  if (body.completedExercises !== undefined) {
    const val = Number(body.completedExercises);
    if (!Number.isInteger(val) || val < 0 || val > 500) {
      throw new StudentHttpError(400, "INVALID_COMPLETED_EXERCISES", "Số bài tập đã làm phải từ 0 đến 500.");
    }
    patch.completed_exercises = val;
  }

  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !VALID_GOAL_STATUSES.has(body.status as DailyGoalStatus)) {
      throw new StudentHttpError(400, "INVALID_GOAL_STATUS", "Trạng thái mục tiêu không hợp lệ.");
    }
    patch.status = body.status as DailyGoalStatus;
  }

  if (Object.keys(patch).length === 0) {
    throw new StudentHttpError(400, "EMPTY_UPDATE", "Không có trường hợp lệ để cập nhật.");
  }

  return patch;
}

const VALID_PATH_STATUSES = new Set<LearningPathItemStatus>([
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "SKIPPED",
]);

export function validatePathItemStatus(rawBody: unknown): LearningPathItemStatus {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new StudentHttpError(400, "INVALID_PAYLOAD", "Dữ liệu cập nhật lộ trình không hợp lệ.");
  }
  const status = (rawBody as Record<string, unknown>).status;
  if (typeof status !== "string" || !VALID_PATH_STATUSES.has(status as LearningPathItemStatus)) {
    throw new StudentHttpError(400, "INVALID_PATH_STATUS", "Trạng thái bước học tập không hợp lệ.");
  }
  return status as LearningPathItemStatus;
}

const VALID_SESSION_TYPES = new Set<StudySessionType>([
  "lesson",
  "pomodoro",
  "practice",
  "review",
  "assessment",
]);

export interface ValidatedStartSessionInput {
  curriculumId: string | null;
  knowledgeNodeId: string | null;
  subject: string | null;
  sessionType: StudySessionType;
  clientSessionKey: string | null;
  notes?: string;
}

export function validateStartSessionInput(rawBody: unknown): ValidatedStartSessionInput {
  const body =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};

  const sessionType =
    typeof body.sessionType === "string" && VALID_SESSION_TYPES.has(body.sessionType as StudySessionType)
      ? (body.sessionType as StudySessionType)
      : "lesson";

  const clientSessionKey =
    typeof body.clientSessionKey === "string" && body.clientSessionKey.trim()
      ? body.clientSessionKey.trim().slice(0, 128)
      : null;

  const subject =
    typeof body.subject === "string" && body.subject.trim()
      ? body.subject.trim().slice(0, 80)
      : null;

  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 300)
      : undefined;

  return {
    curriculumId: optionalUuid(body.curriculumId, "curriculumId"),
    knowledgeNodeId: optionalUuid(body.knowledgeNodeId, "knowledgeNodeId"),
    subject,
    sessionType,
    clientSessionKey,
    notes,
  };
}

export interface ValidatedCompleteSessionInput {
  sessionId: string | null;
  clientSessionKey: string | null;
  curriculumId: string | null;
  knowledgeNodeId: string | null;
  subject: string | null;
  sessionType: StudySessionType;
  durationSeconds: number;
  progressPercent?: number;
  notes?: string;
}

export function validateCompleteSessionInput(rawBody: unknown): ValidatedCompleteSessionInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new StudentHttpError(400, "INVALID_PAYLOAD", "Dữ liệu hoàn thành phiên học không hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const durationSeconds = Number(body.durationSeconds);

  if (!Number.isFinite(durationSeconds) || durationSeconds < 30 || durationSeconds > 28800) {
    throw new StudentHttpError(
      400,
      "INVALID_SESSION_DURATION",
      "Thời lượng phiên học hợp lệ phải từ 30 giây đến 8 giờ (28.800 giây)."
    );
  }

  const sessionType =
    typeof body.sessionType === "string" && VALID_SESSION_TYPES.has(body.sessionType as StudySessionType)
      ? (body.sessionType as StudySessionType)
      : "lesson";

  const clientSessionKey =
    typeof body.clientSessionKey === "string" && body.clientSessionKey.trim()
      ? body.clientSessionKey.trim().slice(0, 128)
      : null;

  let progressPercent: number | undefined;
  if (body.progressPercent !== undefined) {
    const p = Number(body.progressPercent);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      throw new StudentHttpError(400, "INVALID_PROGRESS_PERCENT", "Phần trăm tiến độ phải từ 0 đến 100.");
    }
    progressPercent = Math.round(p * 100) / 100;
  }

  return {
    sessionId: optionalUuid(body.sessionId, "sessionId"),
    clientSessionKey,
    curriculumId: optionalUuid(body.curriculumId, "curriculumId"),
    knowledgeNodeId: optionalUuid(body.knowledgeNodeId, "knowledgeNodeId"),
    subject:
      typeof body.subject === "string" && body.subject.trim()
        ? body.subject.trim().slice(0, 80)
        : null,
    sessionType,
    durationSeconds: Math.round(durationSeconds),
    progressPercent,
    notes:
      typeof body.notes === "string" && body.notes.trim()
        ? body.notes.trim().slice(0, 300)
        : undefined,
  };
}
