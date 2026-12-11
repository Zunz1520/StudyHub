import type { Response } from "express";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  ensureUserProfileExists,
  type AuthenticatedRequest,
} from "../middleware/auth";
import {
  confirmCurriculumImport,
  createCurriculum,
  createKnowledgeNode,
  getDiagnosisDashboardSummary,
  getKnowledgeNodeDetail,
  getStudentLearningProfile,
  getVerifiedAuthSessionSummary,
  listCurricula,
  listCurriculumPrerequisites,
  listKnowledgeNodes,
  previewCurriculumImport,
  reorderKnowledgeNodes,
  replaceNodePrerequisites,
  updateKnowledgeNode,
  upsertLearningObjective,
  upsertStudentLearningProfile,
} from "./service";
import {
  listAssessments,
  getAssessmentDetail,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  getAssessmentResult,
} from "./assessmentService";
import {
  DiagnosisHttpError,
  validateCreateCurriculum,
  validateCreateKnowledgeNode,
  validateCurriculaQuery,
  validateCurriculumImportBody,
  validateDashboardSummaryQuery,
  validateKnowledgeNodesQuery,
  validateReorderKnowledgeNodes,
  validateStudentProfileUpsert,
  validateUpdateKnowledgeNode,
  validateUpdateNodePrerequisites,
  validateUpsertLearningObjective,
  validateUuidParam,
} from "./validators";

function sendDiagnosisError(res: Response, err: unknown): void {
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

  console.error("Unexpected diagnosis controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message:
        "An unexpected error occurred while processing the diagnosis request.",
    },
  });
}

function assertAuth(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new DiagnosisHttpError(
      401,
      "UNAUTHORIZED",
      "Verified authentication context is required."
    );
  }
  return {
    authUser: req.authUser,
    supabase: req.supabaseUserClient,
  };
}

