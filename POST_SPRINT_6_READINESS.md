# BÁO CÁO ĐÁNH GIÁ MỨC ĐỘ SẴN SÀNG PRODUCTION SAU SPRINT 6 — STUDYHUB 2.0

**Ngày kiểm tra:** 2026-12-08  
**Phạm vi:** Kiểm tra toàn diện sau Sprint 6 (Database Migrations `001`–`013`, Security & RBAC 6 cấp, Backend Express APIs, Frontend React Admin Console & Student Flows, Build & Automated Tests).  
**Nguyên tắc kiểm thử:** Chỉ đánh giá dựa trên mã nguồn thực tế và kết quả lệnh đã chạy trong môi trường hiện tại; **không** sửa đổi mã nguồn hay migration, **không** đánh đồng unit test dùng mock với kiểm thử Supabase PostgreSQL / RLS thực tế.

---

## 1. Executive Summary

Sau Sprint 6, StudyHub 2.0 đã xây dựng được bộ khung kiến trúc đầy đủ về mặt cấu trúc: schema SQL từ `001` đến `013`, hệ thống RBAC 6 cấp (`super_admin`, `admin`, `content_manager`, `reviewer`, `teacher`, `student`), Admin API (`/api/admin/*`), Document & Hybrid RAG pipeline (`/api/documents/*`), Diagnosis Engine (`/api/diagnosis/*`), AI Tutor Socratic (`/api/ai/*`) và giao diện Admin Console 8 phân hệ tại `/admin`.

Tuy nhiên, quá trình kiểm tra chéo giữa SQL schema, backend services, frontend components và thực thi runtime cho thấy **hệ thống CHƯA ĐỦ ĐIỀU KIỆN chuyển sang giai đoạn tiếp theo hoặc triển khai Production (`NOT READY`)**:

