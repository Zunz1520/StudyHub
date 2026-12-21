import type { Response } from "express";
import { classifyDatabaseError } from "../lib/errorClassifier";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  approveDocument,
  createDocumentViewLink,
  createDocumentRecord,
  createDocumentTextRecord,
  deleteDocument,
  getDocumentById,
  listDocuments,
  rejectDocument,
  revokeDocument,
} from "./service";
import {
  processDocumentExtraction,
  getDocumentExtraction,
  getIngestionJob,
} from "./extractionService";
import {
  validateDocumentTextUploadInput,
  validateDocumentUploadInput,
  validateDocumentsQuery,
} from "./validators";
import { recordAuditLog } from "../admin/auditService";

function sendError(res: Response, err: unknown): void {
  if (err instanceof DiagnosisHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  const classified = classifyDatabaseError(err);
  if (classified) {
    res.status(classified.statusCode).json({
      success: false,
      error: {
        code: classified.code,
        message: classified.message,
      },
    });
    return;
  }

  console.error("Unexpected documents controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred while processing the document request.",
    },
  });
}

function assertAuth(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Verified authentication context is required.");
  }
  return {
    authUser: req.authUser,
    supabase: req.supabaseUserClient,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function withoutStorageLocation(document: Record<string, unknown>) {
  const { storage_bucket: _storageBucket, storage_path: _storagePath, ...safeDocument } = document;
  return safeDocument;
}

export async function listDocumentsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const params = validateDocumentsQuery(req.query as Record<string, unknown>);
    const payload = await listDocuments(supabase, params, authUser.appRole, authUser.id);

    res.status(200).json({
      success: true,
      data: {
        ...payload,
        documents: payload.documents.map(withoutStorageLocation),
      },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getDocumentDetailController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }
    const doc = await getDocumentById(supabase, id, authUser.appRole, authUser.id);

    res.status(200).json({
      success: true,
      data: { document: withoutStorageLocation(doc) },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getDocumentViewController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const view = await createDocumentViewLink(supabase, id, authUser.appRole, authUser.id);
    res.status(200).json({
      success: true,
      data: view,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function uploadDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const file = (req as any).file;
    const meta = validateDocumentUploadInput(req.body || {}, file);

    const document = await createDocumentRecord(supabase, authUser.id, meta, {
      originalname: file.originalname,
      buffer: file.buffer,
      mimetype: file.mimetype,
      size: file.size,
    });

    res.status(201).json({
      success: true,
      data: { document },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function uploadDocumentTextController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const input = validateDocumentTextUploadInput(req.body);
    const result = await createDocumentTextRecord(
      supabase,
      authUser.id,
      {
        title: input.title,
        description: input.description,
        subject: input.subject,
        grade: input.grade,
        textbook_series: input.textbook_series,
        source_type: input.source_type,
        rights_basis: input.rights_basis,
        curriculum_id: input.curriculum_id,
        chapter_id: input.chapter_id,
        lesson_id: input.lesson_id,
      },
      input.content_text
    );

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function approveDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await approveDocument(supabase, id, authUser.id, reason);
    await recordAuditLog(supabase, {
      actorId: authUser.id,
      actorRole: authUser.appRole,
      action: "document.approve",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null },
    });
    res.status(200).json({
      success: true,
      data: { document },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function rejectDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await rejectDocument(supabase, id, authUser.id, reason);
    await recordAuditLog(supabase, {
      actorId: authUser.id,
      actorRole: authUser.appRole,
      action: "document.reject",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null },
    });
    res.status(200).json({
      success: true,
      data: { document },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function revokeDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await revokeDocument(supabase, id, authUser.id, reason);
    await recordAuditLog(supabase, {
      actorId: authUser.id,
      actorRole: authUser.appRole,
      action: "document.revoke",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null },
    });
    res.status(200).json({
      success: true,
      data: { document },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getDocumentStatusController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const doc = await getDocumentById(supabase, id, authUser.appRole, authUser.id);
    res.status(200).json({
      success: true,
      data: {
        id: doc.id,
        permission_status: doc.permission_status,
        processing_status: doc.processing_status,
        permissions: doc.permissions,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function deleteDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const result = await deleteDocument(supabase, id, authUser.appRole, authUser.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}

// Sprint 2 / Step 2: Document Processing & Extraction Controllers
export async function processDocumentController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const result = await processDocumentExtraction(supabase, id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getDocumentExtractionController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid document ID is required.");
    }

    const extraction = await getDocumentExtraction(supabase, id, authUser.appRole, authUser.id);
    res.status(200).json({
      success: true,
      data: { extraction },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getIngestionJobController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const jobId = req.params.jobId;
    if (!jobId || !UUID_REGEX.test(jobId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid job ID is required.");
    }

    const job = await getIngestionJob(supabase, jobId, authUser.appRole);
    res.status(200).json({
      success: true,
      data: { job },
    });
  } catch (err) {
    sendError(res, err);
  }
}
