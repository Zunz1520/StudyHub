# STUDYHUB 2.0 — SESSION ARCHITECTURE SPECIFICATION

## 1. Overview
StudyHub 2.0 implements a robust, single-source-of-truth session and navigation architecture designed to eliminate redirect loops, race conditions, and desynchronized UI states.

---

## 2. Core Architectural Principles

### A. Single AuthProvider
- Only one `AuthProvider` exists at the root (`src/main.tsx` / `App.tsx`), wrapping all navigation and state trees.
- No page-level or component-level authentication instances are permitted.

### B. Auth State Lifecycle
1. `INITIALIZING`: App boots up while checking Supabase session or local demo storage. No route guards trigger redirects during this phase.
2. `AUTHENTICATED`: Valid user session and profile loaded.
3. `UNAUTHENTICATED`: No valid session found. Public routes remain accessible; protected routes prompt login.
4. `SESSION_EXPIRED`: Token expired or rejected by server; triggers clean modal re-authentication.
5. `ERROR`: Unrecoverable auth failure or account suspension.

### C. Secure Intended Destination Flow
- Destination paths are stored in secure session storage (`studyhub_intended_destination`).
- Open redirect vulnerabilities are mitigated by enforcing strict relative path checks (e.g. must start with `/` and contain no external domain names).
