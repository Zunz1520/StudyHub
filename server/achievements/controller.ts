import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import { StudentHttpError } from "../student/validators";
import {
  listAchievementsWithProgress,
  listUnlockedAchievements,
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
  console.error("Achievements controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể xử lý yêu cầu thành tích." },
  });
}

export async function listAchievementsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const data = await listAchievementsWithProgress(
      req.supabaseUserClient,
      req.authUser.id
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function listUnlockedAchievementsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const data = await listUnlockedAchievements(
      req.supabaseUserClient,
      req.authUser.id
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}
