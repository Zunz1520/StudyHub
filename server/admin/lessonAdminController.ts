import type { Response } from "express";
import { createAdminServiceClient, type AuthenticatedRequest } from "../middleware/auth";
import type { AdminActor } from "./adminService";
import { LearningHttpError, assertValidUuid } from "../learning/contentValidator";
import {
  createAdminLesson,
  getAdminLessonDetail,
  listAdminLessons,
  reviewOrPublishAdminLesson,
  submitLessonForReview,
  updateAdminLesson,
} from "./lessonAdminService";

function assertAdminLessonActor(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new LearningHttpError(401, "UNAUTHORIZED", "Yêu cầu xác thực phiên đăng nhập hợp lệ.");
  }
  const actor: AdminActor = {
    id: req.authUser.id,
    role: req.authUser.appRole,
    email: req.authUser.email,
  };
  const dbClient = createAdminServiceClient() ?? req.supabaseUserClient;
  return { actor, dbClient };
}

function sendLessonAdminError(res: Response, err: unknown): void {
  if (err instanceof LearningHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }
  const message = err instanceof Error ? err.message : "Lỗi xử lý quản lý bài học.";
  console.error("Admin lesson controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message },
  });
}

export async function listAdminLessonsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAdminLessonActor(req);
    const curriculumId =
      typeof req.query.curriculumId === "string" && req.query.curriculumId.trim()
        ? assertValidUuid(req.query.curriculumId, "curriculumId")
        : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const data = await listAdminLessons(dbClient, { curriculumId, status, search });
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function getAdminLessonDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const data = await getAdminLessonDetail(dbClient, id);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function createAdminLessonController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const data = await createAdminLesson(dbClient, actor, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function updateAdminLessonController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const data = await updateAdminLesson(dbClient, actor, id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function submitAdminLessonReviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;
    const data = await submitLessonForReview(dbClient, actor, id, note);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function approveAdminLessonController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const decision =
      req.body?.decision === "request_changes" ? "request_changes" : "approve";
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;
    const data = await reviewOrPublishAdminLesson(dbClient, actor, id, decision, note);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function publishAdminLessonController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;
    const data = await reviewOrPublishAdminLesson(dbClient, actor, id, "publish", note);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}

export async function revokeAdminLessonController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { actor, dbClient } = assertAdminLessonActor(req);
    const id = assertValidUuid(req.params.id, "id");
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;
    const data = await reviewOrPublishAdminLesson(dbClient, actor, id, "revoke", note);
    res.json({ success: true, data });
  } catch (err) {
    sendLessonAdminError(res, err);
  }
}
