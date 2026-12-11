import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  chatController,
  deleteConversationController,
  getConversationDetailController,
  listConversationsController,
} from "./chatController";
import {
  deleteTutorConversationController,
  getTutorContextController,
  getTutorConversationDetailController,
  listTutorConversationsController,
  tutorChatController,
  tutorExplainController,
  tutorFeedbackController,
  tutorHintController,
  tutorPracticeController,
  tutorPracticeVerifyController,
  updateTutorConversationController,
} from "./tutorController";

const aiRouter = Router();
const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: "ai-chat",
});

aiRouter.use(requireSupabaseAuth);
aiRouter.use(aiRateLimiter);

// Sprint 1 AI Foundation routes (preserved)
aiRouter.post("/chat", chatController);
aiRouter.get("/conversations", listConversationsController);
aiRouter.get("/conversations/:id", getConversationDetailController);
aiRouter.delete("/conversations/:id", deleteConversationController);

// Sprint 5 AI Tutor & Socratic Learning Engine routes
aiRouter.post("/tutor/chat", tutorChatController);
aiRouter.post("/tutor/hint", tutorHintController);
aiRouter.post("/tutor/explain", tutorExplainController);
aiRouter.post("/tutor/practice", tutorPracticeController);
aiRouter.post("/tutor/practice/verify", tutorPracticeVerifyController);
aiRouter.post("/tutor/feedback", tutorFeedbackController);
aiRouter.get("/tutor/context", getTutorContextController);
aiRouter.get("/tutor/conversations", listTutorConversationsController);
aiRouter.get("/tutor/conversations/:id", getTutorConversationDetailController);
aiRouter.patch("/tutor/conversations/:id", updateTutorConversationController);
aiRouter.delete("/tutor/conversations/:id", deleteTutorConversationController);

aiRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "AI endpoint not found.",
    },
  });
});

export default aiRouter;
