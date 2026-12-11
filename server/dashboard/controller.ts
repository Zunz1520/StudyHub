import type { Response } from "express";
import { createAdminServiceClient, type AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  optionalUuid,
  parseSubjectFilter,
  StudentHttpError,
  validateCompleteSessionInput,
  validateStartSessionInput,
} from "../student/validators";
import {
  applyVerifiedProfileReward,
  validateProfileRewardInput,
} from "../student/profileRewardService";
import {
  completeStudySession,
  getStudentDashboardOverview,
  getStudentRecentActivity,
  startStudySession,
} from "./service";

function handleError(res: Response, err: unknown) {
  if (err instanceof StudentHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }
  const classified = classifyDatabaseError(err);
  if (classified) {
    res.status(classified.statusCode).json({
      success: false,
      error: { code: classified.code, message: classified.message },
    });
    return;
  }
  console.error("Dashboard controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể tải bảng điều khiển học sinh." },
  });
}

export async function getDashboardOverviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const curriculumId = optionalUuid(req.query.curriculumId, "curriculumId");
    const data = await getStudentDashboardOverview(
      req.supabaseUserClient,
      {
        id: req.authUser.id,
        email: req.authUser.email,
        userMetadata: req.authUser.userMetadata,
      },
      { subjectFilter, curriculumId }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getRecentActivityController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const data = await getStudentRecentActivity(
      req.supabaseUserClient,
      req.authUser.id
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function startStudySessionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const input = validateStartSessionInput(req.body);
    const data = await startStudySession(
      req.supabaseUserClient,
      req.authUser.id,
      input
    );
    res.status(201).json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function completeStudySessionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const input = validateCompleteSessionInput(req.body);
    const data = await completeStudySession(
      req.supabaseUserClient,
      req.authUser.id,
      input
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function recordProfileRewardController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }

    const serviceClient = createAdminServiceClient();
    if (!serviceClient) {
      throw new StudentHttpError(
        503,
        "SERVICE_ROLE_REQUIRED",
        "Chức năng cập nhật tiến độ học tập trên máy chủ yêu cầu SUPABASE_SERVICE_ROLE_KEY hợp lệ."
      );
    }

    const validated = validateProfileRewardInput(req.body);
    const data = await applyVerifiedProfileReward(
      serviceClient,
      {
        id: req.authUser.id,
        email: req.authUser.email,
        userMetadata: req.authUser.userMetadata,
      },
      validated
    );

    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

