import type { VerificationStatus } from "../../src/types/diagnosis";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { canonicalizeSubject } from "../learning/subjectTaxonomy";

export interface DocumentsQueryParams {
  grade?: number;
  subject?: string;
  permission_status?: VerificationStatus | "revoked";
  processing_status?: string;
  search?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "image/png",
  "image/jpeg",
  "image/jpg",
]);

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export function validateDocumentsQuery(query: Record<string, unknown>): DocumentsQueryParams {
  const errors: Record<string, string[]> = {};
  const params: DocumentsQueryParams = {};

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
    if (s) params.subject = canonicalizeSubject(s) || s;
  }

  if (query.permission_status !== undefined) {
    const ps = String(query.permission_status).trim();
    if (
      ![
        "pending_review",
        "approved",
        "rejected",
        "revoked",
        "verified",
        "draft",
        "needs_review",
      ].includes(ps)
    ) {
      errors.permission_status = ["Invalid permission_status value."];
    } else {
      params.permission_status = ps as any;
    }
  }

  if (query.processing_status !== undefined) {
    const prs = String(query.processing_status).trim();
    if (!["pending", "processing", "ready", "completed", "failed", "stopped"].includes(prs)) {
      errors.processing_status = ["Invalid processing_status value."];
    } else {
      params.processing_status = prs;
    }
  }

  if (query.search !== undefined) {
    const sr = String(query.search).trim();
    if (sr) params.search = sr;
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters for documents.",
      errors
    );
  }

  return params;
}

export function validateDocumentUploadInput(
  body: Record<string, unknown>,
  file?: { size: number; mimetype: string; originalname?: string }
) {
  const errors: Record<string, string[]> = {};

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 200) {
    errors.title = ["Title is required (max 200 characters)."];
  }

  const rawSubject = typeof body.subject === "string" ? body.subject.trim() : "";
  const subject = canonicalizeSubject(rawSubject) || rawSubject;
  if (!subject) {
    errors.subject = ["Subject is required."];
  }

  const grade = Number(body.grade);
  if (!Number.isInteger(grade) || grade < 6 || grade > 12) {
    errors.grade = ["Grade must be between 6 and 12."];
  }

  const sourceType =
    typeof body.source_type === "string" ? body.source_type.trim() : "teacher_upload";
  if (
    ![
      "teacher_upload",
      "textbook_pdf",
      "official_curriculum",
      "reference_doc",
      "studyhub_authored",
    ].includes(sourceType)
  ) {
    errors.source_type = ["Invalid source_type value."];
  }

  const rightsBasis =
    typeof body.rights_basis === "string" ? body.rights_basis.trim() : "educational_fair_use";
  if (
    ![
      "public_domain",
      "creative_commons",
      "educational_fair_use",
      "explicit_license",
    ].includes(rightsBasis)
  ) {
    errors.rights_basis = ["Invalid rights_basis value."];
  }

  if (!file) {
    errors.file = ["A document file attachment is required."];
  } else {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      errors.file = [
        `File size exceeds the 20MB limit (received ${(file.size / (1024 * 1024)).toFixed(1)}MB).`,
      ];
    }
    const lowerMime = (file.mimetype || "").toLowerCase();
    const lowerName = (file.originalname || "").toLowerCase();
    const mimeValid =
      ALLOWED_MIME_TYPES.has(lowerMime) ||
      lowerName.endsWith(".pdf") ||
      lowerName.endsWith(".docx") ||
      lowerName.endsWith(".txt") ||
      lowerName.endsWith(".md");
    if (!mimeValid) {
      errors.file = [
        `Unsupported file MIME type '${file.mimetype}'. Allowed: PDF, DOCX, TXT, MD, PNG, JPEG.`,
      ];
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Document upload validation failed.",
      errors
    );
  }

  return {
    title,
    description: typeof body.description === "string" ? body.description.trim() : null,
    subject,
    grade,
    textbook_series:
      typeof body.textbook_series === "string" && body.textbook_series.trim()
        ? body.textbook_series.trim().slice(0, 120)
        : null,
    source_type: sourceType,
    rights_basis: rightsBasis,
    curriculum_id:
      typeof body.curriculum_id === "string" && UUID_REGEX.test(body.curriculum_id)
        ? body.curriculum_id
        : null,
    chapter_id:
      typeof body.chapter_id === "string" && UUID_REGEX.test(body.chapter_id)
        ? body.chapter_id
        : null,
    lesson_id:
      typeof body.lesson_id === "string" && UUID_REGEX.test(body.lesson_id)
        ? body.lesson_id
        : null,
  };
}

