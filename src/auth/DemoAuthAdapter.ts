import type { Profile } from "../lib/supabase";
import type {
  AuthAdapter,
  AuthAdapterSession,
  DemoLoginCredentials,
} from "./types";

export const DEMO_CREDENTIALS_HINT = {
  username: "studyhub.demo",
  password: "StudyHub@2026",
} as const;

export const DEMO_AUTH_STORAGE_KEY = "studyhub_demo_auth_session_v2";
const DEMO_USER_ID = "00000000-0000-4000-8000-202612200001";
const DEMO_EMAIL = "studyhub.demo@studyhub.edu.vn";

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restriction
  }
  return null;
}

let inMemoryFallbackSession: AuthAdapterSession | null = null;

export function buildDemoProfile(displayName?: string): Profile {
  const now = new Date().toISOString();
  return {
    id: DEMO_USER_ID,
    email: DEMO_EMAIL,
    full_name: displayName?.trim() || "Nguyễn Minh Anh (Demo)",
    avatar_url: "",
    education_level: "high_school",
    grade: 10,
    xp: 240,
    level: 2,
    current_streak: 4,
    pet_name: "Pomo",
    pet_xp: 90,
    pet_level: 2,
    role: "student",
    updated_at: now,
  };
}

export function saveStoredDemoAuthSession(session: AuthAdapterSession | null): void {
  inMemoryFallbackSession = session;
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    if (!session) {
      storage.removeItem(DEMO_AUTH_STORAGE_KEY);
      storage.removeItem("studyhub_demo_session");
    } else {
      storage.setItem(DEMO_AUTH_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore quota/storage errors
  }
}

export function loadStoredDemoAuthSession(): AuthAdapterSession | null {
  const storage = getSafeStorage();
  let raw: string | null = null;
  if (storage) {
    try {
      raw = storage.getItem(DEMO_AUTH_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }

  const candidate = raw
    ? (() => {
        try {
          return JSON.parse(raw) as AuthAdapterSession;
        } catch {
          return null;
        }
      })()
    : inMemoryFallbackSession;

  if (
    !candidate ||
    candidate.mode !== "demo" ||
    !candidate.isDemo ||
    !candidate.user?.id ||
    !candidate.profile?.id
  ) {
    return null;
  }

  if (typeof candidate.expiresAt === "number" && Date.now() >= candidate.expiresAt) {
    saveStoredDemoAuthSession(null);
    return null;
  }

  return candidate;
}

function validateCredentialsLocally(credentials: DemoLoginCredentials): {
  ok: boolean;
  error?: string;
} {
  const normalizedUser = credentials.username.trim().toLowerCase();
  const password = credentials.password;

  if (!normalizedUser || !password) {
    return {
      ok: false,
      error: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu tài khoản Demo.",
    };
  }

  const validUser =
    normalizedUser === DEMO_CREDENTIALS_HINT.username ||
    normalizedUser === DEMO_EMAIL;
  const validPass = password === DEMO_CREDENTIALS_HINT.password;

  if (!validUser || !validPass) {
    return {
      ok: false,
      error:
        "Sai tên đăng nhập hoặc mật khẩu Demo. Tài khoản mẫu: studyhub.demo / StudyHub@2026.",
    };
  }

  return { ok: true };
}

export class DemoAuthAdapter implements AuthAdapter {
  readonly mode = "demo" as const;

  async getCurrentSession(): Promise<AuthAdapterSession | null> {
    const stored = loadStoredDemoAuthSession();
    if (!stored) return null;

    if (typeof fetch === "function" && stored.accessToken?.startsWith("demo_v2.")) {
      try {
        const res = await fetch("/api/auth/demo/session", {
          headers: { Authorization: `Bearer ${stored.accessToken}` },
        });
        if (res.status === 401) {
          saveStoredDemoAuthSession(null);
          return null;
        }
      } catch {
        // Offline or server unavailable: keep verified local Demo session intact
      }
    }

    return stored;
  }

  async signInDemo(credentials: DemoLoginCredentials): Promise<{
    session?: AuthAdapterSession;
    error?: string;
  }> {
    const localCheck = validateCredentialsLocally(credentials);
    if (!localCheck.ok) {
      return { error: localCheck.error };
    }

    let serverToken: string | null = null;
    let expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

    if (typeof fetch === "function") {
      try {
        const res = await fetch("/api/auth/demo/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: credentials.username.trim(),
            password: credentials.password,
          }),
        });
        const body = await res.json().catch(() => null);
        if (res.status === 401 || res.status === 400) {
          return {
            error:
              body?.error?.message ||
              "Sai tên đăng nhập hoặc mật khẩu Demo. Tài khoản mẫu: studyhub.demo / StudyHub@2026.",
          };
        }
        if (res.ok && body?.success && body?.data?.token) {
          serverToken = body.data.token;
          if (typeof body.data.expiresAt === "number") {
            expiresAt = body.data.expiresAt;
          }
        }
      } catch {
        // Network / offline environment: allow clean local Demo session with offline token
      }
    }

    const profile = buildDemoProfile(credentials.displayName);
    const session: AuthAdapterSession = {
      mode: "demo",
      user: {
        id: profile.id,
        email: profile.email,
        username: DEMO_CREDENTIALS_HINT.username,
        fullName: profile.full_name,
      },
      profile,
      appRole: "student",
      isDemo: true,
      accessToken: serverToken ?? `demo_local_${Date.now()}`,
      expiresAt,
    };

    saveStoredDemoAuthSession(session);
    return { session };
  }

  async signOut(): Promise<void> {
    const stored = loadStoredDemoAuthSession();
    saveStoredDemoAuthSession(null);

    if (typeof fetch === "function" && stored?.accessToken?.startsWith("demo_v2.")) {
      try {
        await fetch("/api/auth/demo/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${stored.accessToken}` },
        });
      } catch {
        // Non-fatal
      }
    }
  }
}

export const demoAuthAdapter = new DemoAuthAdapter();