- **Build & Type-check:** `npm run lint` (`tsc --noEmit`) và `npm run build` đều **PASS**.
- **Unit/Mock Tests:** Cả 6 bộ script kiểm thử đều **PASS**, nhưng chủ yếu chạy trên mock Supabase client. Trong khi đó, quá trình chạy thực tế `admin-sprint6.test.ts` và `studyhub-ai-v1.test.ts` với `GEMINI_API_KEY` thật đã ghi nhận lỗi **HTTP 404 từ Gemini API** đối với model mặc định `text-embedding-004`.
- **Lỗi tích hợp nghiêm trọng (Breaking DB/Schema Bugs):** Nhiều truy vấn và lệnh ghi mới của Sprint 6 tham chiếu sai tên cột hoặc vi phạm `CHECK` constraint trong PostgreSQL (`questions.review_status`, `ai_prompt_versions.version_number`, `document_extractions.normalized_text`, `document_chunks.token_count`), dẫn đến lỗi runtime khi nối với Supabase thật.
- **Lỗ hổng bảo mật nghiêm trọng:** Hàm `public.get_question_answer_keys(q_ids uuid[])` (`SECURITY DEFINER`) trong migration `011` chưa thu hồi quyền `EXECUTE` khỏi `PUBLIC` / `authenticated`, cho phép học sinh đã đăng nhập gọi thẳng qua PostgREST RPC để đọc toàn bộ đáp án chính thức và lời giải.
- **Môi trường Database/Auth bị BLOCKED:** Trong workspace hiện tại không có `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, cũng không có CLI `psql` / `supabase` để kiểm chứng live migration, live RLS và E2E HTTP trên database thật.

---

## 2. Database Readiness

### 2.1. Tổng quan chuỗi Schema & Migration (`supabase_schema.sql` + `001`–`013`)

| Thành phần | Trạng thái | Ghi chú kiểm chứng |
|---|---|---|
| Schema nền `/supabase_schema.sql` | **PASS (Static)** | Bắt buộc chạy trước `001`–`013` vì `001_knowledge_diagnosis.sql` tham chiếu `public.profiles(id)`. |
| Thứ tự phụ thuộc `001` → `013` | **PASS (Static)** | Thứ tự tuyến tính rõ ràng: Core (`001`–`003`) → Knowledge Tree & Seed (`004`–`005`) → Resources & AI (`006`–`007`) → Docs & Extraction (`008`–`009`) → Hybrid RAG pgvector (`010`) → Diagnosis & Tutor (`011`–`012`) → Admin/RBAC/Audit (`013`). |
| Tính bất biến `public.audit_logs` | **PASS (Static)** | `013_admin_rbac_audit_sprint6.sql` (dòng 152–170) có trigger `trg_prevent_audit_log_mutation` (`BEFORE UPDATE OR DELETE`, `errcode = '42501'`) và `REVOKE UPDATE, DELETE ... FROM anon, authenticated`. |
| Cách ly bảng `public.question_answer_keys` | **FAIL (CRITICAL)** | Bảng bị `REVOKE ALL` ở `003` (dòng 227–228), nhưng RPC `get_question_answer_keys` ở `011` (dòng 45–67) là `SECURITY DEFINER` và không có `REVOKE EXECUTE FROM PUBLIC, anon, authenticated`. |
| Đồng bộ `match_document_chunks` với thu hồi quyền | **PASS (Static)** | `013` (dòng 251–298) ràng buộc đủ 3 lớp: `dc.embedding_status = 'completed'`, `d.permission_status = 'approved'`, `dp.ai_processing_permission = true`. |
| Thực thi Migration & Kiểm tra RLS trực tiếp | **BLOCKED** | Thiếu toàn bộ biến môi trường Supabase và công cụ `psql` / `supabase` CLI trong container. |

### 2.2. Các điểm không khớp giữa Code và DB Schema

1. **`questions.review_status` (`002` vs `contentAdminService.ts` & `AdminQuestionsSection.tsx`):**
   - `002_studyhub2_profile_and_alignment.sql` dòng 230–232 quy định: `check (review_status in ('draft', 'in_review', 'approved', 'rejected'))`.
   - RLS cho học sinh (`002` dòng 240, `003` dòng 242 & 264) yêu cầu `is_published = true and review_status = 'approved'`.
   - `013_admin_rbac_audit_sprint6.sql` không mở rộng constraint này, nhưng `server/admin/contentAdminService.ts` lại ghi `'needs_review'` (dòng 535) và `'verified'` (dòng 778, 780), gây lỗi PostgreSQL `23514` (`CHECK` violation) khi tạo hoặc duyệt câu hỏi.
2. **`ai_prompt_versions.version_number` (`007` + `013` vs `aiAdminService.ts`):**
   - `007_ai_foundation.sql` dòng 18 định nghĩa cột `version text not null unique`; `013` dòng 347–352 chỉ thêm `title`, `description`, `created_by`, `activated_by`, `activated_at`. Không hề có cột `version_number`.
   - `server/admin/aiAdminService.ts` (dòng 42–43, 133–147, 183–204) truy vấn và ghi vào `version_number` mà bỏ qua cột bắt buộc `version`.
3. **`document_extractions` & `document_chunks` (`009` + `010` vs `contentAdminService.ts`):**
   - `009_document_extractions.sql` (dòng 12–24) chỉ có `extracted_text`, không có `normalized_text` hay `character_count`.
   - `010_hybrid_rag_pgvector.sql` (dòng 10–25) không có cột `token_count`.
   - `server/admin/contentAdminService.ts` dòng 306 & 313 chọn đúng các cột không tồn tại này khi xem chi tiết tài liệu.
4. **`curricula.version` kiểu `integer` vs `string` (`004` vs `contentAdminService.ts`):**
   - `004_phase3_curriculum_and_knowledge_tree.sql` dòng 28 định nghĩa `version integer not null default 1 check (version >= 1)`.
   - `server/admin/contentAdminService.ts` dòng 59 & 98–99 nhận `version?: string` và gán thẳng chuỗi vào `patch.version`.
5. **Độ phủ RLS 6 cấp trên các bảng cũ (`003`–`010` vs `013`):**
   - `013` mới chỉ thêm policy cho `content_manager` trên `curricula`, `knowledge_nodes`, `questions`, `question_options` (dòng 79–109), và cập nhật `has_diagnosis_role` (dòng 52–75) để `super_admin` luôn đạt quyền và `'content_reviewer'` bao gồm `'reviewer'`, `'content_manager'`.
   - Các bảng `learning_objectives`, `knowledge_prerequisites`, `curriculum_sources` (`004`), `assessments`, `assessment_questions` (`003`), `learning_resources` (`006`), `ai_prompt_versions` (`007`), và lệnh `DELETE` trên `documents` (`008`) vẫn giữ policy kiểm tra `array['admin']`. Nếu server thiếu `SUPABASE_SERVICE_ROLE_KEY` và fallback về `userClient`, vai trò `content_manager` sẽ bị Supabase RLS từ chối.

---

## 3. Security Audit

### 3.1. Authentication, RBAC & Access Isolation

- **Xác thực JWT:** `/server/middleware/auth.ts` (`requireSupabaseAuth`, dòng 215–269) trích Bearer token, xác thực bằng `verificationClient.auth.getUser(token)`, tự suy diễn `authUser.id` từ token và tạo client theo ngữ cảnh người dùng (`createUserScopedSupabaseClient`) để giữ hiệu lực RLS. Khi chưa cấu hình Supabase, trả fail-closed `401` (nếu thiếu token) hoặc `503 SUPABASE_NOT_CONFIGURED`.
- **Ngoại lệ đáng lưu ý:** Route `/api/gemini/generate` (`/server.ts`, dòng 231–235) dùng `requireSupabaseAuthIfConfigured`, cho phép truy cập không cần đăng nhập khi `SUPABASE_URL` chưa cấu hình.
- **LỖ HỔNG NGHIÊM TRỌNG — Lộ đáp án qua RPC `get_question_answer_keys`:**  
  `supabase/migrations/011_knowledge_diagnosis_sprint4.sql` dòng 45–67 tạo hàm `public.get_question_answer_keys(q_ids uuid[])` với `SECURITY DEFINER`, đọc trực tiếp `public.question_answer_keys` mà **không** kiểm tra `auth.uid()` / role bên trong hàm và **không** thu hồi quyền `EXECUTE` mặc định của PostgreSQL khỏi `PUBLIC`, `anon`, `authenticated`. Vì `VITE_SUPABASE_ANON_KEY` là khóa công khai phía trình duyệt, bất kỳ học sinh nào có JWT hợp lệ đều có thể gọi trực tiếp PostgREST `/rest/v1/rpc/get_question_answer_keys` để lấy đáp án đúng và lời giải của toàn bộ ngân hàng câu hỏi.
- **Bất nhất phân quyền giữa `auth.ts` / `rbac.ts` và các service cũ:**
  - `server/documents/extractionService.ts` (dòng 219, 248) chỉ kiểm tra `appRole === "admin" || appRole === "content_reviewer"`, từ chối `super_admin`, `reviewer`, `content_manager` (lệch với `requireRole` ở `auth.ts` dòng 308–318).
  - `server/diagnosis/service.ts` (dòng 158) và `server/resources/service.ts` (dòng 46) vẫn chỉ check `admin` và `content_reviewer`, khiến `super_admin`, `reviewer`, `content_manager` không xem được draft khi query trực tiếp.
  - `server/ai/tutorController.ts` (dòng 260, 300) kiểm tra `authUser.appRole === "admin"`, bỏ sót `super_admin`.
- **Giới hạn Rate Limiting:** `server/middleware/rateLimit.ts` dùng bộ đếm in-memory (phù hợp single-instance; sẽ không đồng bộ nếu scale nhiều container/replica).

### 3.2. Secrets, Frontend Injection & Dependency Audit (`npm audit`)

- **Quét Secret & XSS (`src/`, `server/`):**
  - Không phát hiện `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, hay `service_role` bị nhúng vào `src/`.
  - Không phát hiện `dangerouslySetInnerHTML` trong `src/` hoặc `server/`.
  - `server/admin/auditService.ts` có cơ chế sanitize (`password|secret|token|api_key|authorization|cookie|private_key|service_role`).
