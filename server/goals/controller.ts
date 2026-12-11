import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  assertValidUuid,
  StudentHttpError,
  validateCreateGoalInput,
  validateUpdateGoalInput,
} from "../student/validators";
import {
  createDailyGoal,
  deleteDailyGoal,
  listDailyGoals,
  updateDailyGoal,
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
  console.error("Goals controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể xử lý yêu cầu mục tiêu hằng ngày." },
  });
}

export async function listGoalsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const data = await listDailyGoals(req.supabaseUserClient, req.authUser.id);
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function createGoalController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const input = validateCreateGoalInput(req.body);
    const created = await createDailyGoal(
      req.supabaseUserClient,
      req.authUser.id,
      input
    );
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    handleError(res, err);
  }
}

export async function updateGoalController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const goalId = assertValidUuid(req.params.id, "id");
    const patch = validateUpdateGoalInput(req.body);
    const updated = await updateDailyGoal(
      req.supabaseUserClient,
      req.authUser.id,
      goalId,
      patch
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    handleError(res, err);
  }
}

export async function deleteGoalController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const goalId = assertValidUuid(req.params.id, "id");
    const deleted = await deleteDailyGoal(
      req.supabaseUserClient,
      req.authUser.id,
      goalId
    );
    res.json({ success: true, data: deleted });
  } catch (err) {
    handleError(res, err);
  }
}
