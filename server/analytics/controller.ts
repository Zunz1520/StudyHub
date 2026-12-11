import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  parseStudyRangeDays,
  parseSubjectFilter,
  StudentHttpError,
} from "../student/validators";
import {
  getActivityAnalytics,
  getAnalyticsOverview,
  getAssessmentAnalytics,
  getStudyTimeAnalytics,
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
  console.error("Analytics controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể tải dữ liệu phân tích học tập." },
  });
}

export async function getAnalyticsOverviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const rangeDays = parseStudyRangeDays(req.query.range);
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const data = await getAnalyticsOverview(
      req.supabaseUserClient,
      req.authUser.id,
      { rangeDays, subjectFilter }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getStudyTimeAnalyticsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const rangeDays = parseStudyRangeDays(req.query.range);
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const data = await getStudyTimeAnalytics(
      req.supabaseUserClient,
      req.authUser.id,
      { rangeDays, subjectFilter }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getAssessmentAnalyticsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const data = await getAssessmentAnalytics(
      req.supabaseUserClient,
      req.authUser.id,
      { subjectFilter }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getActivityAnalyticsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const data = await getActivityAnalytics(
      req.supabaseUserClient,
      req.authUser.id,
      { subjectFilter }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}