- **Kiểm tra lỗ hổng thư viện (`npm audit` — chạy ngày 2026-12-08):**
  - Phát hiện **10 lỗ hổng** (3 moderate, 6 high, **1 critical**):
    - **Critical:** `proxy-addr` `1.1.0 - 2.0.7` (IP spoofing qua IPv4-mapped IPv6 trust subnet, `GHSA-jqcg-44mw-7w3h`) — ảnh hưởng trực tiếp tới rate-limiter / IP trust trên Express.
    - **High:** `body-parser` `<1.20.9` (DoS), `vite` `<=6.4.3`, `ws` `8.0.0 - 8.22.2`, `browserslist`, `nanoid`, `source-map-js`.
    - **Moderate:** `postcss`, `qs`, `baseline-browser-mapping`.

---

## 4. Backend API Integration

| Nhóm API | Tình trạng Code & Kết nối | Vấn đề phát hiện |
|---|---|---|
| `/api/auth/me` & `/api/diagnosis/*` | **PASS (Static)** / **BLOCKED (Live DB)** | Nối thẳng `requireSupabaseAuth`, có kiểm tra chống giả mạo `user_id` trong query (`controller.ts` dòng 92–101). Phụ thuộc `get_question_answer_keys` và RLS `002`–`004`, `011`. |
| `/api/documents/*` | **PARTIAL / FAIL (Logic)** | `approveDocument` (`server/documents/service.ts` dòng 277–286) tự động đổi `processing_status` từ `'pending'` sang `'completed'` ngay cả khi tài liệu chưa từng chạy extraction (`/process`) hoặc embedding (`/embed`). Ngoài ra controller dùng `req.supabaseUserClient` thay vì `adminClient`, có thể vấp RLS khi cập nhật/xóa bởi `content_manager`. |
| `/api/ai/tutor/*` & `/api/ai/*` | **PARTIAL / FAIL (Governance & Embedding)** | 1) **Mất kết nối cấu hình Sprint 6:** `tutorOrchestrator.ts` (Sprint 5) dùng hằng số `STUDYHUB_AI_MODEL` và prompt cứng từ `studyhubAi.ts`, **không** đọc `ai_system_settings` (`rag_enabled`, `tutor_enabled`, `socratic_enabled`, `practice_enabled`, `max_context_chunks`, `chat_model`) và **không** đọc `ai_prompt_versions` từ `promptManager.ts`. Do đó các nút bật/tắt AI và rollback prompt trên Admin Dashboard không tác động tới AI Tutor.<br>2) **Model Embedding mặc định gây 404:** `embeddingService.ts` dùng `process.env.GEMINI_EMBEDDING_MODEL \|\| "text-embedding-004"` còn `system/service.ts` và `aiAdminService.ts` đọc `process.env.EMBEDDING_MODEL \|\| "text-embedding-004"` (lệch tên biến môi trường). Thực tế chạy với `GEMINI_API_KEY` trả lỗi `404 NOT_FOUND` cho `models/text-embedding-004`. |
| `/api/admin/*` | **FAIL (DB Queries)** | Các endpoint `/api/admin/questions` (create & review), `/api/admin/ai` (list/create/activate prompt), và `/api/admin/documents/:id` (extraction preview & chunk stats) bị gãy do sai tên cột / vi phạm constraint SQL. Đồng thời `createAdminQuestion` (`contentAdminService.ts` dòng 593–595) chỉ `console.warn` nếu lưu `question_answer_keys` thất bại (khi thiếu `SUPABASE_SERVICE_ROLE_KEY`), dễ tạo câu hỏi không có đáp án trong DB. |
| `/api/system/status` | **PASS (Static)** | Đọc cấu hình môi trường và probe bảng/bucket an toàn, không lộ secret. |

