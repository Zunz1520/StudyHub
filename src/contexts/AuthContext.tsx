import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { UserRole } from "../types/diagnosis";
import { apiFetch, ApiError } from "../lib/apiClient";
import { demoAuthAdapter, loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { localDataProvider } from "../data/LocalDataProvider";
import { APP_MODE, isDemoAppMode } from "../config/appMode";
import {
  clearStoredDemoSession,
  clearUserScopedStorage,
  createStoredDemoSession,
  dbService,
  getStoredDemoSession,
  hasPartialOrInvalidSupabaseConfig,
  isDemoAuthAllowed,
  isSupabaseConfigured,
  registerAuthReadyWaiter,
  registerSessionExpiredHandler,
  supabase,
  supabaseConfigError,
  type Profile,
} from "../lib/supabase";
import type { AuthMeSummary } from "../lib/adminApi";

export type AuthStatus =
  | "INITIALIZING"
  | "CONFIGURATION_ERROR"
  | "PROFILE_LOADING"
  | "PROFILE_ERROR"
  | "AUTHENTICATED"
  | "SESSION_EXPIRED"
  | "UNAUTHENTICATED";

export type AuthMode = "supabase" | "demo" | "unconfigured" | "misconfigured";

export type ProfileSyncStatus = "idle" | "loading" | "ready" | "error";

export interface AuthUserSummary {
  id: string;
  email: string | null;
}

export interface SessionInput {
  user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, any>;
  };
  access_token?: string | null;
}

export interface AuthContextValue {
  status: AuthStatus;
  mode: AuthMode;
  isReady: boolean;
  isInitializing: boolean;
  isProfileLoading: boolean;
  hasActiveSession: boolean;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  supabaseConfigured: boolean;
  demoAllowed: boolean;
  isDemoAdminView: boolean;
  setIsDemoAdminView: (enabled: boolean) => void;
  configurationError: string | null;
  user: AuthUserSummary | null;
  profile: Profile | null;
  profileStatus: ProfileSyncStatus;
  profileError: string | null;
  authSummary: AuthMeSummary | null;
  authzVerified: boolean;
  appRole: UserRole;
  isStaff: boolean;
  permissions: Record<string, string[]>;
  error: string | null;
  sessionEpoch: number;
  signInWithPassword: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithPassword: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ error?: string; needsEmailConfirmation?: boolean }>;
  signInDemo: (displayName?: string) => Promise<{ error?: string }>;
  signInDemoWithCredentials: (
    username: string,
    password: string,
    displayName?: string
  ) => Promise<{ error?: string }>;
  refreshDemoProfile: () => Promise<void>;
  resetDemoData: () => Promise<{ userModifiedRecordsRemoved: number }>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  retryProfile: () => Promise<void>;
  updateProfileLocally: (updated: Profile) => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getSessionIdentity(session: SessionInput): string {
  const tokenTail = session.access_token
    ? session.access_token.slice(-16)
    : "no-token";
  return `${session.user.id}:${tokenTail}`;
}

function buildProfileFromMeSummary(
  meSummary: AuthMeSummary | null | undefined,
  sessionUser: SessionInput["user"]
): Profile | null {
  const raw = meSummary?.profile;
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") {
    return null;
  }
  return {
    id: raw.id,
    email: typeof raw.email === "string" ? raw.email : sessionUser.email ?? null,
    full_name: typeof raw.full_name === "string" ? raw.full_name : null,
    avatar_url: typeof raw.avatar_url === "string" ? raw.avatar_url : "",
    xp: typeof raw.xp === "number" ? raw.xp : 0,
    level: typeof raw.level === "number" ? raw.level : 1,
    current_streak:
      typeof raw.current_streak === "number" ? raw.current_streak : 0,
    pet_name: typeof raw.pet_name === "string" && raw.pet_name ? raw.pet_name : "Pomo",
    pet_xp: typeof raw.pet_xp === "number" ? raw.pet_xp : 0,
    pet_level: typeof raw.pet_level === "number" ? raw.pet_level : 1,
  };
}

