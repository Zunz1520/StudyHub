import { Router } from "express";
import { requireRole, requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  createLearningResourceController,
  deleteLearningResourceController,
  getLearningResourcesController,
  updateLearningResourceController,
  verifyUrlLearningResourceController,
} from "./controller";

const resourcesRouter = Router();
const resourcesRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  keyPrefix: "resources",
});

resourcesRouter.use(requireSupabaseAuth);
resourcesRouter.use(resourcesRateLimiter);

// Authenticated users (students, reviewers, admins) can view learning resources
resourcesRouter.get("/", getLearningResourcesController);

// Staff URL verification & management of external references
resourcesRouter.post(
  "/verify-url",
  requireRole("super_admin", "admin", "content_manager", "reviewer", "content_reviewer"),
  verifyUrlLearningResourceController
);
resourcesRouter.post(
  "/",
  requireRole("super_admin", "admin", "content_manager"),
  createLearningResourceController
);
resourcesRouter.put(
  "/:id",
  requireRole("super_admin", "admin", "content_manager"),
  updateLearningResourceController
);
resourcesRouter.delete(
  "/:id",
  requireRole("super_admin", "admin", "content_manager"),
  deleteLearningResourceController
);

resourcesRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Learning resources endpoint not found.",
    },
  });
});

export default resourcesRouter;