---

## 5. Frontend Integration

- **Cơ chế định tuyến & Bảo vệ màn hình `/admin` (`src/App.tsx` + `src/app/(admin)/admin/page.tsx`):**
  - `src/App.tsx` kiểm tra quyền truy cập qua `adminApi.getMe()` (`/api/auth/me`) trước khi cho mở tab quản trị; nếu không có session hoặc role không thuộc nhóm quản trị sẽ từ chối hiển thị.
  - Tuy nhiên, có **2 lỗi gãy trực tiếp trên UI Sprint 6** xuất phát từ việc khớp sai schema backend:
    1. `src/components/admin/AdminQuestionsSection.tsx` (dòng 321–322): Bộ lọc trạng thái dùng `needs_review` và `verified` thay vì `in_review` và `approved` theo constraint DB `002`.
    2. `src/components/admin/AdminAiSection.tsx` (dòng 263, 266, 302, 311): Hiển thị `p.version_number` (giá trị `undefined` do DB chỉ có cột `version`, kết hợp query backend lỗi nên danh sách prompt luôn rỗng).
    3. `src/components/admin/AdminDocumentsSection.tsx` (dòng 329–338): Mong đợi `detailDoc.extraction?.normalized_text` và `character_count` (luôn `null` vì `contentAdminService.ts` select sai cột bảng `document_extractions`), và `chunkStats` luôn trả về `0`.