function readOAuthCallbackError(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(
      window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash
    );
    const errDesc =
      searchParams.get("error_description") ||
      hashParams.get("error_description") ||
      searchParams.get("error") ||
      hashParams.get("error");
    return errDesc ? errDesc.trim() : null;
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialMode: AuthMode = hasPartialOrInvalidSupabaseConfig
    ? "misconfigured"
    : isSupabaseConfigured
      ? "supabase"
      : "unconfigured";

  const [status, setStatus] = useState<AuthStatus>("INITIALIZING");
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [configurationError, setConfigurationError] = useState<string | null>(
    supabaseConfigError
  );
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileStatus, setProfileStatus] = useState<ProfileSyncStatus>("idle");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [authzVerified, setAuthzVerified] = useState<boolean>(false);
  const [appRole, setAppRole] = useState<UserRole>("student");
  const [isStaff, setIsStaff] = useState<boolean>(false);
  const [permissions, setPermissions] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState<number>(1);
  const [demoAllowed, setDemoAllowed] = useState<boolean>(() => {
    const env = (import.meta as any).env ?? {};
    if (env.VITE_ENABLE_DEMO_MODE === "false") return false;
    return isDemoAuthAllowed() || !isSupabaseConfigured || env.VITE_ENABLE_DEMO_MODE === "true";
  });
  const [isDemoAdminView, setIsDemoAdminView] = useState<boolean>(false);

  const activeUserIdRef = useRef<string | null>(null);
  const statusRef = useRef<AuthStatus>("INITIALIZING");
  const hydrationGenerationRef = useRef<number>(0);
  const inFlightHydrationRef = useRef<Promise<void> | null>(null);
  const inFlightSessionIdentityRef = useRef<string | null>(null);
  const lastCompletedIdentityRef = useRef<string | null>(null);

  const readyResolveRef = useRef<(() => void) | null>(null);
  const readyPromiseRef = useRef<Promise<void>>(
    new Promise<void>((resolve) => {
      readyResolveRef.current = resolve;
    })
  );

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const markAuthReady = useCallback(() => {
    if (readyResolveRef.current) {
      readyResolveRef.current();
      readyResolveRef.current = null;
    }
  }, []);

  const resetToLoggedOutState = useCallback(
    (
      nextStatus: "UNAUTHENTICATED" | "SESSION_EXPIRED" | "CONFIGURATION_ERROR",
      nextError?: string | null
    ) => {
      // Invalidate any in-flight hydration immediately so stale requests cannot re-authenticate
      hydrationGenerationRef.current += 1;
      inFlightHydrationRef.current = null;
      inFlightSessionIdentityRef.current = null;
      lastCompletedIdentityRef.current = null;

      const hadActiveUser = activeUserIdRef.current !== null;
      activeUserIdRef.current = null;
      setUser(null);
      setProfile(null);
      setProfileStatus("idle");
      setProfileError(null);
      setAuthzVerified(false);
      setAppRole("student");
      setIsStaff(false);
      setPermissions({});
      if (nextStatus === "CONFIGURATION_ERROR") {
        setMode("misconfigured");
        setDemoAllowed(false);
        setConfigurationError(
          nextError ?? supabaseConfigError ?? "Cấu hình Supabase chưa hợp lệ."
        );
      } else {
        setMode(
          hasPartialOrInvalidSupabaseConfig
            ? "misconfigured"
            : isSupabaseConfigured
              ? "supabase"
              : "unconfigured"
        );
      }
      setError(nextError ?? null);
      setStatus(nextStatus);
      if (hadActiveUser || nextStatus === "SESSION_EXPIRED") {
        setSessionEpoch((e) => e + 1);
      }
    },
    []
  );

  const hydrateFromSupabaseSession = useCallback(
    async (
      sessionInput: SessionInput | null,
      options?: { isTokenRefresh?: boolean; force?: boolean }
    ): Promise<void> => {
      if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError) {
        resetToLoggedOutState(
          "CONFIGURATION_ERROR",
          supabaseConfigError ?? "Cấu hình Supabase trên trình duyệt không hợp lệ."
        );
        return;
      }

      if (!sessionInput?.user) {
        clearUserScopedStorage();
        resetToLoggedOutState("UNAUTHENTICATED", null);
        return;
      }

      const sessionUser = sessionInput.user;
      const sessionIdentity = getSessionIdentity(sessionInput);

      // Single-flight deduplication for identical session identity
      if (
        !options?.force &&
        inFlightHydrationRef.current &&
        inFlightSessionIdentityRef.current === sessionIdentity
      ) {
        return inFlightHydrationRef.current;
      }

      // Skip redundant re-hydration if this exact session identity already completed cleanly
      if (
        !options?.force &&
        lastCompletedIdentityRef.current === sessionIdentity &&
        activeUserIdRef.current === sessionUser.id &&
        statusRef.current === "AUTHENTICATED"
      ) {
        return;
      }

      // Silent token refresh for already-authenticated same user should not flash loading
      const isSilentRefresh =
        Boolean(options?.isTokenRefresh) &&
        activeUserIdRef.current === sessionUser.id &&
        statusRef.current === "AUTHENTICATED";

      const currentGen = ++hydrationGenerationRef.current;
      inFlightSessionIdentityRef.current = sessionIdentity;

      const performHydration = async () => {
        const previousUserId = activeUserIdRef.current;
        const userChanged = previousUserId !== null && previousUserId !== sessionUser.id;
        if (userChanged) {
          clearUserScopedStorage();
          setProfile(null);
          setAuthzVerified(false);
          setAppRole("student");
          setIsStaff(false);
          setPermissions({});
        }
        activeUserIdRef.current = sessionUser.id;

        setUser({ id: sessionUser.id, email: sessionUser.email ?? null });
        setMode("supabase");
        setDemoAllowed(false);
        clearStoredDemoSession();

        if (!isSilentRefresh) {
          setStatus("PROFILE_LOADING");
          setProfileStatus("loading");
          setProfileError(null);
        }

        try {
          const [profileSettled, meSettled] = await Promise.allSettled([
            dbService.getProfileWithStatus(sessionUser),
            apiFetch<AuthMeSummary>("/api/auth/me", {
              skipAuthWait: true,
              accessTokenOverride: sessionInput.access_token ?? undefined,
              defaultErrorMessage: "Không thể xác minh thông tin tài khoản.",
            }),
          ]);

          if (hydrationGenerationRef.current !== currentGen) {
            return;
          }

          // Tier C: Authorization (/api/auth/me)
          if (meSettled.status === "rejected") {
            const err = meSettled.reason;
            if (
              err instanceof ApiError &&
              (err.code === "CONFIGURATION_ERROR" ||
                err.code === "SUPABASE_NOT_CONFIGURED")
            ) {
              resetToLoggedOutState("CONFIGURATION_ERROR", err.message);
              return;
            }
            if (err instanceof ApiError && (err.status === 403 || err.code === "FORBIDDEN")) {
              if (supabase) {
                await supabase.auth.signOut().catch(() => undefined);
              }
              clearUserScopedStorage();
              resetToLoggedOutState("UNAUTHENTICATED", err.message);
              return;
            }
            if (
              err instanceof ApiError &&
              (err.status === 401 ||
                err.code === "SESSION_EXPIRED" ||
                err.code === "UNAUTHORIZED" ||
                err.code === "TOKEN_EXPIRED")
            ) {
              clearUserScopedStorage();
              resetToLoggedOutState(
                "SESSION_EXPIRED",
                err.message || "Phiên đăng nhập đã hết hạn."
              );
              return;
            }
            // Network / 500 / 503 SUPABASE_UNAVAILABLE: preserve valid Supabase session, never fabricate privileged roles
            if (!isSilentRefresh) {
              setAuthzVerified(false);
              setAppRole("student");
              setIsStaff(false);
              setPermissions({});
            }
            console.warn("Non-fatal /api/auth/me sync warning (session preserved):", err);
          } else if (meSettled.value?.user) {
            setAppRole(meSettled.value.user.app_role ?? "student");
            setIsStaff(Boolean(meSettled.value.user.is_staff));
            setPermissions(meSettled.value.user.permissions ?? {});
            setAuthzVerified(true);
          }

          // Tier B: Profile
          let resolvedProfile: Profile | null = null;
          let resolvedProfileError: string | null = null;

          if (profileSettled.status === "fulfilled") {
            const pRes = profileSettled.value;
            if (pRes.error) {
              resolvedProfileError = pRes.error;
            } else if (pRes.exists && pRes.profile) {
              resolvedProfile = pRes.profile;
            } else {
              // Newly created or pre-migration account whose profile row may have been created by /api/auth/me
              const meProfile =
                meSettled.status === "fulfilled"
                  ? buildProfileFromMeSummary(meSettled.value, sessionUser)
                  : null;
              if (meProfile) {
                resolvedProfile = meProfile;
              } else {
                const retryRes = await dbService.getProfileWithStatus(sessionUser);
                if (hydrationGenerationRef.current !== currentGen) return;
                if (retryRes.error) {
                  resolvedProfileError = retryRes.error;
                } else if (retryRes.exists && retryRes.profile) {
                  resolvedProfile = retryRes.profile;
                } else {
                  try {
                    resolvedProfile = await dbService.ensureProfileExists(sessionUser);
                  } catch (ensureErr) {
                    resolvedProfileError =
                      ensureErr instanceof Error
                        ? ensureErr.message
                        : "Không thể khởi tạo hồ sơ học viên trên Supabase.";
                  }
                }
              }
            }
          } else {
            const meProfile =
              meSettled.status === "fulfilled"
                ? buildProfileFromMeSummary(meSettled.value, sessionUser)
                : null;
            if (meProfile) {
              resolvedProfile = meProfile;
            } else {
              resolvedProfileError = "Không thể đồng bộ hồ sơ cá nhân từ máy chủ.";
            }
          }

          if (hydrationGenerationRef.current !== currentGen) {
            return;
          }

          lastCompletedIdentityRef.current = sessionIdentity;
          setError(null);

          if (resolvedProfileError) {
            setProfileStatus("error");
            setProfileError(resolvedProfileError);
            setStatus("PROFILE_ERROR");
          } else if (resolvedProfile) {
            setProfile(resolvedProfile);
            setProfileStatus("ready");
            setProfileError(null);
            setStatus("AUTHENTICATED");
          } else {
            setProfileStatus("error");
            setProfileError("Không tìm thấy hồ sơ người dùng trên Supabase.");
            setStatus("PROFILE_ERROR");
          }

          if (userChanged || previousUserId === null) {
            setSessionEpoch((e) => e + 1);
          }
        } finally {
          if (inFlightHydrationRef.current === currentPromise) {
            inFlightHydrationRef.current = null;
            inFlightSessionIdentityRef.current = null;
          }
        }
      };

      const currentPromise = performHydration();
      inFlightHydrationRef.current = currentPromise;
      return currentPromise;
    },
    [resetToLoggedOutState]
  );

  const loadInitialSession = useCallback(async () => {
    try {
      if (isDemoAppMode()) {
        const storedDemoSession = await demoAuthAdapter.getCurrentSession();
        if (storedDemoSession) {
          try {
            const activeDemoProfile = await localDataProvider.getActiveProfile();
            const hydratedProfile: Profile = {
              ...storedDemoSession.profile,
              id: activeDemoProfile.id,
              full_name: activeDemoProfile.fullName,
              education_level: activeDemoProfile.educationLevel,
              grade: activeDemoProfile.grade,
              xp: activeDemoProfile.xp,
              level: activeDemoProfile.level,
              current_streak: activeDemoProfile.currentStreak,
              pet_name:
                activeDemoProfile.petName ||
                storedDemoSession.profile.pet_name ||
                "Pomo",
              pet_xp: activeDemoProfile.petXp,
              pet_level: activeDemoProfile.petLevel,
              role: "student",
            };
            activeUserIdRef.current = storedDemoSession.user.id;
            setMode("demo");
            setUser({
              id: storedDemoSession.user.id,
              email: storedDemoSession.user.email,
            });
            setProfile(hydratedProfile);
            setProfileStatus("ready");
            setProfileError(null);
            setAuthzVerified(true);
            setAppRole("student");
            setIsStaff(false);
            setPermissions({});
            setError(null);
            setStatus("AUTHENTICATED");
            return;
          } catch {
            // Fall through to unauthenticated demo state
          }
        }
        setMode("demo");
        setDemoAllowed(true);
        resetToLoggedOutState("UNAUTHENTICATED", null);
        return;
      }

      if (isSupabaseConfigured || hasPartialOrInvalidSupabaseConfig) {
        clearStoredDemoSession();
      }

      if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError) {
        resetToLoggedOutState(
          "CONFIGURATION_ERROR",
          supabaseConfigError ??
            "Cấu hình biến môi trường Supabase phía trình duyệt không hợp lệ."
        );
        return;
      }

      // Verify backend auth capability and client/server env alignment before leaving INITIALIZING
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const statusRes = await fetch("/api/auth/status", {
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (statusRes.ok) {
          const json = await statusRes.json().catch(() => null);
          const serverData = json?.data as
            | {
                supabaseConfigured?: boolean;
                configurationError?: string | null;
                demoAllowed?: boolean;
              }
            | undefined;

          if (serverData?.configurationError) {
            resetToLoggedOutState("CONFIGURATION_ERROR", serverData.configurationError);
            return;
          }

          if (
            typeof serverData?.supabaseConfigured === "boolean" &&
            serverData.supabaseConfigured !== isSupabaseConfigured
          ) {
            const mismatchMsg = serverData.supabaseConfigured
              ? "Máy chủ đã bật Supabase nhưng trình duyệt thiếu VITE_SUPABASE_URL hoặc VITE_SUPABASE_ANON_KEY."
              : "Trình duyệt đã cấu hình Supabase (VITE_SUPABASE_*) nhưng máy chủ thiếu cấu hình SUPABASE_*.";
            resetToLoggedOutState("CONFIGURATION_ERROR", mismatchMsg);
            return;
          }

          if (typeof serverData?.demoAllowed === "boolean") {
            const env = (import.meta as any).env ?? {};
            const explicitlyEnabled = env.VITE_ENABLE_DEMO_MODE === "true";
            setDemoAllowed(
              env.VITE_ENABLE_DEMO_MODE !== "false" &&
                (explicitlyEnabled || Boolean(serverData.demoAllowed) || !isSupabaseConfigured)
            );
          }
        }
      } catch {
        // If /api/auth/status times out or fails transiently, continue with canonical client config
      }

      const oauthCallbackError = readOAuthCallbackError();

      // Hydrate persisted Demo Auth session if active (never touches Supabase Auth in Demo Mode)
      const storedDemoSession = await demoAuthAdapter.getCurrentSession();
      if (storedDemoSession) {
        try {
          const activeDemoProfile = await localDataProvider.getActiveProfile();
          const hydratedProfile: Profile = {
            ...storedDemoSession.profile,
            id: activeDemoProfile.id,
            full_name: activeDemoProfile.fullName,
            education_level: activeDemoProfile.educationLevel,
            grade: activeDemoProfile.grade,
            xp: activeDemoProfile.xp,
            level: activeDemoProfile.level,
            current_streak: activeDemoProfile.currentStreak,
            pet_name:
              activeDemoProfile.petName ||
              storedDemoSession.profile.pet_name ||
              "Pomo",
            pet_xp: activeDemoProfile.petXp,
            pet_level: activeDemoProfile.petLevel,
            role: "student",
          };
          activeUserIdRef.current = storedDemoSession.user.id;
          setMode("demo");
          setUser({
            id: storedDemoSession.user.id,
            email: storedDemoSession.user.email,
          });
          setProfile(hydratedProfile);
          setProfileStatus("ready");
          setProfileError(null);
          setAuthzVerified(true);
          setAppRole("student");
          setIsStaff(false);
          setPermissions({});
          setError(null);
          setStatus("AUTHENTICATED");
          return;
        } catch {
          // Fall through if local hydration failed
        }
      }

      if (supabase) {
        const {
          data: { session },
          error: sessionErr,
        } = await supabase.auth.getSession();

        if (sessionErr) {
          resetToLoggedOutState("UNAUTHENTICATED", sessionErr.message);
          return;
        }

        if (!session?.user && oauthCallbackError) {
          resetToLoggedOutState("UNAUTHENTICATED", oauthCallbackError);
          return;
        }

        await hydrateFromSupabaseSession(
          session?.user
            ? { user: session.user, access_token: session.access_token }
            : null
        );
        return;
      }

      if (isDemoAuthAllowed()) {
        const demo = getStoredDemoSession();
        if (demo) {
          activeUserIdRef.current = demo.profile.id;
          setMode("demo");
          setUser({ id: demo.profile.id, email: demo.profile.email });
          setProfile(demo.profile);
          setProfileStatus("ready");
          setProfileError(null);
          setAuthzVerified(true);
          setAppRole("student");
          setIsStaff(false);
          setPermissions({});
          setError(null);
          setStatus("AUTHENTICATED");
          return;
        }
      }

      resetToLoggedOutState("UNAUTHENTICATED", null);
    } finally {
      markAuthReady();
    }
  }, [hydrateFromSupabaseSession, markAuthReady, resetToLoggedOutState]);

  useEffect(() => {
    registerAuthReadyWaiter(() => readyPromiseRef.current);
    registerSessionExpiredHandler((reason) => {
      clearUserScopedStorage();
      resetToLoggedOutState(
        "SESSION_EXPIRED",
        reason || "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
      );
    });

    loadInitialSession();

    const authSubscription = supabase?.auth.onAuthStateChange((event, session) => {
      // Schedule async hydration outside Supabase callback to avoid auth lock deadlock
      if (event === "SIGNED_OUT") {
        setTimeout(() => {
          clearUserScopedStorage();
          resetToLoggedOutState("UNAUTHENTICATED", null);
        }, 0);
        return;
      }
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
      ) {
        const nextInput: SessionInput | null = session?.user
          ? { user: session.user, access_token: session.access_token }
          : null;
        if (!nextInput && event === "INITIAL_SESSION") {
          return;
        }
        setTimeout(() => {
          hydrateFromSupabaseSession(nextInput, {
            isTokenRefresh: event === "TOKEN_REFRESHED",
          });
        }, 0);
      }
    });

    const handleStorageChange = (event: StorageEvent) => {
      if (!event.key) return;
      if (
        event.key === "studyhub_demo_session" &&
        !isSupabaseConfigured &&
        !hasPartialOrInvalidSupabaseConfig &&
        isDemoAuthAllowed()
      ) {
        const demo = getStoredDemoSession();
        if (!demo) {
          resetToLoggedOutState("UNAUTHENTICATED", null);
        } else {
          activeUserIdRef.current = demo.profile.id;
          setMode("demo");
          setUser({ id: demo.profile.id, email: demo.profile.email });
          setProfile(demo.profile);
          setProfileStatus("ready");
          setProfileError(null);
          setAuthzVerified(true);
          setAppRole("student");
          setIsStaff(false);
          setPermissions({});
          setStatus("AUTHENTICATED");
          setSessionEpoch((e) => e + 1);
        }
      } else if (event.key.includes("auth-token") && supabase) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          hydrateFromSupabaseSession(
            session?.user
              ? { user: session.user, access_token: session.access_token }
              : null
          );
        });
      }
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      registerAuthReadyWaiter(null);
      registerSessionExpiredHandler(null);
      authSubscription?.data.subscription.unsubscribe();
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [hydrateFromSupabaseSession, loadInitialSession, resetToLoggedOutState]);

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError || mode === "misconfigured") {
        return {
          error:
            configurationError ||
            supabaseConfigError ||
            "Cấu hình Supabase chưa hợp lệ. Vui lòng kiểm tra lại biến môi trường.",
        };
      }
      if (!supabase) {
        return {
          error:
            "Supabase chưa được cấu hình. Không thể đăng nhập tài khoản thực trên môi trường này.",
        };
      }
      setError(null);
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) {
        return { error: signInErr.message };
      }
      if (data.user) {
        await hydrateFromSupabaseSession({
          user: data.user,
          access_token: data.session?.access_token ?? null,
        });
      }
      return {};
    },
    [configurationError, hydrateFromSupabaseSession, mode]
  );

  const signUpWithPassword = useCallback(
    async (
      email: string,
      password: string,
      fullName: string
    ): Promise<{ error?: string; needsEmailConfirmation?: boolean }> => {
      if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError || mode === "misconfigured") {
        return {
          error:
            configurationError ||
            supabaseConfigError ||
            "Cấu hình Supabase chưa hợp lệ. Không thể đăng ký tài khoản.",
        };
      }
      if (!supabase) {
        return {
          error:
            "Supabase chưa được cấu hình. Không thể đăng ký tài khoản thực trên môi trường này.",
        };
      }
      setError(null);
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() || "Học viên mới" },
        },
      });
      if (signUpErr) {
        return { error: signUpErr.message };
      }
      if (data.session?.user) {
        await hydrateFromSupabaseSession({
          user: data.session.user,
          access_token: data.session.access_token,
        });
        return { needsEmailConfirmation: false };
      }
      return { needsEmailConfirmation: true };
    },
    [configurationError, hydrateFromSupabaseSession, mode]
  );

  const refreshDemoProfile = useCallback(async () => {
    if (!loadStoredDemoAuthSession()) return;
    const activeDemoProfile = await localDataProvider.getActiveProfile();
    setProfile((prev) => ({
      ...(prev ?? {
        id: activeDemoProfile.id,
        email: "studyhub.demo@studyhub.edu.vn",
        full_name: activeDemoProfile.fullName,
        avatar_url: "",
        pet_name: activeDemoProfile.petName || "Pomo",
        role: "student",
      }),
      id: activeDemoProfile.id,
      full_name: activeDemoProfile.fullName,
      education_level: activeDemoProfile.educationLevel,
      grade: activeDemoProfile.grade,
      xp: activeDemoProfile.xp,
      level: activeDemoProfile.level,
      current_streak: activeDemoProfile.currentStreak,
      pet_name: activeDemoProfile.petName || prev?.pet_name || "Pomo",
      pet_xp: activeDemoProfile.petXp,
      pet_level: activeDemoProfile.petLevel,
      role: "student",
      updated_at: new Date().toISOString(),
    }));
  }, []);

  const signInDemoWithCredentials = useCallback(
    async (
      username: string,
      password: string,
      displayName?: string
    ): Promise<{ error?: string }> => {
      if (!demoAllowed) {
        return { error: "Chế độ Demo hiện đang bị tắt." };
      }
      const res = await demoAuthAdapter.signInDemo({
        username,
        password,
        displayName,
      });
      if (res.error || !res.session) {
        return { error: res.error || "Đăng nhập Demo thất bại." };
      }

      const activeDemoProfile = await localDataProvider.getActiveProfile();
      const hydratedProfile: Profile = {
        ...res.session.profile,
        id: activeDemoProfile.id,
        full_name: displayName?.trim() || activeDemoProfile.fullName,
        education_level: activeDemoProfile.educationLevel,
        grade: activeDemoProfile.grade,
        xp: activeDemoProfile.xp,
        level: activeDemoProfile.level,
        current_streak: activeDemoProfile.currentStreak,
        pet_name:
          activeDemoProfile.petName || res.session.profile.pet_name || "Pomo",
        pet_xp: activeDemoProfile.petXp,
        pet_level: activeDemoProfile.petLevel,
        role: "student",
      };

      activeUserIdRef.current = res.session.user.id;
      setMode("demo");
      setUser({ id: res.session.user.id, email: res.session.user.email });
      setProfile(hydratedProfile);
      setProfileStatus("ready");
      setProfileError(null);
      setAuthzVerified(true);
      setAppRole("student");
      setIsStaff(false);
      setPermissions({});
      setError(null);
      setStatus("AUTHENTICATED");
      setSessionEpoch((e) => e + 1);
      return {};
    },
    [demoAllowed]
  );

  const signInDemo = useCallback(
    async (displayName?: string): Promise<{ error?: string }> => {
      return signInDemoWithCredentials(
        "studyhub.demo",
        "StudyHub@2026",
        displayName
      );
    },
    [signInDemoWithCredentials]
  );

  const resetDemoData = useCallback(async () => {
    const report = await localDataProvider.resetService.resetAllDemoData();
    await refreshDemoProfile();
    setSessionEpoch((e) => e + 1);
    return { userModifiedRecordsRemoved: report.userModifiedRecordsRemoved };
  }, [refreshDemoProfile]);

  const signOut = useCallback(async () => {
    setIsDemoAdminView(false);
    resetToLoggedOutState("UNAUTHENTICATED", null);
    await demoAuthAdapter.signOut();
    clearStoredDemoSession();
    clearUserScopedStorage();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
  }, [resetToLoggedOutState]);

  const refreshSession = useCallback(async () => {
    const demoSession = await demoAuthAdapter.getCurrentSession();
    if (demoSession) {
      await refreshDemoProfile();
      setStatus("AUTHENTICATED");
      setMode("demo");
      return;
    }
    if (hasPartialOrInvalidSupabaseConfig || supabaseConfigError) {
      resetToLoggedOutState(
        "CONFIGURATION_ERROR",
        supabaseConfigError ?? "Cấu hình Supabase chưa hợp lệ."
      );
      return;
    }
    if (supabase) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      await hydrateFromSupabaseSession(
        session?.user
          ? { user: session.user, access_token: session.access_token }
          : null,
        { force: true }
      );
      return;
    }
    const demo = getStoredDemoSession();
    if (demo) {
      setProfile(demo.profile);
      setProfileStatus("ready");
      setStatus("AUTHENTICATED");
      setMode("demo");
    } else {
      resetToLoggedOutState("UNAUTHENTICATED", null);
    }
  }, [hydrateFromSupabaseSession, refreshDemoProfile, resetToLoggedOutState]);

  const retryProfile = useCallback(async () => {
    await refreshSession();
  }, [refreshSession]);

  const updateProfileLocally = useCallback((updated: Profile) => {
    setProfile(updated);
    setProfileStatus("ready");
    setProfileError(null);
    if (statusRef.current === "PROFILE_ERROR" || statusRef.current === "PROFILE_LOADING") {
      setStatus("AUTHENTICATED");
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const hasActiveSession = useMemo(
    () =>
      Boolean(user) &&
      (status === "AUTHENTICATED" ||
        status === "PROFILE_LOADING" ||
        status === "PROFILE_ERROR"),
    [status, user]
  );

  const authSummary = useMemo<AuthMeSummary | null>(() => {
    if (!hasActiveSession || !user) return null;
    return {
      user: {
        id: user.id,
        email: user.email,
        app_role: appRole,
        is_staff: isStaff,
        permissions,
      },
      profile: profile ? (profile as unknown as Record<string, any>) : null,
    };
  }, [appRole, hasActiveSession, isStaff, permissions, profile, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      mode,
      isReady: status !== "INITIALIZING",
      isInitializing: status === "INITIALIZING",
      isProfileLoading: status === "PROFILE_LOADING",
      hasActiveSession,
      isAuthenticated: status === "AUTHENTICATED" && profile !== null,
      isDemoMode: mode === "demo" && status === "AUTHENTICATED",
      supabaseConfigured: isSupabaseConfigured && mode !== "misconfigured",
      demoAllowed,
      isDemoAdminView,
      setIsDemoAdminView,
      configurationError,
      user,
      profile,
      profileStatus,
      profileError,
      authSummary,
      authzVerified,
      appRole,
      isStaff,
      permissions,
      error,
      sessionEpoch,
      signInWithPassword,
      signUpWithPassword,
      signInDemo,
      signInDemoWithCredentials,
      refreshDemoProfile,
      resetDemoData,
      signOut,
      refreshSession,
      retryProfile,
      updateProfileLocally,
      clearError,
    }),
    [
      status,
      mode,
      hasActiveSession,
      demoAllowed,
      isDemoAdminView,
      configurationError,
      user,
      profile,
      profileStatus,
      profileError,
      authSummary,
      authzVerified,
      appRole,
      isStaff,
      permissions,
      error,
      sessionEpoch,
      signInWithPassword,
      signUpWithPassword,
      signInDemo,
      signInDemoWithCredentials,
      refreshDemoProfile,
      resetDemoData,
      signOut,
      refreshSession,
      retryProfile,
      updateProfileLocally,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}