export function validateDocumentTextUploadInput(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a valid JSON object.");
  }

  const body = raw as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 200) {
    errors.title = ["Title is required (max 200 characters)."];
  }

  const rawSubject = typeof body.subject === "string" ? body.subject.trim() : "";
  const subject = canonicalizeSubject(rawSubject) || rawSubject;
  if (!subject) {
    errors.subject = ["Subject is required."];
  }

  const grade = Number(body.grade);
  if (!Number.isInteger(grade) || grade < 6 || grade > 12) {
    errors.grade = ["Grade must be between 6 and 12."];
  }

  const sourceType =
    typeof body.source_type === "string" ? body.source_type.trim() : "studyhub_authored";
  if (
    ![
      "teacher_upload",
      "textbook_pdf",
      "official_curriculum",
      "reference_doc",
      "studyhub_authored",
    ].includes(sourceType)
  ) {
    errors.source_type = ["Invalid source_type value."];
  }

  const rightsBasis =
    typeof body.rights_basis === "string" ? body.rights_basis.trim() : "explicit_license";
  if (
    ![
      "public_domain",
      "creative_commons",
      "educational_fair_use",
      "explicit_license",
    ].includes(rightsBasis)
  ) {
    errors.rights_basis = ["Invalid rights_basis value."];
  }

  const contentText = typeof body.content_text === "string" ? body.content_text.trim() : "";
  if (!contentText) {
    errors.content_text = ["content_text is required."];
  } else if (contentText.length > 500_000) {
    errors.content_text = ["content_text exceeds 500,000 characters limit."];
  }

  if (Object.keys(errors).length > 0) {
    throw new DiagnosisHttpError(
      400,
      "VALIDATION_ERROR",
      "Structured text document validation failed.",
      errors
    );
  }

  return {
    title,
    description: typeof body.description === "string" ? body.description.trim() : null,
    subject,
    grade,
    textbook_series:
      typeof body.textbook_series === "string" && body.textbook_series.trim()
        ? body.textbook_series.trim().slice(0, 120)
        : null,
    source_type: sourceType,
    rights_basis: rightsBasis,
    content_text: contentText,
    curriculum_id:
      typeof body.curriculum_id === "string" && UUID_REGEX.test(body.curriculum_id)
        ? body.curriculum_id
        : null,
    chapter_id:
      typeof body.chapter_id === "string" && UUID_REGEX.test(body.chapter_id)
        ? body.chapter_id
        : null,
    lesson_id:
      typeof body.lesson_id === "string" && UUID_REGEX.test(body.lesson_id)
        ? body.lesson_id
        : null,
  };
}

export function validateExtractionEditInput(raw: unknown): { text: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a valid JSON object.");
  }
  const body = raw as Record<string, unknown>;
  const candidate =
    typeof body.normalized_text === "string"
      ? body.normalized_text
      : typeof body.extracted_text === "string"
        ? body.extracted_text
        : typeof body.text === "string"
          ? body.text
          : "";

  const trimmed = candidate.trim();
  if (!trimmed) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Nội dung văn bản trích xuất không được để trống.");
  }
  if (trimmed.length > 500_000) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Nội dung vượt quá giới hạn 500.000 ký tự.");
  }

  return { text: trimmed };
}
