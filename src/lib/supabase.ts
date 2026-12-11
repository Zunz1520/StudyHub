import { createClient } from "@supabase/supabase-js";
import { APP_MODE } from "../config/appMode";

const SUPABASE_URL = (((import.meta as any).env?.VITE_SUPABASE_URL) || "").trim();
const SUPABASE_ANON_KEY = (((import.meta as any).env?.VITE_SUPABASE_ANON_KEY) || "").trim();

export type ClientSupabaseKeyType =
  | "jwt_anon"
  | "jwt_service_role"
  | "publishable"
  | "secret"
  | "unknown";

export interface ClientSupabaseEnvValidation {
  configured: boolean;
  partialOrInvalid: boolean;
  configurationError: string | null;
  keyType: ClientSupabaseKeyType | "missing";
}

export function isPlaceholderClientValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized.includes("placeholder") ||
    normalized.includes("your-supabase-project") ||
    normalized.includes("your-anon-key") ||
    normalized.includes("your-service-role-key") ||
    normalized.includes("example.supabase.co")
  );
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const normalized = padded + "=".repeat(padLen);
    let jsonText = "";
    if (typeof atob === "function") {
      jsonText = atob(normalized);
    } else if (typeof Buffer !== "undefined") {
      jsonText = Buffer.from(normalized, "base64").toString("utf8");
    } else {
      return null;
    }
    const parsed = JSON.parse(jsonText);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function extractClientJwtMetadata(
  key: string
): { role?: string; ref?: string; iss?: string } | null {
  const trimmed = key.trim();
  const segments = trimmed.split(".");
  if (!trimmed.startsWith("eyJ") || segments.length !== 3 || !segments[1]) {
    return null;
  }
  const payload = decodeBase64UrlJson(segments[1]);
  if (!payload) return null;
  return {
    role: typeof payload.role === "string" ? payload.role : undefined,
    ref: typeof payload.ref === "string" ? payload.ref : undefined,
    iss: typeof payload.iss === "string" ? payload.iss : undefined,
  };
}

