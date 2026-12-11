import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { getSystemStatusController } from "./controller";

const systemRouter = Router();

const statusRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "system",
});

systemRouter.use(requireSupabaseAuth);
systemRouter.use(statusRateLimiter);

systemRouter.get("/status", getSystemStatusController);

systemRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "System endpoint not found." },
  });
});

export default systemRouter;
