# STUDYHUB 2.0 — AUTHENTICATION ROOT CAUSE INVESTIGATION REPORT
## DIAGNOSTIC FINDINGS & ANALYSIS

This document provides the definitive diagnostic investigation into the authentication, session persistence, login redirect, and state synchronization issues in StudyHub 2.0, conducted in accordance with Task 10 constraints (**DIAGNOSTIC ONLY — ZERO SOURCE CODE MODIFICATIONS**).

---

## 1. Actual Login Flow Analysis (12-Step Trace)

Tracing the login lifecycle from user initiation to dashboard render:

1. **User opens Login Page / AuthModal**: User enters credentials and clicks submit.
2. **Frontend sends login request**: `supabase.auth.signInWithPassword({ email, password })` is invoked in `AuthContext.tsx`.
3. **Supabase Auth processes**: Supabase validates credentials against Auth schema and issues JWT + refresh token.
4. **Authentication response received**: `signInWithPassword` returns `data.user` and `session`.
5. **Session stored**: Supabase SDK writes session tokens to `localStorage` (`sb-<project-id>-auth-token`).
6. **Auth State update / Listener triggered**: `supabase.auth.onAuthStateChange("SIGNED_IN")` and explicit `await hydrateFromSupabaseSession(data.user)` execute concurrently.
7. **Hydration initiated**: `hydrateFromSupabaseSession` calls `Promise.all([dbService.getProfile(), apiFetch<AuthMeSummary>("/api/auth/me")])`.
8. **Backend API verification & token transmission**: `apiFetch` attaches `Authorization: Bearer <access_token>` to `/api/auth/me`.
9. **Backend JWT validation**: Express middleware `/server/middleware/auth.ts` attempts to verify the Supabase JWT.
10. **Database profile / RBAC lookup**: Backend queries Supabase PostgreSQL for user profile, roles, and permissions.
11. **Frontend Auth Context synchronized**: `status` updates to `"AUTHENTICATED"`, `user`, `profile`, `appRole`, and `permissions` are set in React state.
12. **Router redirect / Navigation**: Components observing `isAuthenticated` / `status` trigger navigation (`navigate()` or state-driven view switch).

---

## 2. First Failing Step & Root Cause

### **First Failing Step: Step 6 & Step 7 (Race Condition between Supabase Event Listener and Explicit Hydration)**

### **Root Cause Classification:**
`FRONTEND_AUTH_STATE` combined with `SUPABASE_SESSION` and `API_TOKEN_TRANSMISSION` race conditions.

### **Detailed Explanation of Failure:**
1. **Double Hydration Trigger:** When `signInWithPassword` succeeds, `AuthContext` explicitly awaits `hydrateFromSupabaseSession(data.user)`. Simultaneously, Supabase's internal event listener (`onAuthStateChange("SIGNED_IN")`) fires and *also* triggers `hydrateFromSupabaseSession(session?.user ?? null)`. This results in overlapping, asynchronous API calls to `/api/auth/me` and database profile fetches.
2. **Token Availability Lag:** Immediately after `signInWithPassword`, `supabase.auth.getSession()` or `supabase.auth.refreshSession()` sometimes returns an access token before the internal client state fully commits or propagates to subsequent `fetch` calls.
3. **Premature Redirect & Stale State:** If `/api/auth/me` returns 401 (e.g. because the Bearer token was briefly out of sync or missing during the race), `hydrateFromSupabaseSession` catches the error and invokes `resetToLoggedOutState("SESSION_EXPIRED")`, immediately throwing the user back to the unauthenticated view or displaying login errors right after a successful login.
4. **Incorrect Return-to Routing:** Frontend components attempting conditional redirects do not check whether `status === "AUTHENTICATED"` and `profile !== null` simultaneously, causing navigation to fire based on partial or transitional state (`INITIALIZING` or `ERROR`).

---

## 3. Codebase Evidence

- **`/src/contexts/AuthContext.tsx`**:
  - Lines 247–260: `supabase?.auth.onAuthStateChange` triggers `hydrateFromSupabaseSession` on `SIGNED_IN`.
  - Lines 306–314: `signInWithPassword` explicitly calls `hydrateFromSupabaseSession(data.user)` right after `supabase.auth.signInWithPassword`. This causes duplicate concurrent profile fetches and `/api/auth/me` verification requests.
  - Lines 134–141: `Promise.all([dbService.getProfile(), apiFetch<AuthMeSummary>("/api/auth/me")])` fails the entire auth session if either call encounters a transient network/token timing error (status 401).
- **`/server/middleware/auth.ts`**:
  - Validates Bearer tokens against Supabase JWT secret. If the token is momentarily unverified or stale during initial login handshake, requests are rejected with 401 Unauthorized.

---

## 4. Runtime Evidence Limitations
- In the static/preview sandbox environment, Supabase client initialization depends on correct `.env` credentials (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). When config is missing or fallback demo mode interacts with Supabase client checks, session persistence falls back or desynchronizes between tab storage events.

---

## 5. Relevant Files
1. `/src/contexts/AuthContext.tsx`
2. `/src/lib/apiClient.ts`
3. `/src/lib/supabase.ts`
4. `/server/middleware/auth.ts`
5. `/src/components/AuthModal.tsx`

---

## 6. Minimal Fix Plan (For Future Implementation)

1. **Deduplicate Hydration Triggers:** Remove duplicate calls in `onAuthStateChange` when `SIGNED_IN` is already handled directly by `signInWithPassword` / `signUpWithPassword` return handlers, or use a ref-based lock (`isHydratingRef`) to prevent concurrent overlapping hydration runs.
2. **Robust Token Validation & Retry in `apiClient.ts`:** Ensure `apiClient` waits for token readiness or automatically attempts a single token refresh on 401 before declaring session expiration.
3. **Graceful Fallback Profile Loading:** Ensure `/api/auth/me` failure does not instantly log out users with valid Supabase session tokens if the backend is temporarily unreachable or cold-starting.
4. **Strict Redirect Guards:** Ensure router navigation hooks strictly wait for `isReady` and `isAuthenticated` before performing redirect actions.

---

## 7. Post-Fix Test Scenarios

1. **Standard Login Flow:** Enter valid credentials -> Successful sign-in -> Smooth transition to dashboard without intermediate error flashes or redirect loops.
2. **Session Persistence on Refresh:** Refresh browser while authenticated -> Session correctly restored from Supabase storage without demanding re-login.
3. **Token Expiration Handling:** Expired token correctly triggers session expiry modal or graceful refresh.
4. **Cross-Tab Synchronization:** Logging out in one tab instantly logs out all other open tabs.
