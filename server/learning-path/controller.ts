import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  assertValidUuid,
  optionalUuid,
  parseSubjectFilter,
  StudentHttpError,
  validatePathItemStatus,
} from "../student/validators";
import {
  generatePersonalizedLearningPath,
  getActiveLearningPath,
  updateLearningPathItemStatus,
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
  console.error("Learning Path controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể xử lý yêu cầu lộ trình học tập." },
  });
}

export async function getLearningPathController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const curriculumId = optionalUuid(req.query.curriculumId, "curriculumId");
    const data = await getActiveLearningPath(
      req.supabaseUserClient,
      req.authUser.id,
      curriculumId
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function generateLearningPathController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const curriculumId = optionalUuid(body.curriculumId ?? req.query.curriculumId, "curriculumId");
    const subject = parseSubjectFilter(body.subject ?? req.query.subject);
    const gradeRaw = body.grade ? Number(body.grade) : null;
    const grade =
      gradeRaw && Number.isInteger(gradeRaw) && gradeRaw >= 6 && gradeRaw <= 12
        ? gradeRaw
        : null;

    const data = await generatePersonalizedLearningPath(
      req.supabaseUserClient,
      req.authUser.id,
      { curriculumId, subject, grade }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function updateLearningPathItemController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const itemId = assertValidUuid(req.params.itemId, "itemId");
    const status = validatePathItemStatus(req.body);
    const data = await updateLearningPathItemStatus(
      req.supabaseUserClient,
      req.authUser.id,
      itemId,
      status
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}