---

## 6. Build & Test Results

Tất cả các lệnh dưới đây được thực thi trực tiếp trong workspace `/app/applet` ngày 2026-12-08:

| Hạng mục kiểm tra | Lệnh thực thi | Trạng thái | Chi tiết kết quả thực tế |
|---|---|---|---|
| TypeScript Type-check | `npm run lint` (`tsc --noEmit`) | **PASS** | Thoát với mã `0`, không có lỗi type. |
| Production Build | `npm run build` (`vite build && esbuild server.ts ...`) | **PASS** | Build thành công (`2444 modules`, `dist/index.html`, `dist/server.cjs` 365.7kb). Lưu ý chunk JS chính 2,027.30 kB (>500 kB warning). |
| Dependency Security Audit | `npm audit` | **FAIL (10 vulns)** | 3 moderate, 6 high, **1 critical** (`proxy-addr`, `body-parser`, `vite`, `ws`, v.v.). |
| Phase 2 Auth/RBAC/SQL Unit Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/diagnosis/__tests__/phase2-db-auth.test.ts` | **PASS (Unit/Static)** | Pass kiểm tra cấu trúc SQL, RBAC middleware, rate limiter và input validation. |
| Phase 3 Curriculum Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/diagnosis/__tests__/phase3-curriculum.test.ts` | **PASS (Unit/Mock)** | Pass kiểm tra cycle detection, validator và service trên mock client. |
| Sprint 1 AI Foundation Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/ai/__tests__/ai-foundation.test.ts` | **PASS (Unit/Mock)** | Pass kiểm tra prompt injection / citation sanitization trên mock data. |
| StudyHub AI Prompt V1.0 Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/ai/__tests__/studyhub-ai-v1.test.ts` | **PASS WITH RUNTIME WARNING** | Assertion cuối PASS trên fallback mock, nhưng trong lúc chạy ghi nhận **Gemini Embedding API 404 (`models/text-embedding-004 is not found for API version v1`)** và `TypeError: ...textSearch is not a function` trên mock. |
| Sprint 5 AI Tutor Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/ai/__tests__/ai-tutor-sprint5.test.ts` | **PASS (Unit/Mock)** | Pass kiểm tra mode routing, Socratic step & practice verify trên mock. |
| Sprint 6 Admin & Security Tests | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/admin/__tests__/admin-sprint6.test.ts` | **PASS WITH RUNTIME WARNING** | Assertion PASS trên mock client, nhưng khi gọi `performHybridRetrieval` thật vẫn ghi nhận **Gemini Embedding API 404 (`models/text-embedding-004`)**. |
| Live PostgreSQL / Supabase Migration (`001`–`013`) | — | **BLOCKED** | Không có biến môi trường `SUPABASE_*`, không có `psql` / `supabase` CLI. |
| Live RLS, Auth JWT & E2E API Flow (`/api/*`) | — | **BLOCKED** | Không có Supabase instance kết nối và tài khoản test thật theo 6 cấp vai trò. |

---

