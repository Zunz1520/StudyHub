export interface ClassifiedHttpError {
  statusCode: 401 | 403 | 404 | 503;
  code:
    | "TOKEN_EXPIRED"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "SCHEMA_NOT_READY"
    | "SUPABASE_UNAVAILABLE";
  message: string;
}

function extractErrorFields(err: unknown): {
  code: string;
  message: string;
  details: string;
  hint: string;
  status: number | null;
} {
  if (!err || typeof err !== "object") {
    return {
      code: "",
      message: typeof err === "string" ? err : "",
      details: "",
      hint: "",
      status: null,
    };
  }
  const obj = err as Record<string, unknown>;
  return {
    code: typeof obj.code === "string" ? obj.code.trim() : "",
    message: typeof obj.message === "string" ? obj.message : "",
    details: typeof obj.details === "string" ? obj.details : "",
    hint: typeof obj.hint === "string" ? obj.hint : "",
    status: typeof obj.status === "number" ? obj.status : null,
  };
}

/**
 * Classifies PostgREST / PostgreSQL / Supabase network errors into accurate HTTP
 * status codes (401/403/404/503) so auth, schema-cache, or RLS denials never masquerade as 500s.
 */
export function classifyDatabaseError(err: unknown): ClassifiedHttpError | null {
  const { code, message, details, hint, status } = extractErrorFields(err);
  const combined = `${code} ${message} ${details} ${hint}`.toLowerCase();

  // Expired or invalid PostgREST JWT
  if (
    code === "PGRST301" ||
    code === "PGRST302" ||
    code === "PGRST303" ||
    status === 401 ||
    combined.includes("jwt expired") ||
    combined.includes("token is expired") ||
    combined.includes("expired jwt")
  ) {
    return {
      statusCode: 401,
      code: "TOKEN_EXPIRED",
      message: "Phiên đăng nhập đã hết hạn. Vui lòng làm mới phiên hoặc đăng nhập lại.",
    };
  }

  if (
    combined.includes("invalid jwt") ||
    combined.includes("no suitable key") ||
    combined.includes("jwt malformed")
  ) {
    return {
      statusCode: 401,
      code: "UNAUTHORIZED",
      message: "Phiên xác thực không hợp lệ. Vui lòng đăng nhập lại.",
    };
  }

  // Postgres insufficient_privilege / RLS policy denial
  if (
    code === "42501" ||
    status === 403 ||
    combined.includes("row-level security") ||
    combined.includes("violates row-level security") ||
    combined.includes("permission denied")
  ) {
    return {
      statusCode: 403,
      code: "FORBIDDEN",
      message: "Bạn không có quyền thực hiện thao tác hoặc truy cập dữ liệu này.",
    };
  }

  // Missing table / stale PostgREST schema cache (e.g., missing public.profiles)
  if (
    code === "PGRST205" ||
    code === "42P01" ||
    combined.includes("in the schema cache") ||
    combined.includes("could not find the table") ||
    (combined.includes("relation") && combined.includes("does not exist"))
  ) {
    return {
      statusCode: 503,
      code: "SCHEMA_NOT_READY",
      message:
        "Bảng dữ liệu Supabase chưa tồn tại hoặc chưa cập nhật trong schema cache (ví dụ public.profiles). Vui lòng chạy migration SQL mới nhất và reload schema cache.",
    };
  }

  // PostgREST single row not found
  if (code === "PGRST116" || status === 404) {
    return {
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Không tìm thấy tài nguyên được yêu cầu.",
    };
  }

  // Upstream Supabase connectivity failure
  if (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    status === 503 ||
    combined.includes("fetch failed") ||
    combined.includes("network error") ||
    combined.includes("socket hang up")
  ) {
    return {
      statusCode: 503,
      code: "SUPABASE_UNAVAILABLE",
      message: "Không thể kết nối tới dịch vụ xác thực hoặc cơ sở dữ liệu.",
    };
  }

  return null;
}
