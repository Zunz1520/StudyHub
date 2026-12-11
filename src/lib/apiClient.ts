import { APP_MODE } from "../config/appMode";
import {
  getStoredDemoSession,
  getValidAccessTokenOutcome,
  hasPartialOrInvalidSupabaseConfig,
  isSupabaseConfigured,
  notifySessionExpired,
  supabaseConfigError,
  waitForAuthReady,
} from "./supabase";

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "TOKEN_EXPIRED"
  | "SESSION_EXPIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "RATE_LIMIT_EXCEEDED"
  | "CONFIGURATION_ERROR"
  | "SUPABASE_NOT_CONFIGURED"
  | "SUPABASE_UNAVAILABLE"
  | "DEMO_MODE_RESTRICTED"
  | "NETWORK_ERROR"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  details?: unknown;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isAuthApiError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.status === 401 ||
    err.code === "UNAUTHORIZED" ||
    err.code === "TOKEN_EXPIRED" ||
    err.code === "SESSION_EXPIRED"
  );
}

export function isForbiddenApiError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 403 || err.code === "FORBIDDEN");
}

function normalizeErrorCode(status: number, rawCode?: string): ApiErrorCode {
  const code = (rawCode || "").toUpperCase();
  if (
    code === "UNAUTHORIZED" ||
    code === "TOKEN_EXPIRED" ||
    code === "SESSION_EXPIRED" ||
    code === "FORBIDDEN" ||
    code === "NOT_FOUND" ||
    code === "VALIDATION_ERROR" ||
    code === "RATE_LIMIT_EXCEEDED" ||
    code === "CONFIGURATION_ERROR" ||
    code === "SUPABASE_NOT_CONFIGURED" ||
    code === "SUPABASE_UNAVAILABLE" ||
    code === "DEMO_MODE_RESTRICTED"
  ) {
    return code;
  }
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMIT_EXCEEDED";
  if (status === 503) return "SUPABASE_UNAVAILABLE";
  return "INTERNAL_ERROR";
}

export interface ApiFetchOptions extends RequestInit {
  requireAuth?: boolean;
  skipAuthWait?: boolean;
  accessTokenOverride?: string | null;
  defaultErrorMessage?: string;
}

/**
 * Canonical authenticated API fetch client.
 * - Waits for AuthProvider initialization before dispatching authenticated requests.
 * - Attaches a single-flight validated/refreshed Supabase Bearer token.
 * - Retries at most once on 401 after forced single-flight refresh; never retries 403/500;
 *   never falsely logs out on network errors.
 */
export async function apiFetch<T = any>(
  path: string,
  options?: ApiFetchOptions
): Promise<T> {
  const {
    requireAuth = true,
    skipAuthWait = false,
    accessTokenOverride,
    defaultErrorMessage,
    headers: rawHeaders,
    ...fetchInit
  } = options ?? {};

  if (!skipAuthWait) {
    await waitForAuthReady();
  }

  let token: string | null = accessTokenOverride ?? null;
  if (requireAuth && !token) {
    if (APP_MODE === "demo") {
      throw new ApiError(
        401,
        "DEMO_MODE_RESTRICTED",
        "Đang chạy ở Chế độ Demo cục bộ — dữ liệu được phục vụ trực tiếp từ LocalDataProvider."
      );
    }

    if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError) {
      throw new ApiError(
        503,
        "CONFIGURATION_ERROR",
        supabaseConfigError ||
          "Cấu hình Supabase phía trình duyệt không hợp lệ hoặc chưa đầy đủ."
      );
    }

    const tokenOutcome = await getValidAccessTokenOutcome();
    if (tokenOutcome.status === "ok") {
      token = tokenOutcome.token;
    } else if (tokenOutcome.status === "network_error") {
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Không thể làm mới phiên xác thực do gián đoạn mạng. Vui lòng thử lại."
      );
    } else if (!token) {
      if (!isSupabaseConfigured && getStoredDemoSession()) {
        throw new ApiError(
          401,
          "DEMO_MODE_RESTRICTED",
          "Bạn đang sử dụng Chế độ Demo cục bộ. Vui lòng đăng nhập bằng tài khoản Supabase để đồng bộ dữ liệu thực."
        );
      }
      if (!isSupabaseConfigured) {
        throw new ApiError(
          503,
          "SUPABASE_NOT_CONFIGURED",
          "Hệ thống xác thực Supabase chưa được cấu hình trên môi trường này."
        );
      }
      throw new ApiError(
        401,
        "UNAUTHORIZED",
        "Vui lòng đăng nhập để truy cập tính năng này."
      );
    }
  }

  const performRequest = async (bearerToken: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      ...(rawHeaders as Record<string, string> | undefined),
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }
    if (fetchInit.body && !(fetchInit.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    try {
      return await fetch(path, { ...fetchInit, headers });
    } catch (err) {
      if (
        fetchInit.signal?.aborted ||
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        throw err;
      }
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại."
      );
    }
  };

  let res = await performRequest(token);

  // Retry at most once on 401 after forcing a single-flight session refresh
  if (res.status === 401 && requireAuth && isSupabaseConfigured) {
    const refreshOutcome = await getValidAccessTokenOutcome({ forceRefresh: true });
    if (refreshOutcome.status === "network_error") {
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Mạng bị gián đoạn khi kiểm tra phiên đăng nhập. Phiên của bạn vẫn được giữ."
      );
    }
    if (refreshOutcome.status === "ok" && refreshOutcome.token) {
      res = await performRequest(refreshOutcome.token);
    }
    if (res.status === 401) {
      const msg = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
      notifySessionExpired(msg);
      throw new ApiError(401, "SESSION_EXPIRED", msg);
    }
  }

  const json = await res.json().catch(() => null);

  if (!res.ok || (json && json.success === false)) {
    const rawCode = json?.error?.code;
    const code = normalizeErrorCode(res.status, rawCode);
    const message =
      json?.error?.message ||
      json?.message ||
      (typeof json?.error === "string" ? json.error : null) ||
      defaultErrorMessage ||
      `Yêu cầu thất bại (HTTP ${res.status}).`;
    throw new ApiError(res.status, code, message, json?.error?.details);
  }

  if (json && typeof json === "object" && "data" in json && json.success === true) {
    return json.data as T;
  }

  return json as T;
}
