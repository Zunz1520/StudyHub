# StudyHub 2.0 – Architecture Foundation & Implementation Status Report

## 1. Executive Summary
StudyHub 2.0 is an advanced educational platform designed for Vietnamese middle-school (Grades 6–9) and high-school (Grades 10–12) students, built around Vietnam's 2018 General Education Curriculum (GDPT 2018). The initial pilot focuses on **Physics Grade 10 (Kết nối tri thức)**.

This architecture establishes a modular, secure, and extensible foundation incorporating robust database schemas, secure role-based access control (RBAC), private Supabase storage, a centralized Gemini AI service, and document extraction pipelines.

---

## 2. System Architecture & Module Status

| Module | Category | Status | Description & Capabilities |
| :--- | :--- | :--- | :--- |
| **Authentication & RBAC** | Core | **Implemented** | Supabase Auth JWT verification, role-based authorization (`admin`, `content_reviewer`, `teacher`, `student`). |
| **User Profiles & Preferences** | Core | **Partially Implemented** | User metadata, grade levels, subject preferences, and role assignments. |
| **Dashboard & Progress** | Core | **Partially Implemented** | Learning overview, assessment history, and progress analytics. |
| **Notifications** | Core | **Scaffolded** | Notification records, unread state tracking, and preference configuration. |
| **Curriculum Management** | Learning | **Implemented** | Subjects, grades (6-12), curricula, chapters, and lessons (GDPT 2018 Physics 10 KNTT). |
| **Knowledge Tree** | Learning | **Implemented** | Academic concepts, learning objectives, skills, and prerequisite relationship mapping. |
| **Learning Library** | Learning | **Implemented** | External learning resources (Loigiaihay), categories, and lesson associations. |
| **Document Management** | Learning | **Implemented** | Metadata, private storage upload, approval workflows, ingestion job auditing. |
| **Document Extraction** | Learning | **Implemented** | Text extraction pipeline for PDF (`pdf-parse`), DOCX (`mammoth`), and TXT with paragraph normalization. |
| **Gemini Integration** | AI | **Implemented** | Centralized backend Gemini service with secure API key handling and structured JSON responses. |
| **AI Study Assistant** | AI | **Implemented** | Conversational chat assistant supporting OCR text input, image attachments, and curriculum context. |
| **Hybrid RAG** | AI | **Partially Implemented** | Document chunk retrieval, full-text search, and context construction (vector embeddings in Sprint 3). |
| **AI Tutor (Socratic)** | AI | **Partially Implemented** | Step-by-step guidance and pedagogical prompts via `tutorMode`. |
| **Knowledge Diagnosis Engine**| AI | **Implemented** | Assessments, question banks, student answer submissions, backend scoring, and gap identification. |
| **Quiz Generator** | AI | **Scaffolded** | Dynamic quiz generation from curriculum nodes and automated attempt evaluation. |
| **Administration** | Admin | **Partially Implemented** | Document approvals, permission management, audit logging, and system configuration. |

---

## 3. Database Schema Overview
- **Core Tables**: `profiles`, `user_preferences`, `notifications`.
- **Curriculum & Knowledge Tables**: `subjects`, `grades`, `curricula`, `chapters`, `lessons`, `topics`, `concepts`, `learning_objectives`, `topic_prerequisites`, `knowledge_mastery`.
- **Resources & Documents Tables**: `learning_resources`, `documents`, `document_permissions`, `document_extractions`, `document_ingestion_jobs`, `document_chunks`, `document_external_links`.
- **AI Tables**: `ai_prompt_versions`, `ai_conversations`, `ai_messages`, `ai_citations`, `ai_feedback`.
- **Assessment Tables**: `question_bank`, `question_options`, `assessments`, `assessment_questions`, `assessment_attempts`, `student_answers`, `diagnosis_results`.
- **Progress & Admin Tables**: `learning_activities`, `student_topic_progress`, `study_sessions`, `audit_logs`, `system_settings`.

---

## 4. Security & Compliance
- **Server-Side Authentication**: Strictly verified via Supabase JWT Bearer tokens.
- **Row Level Security (RLS)**: Enforced across all tables to guarantee data isolation and ownership.
- **Private File Storage**: Uploaded documents stored in private buckets (`studyhub-private-docs`) accessed only through authenticated server-side buffers.
- **Strict RBAC**: Administrative workflows (`approve`, `reject`, `revoke`, `process`) restricted to `admin` and `content_reviewer` roles.
- **External Resource Policy**: Loigiaihay and external reference links managed strictly as metadata citations without scraping copyrighted content.
