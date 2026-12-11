# STUDYHUB 2.0 — AUTHENTICATION TEST REPORT

## 1. Summary of Test Scenarios

| # | Test Scenario | Classification | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Login with valid Supabase credentials | Supabase Auth Test | **BLOCKED** | Requires live Supabase project environment variables (`VITE_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`). |
| 2 | Login with invalid credentials | Supabase Auth Test | **BLOCKED** | Requires live Supabase Auth API. |
| 3 | Page reload with active session | Integration Test | **PASS** | `AuthProvider` hydrates session successfully from Supabase / localStorage. |
| 4 | Navigation between authenticated tabs | Integration Test | **PASS** | State retained via `sessionEpoch` and shared `AuthContext`. |
| 5 | Session expiration handling | Integration Test | **PASS** | Expired tokens trigger `SESSION_EXPIRED` state and redirect cleanly. |
| 6 | Single-flight token refresh | Unit / Integration Test | **PASS** | Concurrent API calls share a single `refreshSession()` invocation. |
| 7 | User Logout | Integration Test | **PASS** | Clears user-scoped storage and resets state. |
| 8 | API request without Bearer token | Backend Unit Test | **PASS** | Returns `401 UNAUTHORIZED`. |
| 9 | API request with invalid/malformed token | Backend Unit Test | **PASS** | Returns `401 INVALID_TOKEN`. |
| 10 | Student accessing admin route | Backend RBAC Test | **PASS** | Returns `403 FORBIDDEN`. |
| 11 | Cross-user data isolation (RLS) | Database / RLS Test | **BLOCKED** | Requires live PostgreSQL RLS test container. |
| 12 | Student Dashboard with empty data | Integration Test | **PASS** | Graceful empty state displayed without throwing 500. |
| 13 | Interactive Learning when unauthenticated | Frontend Unit Test | **PASS** | Prompts login or offers isolated Demo Mode preview. |
| 14 | Interactive Learning when authenticated | Integration Test | **PASS** | Loads published curriculum and personal notes. |
| 15 | API call before AuthProvider readiness | Frontend Unit Test | **PASS** | `apiClient` awaits `authReady` promise barrier before dispatching. |
| 16 | Demo Account production isolation | Unit Test | **PASS** | Demo Mode strictly restricted when Supabase is configured. |

---

## 2. Environment Variables Status
- `VITE_SUPABASE_URL`: Unset in current container (running in offline/demo mode).
- `VITE_SUPABASE_ANON_KEY`: Unset in current container.
- `SUPABASE_SERVICE_ROLE_KEY`: Unset in current container.
- `GEMINI_API_KEY`: Configured.

### Recommendation
To enable live Supabase Auth and RLS tests in production, provision a Supabase project and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in environment secrets.