## 7. Critical Bugs

Dưới đây là các lỗi nghiêm trọng đã được xác minh trực tiếp trong mã nguồn và phải sửa trước khi chạy migration hoặc release:

1. **[CRITICAL — DATA/SQL CRASH] Sai giá trị `questions.review_status` khi tạo và duyệt câu hỏi:**
   - **Vị trí:** `server/admin/contentAdminService.ts` dòng 535 (`"needs_review"`), dòng 778 & 780 (`"verified"`), `src/components/admin/AdminQuestionsSection.tsx` dòng 321–322 đối chiếu `supabase/migrations/002_studyhub2_profile_and_alignment.sql` dòng 230–232 & 240 và `003_phase2_db_integrity_and_security.sql` dòng 242, 264.
   - **Tác động:** Mọi thao tác tạo câu hỏi thủ công/import hoặc duyệt/xuất bản câu hỏi từ Admin Console đều ném lỗi PostgreSQL `23514` (`questions_review_status_check`); đồng thời học sinh sẽ không bao giờ đọc được câu hỏi nếu `review_status` khác `'approved'`.

2. **[CRITICAL — DATA/SQL CRASH] `aiAdminService.ts` & `AdminAiSection.tsx` dùng sai cột `version_number` không tồn tại trên `ai_prompt_versions`:**
   - **Vị trí:** `server/admin/aiAdminService.ts` dòng 42–43, 133, 138, 147, 157, 183, 204, 217 và `src/components/admin/AdminAiSection.tsx` dòng 263, 266, 302, 311 đối chiếu `supabase/migrations/007_ai_foundation.sql` dòng 16–22 và `013_admin_rbac_audit_sprint6.sql` dòng 347–352.
   - **Tác động:** Truy vấn danh sách prompt luôn lỗi ngầm (rơi vào nhánh trả về `[]`, làm biến mất cả prompt seed `studyhub-ai-v1`), còn tạo mới hoặc kích hoạt/rollback prompt luôn thất bại với lỗi DB thiếu cột và vi phạm `NOT NULL` trên cột `version`.

3. **[CRITICAL — SECURITY] Lỗ hổng rò rỉ đáp án qua `public.get_question_answer_keys(q_ids uuid[])`:**
   - **Vị trí:** `supabase/migrations/011_knowledge_diagnosis_sprint4.sql` dòng 45–67.
   - **Tác động:** Hàm là `SECURITY DEFINER` đọc bảng `public.question_answer_keys` nhưng không có `REVOKE EXECUTE FROM PUBLIC, anon, authenticated` và không kiểm tra role. Bất kỳ học sinh nào có JWT đăng nhập hợp lệ đều có thể gọi trực tiếp Supabase RPC bằng `anon` key để lấy toàn bộ đáp án chính thức và lời giải.

4. **[CRITICAL — DATA/SQL FAILURE] `getAdminDocumentDetail` truy vấn các cột không tồn tại trên `document_extractions` và `document_chunks`:**
   - **Vị trí:** `server/admin/contentAdminService.ts` dòng 306 (`normalized_text`, `character_count`) và dòng 313 (`token_count`), và `src/components/admin/AdminDocumentsSection.tsx` dòng 329–338 đối chiếu `009_document_extractions.sql` dòng 12–24 (`extracted_text`) và `010_hybrid_rag_pgvector.sql` dòng 10–25.
   - **Tác động:** Do code không kiểm tra `error` trả về từ hai truy vấn này, phần xem trước văn bản trích xuất luôn trống (`null`) và thống kê chunk trong Admin Document Detail luôn hiển thị `0`.