export async function getAuthSessionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    if (
      req.query &&
      ("user_id" in req.query || "userId" in req.query || "id" in req.query)
    ) {
      throw new DiagnosisHttpError(
        400,
        "VALIDATION_ERROR",
        "Client-supplied user identifiers are not permitted; identity is derived from your verified token."
      );
    }

    const payload = await getVerifiedAuthSessionSummary(
      supabase,
      authUser,
      ensureUserProfileExists
    );

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getCurriculaController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    const filters = validateCurriculaQuery(
      req.query as Record<string, unknown>
    );
    const payload = await listCurricula(supabase, filters, authUser.appRole);

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getKnowledgeNodesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    const params = validateKnowledgeNodesQuery(
      req.query as Record<string, unknown>
    );
    const payload = await listKnowledgeNodes(
      supabase,
      params,
      authUser.appRole
    );

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getKnowledgeNodeDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const nodeId = validateUuidParam(req.params.nodeId, "nodeId");
    const payload = await getKnowledgeNodeDetail(
      supabase,
      nodeId,
      authUser.appRole
    );

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getCurriculumPrerequisitesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const curriculumId = validateUuidParam(
      req.params.curriculumId,
      "curriculumId"
    );
    const payload = await listCurriculumPrerequisites(supabase, curriculumId);

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function createCurriculumController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const input = validateCreateCurriculum(req.body);
    const curriculum = await createCurriculum(supabase, input);

    res.status(201).json({
      success: true,
      data: { curriculum },
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function createKnowledgeNodeController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const input = validateCreateKnowledgeNode(req.body);
    const node = await createKnowledgeNode(supabase, input);

    res.status(201).json({
      success: true,
      data: { node },
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function updateKnowledgeNodeController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const nodeId = validateUuidParam(req.params.nodeId, "nodeId");
    const input = validateUpdateKnowledgeNode(req.body);
    const node = await updateKnowledgeNode(supabase, nodeId, input);

    res.status(200).json({
      success: true,
      data: { node },
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function reorderKnowledgeNodesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const input = validateReorderKnowledgeNodes(req.body);
    const result = await reorderKnowledgeNodes(supabase, input);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function updateNodePrerequisitesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const nodeId = validateUuidParam(req.params.nodeId, "nodeId");
    const edges = validateUpdateNodePrerequisites(req.body);
    const result = await replaceNodePrerequisites(supabase, nodeId, edges);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function upsertLearningObjectiveController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const nodeId = validateUuidParam(req.params.nodeId, "nodeId");
    const input = validateUpsertLearningObjective(req.body);
    const objective = await upsertLearningObjective(supabase, nodeId, input);

    res.status(200).json({
      success: true,
      data: { objective },
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function previewCurriculumImportController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const curriculumId = validateUuidParam(
      req.params.curriculumId,
      "curriculumId"
    );
    const input = validateCurriculumImportBody(req.body, false);
    const preview = await previewCurriculumImport(supabase, curriculumId, input);

    res.status(200).json({
      success: true,
      data: preview,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function confirmCurriculumImportController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const curriculumId = validateUuidParam(
      req.params.curriculumId,
      "curriculumId"
    );
    const input = validateCurriculumImportBody(req.body, true);
    const result = await confirmCurriculumImport(
      supabase,
      curriculumId,
      input,
      authUser.id
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getDiagnosisDashboardController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const params = validateDashboardSummaryQuery(
      req.query as Record<string, unknown>
    );
    const payload = await getDiagnosisDashboardSummary(
      supabase,
      authUser.id,
      params.curriculum_id
    );

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getStudentProfileController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    const payload = await getStudentLearningProfile(supabase, authUser.id);

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function upsertStudentProfileController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    const validatedInput = validateStudentProfileUpsert(req.body);
    const payload = await upsertStudentLearningProfile(
      supabase,
      authUser.id,
      validatedInput,
      {
        email: authUser.email,
        userMetadata: authUser.userMetadata,
      },
      ensureUserProfileExists
    );

    res.status(200).json({
      success: true,
      data: payload,
    });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listAssessmentsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const curriculumId = typeof req.query.curriculum_id === "string" ? req.query.curriculum_id : undefined;
    const assessments = await listAssessments(supabase, curriculumId);
    res.status(200).json({ success: true, data: { assessments } });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getAssessmentDetailController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid assessment ID is required.");
    }
    const detail = await getAssessmentDetail(supabase, id);
    res.status(200).json({ success: true, data: detail });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function startAssessmentAttemptController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid assessment ID is required.");
    }
    const attempt = await startAssessmentAttempt(supabase, id, authUser.id);
    res.status(200).json({ success: true, data: attempt });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function submitAssessmentAttemptController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const attemptId = req.params.id;
    if (!attemptId || !UUID_REGEX.test(attemptId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid attempt ID is required.");
    }
    const body = req.body || {};
    const answers = Array.isArray(body.answers) ? body.answers : [];
    const result = await submitAssessmentAttempt(supabase, attemptId, authUser.id, answers);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getAssessmentResultController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const attemptId = req.params.id;
    if (!attemptId || !UUID_REGEX.test(attemptId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid attempt ID is required.");
    }
    const result = await getAssessmentResult(supabase, attemptId, authUser.id);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getKnowledgeProfileController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const { data: mastery } = await supabase
      .from("knowledge_mastery")
      .select("*, node:knowledge_nodes(id, code, title, node_type)")
      .eq("user_id", authUser.id);
    res.status(200).json({ success: true, data: { mastery: mastery ?? [] } });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getKnowledgeGapsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const { data: gaps } = await supabase
      .from("knowledge_mastery")
      .select("*, node:knowledge_nodes(id, code, title, node_type)")
      .eq("user_id", authUser.id)
      .in("status", ["needs_review", "developing"]);
    res.status(200).json({ success: true, data: { gaps: gaps ?? [] } });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function getRecommendationsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const { data: recs } = await supabase
      .from("learning_recommendations")
      .select("*, topic:knowledge_nodes(id, code, title)")
      .eq("user_id", authUser.id)
      .eq("status", "active")
      .order("created_at", { ascending: false });
    res.status(200).json({ success: true, data: { recommendations: recs ?? [] } });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}

export async function completeRecommendationController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const recId = req.params.id;
    if (!recId || !UUID_REGEX.test(recId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid recommendation ID is required.");
    }
    await supabase
      .from("learning_recommendations")
      .update({ status: "completed" })
      .eq("id", recId)
      .eq("user_id", authUser.id);
    res.status(200).json({ success: true, data: { completed: true, id: recId } });
  } catch (err) {
    sendDiagnosisError(res, err);
  }
}
