import type { Response } from "express";
import { classifyDatabaseError } from "../lib/errorClassifier";
import { createAdminServiceClient, type AuthenticatedRequest } from "../middleware/auth";
import {
  DiagnosisHttpError,
  validateCreateCurriculum,
  validateCreateKnowledgeNode,
  validateUpdateKnowledgeNode,
  validateUpdateNodePrerequisites,
  validateUpsertLearningObjective,
} from "../diagnosis/validators";
import {
  createCurriculum,
  createKnowledgeNode,
  replaceNodePrerequisites,
  updateKnowledgeNode,
  upsertLearningObjective,
} from "../diagnosis/service";
import {
  approveDocument,
  createDocumentRecord,
  createDocumentTextRecord,
  rejectDocument,
  revokeDocument,
} from "../documents/service";
import {
  validateDocumentTextUploadInput,
  validateDocumentUploadInput,
  validateExtractionEditInput,
} from "../documents/validators";
import { verifyExternalUrl } from "../resources/urlVerifier";
import { validateVerifyUrlInput } from "../resources/validators";
import { computeSubjectReadinessMatrix } from "./readinessService";
import { getLiveSystemHealth, getSystemArchitectureStatus } from "../system/service";
import { listAuditLogs, recordAuditLog } from "./auditService";
import {
  assignAdminUserRole,
  getAdminOverview,
  getAdminUserDetail,
  getRbacOverview,
  listAdminUsers,
  updateAdminUserProfile,
  type AdminActor,
  type OverviewTimeRange,
} from "./adminService";
import {
  createAdminExternalLink,
  createAdminQuestion,
  deleteAdminExternalLink,
  deleteAdminKnowledgeNodeSafely,
  enqueueAdminDocumentIngestion,
  editAdminDocumentExtraction,
  getAdminCurriculumNodes,
  getAdminCurriculumOverview,
  getAdminDocumentDetail,
  getAdminQuestionDetail,
  listAdminDocuments,
  listAdminExternalLinks,
  listAdminQuestions,
  reverifyOrUpdateAdminExternalLink,
  retryAdminDocumentIngestion,
  reviewAdminQuestion,
  triggerAdminDocumentEmbedding,
  updateAdminCurriculum,
  updateAdminQuestion,
} from "./contentAdminService";
import {
  activateAiPromptVersion,
  createAiPromptVersion,
  getAiAdminOverview,
  updateAiSystemSettings,
} from "./aiAdminService";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertAuth(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Yêu cầu xác thực phiên đăng nhập hợp lệ.");
  }
  const actor: AdminActor = {
    id: req.authUser.id,
    role: req.authUser.appRole,
    email: req.authUser.email,
  };
  const adminClient = createAdminServiceClient();
  const dbClient = adminClient ?? req.supabaseUserClient;
  return {
    actor,
    authUser: req.authUser,
    userClient: req.supabaseUserClient,
    adminClient,
    dbClient,
  };
}

function sendAdminError(res: Response, err: unknown): void {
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

  console.error("[AdminController] Unexpected error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Đã xảy ra lỗi nội bộ khi xử lý yêu cầu quản trị.",
    },
  });
}

function assertUuid(id: string | undefined, label = "ID"): string {
  if (!id || !UUID_REGEX.test(id)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", `${label} không đúng định dạng UUID.`);
  }
  return id;
}

