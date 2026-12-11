import type { Response } from "express";
import { classifyDatabaseError } from "../lib/errorClassifier";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  createLearningResource,
  deleteLearningResource,
  listLearningResources,
  updateLearningResource,
  verifyLearningResourceUrl,
} from "./service";
import {
  validateLearningResourceInput,
  validateResourcesQuery,
  validateVerifyUrlInput,
} from "./validators";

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

  console.error("Unexpected learning resources controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred while processing the learning resources request.",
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

export async function verifyUrlLearningResourceController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const input = validateVerifyUrlInput(req.body);
    const verification = await verifyLearningResourceUrl(supabase, input);

    res.status(200).json({
      success: true,
      data: { verification },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getLearningResourcesController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const params = validateResourcesQuery(req.query as Record<string, unknown>);
    const payload = await listLearningResources(supabase, params, authUser.appRole);

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function createLearningResourceController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const input = validateLearningResourceInput(req.body);
    const resource = await createLearningResource(supabase, input);

    res.status(201).json({
      success: true,
      data: { resource },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function updateLearningResourceController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Resource ID is required.");
    }
    const input = validateLearningResourceInput(req.body);
    const resource = await updateLearningResource(supabase, id, input);

    res.status(200).json({
      success: true,
      data: { resource },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function deleteLearningResourceController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Resource ID is required.");
    }
    const result = await deleteLearningResource(supabase, id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}
