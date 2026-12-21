import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { requirePermission } from "../middleware/rbac";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  activateAiPromptVersionController,
  approveAdminDocumentController,
  assignUserRoleController,
  createAdminCurriculumController,
  createAdminExternalLinkController,
  createAdminNodeController,
  createAdminQuestionController,
  createAiPromptVersionController,
  deleteAdminExternalLinkController,
  deleteAdminNodeController,
  editAdminDocumentExtractionController,
  enqueueAdminDocumentIngestionController,
  embedAdminDocumentController,
  getAdminCurriculumNodesController,
  getAdminCurriculumOverviewController,
  getAdminDocumentDetailController,
  getAdminOverviewController,
  getAdminQuestionDetailController,
  getAdminSystemHealthController,
  getAdminUserDetailController,
  getAiAdminOverviewController,
  getRbacOverviewController,
  getSubjectReadinessController,
  listAdminDocumentsController,
  listAdminExternalLinksController,
  listAdminQuestionsController,
  listAdminUsersController,
  listAuditLogsController,
  rejectAdminDocumentController,
  retryAdminDocumentIngestionController,
  reverifyAdminExternalLinkController,
  reviewAdminQuestionController,
  revokeAdminDocumentController,
  updateAdminCurriculumController,
  updateAdminNodeController,
  updateAdminNodePrerequisitesController,
  updateAdminQuestionController,
  updateAdminUserController,
  updateAiSystemSettingsController,
  uploadAdminDocumentController,
  uploadAdminDocumentTextController,
  upsertAdminNodeObjectiveController,
  verifyAdminExternalUrlController,
} from "./controller";
import multer from "multer";
import {
  approveAdminLessonController,
  createAdminLessonController,
  getAdminLessonDetailController,
  listAdminLessonsController,
  publishAdminLessonController,
  revokeAdminLessonController,
  submitAdminLessonReviewController,
  updateAdminLessonController,
} from "./lessonAdminController";

const adminRouter = Router();
const adminDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 22 * 1024 * 1024 },
});

const adminRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: "admin-api",
});

// All /api/admin routes strictly require verified Supabase JWT
adminRouter.use(adminRateLimiter, requireSupabaseAuth);

// 1. Overview & 6-Subject Readiness Matrix
adminRouter.get("/overview", requirePermission("overview", "read"), getAdminOverviewController);
adminRouter.get(
  "/subjects/readiness",
  requirePermission("overview", "read"),
  getSubjectReadinessController
);

// 2. User Management
adminRouter.get("/users", requirePermission("users", "read"), listAdminUsersController);
adminRouter.get("/users/:id", requirePermission("users", "read"), getAdminUserDetailController);
adminRouter.patch("/users/:id", requirePermission("users", "update"), updateAdminUserController);

// 3. RBAC Roles & Permissions
adminRouter.get("/roles", requirePermission("roles", "read"), getRbacOverviewController);
adminRouter.patch("/users/:id/role", requirePermission("roles", "assign"), assignUserRoleController);

// 4. Curriculum & Knowledge Tree Management
adminRouter.get(
  "/curriculum",
  requirePermission("curriculum", "read"),
  getAdminCurriculumOverviewController
);
adminRouter.post(
  "/curriculum",
  requirePermission("curriculum", "create"),
  createAdminCurriculumController
);
adminRouter.patch(
  "/curriculum/:id",
  requirePermission("curriculum", "update"),
  updateAdminCurriculumController
);
adminRouter.get(
  "/curriculum/:id/nodes",
  requirePermission("curriculum", "read"),
  getAdminCurriculumNodesController
);
adminRouter.post(
  "/curriculum/nodes",
  requirePermission("curriculum", "create"),
  createAdminNodeController
);
adminRouter.patch(
  "/curriculum/nodes/:id",
  requirePermission("curriculum", "update"),
  updateAdminNodeController
);
adminRouter.delete(
  "/curriculum/nodes/:id",
  requirePermission("curriculum", "delete"),
  deleteAdminNodeController
);
adminRouter.put(
  "/curriculum/nodes/:id/prerequisites",
  requirePermission("curriculum", "update"),
  updateAdminNodePrerequisitesController
);
adminRouter.post(
  "/curriculum/nodes/:id/objectives",
  requirePermission("curriculum", "update"),
  upsertAdminNodeObjectiveController
);