5. **[HIGH — DATA/RUNTIME] Hybrid RAG & Embedding dùng model `text-embedding-004` bị 404 và lệch tên biến môi trường:**
   - **Vị trí:** `server/ai/embeddingService.ts` dòng 5 (`GEMINI_EMBEDDING_MODEL \|\| "text-embedding-004"`) vs `server/system/service.ts` dòng 152 và `server/admin/aiAdminService.ts` dòng 79 (`EMBEDDING_MODEL \|\| "text-embedding-004"`), cùng giá trị default trong `013_admin_rbac_audit_sprint6.sql` dòng 358 & 406.
   - **Bằng chứng thực tế:** Đã tái hiện trực tiếp lỗi HTTP `404 NOT_FOUND` từ Gemini API v1 khi chạy `admin-sprint6.test.ts` và `studyhub-ai-v1.test.ts`. Vector search bị vô hiệu hóa ở runtime khi không cấu hình model hợp lệ (ví dụ `gemini-embedding-001` kèm cấu hình dimension đồng bộ `vector(768)` hoặc cập nhật schema).

6. **[HIGH — LOGIC/GOVERNANCE] `ai_system_settings` và `ai_prompt_versions` bị cô lập khỏi AI Tutor runtime:**
   - **Vị trí:** `server/ai/tutorOrchestrator.ts` (toàn bộ orchestrator) và `server/ai/studyhubAi.ts` vs `server/admin/aiAdminService.ts`.
   - **Tác động:** Các thay đổi từ Admin AI Center (`rag_enabled`, `tutor_enabled`, `socratic_enabled`, `practice_enabled`, `chat_model`, `max_context_chunks`, và kích hoạt/rollback `ai_prompt_versions`) **không có hiệu lực** trên các endpoint `/api/ai/tutor/*`.

7. **[HIGH — WORKFLOW INTEGRITY] Duyệt tài liệu tự đánh dấu `"completed"` khi chưa trích xuất văn bản:**
   - **Vị trí:** `server/documents/service.ts` dòng 277–286 (`approveDocument`).
   - **Tác động:** Nếu admin/reviewer duyệt một tài liệu đang `pending` trước khi chạy `/process`, tài liệu bị gán `processing_status = "completed"` mà không có bản ghi `document_extractions` hay `document_chunks`.

8. **[HIGH — SCHEMA TYPE & SILENT FAILURE] Kiểu `curricula.version` và nuốt lỗi lưu đáp án câu hỏi:**
   - **Vị trí:** `server/admin/contentAdminService.ts` dòng 59, 98–99 (`curricula.version` nhận string trong khi `004` dòng 28 là `integer`) và dòng 593–595 (`createAdminQuestion` chỉ `console.warn` nếu insert `question_answer_keys` thất bại).

---

## 8. Remaining Risks

1. **Rò rỉ quyền / bất nhất RBAC 6 cấp tại các module Sprint 1–5:** Các helper cũ trong `extractionService.ts` (dòng 219, 248), `diagnosis/service.ts` (dòng 158...), `resources/service.ts` (dòng 46), `tutorController.ts` (dòng 260, 300) và một số RLS policy từ `003`–`008` chưa đồng bộ hoàn toàn các vai trò `super_admin`, `reviewer`, `content_manager`.
2. **Dữ liệu seed Vật lý 10 ở trạng thái `needs_review`:** `studyhubAi.ts` dòng 411 fallback chỉ đọc `curricula` có `verification_status = 'verified'`, trong khi `005_seed_physics10_kntt.sql` khởi tạo ở trạng thái `needs_review` — nếu chưa duyệt chương trình hoặc chưa có tài liệu RAG, AI Tutor sẽ trả lời ở trạng thái `no_sources`.
3. **Lỗ hổng bảo mật thư viện `npm audit`:** `proxy-addr` (Critical IP spoofing) và 9 lỗ hổng mức High/Moderate chưa được vá.
4. **In-memory Rate Limiter:** Không bền vững khi restart server hoặc triển khai đa instance.
5. **Bundle Frontend lớn:** `dist/assets/index-*.js` đạt ~2.03 MB chưa code-splitting (ảnh hưởng tốc độ tải lần đầu cho học sinh).

---

## 9. Required Manual Actions

Trước khi chạy kiểm thử live hoặc chuyển sang giai đoạn tiếp theo, cần thực hiện tuần tự các bước sau:

