# STUDYHUB 2.0 — AUTHENTICATION & SESSION INTEGRATION AUDIT REPORT

## 1. Executive Summary
This audit investigated the root causes behind persistent test-account authorization errors across StudyHub 2.0, specifically:
1. Interactive Learning displaying: `"Vui lòng đăng nhập để truy cập nội dung bài học tương tác."`
2. Student Dashboard displaying: `"Không thể tải tổng quan bảng điều khiển. Bạn cần đăng nhập để đồng bộ dữ liệu học tập cá nhân."`

### Root Causes Identified
1. **Split-Brain Profile Fallbacks (`dbService.getProfile`)**: When Supabase is unconfigured (`supabase = null`), `dbService.getProfile()` previously fell back to a default `"offline-user"` or generated a temporary `"local-user-..."` in `localStorage` without a valid Supabase JWT session. When Supabase *was* configured but no active login session existed, it also bypassed strict authentication checks.
2. **Dashboard & Learning Page False-Positive Checks**: Pages checked `if (!profile)` where `profile` was non-null (due to the offline fallback), immediately dispatching authenticated API requests (`studentApi.getDashboardOverview()`, `learningApi.getSubjects()`) which failed because `dbService.getAccessToken()` returned `null`.
3. **HTTP Status Code Desync**: PostgREST / JWT expiration errors (`PGRST301`, `PGRST302`) and RLS policy denials (`42501`) were caught by catch blocks and mapped to generic `500 INTERNAL_SERVER_ERROR` responses rather than precise `401 TOKEN_EXPIRED` or `403 FORBIDDEN`.
4. **Missing Centralized Auth State Machine**: Without a unified `AuthProvider`, individual modules managed their own disjointed auth state, causing race conditions on mount and stale user data retention after logout.

---

## 2. Audit Findings by Module

| Module / Layer | Status Before Audit | Root Cause | Remediation Applied |
| :--- | :--- | :--- | :--- |
| **Authentication & Session** | Unreliable / Split-brain | Offline fallback profiles (`"offline-user"`) without real JWTs. | Created centralized `AuthProvider` with explicit states (`INITIALIZING`, `AUTHENTICATED`, `UNAUTHENTICATED`, `SESSION_EXPIRED`, `ERROR`) and `sessionEpoch` tracking. |
| **Backend Auth Middleware** | Partial error mapping | JWT expiry & RLS violations returned 500s. | Created `/server/lib/errorClassifier.ts` and refined `verifySupabaseAccessTokenDetailed` in `server/middleware/auth.ts`. |
| **API Client (`apiClient.ts`)** | Fragmented fetch calls | No auth readiness barrier; 401s threw raw unhandled errors. | Implemented canonical `apiFetch` with single-flight token refresh, 401 retry, and `SESSION_EXPIRED` broadcast. |
| **Student Dashboard** | Fails with error banner | Bypassed auth state check and threw on missing token. | Wired `useAuth()`, handled loading skeleton, session expiry, and real error feedback. |
| **Interactive Learning** | Locked out / unauth error | Hard block on unauthenticated state without demo mode preview. | Separated published curriculum read access from personal notes/progress mutations. |