export async function getAdminOverviewController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const rawRange = typeof req.query.range === "string" ? req.query.range.trim() : "30d";
    const range: OverviewTimeRange =
      rawRange === "7d" || rawRange === "all" ? rawRange : "30d";
    const data = await getAdminOverview(dbClient, range);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function listAdminUsersController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const page = Number(req.query.page ?? 1) || 1;
    const pageSize = Number(req.query.pageSize ?? 20) || 20;
    const data = await listAdminUsers(dbClient, {
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      role: typeof req.query.role === "string" ? req.query.role : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      page,
      pageSize,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminUserDetailController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "User ID");
    const data = await getAdminUserDetail(dbClient, id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAdminUserController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "User ID");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const user = await updateAdminUserProfile(dbClient, actor, id, {
      full_name: typeof body.full_name === "string" ? body.full_name : undefined,
      account_status: body.account_status,
      status_reason: body.status_reason,
    });
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getRbacOverviewController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor } = assertAuth(req);
    res.status(200).json({ success: true, data: getRbacOverview(actor.role) });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function assignUserRoleController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "User ID");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (typeof body.role !== "string" || !body.role.trim()) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Trường role là bắt buộc.");
    }
    const result = await assignAdminUserRole(
      dbClient,
      actor,
      id,
      body.role,
      typeof body.reason === "string" ? body.reason : undefined
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminCurriculumOverviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await getAdminCurriculumOverview(dbClient);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function createAdminCurriculumController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const validated = validateCreateCurriculum(req.body);
    const curriculum = await createCurriculum(dbClient, validated);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "curriculum.create",
      resourceType: "curriculum",
      resourceId: curriculum.id,
      metadata: { title: curriculum.title, subject: curriculum.subject, grade: curriculum.grade },
    });
    res.status(201).json({ success: true, data: { curriculum } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAdminCurriculumController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Curriculum ID");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const curriculum = await updateAdminCurriculum(dbClient, actor, id, body);
    res.status(200).json({ success: true, data: { curriculum } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminCurriculumNodesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Curriculum ID");
    const data = await getAdminCurriculumNodes(dbClient, id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function createAdminNodeController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const validated = validateCreateKnowledgeNode(req.body);
    const node = await createKnowledgeNode(dbClient, validated);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "curriculum.node_create",
      resourceType: "knowledge_node",
      resourceId: node.id,
      metadata: { code: node.code, title: node.title },
    });
    res.status(201).json({ success: true, data: { node } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAdminNodeController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Knowledge Node ID");
    const validated = validateUpdateKnowledgeNode(req.body);
    const node = await updateKnowledgeNode(dbClient, id, validated);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "curriculum.node_update",
      resourceType: "knowledge_node",
      resourceId: id,
      metadata: { title: node.title, status: node.verification_status },
    });
    res.status(200).json({ success: true, data: { node } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function deleteAdminNodeController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Knowledge Node ID");
    const result = await deleteAdminKnowledgeNodeSafely(dbClient, actor, id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAdminNodePrerequisitesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Knowledge Node ID");
    const edges = validateUpdateNodePrerequisites(req.body);
    const updated = await replaceNodePrerequisites(dbClient, id, edges);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "curriculum.prerequisites_update",
      resourceType: "knowledge_node",
      resourceId: id,
      metadata: { prerequisiteCount: edges.length },
    });
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function upsertAdminNodeObjectiveController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Knowledge Node ID");
    const validated = validateUpsertLearningObjective(req.body);
    const updated = await upsertLearningObjective(dbClient, id, validated);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "curriculum.objective_upsert",
      resourceType: "knowledge_node",
      resourceId: id,
      metadata: { objectiveCode: validated.code },
    });
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function listAdminDocumentsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await listAdminDocuments(dbClient, {
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      permissionStatus:
        typeof req.query.permission_status === "string" ? req.query.permission_status : undefined,
      processingStatus:
        typeof req.query.processing_status === "string" ? req.query.processing_status : undefined,
      grade: req.query.grade ? Number(req.query.grade) : undefined,
      subject: typeof req.query.subject === "string" ? req.query.subject : undefined,
      page: Number(req.query.page ?? 1) || 1,
      pageSize: Number(req.query.pageSize ?? 20) || 20,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminDocumentDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const data = await getAdminDocumentDetail(dbClient, id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function approveAdminDocumentController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await approveDocument(dbClient, id, actor.id, reason);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "document.approve",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null },
    });
    res.status(200).json({ success: true, data: { document } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function rejectAdminDocumentController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await rejectDocument(dbClient, id, actor.id, reason);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "document.reject",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null },
    });
    res.status(200).json({ success: true, data: { document } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function revokeAdminDocumentController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : undefined;
    const document = await revokeDocument(dbClient, id, actor.id, reason);
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "document.revoke",
      resourceType: "document",
      resourceId: id,
      metadata: { reason: reason ?? null, ragInvalidated: true },
    });
    res.status(200).json({ success: true, data: { document } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function retryAdminDocumentIngestionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient, userClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const result = await retryAdminDocumentIngestion(userClient, dbClient, actor, id);
    res.status(202).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function enqueueAdminDocumentIngestionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient, userClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const idempotencyKey = req.get("Idempotency-Key");
    const result = await enqueueAdminDocumentIngestion(
      userClient,
      dbClient,
      actor,
      id,
      idempotencyKey
    );
    res.status(202).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getSubjectReadinessController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await computeSubjectReadinessMatrix(dbClient);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function uploadAdminDocumentController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const file = (req as any).file;
    const meta = validateDocumentUploadInput(req.body || {}, file);
    const document = await createDocumentRecord(dbClient, actor.id, meta, {
      originalname: file.originalname,
      buffer: file.buffer,
      mimetype: file.mimetype,
      size: file.size,
    });
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "document.upload",
      resourceType: "document",
      resourceId: document.id,
      metadata: { title: document.title, subject: document.subject, grade: document.grade },
    });
    res.status(201).json({ success: true, data: { document } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function uploadAdminDocumentTextController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const input = validateDocumentTextUploadInput(req.body);
    const result = await createDocumentTextRecord(
      dbClient,
      actor.id,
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
    await recordAuditLog(dbClient, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "document.upload_text",
      resourceType: "document",
      resourceId: result.document.id,
      metadata: {
        title: result.document.title,
        subject: result.document.subject,
        qualityPassed: result.qualityReport.qualityPassed,
      },
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function editAdminDocumentExtractionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const { text } = validateExtractionEditInput(req.body);
    const result = await editAdminDocumentExtraction(dbClient, actor, id, text);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function embedAdminDocumentController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Document ID");
    const result = await triggerAdminDocumentEmbedding(dbClient, actor, id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function listAdminExternalLinksController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await listAdminExternalLinks(dbClient, {
      subject: typeof req.query.subject === "string" ? req.query.subject : undefined,
      grade: req.query.grade ? Number(req.query.grade) : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function verifyAdminExternalUrlController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    assertAuth(req);
    const input = validateVerifyUrlInput(req.body);
    const verification = await verifyExternalUrl(input.url, {
      subject: input.subject,
      grade: input.grade,
      lessonTitle: input.lesson_title,
      expectedSourceName: input.source_name,
    });
    res.status(200).json({ success: true, data: { verification } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function createAdminExternalLinkController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const url = typeof body.url === "string" ? body.url.trim() : "";
    const source_name = typeof body.source_name === "string" ? body.source_name.trim() : "";
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const grade = Number(body.grade ?? 10);

    if (!title || !url || !source_name || !subject || !Number.isInteger(grade) || grade < 6 || grade > 12) {
      throw new DiagnosisHttpError(
        400,
        "VALIDATION_ERROR",
        "Vui lòng nhập đầy đủ tiêu đề, URL, tên nguồn, môn học và khối lớp (6-12)."
      );
    }

    const result = await createAdminExternalLink(dbClient, actor, {
      title,
      url,
      source_name,
      subject,
      grade,
      curriculum_id: typeof body.curriculum_id === "string" && UUID_REGEX.test(body.curriculum_id) ? body.curriculum_id : null,
      lesson_id: typeof body.lesson_id === "string" && UUID_REGEX.test(body.lesson_id) ? body.lesson_id : null,
      description: typeof body.description === "string" ? body.description : null,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function reverifyAdminExternalLinkController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "External Link ID");
    const action = req.body?.action === "revoke" ? "revoke" : "verify";
    const tableHint =
      req.body?.table === "learning_resources" || req.body?.table === "document_external_links"
        ? req.body.table
        : undefined;
    const result = await reverifyOrUpdateAdminExternalLink(dbClient, actor, id, action, tableHint);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function deleteAdminExternalLinkController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "External Link ID");
    const result = await deleteAdminExternalLink(dbClient, actor, id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function listAdminQuestionsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await listAdminQuestions(dbClient, {
      curriculumId: typeof req.query.curriculumId === "string" ? req.query.curriculumId : undefined,
      knowledgeNodeId:
        typeof req.query.knowledgeNodeId === "string" ? req.query.knowledgeNodeId : undefined,
      questionType: typeof req.query.questionType === "string" ? req.query.questionType : undefined,
      cognitiveLevel:
        typeof req.query.cognitiveLevel === "string" ? req.query.cognitiveLevel : undefined,
      reviewStatus: typeof req.query.reviewStatus === "string" ? req.query.reviewStatus : undefined,
      originType: typeof req.query.originType === "string" ? req.query.originType : undefined,
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      page: Number(req.query.page ?? 1) || 1,
      pageSize: Number(req.query.pageSize ?? 20) || 20,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminQuestionDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userClient, adminClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Question ID");
    const data = await getAdminQuestionDetail(userClient, adminClient, id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function createAdminQuestionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, userClient, adminClient } = assertAuth(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    assertUuid(body.curriculum_id, "Curriculum ID");
    assertUuid(body.knowledge_node_id, "Knowledge Node ID");
    const question = await createAdminQuestion(userClient, adminClient, actor, body);
    res.status(201).json({ success: true, data: { question } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAdminQuestionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, userClient, adminClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Question ID");
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const question = await updateAdminQuestion(userClient, adminClient, actor, id, body);
    res.status(200).json({ success: true, data: { question } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function reviewAdminQuestionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, userClient, adminClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Question ID");
    const decision = req.body?.decision;
    if (
      decision !== "approve" &&
      decision !== "reject" &&
      decision !== "publish" &&
      decision !== "unpublish"
    ) {
      throw new DiagnosisHttpError(
        400,
        "VALIDATION_ERROR",
        "decision phải là một trong: approve, reject, publish, unpublish."
      );
    }
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;
    const question = await reviewAdminQuestion(userClient, adminClient, actor, id, decision, note);
    res.status(200).json({ success: true, data: { question } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAiAdminOverviewController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await getAiAdminOverview(dbClient);
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function createAiPromptVersionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const prompt = await createAiPromptVersion(dbClient, actor, body);
    res.status(201).json({ success: true, data: { prompt } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function activateAiPromptVersionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const id = assertUuid(req.params.id, "Prompt Version ID");
    const prompt = await activateAiPromptVersion(dbClient, actor, id);
    res.status(200).json({ success: true, data: { prompt } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function updateAiSystemSettingsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAuth(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const settings = await updateAiSystemSettings(dbClient, actor, body);
    res.status(200).json({ success: true, data: { settings } });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function listAuditLogsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const data = await listAuditLogs(dbClient, {
      action: typeof req.query.action === "string" ? req.query.action : undefined,
      resourceType: typeof req.query.resourceType === "string" ? req.query.resourceType : undefined,
      actorId: typeof req.query.actorId === "string" ? req.query.actorId : undefined,
      result: typeof req.query.result === "string" ? req.query.result : undefined,
      from: typeof req.query.from === "string" ? req.query.from : undefined,
      to: typeof req.query.to === "string" ? req.query.to : undefined,
      page: Number(req.query.page ?? 1) || 1,
      pageSize: Number(req.query.pageSize ?? 25) || 25,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    sendAdminError(res, err);
  }
}

export async function getAdminSystemHealthController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAuth(req);
    const [health, architecture] = await Promise.all([
      getLiveSystemHealth(dbClient),
      getSystemArchitectureStatus(dbClient),
    ]);
    res.status(200).json({
      success: true,
      data: {
        health,
        architecture,
      },
    });
  } catch (err) {
    sendAdminError(res, err);
  }
}