// 5. Document Management Center & Ingestion Pipeline
adminRouter.get("/documents", requirePermission("documents", "read"), listAdminDocumentsController);
adminRouter.post(
  "/documents/upload",
  requirePermission("documents", "create"),
  adminDocUpload.single("file"),
  uploadAdminDocumentController
);
adminRouter.post(
  "/documents/text",
  requirePermission("documents", "create"),
  uploadAdminDocumentTextController
);
adminRouter.get(
  "/documents/:id",
  requirePermission("documents", "read"),
  getAdminDocumentDetailController
);
adminRouter.patch(
  "/documents/:id/extraction",
  requirePermission("documents", "update"),
  editAdminDocumentExtractionController
);
adminRouter.post(
  "/documents/:id/approve",
  requirePermission("documents", "approve"),
  approveAdminDocumentController
);
adminRouter.post(
  "/documents/:id/reject",
  requirePermission("documents", "reject"),
  rejectAdminDocumentController
);
adminRouter.post(
  "/documents/:id/revoke",
  requirePermission("documents", "revoke"),
  revokeAdminDocumentController
);
adminRouter.post(
  "/documents/:id/enqueue-ingestion",
  requirePermission("documents", "update"),
  enqueueAdminDocumentIngestionController
);
adminRouter.post(
  "/documents/:id/retry",
  requirePermission("documents", "update"),
  retryAdminDocumentIngestionController
);
adminRouter.post(
  "/documents/:id/embed",
  requirePermission("documents", "update"),
  embedAdminDocumentController
);

// 5b. External Reference URLs (strictly separated EXTERNAL_REFERENCE metadata)
adminRouter.get(
  "/external-links",
  requirePermission("documents", "read"),
  listAdminExternalLinksController
);
adminRouter.post(
  "/external-links/verify",
  requirePermission("documents", "read"),
  verifyAdminExternalUrlController
);
adminRouter.post(
  "/external-links",
  requirePermission("documents", "create"),
  createAdminExternalLinkController
);
adminRouter.post(
  "/external-links/:id/verify",
  requirePermission("documents", "update"),
  reverifyAdminExternalLinkController
);
adminRouter.delete(
  "/external-links/:id",
  requirePermission("documents", "delete"),
  deleteAdminExternalLinkController
);

// 6. Question Bank Management
adminRouter.get("/questions", requirePermission("questions", "read"), listAdminQuestionsController);
adminRouter.get(
  "/questions/:id",
  requirePermission("questions", "read"),
  getAdminQuestionDetailController
);
adminRouter.post(
  "/questions",
  requirePermission("questions", "create"),
  createAdminQuestionController
);
adminRouter.patch(
  "/questions/:id",
  requirePermission("questions", "update"),
  updateAdminQuestionController
);
adminRouter.post(
  "/questions/:id/review",
  requirePermission("questions", "approve"),
  reviewAdminQuestionController
);

// 7. AI Management Center
adminRouter.get("/ai", requirePermission("ai", "read"), getAiAdminOverviewController);
adminRouter.post(
  "/ai/prompts",
  requirePermission("ai", "manage_prompts"),
  createAiPromptVersionController
);
adminRouter.post(
  "/ai/prompts/:id/activate",
  requirePermission("ai", "manage_prompts"),
  activateAiPromptVersionController
);
adminRouter.patch(
  "/ai/settings",
  requirePermission("ai", "manage_config"),
  updateAiSystemSettingsController
);

// 8. Audit Logs
adminRouter.get("/audit", requirePermission("audit", "read"), listAuditLogsController);

// 9. System Health Monitoring
adminRouter.get("/system", requirePermission("system", "read"), getAdminSystemHealthController);

// 10. Interactive Lesson Content Management (Sprint 8)
adminRouter.get(
  "/lessons",
  requirePermission("overview", "read"),
  requirePermission("lessons", "read"),
  listAdminLessonsController
);
adminRouter.get(
  "/lessons/:id",
  requirePermission("overview", "read"),
  requirePermission("lessons", "read"),
  getAdminLessonDetailController
);
adminRouter.post(
  "/lessons",
  requirePermission("overview", "read"),
  requirePermission("lessons", "create"),
  createAdminLessonController
);
adminRouter.patch(
  "/lessons/:id",
  requirePermission("overview", "read"),
  requirePermission("lessons", "update"),
  updateAdminLessonController
);
adminRouter.post(
  "/lessons/:id/submit-review",
  requirePermission("overview", "read"),
  requirePermission("lessons", "submit_review"),
  submitAdminLessonReviewController
);
adminRouter.post(
  "/lessons/:id/approve",
  requirePermission("overview", "read"),
  requirePermission("lessons", "approve"),
  approveAdminLessonController
);
adminRouter.post(
  "/lessons/:id/publish",
  requirePermission("overview", "read"),
  requirePermission("lessons", "publish"),
  publishAdminLessonController
);
adminRouter.post(
  "/lessons/:id/revoke",
  requirePermission("overview", "read"),
  requirePermission("lessons", "revoke"),
  revokeAdminLessonController
);

export default adminRouter;