export function extractClientSupabaseProjectRef(value: string): string | null {
  if (!isValidClientSupabaseUrl(value)) return null;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase();
    const match = host.match(/^([a-z0-9-]+)\.supabase\.(?:co|in|net)$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function classifyClientSupabaseKey(key: string): ClientSupabaseKeyType {
  if (isPlaceholderClientValue(key)) return "unknown";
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

  const meta = extractClientJwtMetadata(trimmed);
  if (meta?.role === "anon") return "jwt_anon";
  if (meta?.role === "service_role") return "jwt_service_role";
  return "unknown";
}

export function isValidClientSupabaseUrl(value: string): boolean {
  if (isPlaceholderClientValue(value)) return false;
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

export function validateSupabaseClientEnv(
  urlInput: string = SUPABASE_URL,
  anonKeyInput: string = SUPABASE_ANON_KEY
): ClientSupabaseEnvValidation {
  const url = urlInput.trim();
  const anonKey = anonKeyInput.trim();

  const urlEmpty = isPlaceholderClientValue(url);
  const keyEmpty = isPlaceholderClientValue(anonKey);

  if (urlEmpty && keyEmpty) {
    return {
      configured: false,
      partialOrInvalid: false,
      configurationError: null,
      keyType: "missing",
    };
  }

  const keyType: ClientSupabaseKeyType | "missing" = keyEmpty
    ? "missing"
    : classifyClientSupabaseKey(anonKey);

  if (urlEmpty || !isValidClientSupabaseUrl(url)) {
    return {
      configured: false,
      partialOrInvalid: true,
      configurationError:
        "Biến môi trường VITE_SUPABASE_URL bị thiếu hoặc không phải URL hợp lệ.",
      keyType,
    };
  }

  if (keyEmpty) {
    return {
      configured: false,
      partialOrInvalid: true,
      configurationError:
        "Thiếu biến VITE_SUPABASE_ANON_KEY cho trình duyệt.",
      keyType,
    };
  }

  if (keyType === "secret" || keyType === "jwt_service_role") {
    return {
      configured: false,
      partialOrInvalid: true,
      configurationError:
        "Phát hiện secret/service_role key trong VITE_SUPABASE_ANON_KEY. Trình duyệt chỉ được phép dùng public anon hoặc publishable key.",
      keyType,
    };
  }

  if (keyType === "unknown") {
    return {
      configured: false,
      partialOrInvalid: true,
      configurationError:
        "Định dạng VITE_SUPABASE_ANON_KEY không hợp lệ (cần legacy anon JWT hoặc sb_publishable_... key).",
      keyType,
    };
  }

  if (keyType === "jwt_anon") {
    const urlRef = extractClientSupabaseProjectRef(url);
    const jwtMeta = extractClientJwtMetadata(anonKey);
    if (urlRef && jwtMeta?.ref && jwtMeta.ref !== urlRef) {
      return {
        configured: false,
        partialOrInvalid: true,
        configurationError:
          "VITE_SUPABASE_ANON_KEY (legacy anon JWT) thuộc project Supabase khác với VITE_SUPABASE_URL.",
        keyType,
      };
    }
  }

  return {
    configured: true,
    partialOrInvalid: false,
    configurationError: null,
    keyType,
  };
}

export const supabaseClientValidation = validateSupabaseClientEnv();
export const isSupabaseConfigured =
  APP_MODE === "production" && supabaseClientValidation.configured;
export const hasPartialOrInvalidSupabaseConfig =
  APP_MODE === "production" && supabaseClientValidation.partialOrInvalid;
export const supabaseConfigError =
  APP_MODE === "production" ? supabaseClientValidation.configurationError : null;
export const supabaseClientKeyType = supabaseClientValidation.keyType;

/**
 * Isolated Demo Authentication Mode:
 * - Always enabled when APP_MODE === "demo" (default).
 * - In APP_MODE === "production", allowed only when Supabase is unconfigured in dev/preview.
 */
export function isDemoAuthAllowed(): boolean {
  if (APP_MODE === "demo") return true;
  if (isSupabaseConfigured || hasPartialOrInvalidSupabaseConfig) return false;
  const env = (import.meta as any).env ?? {};
  if (env.VITE_ENABLE_DEMO_MODE === "false") return false;
  return Boolean(env.DEV || env.VITE_ENABLE_DEMO_MODE === "true");
}

// Single canonical Supabase browser client (never instantiated when APP_MODE === "demo")
export const supabase =
  APP_MODE === "production" && supabaseClientValidation.configured
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEMO_SESSION_STORAGE_KEY = "studyhub_demo_session";

const USER_SCOPED_STORAGE_KEYS = [
  "ai_study_profile",
  "ai_study_todos",
  "ai_study_notes",
  "ai_study_calendar_events",
  "ai_study_sessions",
  "studyhub_sprint8_last_lesson",
];

const USER_SCOPED_STORAGE_PREFIXES = [
  "ai_study_profile__",
  "ai_study_notes__",
  "ai_study_calendar_events__",
  "ai_study_sessions__",
  "ai_study_todo_uuid_map_",
  "studyhub_tutor_",
  "studyhub_dashboard_",
  "studyhub_diagnosis_",
  "studyhub_sprint8_last_lesson__",
];

export function getScopedLocalStorageKey(
  baseKey: string,
  userId?: string | null
): string {
  const normalizedId =
    typeof userId === "string" && userId.trim()
      ? userId.trim()
      : getStoredDemoSession()?.profile.id || "guest";
  return `${baseKey}__${normalizedId}`;
}

export function clearUserScopedStorage(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && USER_SCOPED_STORAGE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Define Type Schemas
export interface Todo {
  id: string;
  title: string;
  is_completed: boolean;
  deadline: string | null;
  priority: "low" | "medium" | "high";
  created_at: string;
}

export interface StickyNote {
  id: string;
  content: string;
  color: string;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  event_date: string;
  time?: string;
  notes?: string;
  created_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  education_level?: string;
  grade?: number;
  role?: string;
  updated_at?: string;
  xp: number;
  level: number;
  current_streak: number;
  pet_name: string;
  pet_xp: number;
  pet_level: number;
}

export interface DemoSessionRecord {
  profile: Profile;
  role: "student";
  createdAt: string;
}

export function getStoredDemoSession(): DemoSessionRecord | null {
  if (typeof window === "undefined" || !isDemoAuthAllowed()) return null;
  try {
    const raw = localStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoSessionRecord;
    if (!parsed?.profile?.id || parsed.role !== "student") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createStoredDemoSession(displayName?: string): DemoSessionRecord {
  if (!isDemoAuthAllowed()) {
    throw new Error("Demo Mode is disabled when Supabase Authentication is active.");
  }
  const cleanName = (displayName || "").trim() || "Học sinh Demo (Preview)";
  const record: DemoSessionRecord = {
    role: "student",
    createdAt: new Date().toISOString(),
    profile: {
      id: "demo-student-preview",
      email: "demo-student@studyhub.local",
      full_name: cleanName,
      avatar_url: "",
      xp: 120,
      level: 2,
      current_streak: 3,
      pet_name: "Pomo",
      pet_xp: 40,
      pet_level: 1,
    },
  };
  localStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(record));
  return record;
}

export function clearStoredDemoSession(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

// --- SINGLE-FLIGHT TOKEN REFRESH & AUTH LIFECYCLE BRIDGES ---
let inFlightRefreshPromise: Promise<string | null> | null = null;
let authReadyWaiter: (() => Promise<void>) | null = null;
let sessionExpiredHandler: ((reason?: string) => void) | null = null;

export function registerAuthReadyWaiter(waiter: (() => Promise<void>) | null): void {
  authReadyWaiter = waiter;
}

export async function waitForAuthReady(): Promise<void> {
  if (authReadyWaiter) {
    await authReadyWaiter();
  }
}

export function registerSessionExpiredHandler(
  handler: ((reason?: string) => void) | null
): void {
  sessionExpiredHandler = handler;
}

export function notifySessionExpired(reason?: string): void {
  if (sessionExpiredHandler) {
    sessionExpiredHandler(reason);
  }
}

export type TokenRefreshOutcome =
  | { status: "ok"; token: string }
  | { status: "no_session" }
  | { status: "expired" }
  | { status: "network_error" };

let inFlightRefreshOutcomePromise: Promise<TokenRefreshOutcome> | null = null;

export async function getValidAccessTokenOutcome(options?: {
  forceRefresh?: boolean;
}): Promise<TokenRefreshOutcome> {
  if (!supabase) return { status: "no_session" };

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return { status: "no_session" };
    }

    const expiresAtMs =
      typeof session.expires_at === "number" ? session.expires_at * 1000 : 0;
    const isNearExpiry =
      expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000;

    if (!options?.forceRefresh && session.access_token && !isNearExpiry) {
      return { status: "ok", token: session.access_token };
    }

    if (!inFlightRefreshOutcomePromise) {
      inFlightRefreshOutcomePromise = (async (): Promise<TokenRefreshOutcome> => {
        try {
          const { data, error } = await supabase.auth.refreshSession();
          if (error) {
            const errName = (error as any)?.name || "";
            const errMsg = (error.message || "").toLowerCase();
            if (
              errName === "AuthRetryableFetchError" ||
              errMsg.includes("fetch") ||
              errMsg.includes("network") ||
              errMsg.includes("timeout")
            ) {
              return { status: "network_error" };
            }
            return { status: "expired" };
          }
          if (!data.session?.access_token) {
            return { status: "expired" };
          }
          return { status: "ok", token: data.session.access_token };
        } catch {
          return { status: "network_error" };
        } finally {
          inFlightRefreshOutcomePromise = null;
        }
      })();
    }

    return await inFlightRefreshOutcomePromise;
  } catch {
    return { status: "network_error" };
  }
}

/**
 * Returns a fresh Supabase JWT access token, performing at most ONE concurrent
 * `refreshSession()` call (single-flight lock) if the token is expired or within 60s of expiry.
 */
export async function getValidAccessToken(options?: {
  forceRefresh?: boolean;
}): Promise<string | null> {
  const outcome = await getValidAccessTokenOutcome(options);
  return outcome.status === "ok" ? outcome.token : null;
}

export interface ProfileFetchResult {
  profile: Profile | null;
  exists: boolean;
  error: string | null;
}

const PROFILE_PUBLIC_COLUMNS =
  "id, email, full_name, avatar_url, xp, level, current_streak, pet_name, pet_xp, pet_level";

function formatProfileDbError(error: unknown, fallbackMessage: string): string {
  if (!error || typeof error !== "object") {
    return typeof error === "string" && error.trim() ? error : fallbackMessage;
  }
  const obj = error as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof obj.code === "string" ? obj.code.trim() : "";
  const message = typeof obj.message === "string" ? obj.message : "";
  const combined = `${code} ${message}`.toLowerCase();

  if (
    code === "PGRST205" ||
    code === "42P01" ||
    combined.includes("in the schema cache") ||
    combined.includes("could not find the table") ||
    (combined.includes("relation") && combined.includes("does not exist"))
  ) {
    return "Không tìm thấy bảng public.profiles trong schema cache của Supabase. Vui lòng chạy migration 018_ensure_public_profiles_and_schema_sync.sql và reload schema cache.";
  }

  return message || fallbackMessage;
}

function mapProfileRow(
  data: Record<string, any>,
  fallbackEmail: string | null
): Profile {
  return {
    id: String(data.id),
    email: typeof data.email === "string" ? data.email : fallbackEmail,
    full_name: typeof data.full_name === "string" ? data.full_name : null,
    avatar_url: typeof data.avatar_url === "string" ? data.avatar_url : "",
    xp: typeof data.xp === "number" ? data.xp : 0,
    level: typeof data.level === "number" ? data.level : 1,
    current_streak: typeof data.current_streak === "number" ? data.current_streak : 0,
    pet_name: typeof data.pet_name === "string" && data.pet_name ? data.pet_name : "Pomo",
    pet_xp: typeof data.pet_xp === "number" ? data.pet_xp : 0,
    pet_level: typeof data.pet_level === "number" ? data.pet_level : 1,
  };
}

export const dbService = {
  // --- PROFILE & PET OPERATIONS ---
  getProfileWithStatus: async (knownUser?: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, any>;
  }): Promise<ProfileFetchResult> => {
    if (supabase) {
      try {
        let user = knownUser;
        if (!user) {
          const {
            data: { user: fetchedUser },
            error: userErr,
          } = await supabase.auth.getUser();
          if (userErr) {
            return { profile: null, exists: false, error: userErr.message };
          }
          user = fetchedUser ?? undefined;
        }
        if (!user) {
          return { profile: null, exists: false, error: null };
        }

        const { data, error } = await supabase
          .from("profiles")
          .select(PROFILE_PUBLIC_COLUMNS)
          .eq("id", user.id)
          .maybeSingle();

        if (error) {
          return {
            profile: null,
            exists: false,
            error: formatProfileDbError(error, "Không thể tải hồ sơ cá nhân."),
          };
        }

        if (data) {
          const profile = mapProfileRow(data as Record<string, any>, user.email || null);
          localStorage.setItem(
            getScopedLocalStorageKey("ai_study_profile", user.id),
            JSON.stringify(profile)
          );
          return { profile, exists: true, error: null };
        }

        return { profile: null, exists: false, error: null };
      } catch (err) {
        const msg = formatProfileDbError(err, "Lỗi khi lấy Profile từ Supabase.");
        console.error("Lỗi khi lấy Profile từ Supabase:", msg);
        return { profile: null, exists: false, error: msg };
      }
    }

    const demo = getStoredDemoSession();
    return {
      profile: demo ? demo.profile : null,
      exists: Boolean(demo),
      error: null,
    };
  },

  ensureProfileExists: async (knownUser: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, any>;
  }): Promise<Profile> => {
    if (!supabase) {
      const demo = getStoredDemoSession();
      if (demo) return demo.profile;
      throw new Error("Supabase chưa được cấu hình để khởi tạo hồ sơ.");
    }

    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user || user.id !== knownUser.id) {
      throw new Error("Phiên đăng nhập không hợp lệ hoặc không khớp với người dùng.");
    }

    const defaultName =
      (typeof user.user_metadata?.full_name === "string" &&
        user.user_metadata.full_name.trim()) ||
      (typeof user.user_metadata?.name === "string" &&
        user.user_metadata.name.trim()) ||
      "Học viên mới";
    const defaultAvatar =
      typeof user.user_metadata?.avatar_url === "string"
        ? user.user_metadata.avatar_url
        : "";

    const { error: upsertErr } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        email: user.email || knownUser.email || null,
        full_name: defaultName,
        avatar_url: defaultAvatar,
        xp: 0,
        level: 1,
        current_streak: 0,
        pet_name: "Pomo",
        pet_xp: 0,
        pet_level: 1,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    if (upsertErr) {
      throw new Error(
        formatProfileDbError(upsertErr, "Không thể khởi tạo hồ sơ học viên trên Supabase.")
      );
    }

    const { data, error: fetchErr } = await supabase
      .from("profiles")
      .select(PROFILE_PUBLIC_COLUMNS)
      .eq("id", user.id)
      .single();

    if (fetchErr || !data) {
      throw new Error(
        formatProfileDbError(fetchErr, "Không thể đọc lại hồ sơ học viên sau khi đồng bộ.")
      );
    }

    const profile = mapProfileRow(data as Record<string, any>, user.email || null);
    localStorage.setItem(
      getScopedLocalStorageKey("ai_study_profile", user.id),
      JSON.stringify(profile)
    );
    return profile;
  },

  getProfile: async (knownUser?: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, any>;
  }): Promise<Profile | null> => {
    const res = await dbService.getProfileWithStatus(knownUser);
    return res.profile;
  },

  saveProfile: async (profile: Profile): Promise<void> => {
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || user.id !== profile.id) {
        throw new Error("Phiên đăng nhập không khớp với hồ sơ cần lưu.");
      }

      const cleanFullName =
        typeof profile.full_name === "string" ? profile.full_name.trim() || null : null;
      const cleanAvatarUrl =
        typeof profile.avatar_url === "string" ? profile.avatar_url.trim() : "";
      const cleanPetName =
        typeof profile.pet_name === "string" && profile.pet_name.trim()
          ? profile.pet_name.trim()
          : "Pomo";

      // Only send user-editable fields; system-managed learning/governance fields are protected by DB triggers
      const editablePatch = {
        full_name: cleanFullName,
        avatar_url: cleanAvatarUrl,
        pet_name: cleanPetName,
        updated_at: new Date().toISOString(),
      };

      const { data: updatedRow, error } = await supabase
        .from("profiles")
        .update(editablePatch)
        .eq("id", user.id)
        .select(PROFILE_PUBLIC_COLUMNS)
        .maybeSingle();

      if (error) {
        throw new Error(formatProfileDbError(error, "Không thể lưu hồ sơ lên Supabase."));
      }

      let syncedRow = updatedRow;
      if (!syncedRow) {
        await dbService.ensureProfileExists(user);
        const { data: retryRow, error: retryErr } = await supabase
          .from("profiles")
          .update(editablePatch)
          .eq("id", user.id)
          .select(PROFILE_PUBLIC_COLUMNS)
          .single();

        if (retryErr) {
          throw new Error(formatProfileDbError(retryErr, "Không thể lưu hồ sơ lên Supabase."));
        }
        syncedRow = retryRow;
      }

      if (syncedRow) {
        const mapped = mapProfileRow(syncedRow as Record<string, any>, user.email || null);
        localStorage.setItem(
          getScopedLocalStorageKey("ai_study_profile", user.id),
          JSON.stringify(mapped)
        );
      }
      return;
    }

    const demo = getStoredDemoSession();
    if (demo && profile.id === demo.profile.id) {
      localStorage.setItem(
        DEMO_SESSION_STORAGE_KEY,
        JSON.stringify({ ...demo, profile })
      );
    }
  },

  recordProfileActivity: async (
    activityType:
      | "pomodoro_focus"
      | "pomodoro_break"
      | "todo_complete"
      | "pet_feed"
      | "daily_checkin",
    options?: {
      activityKey?: string;
      referenceId?: string;
    }
  ): Promise<{
    levelUp: boolean;
    petLevelUp: boolean;
    alreadyRewarded?: boolean;
    alreadyCheckedInToday?: boolean;
    updatedProfile: Profile | null;
  }> => {
    if (supabase) {
      const token = await getValidAccessToken();
      if (!token) {
        throw new Error("Phiên đăng nhập Supabase không hợp lệ hoặc đã hết hạn.");
      }

      const response = await fetch("/api/student/profile/reward", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          activityType,
          ...(options?.activityKey ? { activityKey: options.activityKey } : {}),
          ...(options?.referenceId ? { referenceId: options.referenceId } : {}),
        }),
      });

      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success || !json?.data) {
        throw new Error(
          json?.error?.message || "Không thể đồng bộ tiến độ học tập với máy chủ."
        );
      }

      const data = json.data as {
        levelUp: boolean;
        petLevelUp: boolean;
        alreadyRewarded?: boolean;
        alreadyCheckedInToday?: boolean;
        updatedProfile: Record<string, any> | null;
      };

      const mapped = data.updatedProfile
        ? mapProfileRow(data.updatedProfile, null)
        : null;
      if (mapped) {
        localStorage.setItem(
          getScopedLocalStorageKey("ai_study_profile", mapped.id),
          JSON.stringify(mapped)
        );
      }

      return {
        levelUp: Boolean(data.levelUp),
        petLevelUp: Boolean(data.petLevelUp),
        alreadyRewarded: Boolean(data.alreadyRewarded),
        alreadyCheckedInToday: Boolean(data.alreadyCheckedInToday),
        updatedProfile: mapped,
      };
    }

    const demo = getStoredDemoSession();
    if (!demo) {
      return { levelUp: false, petLevelUp: false, updatedProfile: null };
    }

    const xpMap: Record<typeof activityType, number> = {
      pomodoro_focus: 25,
      pomodoro_break: 5,
      todo_complete: 10,
      pet_feed: 15,
      daily_checkin: 15,
    };
    const gainedXp = xpMap[activityType];
    const updated: Profile = { ...demo.profile };
    const oldLevel = updated.level;
    updated.xp += gainedXp;
    const newLevel = Math.floor(0.1 * Math.sqrt(updated.xp)) + 1;
    updated.level = newLevel;
    const levelUp = newLevel > oldLevel;

    updated.pet_xp += gainedXp;
    let petLevelUp = false;
    while (updated.pet_xp >= 100) {
      updated.pet_xp -= 100;
      updated.pet_level += 1;
      petLevelUp = true;
    }

    if (activityType === "daily_checkin") {
      updated.current_streak += 1;
    }

    localStorage.setItem(
      DEMO_SESSION_STORAGE_KEY,
      JSON.stringify({ ...demo, profile: updated })
    );

    return {
      levelUp,
      petLevelUp,
      alreadyRewarded: false,
      alreadyCheckedInToday: false,
      updatedProfile: updated,
    };
  },

  addXp: async (
    gainedXp: number,
    options?: {
      activityKey?: string;
      referenceId?: string;
    }
  ): Promise<{
    levelUp: boolean;
    petLevelUp: boolean;
    alreadyRewarded?: boolean;
    updatedProfile: Profile | null;
  }> => {
    const activityType =
      gainedXp >= 25
        ? "pomodoro_focus"
        : gainedXp >= 15
          ? "pet_feed"
          : gainedXp >= 10
            ? "todo_complete"
            : "pomodoro_break";
    return dbService.recordProfileActivity(activityType, options);
  },

  // --- TODOS OPERATIONS ---
  getTodos: async (): Promise<Todo[]> => {
    if (supabase) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          return [];
        }
        const { data, error } = await supabase
          .from("todos")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        if (!error && data) {
          return data as Todo[];
        }
      } catch (err) {
        console.error("Lỗi khi tải dữ liệu từ Supabase: ", err);
      }
      return [];
    }

    const local = localStorage.getItem("ai_study_todos");
    if (local) {
      try {
        return JSON.parse(local);
      } catch {
        return [];
      }
    }

    if (!getStoredDemoSession()) {
      return [];
    }

    const initialTodos: Todo[] = [
      {
        id: generateUuid(),
        title: "Ôn tập Chương 1: Chuyển động thẳng biến đổi đều (Vật lý 10)",
        is_completed: false,
        deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        priority: "high",
        created_at: new Date().toISOString(),
      },
      {
        id: generateUuid(),
        title: "Hoàn thành bài kiểm tra chẩn đoán Động lực học",
        is_completed: true,
        deadline: new Date().toISOString(),
        priority: "medium",
        created_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      },
    ];
    localStorage.setItem("ai_study_todos", JSON.stringify(initialTodos));
    return initialTodos;
  },

  saveTodos: async (todos: Todo[]): Promise<void> => {
    if (supabase) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const mapStorageKey = `ai_study_todo_uuid_map_${user.id}`;
        let legacyUuidMap: Record<string, string> = {};
        try {
          const rawMap = localStorage.getItem(mapStorageKey);
          if (rawMap) {
            legacyUuidMap = JSON.parse(rawMap) as Record<string, string>;
          }
        } catch {
          legacyUuidMap = {};
        }

        let mapUpdated = false;
        const normalizedTodos: Todo[] = todos.map((t) => {
          if (UUID_REGEX.test(t.id)) {
            return t;
          }
          if (!legacyUuidMap[t.id] || !UUID_REGEX.test(legacyUuidMap[t.id])) {
            legacyUuidMap[t.id] = generateUuid();
            mapUpdated = true;
          }
          return {
            ...t,
            id: legacyUuidMap[t.id],
          };
        });

        if (mapUpdated) {
          localStorage.setItem(mapStorageKey, JSON.stringify(legacyUuidMap));
        }

        const { data: existingData, error: existingErr } = await supabase
          .from("todos")
          .select("id")
          .eq("user_id", user.id);

        if (existingErr) {
          console.warn("Supabase read todos warning:", existingErr);
        }

        const existingIds = new Set((existingData || []).map((t) => t.id));
        const currentIds = new Set(normalizedTodos.map((t) => t.id));

        const idsToDelete = [...existingIds].filter((id) => !currentIds.has(id));
        if (idsToDelete.length > 0) {
          const { error: deleteErr } = await supabase
            .from("todos")
            .delete()
            .eq("user_id", user.id)
            .in("id", idsToDelete);
          if (deleteErr) console.warn("Supabase delete todos warning:", deleteErr);
        }

        if (normalizedTodos.length > 0) {
          const { error } = await supabase.from("todos").upsert(
            normalizedTodos.map((t) => ({
              id: t.id,
              user_id: user.id,
              title: t.title,
              is_completed: t.is_completed,
              deadline: t.deadline,
              priority: t.priority,
              created_at: t.created_at,
            }))
          );
          if (error) console.warn("Supabase upsert warning:", error);
        }
        return;
      } catch (err) {
        console.error("Lỗi lưu Supabase:", err);
        return;
      }
    }

    localStorage.setItem("ai_study_todos", JSON.stringify(todos));
  },

  // --- STICKY NOTES OPERATIONS ---
  getNotes: async (userId?: string | null): Promise<StickyNote[]> => {
    let scopeId = userId ?? null;
    if (!scopeId && supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      scopeId = user?.id ?? null;
    }
    if (!scopeId) {
      const demo = getStoredDemoSession();
      if (!demo) return [];
      scopeId = demo.profile.id;
    }

    const scopedKey = getScopedLocalStorageKey("ai_study_notes", scopeId);
    const raw = localStorage.getItem(scopedKey);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    }
    return [];
  },

  saveNotes: async (notes: StickyNote[], userId?: string | null): Promise<void> => {
    let scopeId = userId ?? null;
    if (!scopeId && supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      scopeId = user?.id ?? null;
    }
    if (!scopeId) {
      const demo = getStoredDemoSession();
      if (!demo) return;
      scopeId = demo.profile.id;
    }
    localStorage.setItem(
      getScopedLocalStorageKey("ai_study_notes", scopeId),
      JSON.stringify(notes)
    );
  },

  // --- CALENDAR EVENTS OPERATIONS ---
  getCalendarEvents: async (userId?: string | null): Promise<CalendarEvent[]> => {
    let scopeId = userId ?? null;
    if (!scopeId && supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      scopeId = user?.id ?? null;
    }
    if (!scopeId) {
      const demo = getStoredDemoSession();
      if (!demo) return [];
      scopeId = demo.profile.id;
    }

    const scopedKey = getScopedLocalStorageKey("ai_study_calendar_events", scopeId);
    const raw = localStorage.getItem(scopedKey);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    }
    return [];
  },

  saveCalendarEvents: async (
    events: CalendarEvent[],
    userId?: string | null
  ): Promise<void> => {
    let scopeId = userId ?? null;
    if (!scopeId && supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      scopeId = user?.id ?? null;
    }
    if (!scopeId) {
      const demo = getStoredDemoSession();
      if (!demo) return;
      scopeId = demo.profile.id;
    }
    localStorage.setItem(
      getScopedLocalStorageKey("ai_study_calendar_events", scopeId),
      JSON.stringify(events)
    );
  },

  // --- POMODORO SESSIONS (SCOPED) ---
  getPomodoroSessions: <T = any>(userId?: string | null): T[] => {
    if (typeof window === "undefined") return [];
    const scopeId = userId || getStoredDemoSession()?.profile.id || null;
    if (!scopeId) return [];
    const raw = localStorage.getItem(
      getScopedLocalStorageKey("ai_study_sessions", scopeId)
    );
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  },

  savePomodoroSessions: <T = any>(sessions: T[], userId?: string | null): void => {
    if (typeof window === "undefined") return;
    const scopeId = userId || getStoredDemoSession()?.profile.id || null;
    if (!scopeId) return;
    localStorage.setItem(
      getScopedLocalStorageKey("ai_study_sessions", scopeId),
      JSON.stringify(sessions)
    );
  },

  isConfigured: (): boolean => isSupabaseConfigured,

  getAccessToken: async (options?: { forceRefresh?: boolean }): Promise<string | null> =>
    getValidAccessToken(options),
};
