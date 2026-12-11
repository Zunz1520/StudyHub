import type {
  EducationLevel,
  ResourceType,
  VerificationStatus,
} from "../../src/types/diagnosis";
import { DiagnosisHttpError } from "../diagnosis/validators";

export interface ResourcesQueryParams {
  education_level?: EducationLevel;
  grade?: number;
  subject?: string;
  textbook_series?: string;
  lesson_id?: string;
  source_name?: string;
  verification_status?: VerificationStatus;
  search?: string;
}

export interface UpsertLearningResourceInput {
  lesson_id: string;
  source_name: string;
  source_url: string;
  resource_type: ResourceType;
  verification_status: VerificationStatus;
  usage_notes?: string | null;
  skip_remote_verification?: boolean;
}

export interface VerifyUrlInput {
  url: string;
  lesson_id?: string;
  subject?: string;
  grade?: number;
  lesson_title?: string;
  source_name?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateResourcesQuery(query: Record<string, unknown>): ResourcesQueryParams {
  const errors: Record<string, string[]> = {};
  const params: ResourcesQueryParams = {};

  if (query.education_level !== undefined) {
    const el = String(query.education_level).trim();
    if (el !== "middle_school" && el !== "high_school") {
      errors.education_level = ["education_level must be 'middle_school' or 'high_school'."];
    } else {
      params.education_level = el;
    }
  }

  if (query.grade !== undefined) {
    const g = Number(query.grade);
    if (!Number.isInteger(g) || g < 6 || g > 12) {
      errors.grade = ["grade must be an integer between 6 and 12."];
    } else {
      params.grade = g;
    }
  }

  if (query.subject !== undefined) {
    const s = String(query.subject).trim();
    if (s) params.subject = s;
  }

  if (query.textbook_series !== undefined) {
    const tb = String(query.textbook_series).trim();
    if (tb) params.textbook_series = tb;
  }

  if (query.lesson_id !== undefined) {
    const lid = String(query.lesson_id).trim();
    if (!UUID_REGEX.test(lid)) {
      errors.lesson_id = ["lesson_id must be a valid UUID."];
    } else {
      params.lesson_id = lid;
    }
  }

  if (query.source_name !== undefined) {
    const sn = String(query.source_name).trim();
    if (sn) params.source_name = sn;
  }

  if (query.verification_status !== undefined) {
    const vs = String(query.verification_status).trim();
    if (vs !== "verified" && vs !== "needs_review" && vs !== "draft") {
      errors.verification_status = ["verification_status must be 'verified', 'needs_review', or 'draft'."];
    } else {
      params.verification_status = vs as VerificationStatus;
    }
  }

  if (query.search !== undefined) {
    const sr = String(query.search).trim();
    if (sr) params.search = sr;
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid query parameters for learning resources.", errors);
  }

  return params;
}

export function validateVerifyUrlInput(raw: unknown): VerifyUrlInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a valid JSON object.");
  }

  const body = raw as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url || url.length > 1000) {
    errors.url = ["url is required (max 1000 characters)."];
  }

  let lesson_id: string | undefined;
  if (typeof body.lesson_id === "string" && body.lesson_id.trim()) {
    if (!UUID_REGEX.test(body.lesson_id.trim())) {
      errors.lesson_id = ["lesson_id must be a valid UUID."];
    } else {
      lesson_id = body.lesson_id.trim();
    }
  }

  let grade: number | undefined;
  if (body.grade !== undefined && body.grade !== null && body.grade !== "") {
    const parsedGrade = Number(body.grade);
    if (!Number.isInteger(parsedGrade) || parsedGrade < 6 || parsedGrade > 12) {
      errors.grade = ["grade must be an integer between 6 and 12."];
    } else {
      grade = parsedGrade;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid URL verification payload.", errors);
  }

  return {
    url,
    lesson_id,
    subject: typeof body.subject === "string" && body.subject.trim() ? body.subject.trim() : undefined,
    grade,
    lesson_title:
      typeof body.lesson_title === "string" && body.lesson_title.trim()
        ? body.lesson_title.trim()
        : undefined,
    source_name:
      typeof body.source_name === "string" && body.source_name.trim()
        ? body.source_name.trim()
        : undefined,
  };
}

export function validateLearningResourceInput(raw: unknown): UpsertLearningResourceInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a valid JSON object.");
  }

  const body = raw as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const lesson_id = typeof body.lesson_id === "string" ? body.lesson_id.trim() : "";
  if (!UUID_REGEX.test(lesson_id)) {
    errors.lesson_id = ["lesson_id is required and must be a valid UUID."];
  }

  const source_name = typeof body.source_name === "string" ? body.source_name.trim() : "";
  if (!source_name || source_name.length > 120) {
    errors.source_name = ["source_name is required (max 120 characters)."];
  }

  const source_url = typeof body.source_url === "string" ? body.source_url.trim() : "";
  if (!source_url || source_url.length > 512) {
    errors.source_url = ["source_url is required (max 512 characters)."];
  } else {
    try {
      const parsed = new URL(source_url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        errors.source_url = ["source_url must start with http:// or https://."];
      }
    } catch {
      errors.source_url = ["source_url must be a valid HTTP or HTTPS URL."];
    }
  }

  const resource_type = (typeof body.resource_type === "string" ? body.resource_type.trim() : "textbook_solution") as ResourceType;
  if (!["textbook_solution", "video_lecture", "practice_quiz", "reference_article"].includes(resource_type)) {
    errors.resource_type = ["Invalid resource_type value."];
  }

  const verification_status = (typeof body.verification_status === "string" ? body.verification_status.trim() : "needs_review") as VerificationStatus;
  if (!["verified", "needs_review", "draft"].includes(verification_status)) {
    errors.verification_status = ["Invalid verification_status value."];
  }

  let usage_notes: string | null = null;
  if (body.usage_notes !== undefined && body.usage_notes !== null) {
    if (typeof body.usage_notes !== "string" || body.usage_notes.length > 500) {
      errors.usage_notes = ["usage_notes must be a string (max 500 characters)."];
    } else {
      usage_notes = body.usage_notes.trim() || null;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Validation failed for learning resource input.", errors);
  }

  return {
    lesson_id,
    source_name,
    source_url,
    resource_type,
    verification_status,
    usage_notes,
    skip_remote_verification: body.skip_remote_verification === true,
  };
}
