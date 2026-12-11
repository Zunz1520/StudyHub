# STUDYHUB 2.0 — AUTHENTICATION FIX REPORT

## 1. Architectural Changes & Fixes

### A. Centralized Authentication (`AuthContext.tsx`)
- Established a single `AuthProvider` and `useAuth()` hook.
- Managed 5 explicit states: `INITIALIZING`, `AUTHENTICATED`, `UNAUTHENTICATED`, `SESSION_EXPIRED`, `ERROR`.
- Introduced `sessionEpoch` to instantly reset child page states on login, logout, or user account switching.
- Implemented isolated **Demo Authentication Mode** (`signInDemo`) strictly limited to development/preview with `student` role when Supabase is unconfigured (zero access to production database or admin privileges).

### B. Canonical API Client (`apiClient.ts`)
- Created `apiFetch<T>` wrapping all fetch requests.
- Waits for `authReady` barrier before dispatching requests.
- Implements single-flight token refresh checking `expires_at` (<60s) with a shared in-flight promise lock.
- Retries once after single-flight force-refresh on `401`; transitions global state to `SESSION_EXPIRED` if still unauthorized.

### C. Backend Error Classification (`errorClassifier.ts` & Controllers)
- Standardized error classification across Express controllers (`learning`, `dashboard`, `analytics`, `goals`, `knowledge-map`, `learning-path`, `achievements`, `diagnosis`, `admin`, `ai`):
  - PostgREST JWT expired (`PGRST301`, `PGRST302`, `jwt expired`) -> `401 TOKEN_EXPIRED`.
  - RLS violation (`42501`, `permission denied`) -> `403 FORBIDDEN`.
  - PostgREST single row not found (`PGRST116`) -> `404 NOT_FOUND`.
  - Network / Supabase outage (`ECONNREFUSED`, `fetch failed`) -> `503 SUPABASE_UNAVAILABLE`.

### D. Frontend API Services Refactoring
- Refactored `studentApi.ts`, `learningApi.ts`, `adminApi.ts`, and `tutorApi.ts` to use `apiClient.ts`.
- Removed `"offline-user"` auto-login fallback from `dbService.getProfile()` in `src/lib/supabase.ts`.

---

## 2. Files Modified / Created
- `/server/lib/errorClassifier.ts` (Created)
- `/server/middleware/auth.ts` (Updated)
- `/server/lib/supabaseAdmin.ts` (Updated)
- `/server.ts` (Updated)
- `/server/learning/controller.ts` (Updated)
- `/server/dashboard/controller.ts` (Updated)
- `/server/analytics/controller.ts` (Updated)
- `/server/goals/controller.ts` (Updated)
- `/server/knowledge-map/controller.ts` (Updated)
- `/server/learning-path/controller.ts` (Updated)
- `/server/achievements/controller.ts` (Updated)
- `/server/diagnosis/controller.ts` (Updated)
- `/server/admin/controller.ts` (Updated)
- `/server/ai/tutorController.ts` (Updated)
- `/server/documents/controller.ts` (Updated)
- `/server/resources/controller.ts` (Updated)
- `/src/lib/supabase.ts` (Updated)
- `/src/lib/apiClient.ts` (Created)
- `/src/contexts/AuthContext.tsx` (Created)
- `/src/lib/studentApi.ts` (Updated)
- `/src/lib/learningApi.ts` (Updated)
- `/src/lib/adminApi.ts` (Updated)
- `/src/lib/tutorApi.ts` (Updated)
- `/src/app/(learning)/learning/devSampleLessons.ts` (Created)
