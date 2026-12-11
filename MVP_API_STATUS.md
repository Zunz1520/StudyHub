# STUDYHUB 2.0 — MVP API STATUS REPORT

## 1. Backend API Architecture
- **Framework:** Express.js running on Node.js (`server.ts`).
- **Middleware:** Bearer token extraction, Supabase JWT verification (`verifySupabaseAccessTokenDetailed`), RLS client scoping, and 6-tier RBAC (`requireRole`).

## 2. API Endpoints Summary

| Endpoint Group | Method | Path | Status | Description |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | GET | `/api/auth/me` | ACTIVE | Returns verified user identity, app role, and permissions. |
| **Dashboard** | GET | `/api/dashboard/overview` | ACTIVE | Student learning overview, streak, XP, and active tasks. |
| **Curriculum** | GET | `/api/curriculum/...` | ACTIVE | Curriculum, chapters, and lessons hierarchy. |
| **AI Tutor** | POST | `/api/ai/tutor` | ACTIVE | Gemini-powered Socratic and tutor chat with Hybrid RAG. |
| **Assessment** | POST | `/api/diagnosis/submit` | ACTIVE | Quiz evaluation and knowledge diagnosis update. |
| **Admin** | GET/POST | `/api/admin/...` | ACTIVE | User management, audit logs, and document approval. |
