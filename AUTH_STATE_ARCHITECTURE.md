# STUDYHUB 2.0 — AUTHENTICATION & STATE ARCHITECTURE

## 1. Architectural Principles

StudyHub 2.0 enforces a strict separation of concerns across three distinct authentication and authorization tiers:

### **Tier A: Authentication (Session Identity)**
- Managed by Supabase Auth (`supabase.auth.getSession()` and `onAuthStateChange`).
- Determines whether a cryptographic session exists and whether the user ID and access token are cryptographically valid.

### **Tier B: Profile (Personalization & Gamification)**
- Managed via `public.profiles` and `dbService.getProfile()`.
- Contains display name, avatar, XP, level, streak, and pet stats.
- **Resilience Rule:** Profile loading failures (network timeout, database 500) do **not** invalidate the session. They trigger fallback student profile defaults while preserving `AUTHENTICATED` status.

### **Tier C: Authorization (RBAC & Permissions)**
- Managed via `/api/auth/me` and Supabase `user_roles`.
- Determines `appRole` (student, teacher, content_reviewer, admin, super_admin), `isStaff`, and permission arrays.

---

## 2. State Machine Flowchart

```
[Unauthenticated / Initializing]
            │
            ▼ (Supabase JWT / SignIn)
   [Session Verified (Tier A)]
            │
            ▼ (Single-Flight Hydration)
   [Fetch Profile (Tier B) & /api/auth/me (Tier C)]
      ├── Success ──► [Fully Synchronized AUTHENTICATED]
      └── 500/Net ──► [Fallback Profile + Default Student Role (Still AUTHENTICATED)]
      └── 401/403 ──► [Session Expired / Account Suspended (LOGOUT)]
```

---

## 3. Cross-Tab & Multi-Session Synchronization
- `storage` event listeners detect cross-tab logouts or demo mode token updates.
- User-scoped local storage cache is automatically flushed on user switches (`clearUserScopedStorage()`).
