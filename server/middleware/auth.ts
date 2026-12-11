import type { NextFunction, Request, Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "../../src/types/diagnosis";

export interface VerifiedAuthUser {
  id: string;
  email: string | null;
  role: string;
  appRole: UserRole;
  userMetadata: Record<string, unknown>;
  accessToken: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser;
  supabaseUserClient?: SupabaseClient;
}

interface SupabaseServerConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

const VALID_APP_ROLES = new Set<UserRole>([
  "student",
  "teacher",
  "content_reviewer",
  "reviewer",
  "content_manager",
  "admin",
  "super_admin",
]);

export type SupabaseKeyType =
  | "jwt_anon"
  | "jwt_service_role"
  | "publishable"
  | "secret"
  | "unknown";

export interface SupabaseEnvValidationResult {
  configured: boolean;
  partialOrMalformed: boolean;
  hasValidUrl: boolean;
  hasValidAnonKey: boolean;
  hasValidServiceKey: boolean;
  configurationError: string | null;
  serverAnonKeyType: SupabaseKeyType | "missing";
  viteAnonKeyType: SupabaseKeyType | "missing";
  serviceKeyType: SupabaseKeyType | "missing";
  urlsMatch: boolean | null;
  supportedByBackendClient: boolean;
}

export function isPlaceholderEnvValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized.includes("your-supabase-project") ||
    normalized.includes("your-anon-key") ||
    normalized.includes("your-service-role-key") ||
    normalized.includes("your_gemini") ||
    normalized.includes("placeholder") ||
    normalized.includes("example.supabase.co")
  );
}

