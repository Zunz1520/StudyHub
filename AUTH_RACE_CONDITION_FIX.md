# STUDYHUB 2.0 — AUTHENTICATION RACE CONDITION FIX REPORT

## 1. Executive Summary
This document records the engineering implementation addressing race conditions, duplicate hydration, and premature logout behaviors in StudyHub 2.0. By introducing a Single-Flight Hydration Coordinator with generation tracking and decoupling Supabase session authentication from non-fatal profile loading errors, authentication reliability is fully secured.

---

## 2. Root Causes Addressed

1. **Concurrent Duplicate Hydration:** Previously, both `signInWithPassword()` and `onAuthStateChange("SIGNED_IN")` independently triggered `hydrateFromSupabaseSession()`, causing parallel overlapping API requests (`/api/auth/me` and `dbService.getProfile()`).
2. **Stale State Override:** Out-of-order responses from older async fetches could potentially overwrite newer session states.
3. **Session Loss on Profile Glitch:** Transient 500 errors or network failures when fetching profile data previously caused the application to fail hard or log out users holding valid Supabase JWTs.

---

## 3. Implementation Details (`src/contexts/AuthContext.tsx`)

- **Single-Flight Lock (`inFlightHydrationRef`)**: Ensures that if a hydration process is currently running for the active user ID, concurrent calls reuse the existing in-flight promise.
- **Generation Tracking (`hydrationGenerationRef`)**: Increments a generation counter on every state transition or session change. If a newer session or sign-out arrives, stale background promises abort updating state.
- **Decoupled Error Handling (`Promise.allSettled`)**: Profile fetches and `/api/auth/me` requests are executed with `Promise.allSettled`. Network/500 errors gracefully assign fallback student profiles while keeping `status = "AUTHENTICATED"`, whereas 401/403 errors correctly enforce session termination or account suspension locks.

---

## 4. Affected Files
- `/src/contexts/AuthContext.tsx`
- `/src/lib/apiClient.ts`
- `/server/middleware/auth.ts`