1. **Vá các Critical Bugs code + tạo migration bổ sung (`014_*`, không sửa đè lịch sử nếu DB đã áp dụng):**
   - Bổ sung `REVOKE ALL ON FUNCTION public.get_question_answer_keys(uuid[]) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.get_question_answer_keys(uuid[]) TO service_role;` (hoặc giới hạn chặt trong SQL + bắt buộc backend dùng `adminClient` khi chấm/xem đáp án).
   - Chuẩn hóa `contentAdminService.ts` & `AdminQuestionsSection.tsx` sử dụng đúng enum DB (`in_review`, `approved`, `draft`, `rejected`).
   - Sửa `aiAdminService.ts` & `AdminAiSection.tsx` dùng đúng cột `version` (text) của `ai_prompt_versions`.
   - Sửa `getAdminDocumentDetail` dùng đúng cột `extracted_text` của `document_extractions`, bỏ `token_count` ở `document_chunks` (hoặc tính độ dài từ `content`), và kiểm tra `error` rõ ràng.
   - Chuẩn hóa `curricula.version` sang số nguyên dương khi cập nhật.
   - Đấu nối `tutorOrchestrator.ts` đọc `ai_system_settings` và `getActiveSystemPrompt()` từ DB; sửa `approveDocument` không tự chuyển `pending` thành `completed` khi chưa có extraction.
   - Thống nhất tên biến môi trường embedding (`GEMINI_EMBEDDING_MODEL` / `EMBEDDING_MODEL`) và cấu hình model embedding hợp lệ với Gemini v1 (ví dụ `gemini-embedding-001` với `outputDimensionality: 768` khớp `vector(768)` trong pgvector).
2. **Cấu hình môi trường & Storage Supabase thật:**
   - Thiết lập đầy đủ `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, và model embedding hợp lệ trong secrets/environment (không commit secret).
   - Tạo private bucket `studyhub-private-docs` trên Supabase Storage.
3. **Áp dụng Schema theo đúng thứ tự trên Supabase SQL Editor / CLI:**
   - Chạy `/supabase_schema.sql` trước, sau đó chạy tuần tự `001` → `013` (và migration `014` vá bảo mật `get_question_answer_keys`).
   - Seed tối thiểu 1 tài khoản `super_admin` vào `public.user_roles` và xác nhận/duyệt chương trình `Vật lý 10 - Kết nối tri thức` (`verification_status = 'verified'`).
4. **Cập nhật các gói phụ thuộc dễ bị tấn công:**
   - Rà soát và chạy `npm audit fix` (đặc biệt `proxy-addr`, `body-parser`, `vite`, `ws`), sau đó chạy lại `npm run lint` và `npm run build`.
5. **Chạy kiểm thử tích hợp E2E thật sau khi nối DB:**
   - Kiểm chứng JWT 6 vai trò, kiểm thử thử nghiệm gọi RPC `get_question_answer_keys` từ JWT học sinh phải bị từ chối, thử tạo/duyệt câu hỏi, thử upload → extract → embed → search → revoke tài liệu trên PostgreSQL + pgvector thật.

---

## 10. Final Recommendation

**Verdict: `NOT READY`**

Mặc dù kiến trúc tổng thể, tách lớp module và TypeScript build/unit test trên mock đã đạt nền tảng tốt, hệ thống **không sẵn sàng** cho Production hay chuyển Sprint tiếp theo vì tồn tại đồng thời:
1. **3 lỗi gãy schema/query chắc chắn thất bại trên PostgreSQL thật** trong các luồng lõi của Sprint 6 (`questions.review_status`, `ai_prompt_versions.version_number`, `document_extractions`/`document_chunks`).
2. **1 lỗ hổng bảo mật nghiêm trọng (`get_question_answer_keys` `SECURITY DEFINER`)** cho phép học sinh lấy toàn bộ đáp án qua Supabase RPC.
3. **Model embedding mặc định `text-embedding-004` bị lỗi 404** đã xác minh trực tiếp với Gemini API, cùng việc cấu hình/prompt trên Admin AI Center chưa điều khiển được AI Tutor runtime.
4. **Chưa thể kiểm chứng live DB, RLS và E2E API** do môi trường hiện tại thiếu thông tin kết nối Supabase.
