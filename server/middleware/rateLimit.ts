import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "./auth";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  // Periodically prune expired buckets to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(options.windowMs, 60_000));

  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    const authReq = req as AuthenticatedRequest;
    const identity = authReq.authUser?.id
      ? `user:${authReq.authUser.id}`
      : `ip:${req.ip || req.socket.remoteAddress || "unknown"}`;
    const bucketKey = `${options.keyPrefix}:${identity}`;
    const now = Date.now();

    let bucket = buckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= now) {
      bucket = {
        count: 0,
        resetAt: now + options.windowMs,
      };
      buckets.set(bucketKey, bucket);
    }

    bucket.count += 1;

    if (bucket.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests. Please wait a moment before retrying.",
        },
      });
      return;
    }

    next();
  };
}