export function isValidSupabaseHttpUrl(value: string): boolean {
  if (isPlaceholderEnvValue(value)) return false;
  try {
    const parsed = new URL(value.trim());
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function extractSupabaseProjectRefFromUrl(value: string): string | null {
  if (!isValidSupabaseHttpUrl(value)) return null;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase();
    const match = host.match(/^([a-z0-9-]+)\.supabase\.(?:co|in|net)$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function extractSupabaseJwtMetadata(
  key: string
): { role?: string; ref?: string; iss?: string } | null {
  const trimmed = key.trim();
  const segments = trimmed.split(".");
  if (!trimmed.startsWith("eyJ") || segments.length !== 3 || !segments[1]) {
    return null;
  }
  try {
    const payloadJson = Buffer.from(segments[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as Record<string, unknown> | null;
    if (!payload || typeof payload !== "object") return null;
    return {
      role: typeof payload.role === "string" ? payload.role : undefined,
      ref: typeof payload.ref === "string" ? payload.ref : undefined,
      iss: typeof payload.iss === "string" ? payload.iss : undefined,
    };
  } catch {
    return null;
  }
}

export function classifySupabaseKeyType(key: string): SupabaseKeyType {
  if (isPlaceholderEnvValue(key)) return "unknown";
  const trimmed = key.trim();
  if (trimmed.startsWith("sb_publishable_")) {
    return trimmed.length > "sb_publishable_".length && !/\s/.test(trimmed)
      ? "publishable"
      : "unknown";
  }
  if (trimmed.startsWith("sb_secret_")) {
    return trimmed.length > "sb_secret_".length && !/\s/.test(trimmed)
      ? "secret"
      : "unknown";
  }

  const meta = extractSupabaseJwtMetadata(trimmed);
  if (meta?.role === "anon") return "jwt_anon";
  if (meta?.role === "service_role") return "jwt_service_role";
  return "unknown";
}

export function getSupabaseServerConfig(
  envSource: Record<string, string | undefined> = process.env
): SupabaseServerConfig {
  const url = (envSource.SUPABASE_URL || envSource.VITE_SUPABASE_URL || "").trim();
  const anonKey = (
    envSource.SUPABASE_ANON_KEY ||
    envSource.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const serviceRoleKey = (envSource.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, anonKey, serviceRoleKey };
}

export function validateSupabaseServerEnv(
  envSource: Record<string, string | undefined> = process.env
): SupabaseEnvValidationResult {
  const serverUrl = (envSource.SUPABASE_URL || "").trim();
  const viteUrl = (envSource.VITE_SUPABASE_URL || "").trim();
  const serverAnon = (envSource.SUPABASE_ANON_KEY || "").trim();
  const viteAnon = (envSource.VITE_SUPABASE_ANON_KEY || "").trim();
  const serviceRoleKey = (envSource.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  const serverUrlPresent = !isPlaceholderEnvValue(serverUrl);
  const viteUrlPresent = !isPlaceholderEnvValue(viteUrl);
  const serverAnonPresent = !isPlaceholderEnvValue(serverAnon);
  const viteAnonPresent = !isPlaceholderEnvValue(viteAnon);
  const servicePresent = !isPlaceholderEnvValue(serviceRoleKey);

  if (
    !serverUrlPresent &&
    !viteUrlPresent &&
    !serverAnonPresent &&
    !viteAnonPresent &&
    !servicePresent
  ) {
    return {
      configured: false,
      partialOrMalformed: false,
      hasValidUrl: false,
      hasValidAnonKey: false,
      hasValidServiceKey: false,
      configurationError: null,
      serverAnonKeyType: "missing",
      viteAnonKeyType: "missing",
      serviceKeyType: "missing",
      urlsMatch: null,
      supportedByBackendClient: false,
    };
  }

  let configurationError: string | null = null;
  let partialOrMalformed = false;
  let urlsMatch: boolean | null = null;

  const effectiveUrl = serverUrl || viteUrl;
  const serverUrlValid = !serverUrlPresent || isValidSupabaseHttpUrl(serverUrl);
  const viteUrlValid = !viteUrlPresent || isValidSupabaseHttpUrl(viteUrl);
  const hasValidUrl =
    (serverUrlPresent || viteUrlPresent) &&
    serverUrlValid &&
    viteUrlValid &&
    isValidSupabaseHttpUrl(effectiveUrl);

  if (!serverUrlPresent && !viteUrlPresent) {
    partialOrMalformed = true;
    configurationError =
      "Cấu hình SUPABASE_URL / VITE_SUPABASE_URL không hợp lệ hoặc bị thiếu.";
  } else if (!serverUrlValid) {
    partialOrMalformed = true;
    configurationError = "Biến SUPABASE_URL không phải URL HTTP/HTTPS hợp lệ.";
  } else if (!viteUrlValid) {
    partialOrMalformed = true;
    configurationError = "Biến VITE_SUPABASE_URL không phải URL HTTP/HTTPS hợp lệ.";
  } else if (serverUrlPresent && viteUrlPresent) {
    try {
      const serverOrigin = new URL(serverUrl).origin;
      const viteOrigin = new URL(viteUrl).origin;
      urlsMatch = serverOrigin === viteOrigin;
      if (!urlsMatch) {
        partialOrMalformed = true;
        configurationError =
          "Biến SUPABASE_URL trên máy chủ và VITE_SUPABASE_URL trên trình duyệt đang trỏ tới hai project khác nhau.";
      }
    } catch {
      urlsMatch = false;
      partialOrMalformed = true;
      configurationError ||=
        "Cấu hình SUPABASE_URL / VITE_SUPABASE_URL không hợp lệ.";
    }
  }

  const viteAnonKeyType: SupabaseKeyType | "missing" = viteAnonPresent
    ? classifySupabaseKeyType(viteAnon)
    : "missing";
  const serverAnonKeyType: SupabaseKeyType | "missing" = serverAnonPresent
    ? classifySupabaseKeyType(serverAnon)
    : "missing";

  if (viteAnonPresent) {
    if (viteAnonKeyType === "secret" || viteAnonKeyType === "jwt_service_role") {
      partialOrMalformed = true;
      configurationError ||=
        "Biến VITE_SUPABASE_ANON_KEY đang chứa secret/service_role key. Tuyệt đối chỉ dùng public anon hoặc publishable key cho trình duyệt.";
    } else if (viteAnonKeyType === "unknown") {
      partialOrMalformed = true;
      configurationError ||=
        "Định dạng VITE_SUPABASE_ANON_KEY không hợp lệ (cần legacy anon JWT hoặc sb_publishable_... key).";
    }
  }

  if (serverAnonPresent) {
    if (serverAnonKeyType === "secret" || serverAnonKeyType === "jwt_service_role") {
      partialOrMalformed = true;
      configurationError ||=
        "Biến SUPABASE_ANON_KEY đang chứa secret/service_role key. Vui lòng thay bằng public anon hoặc publishable key.";
    } else if (serverAnonKeyType === "unknown") {
      partialOrMalformed = true;
      configurationError ||=
        "Định dạng SUPABASE_ANON_KEY không hợp lệ (cần legacy anon JWT hoặc sb_publishable_... key).";
    }
  }

  const isValidPublicServer =
    serverAnonKeyType === "jwt_anon" || serverAnonKeyType === "publishable";
  const isValidPublicVite =
    viteAnonKeyType === "jwt_anon" || viteAnonKeyType === "publishable";

  if (!serverAnonPresent && !viteAnonPresent) {
    partialOrMalformed = true;
    configurationError ||=
      "Thiếu SUPABASE_ANON_KEY hoặc VITE_SUPABASE_ANON_KEY hợp lệ để xác thực người dùng.";
  }

  const hasValidAnonKey =
    (!serverAnonPresent || isValidPublicServer) &&
    (!viteAnonPresent || isValidPublicVite) &&
    (isValidPublicServer || isValidPublicVite);

  // Key-type-aware comparison:
  // Only require identical values when BOTH frontend and backend use legacy anon JWTs.
  // Never require a sb_publishable_... key to match a legacy anon JWT string.
  if (isValidPublicServer && isValidPublicVite) {
    if (serverAnonKeyType === "jwt_anon" && viteAnonKeyType === "jwt_anon") {
      if (serverAnon !== viteAnon) {
        partialOrMalformed = true;
        configurationError ||=
          "Biến SUPABASE_ANON_KEY và VITE_SUPABASE_ANON_KEY đều sử dụng legacy anon JWT nhưng giá trị không khớp nhau.";
      }
    }
  }

  const serviceKeyType: SupabaseKeyType | "missing" = servicePresent
    ? classifySupabaseKeyType(serviceRoleKey)
    : "missing";
  const hasValidServiceKey =
    serviceKeyType === "jwt_service_role" || serviceKeyType === "secret";

  if (servicePresent) {
    if (serviceKeyType === "publishable" || serviceKeyType === "jwt_anon") {
      partialOrMalformed = true;
      configurationError ||=
        "Biến SUPABASE_SERVICE_ROLE_KEY đang chứa public key thay vì secret/service_role key.";
    } else if (serviceKeyType === "unknown") {
      partialOrMalformed = true;
      configurationError ||=
        "Định dạng SUPABASE_SERVICE_ROLE_KEY không hợp lệ (cần legacy service_role JWT hoặc sb_secret_... key).";
    }
  }

  // Verify project ref consistency for any JWT keys present
  const urlProjectRef = hasValidUrl
    ? extractSupabaseProjectRefFromUrl(effectiveUrl)
    : null;
  const serverJwtMeta = isValidPublicServer
    ? extractSupabaseJwtMetadata(serverAnon)
    : null;
  const viteJwtMeta = isValidPublicVite
    ? extractSupabaseJwtMetadata(viteAnon)
    : null;
  const serviceJwtMeta = hasValidServiceKey
    ? extractSupabaseJwtMetadata(serviceRoleKey)
    : null;

  const jwtRefs = [
    serverJwtMeta?.ref?.trim(),
    viteJwtMeta?.ref?.trim(),
    serviceJwtMeta?.ref?.trim(),
  ].filter((ref): ref is string => Boolean(ref));

  if (urlProjectRef && jwtRefs.some((ref) => ref !== urlProjectRef)) {
    partialOrMalformed = true;
    configurationError ||=
      "Khóa JWT Supabase thuộc project khác với URL SUPABASE_URL / VITE_SUPABASE_URL đã cấu hình.";
  } else if (new Set(jwtRefs).size > 1) {
    partialOrMalformed = true;
    configurationError ||=
      "Các khóa JWT Supabase trên hệ thống đang thuộc các project khác nhau.";
  }

  const supportedByBackendClient =
    hasValidUrl && hasValidAnonKey && (!servicePresent || hasValidServiceKey);

  const configured =
    hasValidUrl && hasValidAnonKey && !partialOrMalformed && !configurationError;

  return {
    configured,
    partialOrMalformed,
    hasValidUrl,
    hasValidAnonKey,
    hasValidServiceKey,
    configurationError,
    serverAnonKeyType,
    viteAnonKeyType,
    serviceKeyType,
    urlsMatch,
    supportedByBackendClient,
  };
}

export function createAdminServiceClient(): SupabaseClient | null {
  const validation = validateSupabaseServerEnv();
  const { url, serviceRoleKey } = getSupabaseServerConfig();
  if (!validation.hasValidUrl || !validation.hasValidServiceKey) {
    return null;
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function isSupabaseAuthConfigured(): boolean {
  return validateSupabaseServerEnv().configured;
}

export function isDemoModeEnvironmentAllowed(): boolean {
  const validation = validateSupabaseServerEnv();
  if (validation.configured || validation.partialOrMalformed) return false;
  if (process.env.ENABLE_DEMO_MODE === "true") return true;
  return process.env.NODE_ENV !== "production";
}

/**
 * Creates a request-scoped Supabase client bearing the caller's verified JWT
 * so PostgreSQL Row Level Security (RLS) policies apply as `auth.uid()`.
 * Strictly uses a verified public anon/publishable key (never service_role).
 */
export function createUserScopedSupabaseClient(accessToken: string): SupabaseClient {
  const validation = validateSupabaseServerEnv();
  const { url, anonKey } = getSupabaseServerConfig();
  if (!validation.configured || !validation.hasValidAnonKey) {
    throw new Error(
      validation.configurationError ||
        "Supabase public anon/publishable client configuration is missing or invalid."
    );
  }

  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2) return null;
  if (parts[0].toLowerCase() !== "bearer") return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
}

async function resolveAppRole(
  supabaseUserClient: SupabaseClient,
  verifiedUserId: string
): Promise<UserRole> {
  try {
    const { data, error } = await supabaseUserClient
      .from("user_roles")
      .select("role")
      .eq("user_id", verifiedUserId)
      .maybeSingle();

    if (!error && data && typeof data.role === "string" && VALID_APP_ROLES.has(data.role as UserRole)) {
      return data.role as UserRole;
    }
  } catch {
    // Default cleanly to 'student' if user_roles is not yet populated
  }
  return "student";
}

async function resolveAccountStatus(
  supabaseUserClient: SupabaseClient,
  verifiedUserId: string
): Promise<"active" | "suspended" | "locked"> {
  try {
    const { data, error } = await supabaseUserClient
      .from("profiles")
      .select("account_status")
      .eq("id", verifiedUserId)
      .maybeSingle();

    if (!error && data && typeof data.account_status === "string") {
      if (data.account_status === "suspended" || data.account_status === "locked") {
        return data.account_status;
      }
    }
  } catch {
    // Fail-open when profiles row has not been created yet or legacy schema lacks account_status
  }
  return "active";
}

export interface TokenVerificationResult {
  authUser: VerifiedAuthUser;
  supabaseUserClient: SupabaseClient;
}

export type TokenVerificationFailureReason =
  | "SUPABASE_NOT_CONFIGURED"
  | "SUPABASE_UNAVAILABLE"
  | "TOKEN_EXPIRED"
  | "INVALID_TOKEN"
  | "ACCOUNT_DISABLED";

export type DetailedTokenVerificationResult =
  | ({ ok: true } & TokenVerificationResult)
  | {
      ok: false;
      reason: TokenVerificationFailureReason;
      statusCode: 401 | 403 | 503;
      message: string;
    };

function isNetworkOrUpstreamAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { status?: number; message?: string; name?: string; code?: string };
  if (typeof errObj.status === "number" && errObj.status >= 500) return true;
  const text = `${errObj.name ?? ""} ${errObj.code ?? ""} ${errObj.message ?? ""}`.toLowerCase();
  return (
    text.includes("fetch failed") ||
    text.includes("econnrefused") ||
    text.includes("enotfound") ||
    text.includes("etimedout") ||
    text.includes("network")
  );
}

function isInvalidApiKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { message?: string; code?: string };
  const text = `${errObj.code ?? ""} ${errObj.message ?? ""}`.toLowerCase();
  return text.includes("invalid api key") || text.includes("no api key");
}

function isExpiredAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { message?: string; code?: string };
  const text = `${errObj.code ?? ""} ${errObj.message ?? ""}`.toLowerCase();
  return (
    text.includes("token is expired") ||
    text.includes("jwt expired") ||
    text.includes("session_expired") ||
    text.includes("expired")
  );
}

/**
 * Verifies a raw Supabase JWT via Supabase Auth (`getUser(token)`) and returns
 * structured diagnostic outcome distinguishing expired tokens (401 TOKEN_EXPIRED),
 * invalid tokens (401 INVALID_TOKEN), disabled accounts (403), and outages/config errors (503).
 */
export async function verifySupabaseAccessTokenDetailed(
  token: string
): Promise<DetailedTokenVerificationResult> {
  const validation = validateSupabaseServerEnv();
  if (!validation.configured) {
    return {
      ok: false,
      reason: "SUPABASE_NOT_CONFIGURED",
      statusCode: 503,
      message:
        validation.configurationError ||
        "Supabase authentication is not configured on the server.",
    };
  }

  const { url, anonKey, serviceRoleKey } = getSupabaseServerConfig();
  const key = validation.hasValidServiceKey ? serviceRoleKey : anonKey;
  const verificationClient = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data, error } = await verificationClient.auth.getUser(token);
  if (error || !data.user) {
    if (error && isInvalidApiKeyError(error)) {
      return {
        ok: false,
        reason: "SUPABASE_NOT_CONFIGURED",
        statusCode: 503,
        message:
          "API key Supabase trên máy chủ không hợp lệ hoặc không thuộc project đã cấu hình.",
      };
    }
    if (error && isNetworkOrUpstreamAuthError(error)) {
      return {
        ok: false,
        reason: "SUPABASE_UNAVAILABLE",
        statusCode: 503,
        message: "Dịch vụ xác thực Supabase hiện không khả dụng.",
      };
    }
    if (error && isExpiredAuthError(error)) {
      return {
        ok: false,
        reason: "TOKEN_EXPIRED",
        statusCode: 401,
        message: "Phiên đăng nhập đã hết hạn. Vui lòng làm mới phiên hoặc đăng nhập lại.",
      };
    }
    return {
      ok: false,
      reason: "INVALID_TOKEN",
      statusCode: 401,
      message: "Token xác thực không hợp lệ hoặc đã hết hạn.",
    };
  }

  const supabaseUserClient = createUserScopedSupabaseClient(token);
  const [accountStatus, appRole] = await Promise.all([
    resolveAccountStatus(supabaseUserClient, data.user.id),
    resolveAppRole(supabaseUserClient, data.user.id),
  ]);

  if (accountStatus === "suspended" || accountStatus === "locked") {
    return {
      ok: false,
      reason: "ACCOUNT_DISABLED",
      statusCode: 403,
      message: "Tài khoản của bạn hiện đang bị tạm khóa hoặc vô hiệu hóa.",
    };
  }

  return {
    ok: true,
    authUser: {
      id: data.user.id,
      email: data.user.email ?? null,
      role: data.user.role ?? "authenticated",
      appRole,
      userMetadata:
        data.user.user_metadata && typeof data.user.user_metadata === "object"
          ? (data.user.user_metadata as Record<string, unknown>)
          : {},
      accessToken: token,
    },
    supabaseUserClient,
  };
}

/**
 * Verifies a raw Supabase JWT via Supabase Auth (`getUser(token)`), creates a
 * user-scoped RLS client, and resolves the user's StudyHub application role.
 */
export async function verifySupabaseAccessToken(
  token: string
): Promise<TokenVerificationResult | null> {
  const result = await verifySupabaseAccessTokenDetailed(token);
  if (!result.ok) {
    return null;
  }
  return {
    authUser: result.authUser,
    supabaseUserClient: result.supabaseUserClient,
  };
}

/**
 * Safely ensures a `public.profiles` row exists for an already-authenticated user
 * without ever overwriting existing XP, level, streak, pet, or profile data.
 */
export async function ensureUserProfileExists(
  supabaseUserClient: SupabaseClient,
  authUser: Pick<VerifiedAuthUser, "id" | "email" | "userMetadata">
): Promise<void> {
  const { data: existing, error: selectErr } = await supabaseUserClient
    .from("profiles")
    .select("id")
    .eq("id", authUser.id)
    .maybeSingle();

  if (selectErr) {
    throw selectErr;
  }

  if (existing) {
    return;
  }

  const metaName =
    typeof authUser.userMetadata?.full_name === "string" &&
    authUser.userMetadata.full_name.trim()
      ? authUser.userMetadata.full_name.trim()
      : typeof authUser.userMetadata?.name === "string" &&
          authUser.userMetadata.name.trim()
        ? authUser.userMetadata.name.trim()
        : "Học viên mới";

  const metaAvatar =
    typeof authUser.userMetadata?.avatar_url === "string"
      ? authUser.userMetadata.avatar_url
      : "";

  const { error: upsertErr } = await supabaseUserClient.from("profiles").upsert(
    {
      id: authUser.id,
      email: authUser.email,
      full_name: metaName,
      avatar_url: metaAvatar,
      xp: 0,
      level: 1,
      current_streak: 0,
      pet_name: "Pomo",
      pet_xp: 0,
      pet_level: 1,
      account_status: "active",
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  if (upsertErr) {
    throw upsertErr;
  }
}

function logAuthDiagnostic(
  req: Request,
  statusCode: number,
  reason: string
): void {
  if (process.env.NODE_ENV === "test") return;
  console.warn(
    `[Auth] ${req.method} ${req.originalUrl || req.url} -> ${statusCode} (${reason})`
  );
}

/**
 * Verifies Supabase access tokens strictly via Supabase Auth (`getUser(token)`).
 * Derives user identity solely from the verified token and never trusts client-supplied user IDs.
 */
export async function requireSupabaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    logAuthDiagnostic(req, 401, "UNAUTHORIZED");
    res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required. Provide a valid Bearer access token.",
      },
    });
    return;
  }

  const validation = validateSupabaseServerEnv();
  if (!validation.configured) {
    logAuthDiagnostic(req, 503, "SUPABASE_NOT_CONFIGURED");
    res.status(503).json({
      success: false,
      error: {
        code: "SUPABASE_NOT_CONFIGURED",
        message:
          validation.configurationError ||
          "Supabase authentication is not configured on the server.",
      },
    });
    return;
  }

  try {
    const verified = await verifySupabaseAccessTokenDetailed(token);
    if (verified.ok === false) {
      logAuthDiagnostic(req, verified.statusCode, verified.reason);
      res.status(verified.statusCode).json({
        success: false,
        error: {
          code: verified.reason === "ACCOUNT_DISABLED" ? "FORBIDDEN" : verified.reason,
          message: verified.message,
        },
      });
      return;
    }

    req.authUser = verified.authUser;
    req.supabaseUserClient = verified.supabaseUserClient;
    next();
  } catch (err) {
    const isUpstream = isNetworkOrUpstreamAuthError(err);
    const statusCode = isUpstream ? 503 : 500;
    const code = isUpstream ? "SUPABASE_UNAVAILABLE" : "AUTH_VERIFICATION_FAILED";
    logAuthDiagnostic(req, statusCode, code);
    console.error("Supabase auth verification error:", err instanceof Error ? err.message : code);
    res.status(statusCode).json({
      success: false,
      error: {
        code,
        message: isUpstream
          ? "Không thể kết nối tới dịch vụ xác thực Supabase."
          : "Unable to verify authentication credentials.",
      },
    });
  }
}

/**
 * Enforces Supabase authentication on routes that support offline-first StudyHub 1.0
 * preview mode when Supabase is not configured, while locking down immediately when configured.
 */
export async function requireSupabaseAuthIfConfigured(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const validation = validateSupabaseServerEnv();
  if (validation.partialOrMalformed || validation.configurationError) {
    logAuthDiagnostic(req, 503, "SUPABASE_NOT_CONFIGURED");
    res.status(503).json({
      success: false,
      error: {
        code: "SUPABASE_NOT_CONFIGURED",
        message:
          validation.configurationError ||
          "Cấu hình Supabase trên máy chủ không hợp lệ.",
      },
    });
    return;
  }
  if (!validation.configured) {
    next();
    return;
  }
  await requireSupabaseAuth(req, res, next);
}

/**
 * Enforces role-based authorization on routes reserved for administrators or reviewers.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return function roleGuard(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    if (!req.authUser) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required.",
        },
      });
      return;
    }

    const role = req.authUser.appRole;
    const expandedAllowed = new Set<UserRole>(allowedRoles);
    if (expandedAllowed.has("admin")) {
      expandedAllowed.add("super_admin");
    }
    if (expandedAllowed.has("content_reviewer")) {
      expandedAllowed.add("reviewer");
      expandedAllowed.add("content_manager");
    }
    if (expandedAllowed.has("reviewer")) {
      expandedAllowed.add("content_reviewer");
    }

    if (!expandedAllowed.has(role)) {
      res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "You do not have permission to perform this action.",
        },
      });
      return;
    }

    next();
  };
}
