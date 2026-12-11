import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export const DEMO_ACCOUNT_USERNAME = "studyhub.demo";
export const DEMO_ACCOUNT_EMAIL = "studyhub.demo@studyhub.edu.vn";
export const DEMO_ACCOUNT_USER_ID = "00000000-0000-4000-8000-202612200001";
export const DEMO_DEFAULT_PROFILE_ID = "demo-profile-main";

const DEMO_SECRET_FALLBACK = "studyhub-demo-ephemeral-signing-secret-2026";
const DEMO_PASSWORD_EXPECTED =
  process.env.STUDYHUB_DEMO_PASSWORD || "StudyHub@2026";

const revokedDemoTokenJtis = new Set<string>();

export interface DemoSessionTokenPayload {
  sub: string;
  username: string;
  email: string;
  role: "demo_student";
  isDemo: true;
  jti: string;
  iat: number;
  exp: number;
}

function getDemoSigningSecret(): string {
  const configured = process.env.STUDYHUB_DEMO_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return `${DEMO_SECRET_FALLBACK}:${process.env.GEMINI_API_KEY ? "live" : "local"}`;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to keep timing consistent
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function validateDemoCredentials(
  usernameInput: unknown,
  passwordInput: unknown
): { valid: true; normalizedUsername: string } | { valid: false; message: string } {
  const username =
    typeof usernameInput === "string" ? usernameInput.trim().toLowerCase() : "";
  const password = typeof passwordInput === "string" ? passwordInput : "";

  if (!username || !password) {
    return {
      valid: false,
      message: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu tài khoản Demo.",
    };
  }

  const matchesUsername =
    timingSafeTextEqual(username, DEMO_ACCOUNT_USERNAME) ||
    timingSafeTextEqual(username, DEMO_ACCOUNT_EMAIL);
  const matchesPassword = timingSafeTextEqual(password, DEMO_PASSWORD_EXPECTED);

  if (!matchesUsername || !matchesPassword) {
    return {
      valid: false,
      message:
        "Sai tên đăng nhập hoặc mật khẩu Demo. Vui lòng kiểm tra lại (studyhub.demo / StudyHub@2026).",
    };
  }

  return {
    valid: true,
    normalizedUsername: DEMO_ACCOUNT_USERNAME,
  };
}

export function issueDemoSessionToken(ttlSeconds = 60 * 60 * 24 * 7): {
  token: string;
  payload: DemoSessionTokenPayload;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: DemoSessionTokenPayload = {
    sub: DEMO_ACCOUNT_USER_ID,
    username: DEMO_ACCOUNT_USERNAME,
    email: DEMO_ACCOUNT_EMAIL,
    role: "demo_student",
    isDemo: true,
    jti: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", getDemoSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  return {
    token: `demo_v2.${encodedPayload}.${signature}`,
    payload,
  };
}

export function verifyDemoSessionToken(
  token: string | null | undefined
): DemoSessionTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const trimmed = token.trim();
  if (!trimmed.startsWith("demo_v2.")) return null;

  const parts = trimmed.split(".");
  if (parts.length !== 3) return null;
  const [, encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getDemoSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  if (!timingSafeTextEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as DemoSessionTokenPayload;
    if (
      !parsed ||
      parsed.isDemo !== true ||
      parsed.role !== "demo_student" ||
      parsed.sub !== DEMO_ACCOUNT_USER_ID ||
      typeof parsed.exp !== "number" ||
      typeof parsed.jti !== "string"
    ) {
      return null;
    }
    if (revokedDemoTokenJtis.has(parsed.jti)) {
      return null;
    }
    if (Math.floor(Date.now() / 1000) >= parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeDemoSessionToken(token: string | null | undefined): boolean {
  const verified = verifyDemoSessionToken(token);
  if (!verified) return false;
  revokedDemoTokenJtis.add(verified.jti);
  return true;
}

export function extractBearerTokenFromRequest(req: Request): string | null {
  const raw = req.headers.authorization;
  if (typeof raw !== "string") return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export interface DemoAuthenticatedRequest extends Request {
  demoSession?: DemoSessionTokenPayload;
}

export function requireDemoSession(
  req: DemoAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerTokenFromRequest(req);
  const session = verifyDemoSessionToken(token);
  if (!session) {
    res.status(401).json({
      success: false,
      error: {
        code: "DEMO_UNAUTHORIZED",
        message: "Phiên Demo không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.",
      },
    });
    return;
  }
  req.demoSession = session;
  next();
}
