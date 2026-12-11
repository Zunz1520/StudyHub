# STUDYHUB 2.0 — MVP DATABASE STATUS REPORT

## 1. Database & Migrations
- **Database:** PostgreSQL (Supabase).
- **Migrations:** Migrations `001` through `015` successfully structured under `/supabase/migrations/`.
- **Row Level Security (RLS):** Fully enabled across user-scoped tables (`profiles`, `todos`, `learning_progress`, `student_diagnoses`, etc.).

## 2. Core Schemas
- `profiles`: User profiles, XP, level, streak, pet attributes, account status.
- `user_roles`: 6-tier role assignments (student, teacher, reviewer, content_manager, admin, super_admin).
- `curricula`, `chapters`, `lessons`: Hierarchical academic content.
- `knowledge_nodes`, `topic_preconditions`: Knowledge tree and prerequisites.
- `audit_logs`: Immutable audit trail for administrative actions.
