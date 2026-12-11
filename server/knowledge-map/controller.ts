import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  assertValidUuid,
  optionalUuid,
  parseSubjectFilter,
  StudentHttpError,
} from "../student/validators";
import {
  getKnowledgeMapTopicDetail,
  getStudentKnowledgeMap,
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
  console.error("Knowledge Map controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể tải bản đồ kiến thức." },
  });
}

export async function getKnowledgeMapController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const curriculumId = optionalUuid(req.query.curriculumId, "curriculumId");
    const subject = parseSubjectFilter(req.query.subject);
    const gradeRaw = req.query.grade ? Number(req.query.grade) : null;
    const grade =
      gradeRaw && Number.isInteger(gradeRaw) && gradeRaw >= 6 && gradeRaw <= 12
        ? gradeRaw
        : null;

    const data = await getStudentKnowledgeMap(
      req.supabaseUserClient,
      req.authUser.id,
      { curriculumId, subject, grade }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getKnowledgeMapTopicController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const nodeId = assertValidUuid(req.params.topicId, "topicId");
    const data = await getKnowledgeMapTopicDetail(
      req.supabaseUserClient,
      req.authUser.id,
      nodeId
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}
