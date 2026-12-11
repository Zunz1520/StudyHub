import { Router } from "express";
import { requireRole, requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  confirmCurriculumImportController,
  createCurriculumController,
  createKnowledgeNodeController,
  getAuthSessionController,
  getCurriculaController,
  getCurriculumPrerequisitesController,
  getDiagnosisDashboardController,
  getKnowledgeNodeDetailController,
  getKnowledgeNodesController,
  getStudentProfileController,
  previewCurriculumImportController,
  reorderKnowledgeNodesController,
  updateKnowledgeNodeController,
  updateNodePrerequisitesController,
  upsertLearningObjectiveController,
  upsertStudentProfileController,
  listAssessmentsController,
  getAssessmentDetailController,
  startAssessmentAttemptController,
  submitAssessmentAttemptController,
  getAssessmentResultController,
  getKnowledgeProfileController,
  getKnowledgeGapsController,
  getRecommendationsController,
  completeRecommendationController,
} from "./controller";

const diagnosisRouter = Router();
const diagnosisRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  keyPrefix: "diagnosis",
});

// All Knowledge Diagnosis endpoints require a verified Supabase access token.
diagnosisRouter.use(requireSupabaseAuth);
diagnosisRouter.use(diagnosisRateLimiter);

// Auth & student learning profile
diagnosisRouter.get("/auth/me", getAuthSessionController);
diagnosisRouter.get("/dashboard", getDiagnosisDashboardController);
diagnosisRouter.get("/profile", getStudentProfileController);
diagnosisRouter.put("/profile", upsertStudentProfileController);

// Authenticated read-only curriculum & knowledge tree exploration
diagnosisRouter.get("/curricula", getCurriculaController);
diagnosisRouter.get(
  "/curricula/:curriculumId/prerequisites",
  getCurriculumPrerequisitesController
);
diagnosisRouter.get("/knowledge-nodes", getKnowledgeNodesController);
diagnosisRouter.get("/knowledge-nodes/:nodeId", getKnowledgeNodeDetailController);

// Sprint 4: Assessment & Knowledge Diagnosis Engine Routes
diagnosisRouter.get("/assessments", listAssessmentsController);
diagnosisRouter.get("/assessments/:id", getAssessmentDetailController);
diagnosisRouter.post("/assessments/:id/start", startAssessmentAttemptController);
diagnosisRouter.post("/attempts/:id/submit", submitAssessmentAttemptController);
diagnosisRouter.get("/attempts/:id/result", getAssessmentResultController);

diagnosisRouter.get("/knowledge-profile", getKnowledgeProfileController);
diagnosisRouter.get("/knowledge-gaps", getKnowledgeGapsController);

diagnosisRouter.get("/recommendations", getRecommendationsController);
diagnosisRouter.post("/recommendations/:id/complete", completeRecommendationController);

// Admin-only curriculum management, tree editing, prerequisites & import
diagnosisRouter.post(
  "/curricula",
  requireRole("admin"),
  createCurriculumController
);
diagnosisRouter.post(
  "/curricula/:curriculumId/import/preview",
  requireRole("admin"),
  previewCurriculumImportController
);
diagnosisRouter.post(
  "/curricula/:curriculumId/import/confirm",
  requireRole("admin"),
  confirmCurriculumImportController
);
diagnosisRouter.post(
  "/knowledge-nodes",
  requireRole("admin"),
  createKnowledgeNodeController
);
diagnosisRouter.post(
  "/knowledge-nodes/reorder",
  requireRole("admin"),
  reorderKnowledgeNodesController
);
diagnosisRouter.patch(
  "/knowledge-nodes/:nodeId",
  requireRole("admin"),
  updateKnowledgeNodeController
);
diagnosisRouter.put(
  "/knowledge-nodes/:nodeId/prerequisites",
  requireRole("admin"),
  updateNodePrerequisitesController
);
diagnosisRouter.post(
  "/knowledge-nodes/:nodeId/objectives",
  requireRole("admin"),
  upsertLearningObjectiveController
);

diagnosisRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Diagnosis endpoint not found.",
    },
  });
});

export default diagnosisRouter;
