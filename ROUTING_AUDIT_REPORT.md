# STUDYHUB 2.0 — ROUTING AUDIT REPORT

## 1. Routing Architecture
- Uses HTML5 History API (`window.history.pushState` and `popstate` event listener) mapped via `resolveRouteFromPathname()`.
- Supports direct URL deep-linking and browser reload restoration for all main tabs and sub-tabs.

## 2. Route Safety & Guards
- Public views (Dashboard overview, Knowledge tree, Learning resources, Guest learning preview) are accessible to all visitors.
- Protected user features require valid authentication state.
- Administrative routes (`/admin`) enforce 6-tier RBAC verification (`authSummary?.user?.is_staff`) in both sidebar rendering and backend API middleware.
