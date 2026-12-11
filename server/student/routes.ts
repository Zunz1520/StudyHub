import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  completeStudySessionController,
  getDashboardOverviewController,
  getRecentActivityController,
  recordProfileRewardController,
  startStudySessionController,
} from "../dashboard/controller";
import {
  getActivityAnalyticsController,
  getAnalyticsOverviewController,
  getAssessmentAnalyticsController,
  getStudyTimeAnalyticsController,
} from "../analytics/controller";
import {
  getKnowledgeMapController,
  getKnowledgeMapTopicController,
} from "../knowledge-map/controller";
import {
  generateLearningPathController,
  getLearningPathController,
  updateLearningPathItemController,
} from "../learning-path/controller";
import {
  createGoalController,
  deleteGoalController,
  listGoalsController,
  updateGoalController,
} from "../goals/controller";
import {
  listAchievementsController,
  listUnlockedAchievementsController,
} from "../achievements/controller";

const studentRouter = Router();

const studentReadLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: "student-read",
});

const studentWriteLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "student-write",
});

// Strict server-side authentication on ALL student workspace routes
studentRouter.use(requireSupabaseAuth);

// 1. Dashboard & Verified Study Sessions
studentRouter.get("/dashboard/overview", studentReadLimiter, getDashboardOverviewController);
studentRouter.get("/dashboard/recent-activity", studentReadLimiter, getRecentActivityController);
studentRouter.post("/sessions/start", studentWriteLimiter, startStudySessionController);
studentRouter.post("/sessions/complete", studentWriteLimiter, completeStudySessionController);
studentRouter.post("/profile/reward", studentWriteLimiter, recordProfileRewardController);

// 2. Learning Analytics
studentRouter.get("/analytics/overview", studentReadLimiter, getAnalyticsOverviewController);
studentRouter.get("/analytics/study-time", studentReadLimiter, getStudyTimeAnalyticsController);
studentRouter.get("/analytics/assessments", studentReadLimiter, getAssessmentAnalyticsController);
studentRouter.get("/analytics/activity", studentReadLimiter, getActivityAnalyticsController);

// 3. Knowledge Map
studentRouter.get("/knowledge-map", studentReadLimiter, getKnowledgeMapController);
studentRouter.get("/knowledge-map/:topicId", studentReadLimiter, getKnowledgeMapTopicController);

// 4. Personalized Learning Path
studentRouter.get("/learning-path", studentReadLimiter, getLearningPathController);
studentRouter.post("/learning-path/generate", studentWriteLimiter, generateLearningPathController);
studentRouter.post("/learning-path/regenerate", studentWriteLimiter, generateLearningPathController);
studentRouter.patch("/learning-path/items/:itemId", studentWriteLimiter, updateLearningPathItemController);

// 5. Daily Goals
studentRouter.get("/goals", studentReadLimiter, listGoalsController);
studentRouter.post("/goals", studentWriteLimiter, createGoalController);
studentRouter.patch("/goals/:id", studentWriteLimiter, updateGoalController);
studentRouter.delete("/goals/:id", studentWriteLimiter, deleteGoalController);

// 6. Server-Verified Achievements (read-only evaluation; zero client unlock endpoint)
studentRouter.get("/achievements", studentReadLimiter, listAchievementsController);
studentRouter.get("/achievements/unlocked", studentReadLimiter, listUnlockedAchievementsController);

export default studentRouter;
