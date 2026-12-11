# BÁO CÁO TRIỂN KHAI SPRINT 7 — STUDENT DASHBOARD & LEARNING ANALYTICS

**Dự án:** StudyHub 2.0  
**Giai đoạn:** Sprint 7 — Student Dashboard, Learning Analytics, Knowledge Map, Personalized Learning Path, Daily Goals & Server-Verified Achievements  
**Ngày báo cáo:** 2026-12-08  
**Nguyên tắc phân loại:**  
- `IMPLEMENTED`: Đã hoàn chỉnh mã nguồn, nối tuyến, xác thực bằng `tsc --noEmit`, `vite build`, và unit/mock test.  
- `PARTIALLY_IMPLEMENTED`: Mã nguồn hoàn chỉnh ở mức ứng dụng và mock, nhưng còn phụ thuộc hạ tầng hoặc tích hợp ngoài chưa thực thi end-to-end trên database thật.  
- `SCAFFOLDED`: Mới dừng ở khung giao diện/kiểu dữ liệu.  
- `PLANNED`: Chưa triển khai.  
- `BLOCKED`: Chưa thể kiểm chứng hoặc vận hành live do thiếu điều kiện môi trường (không có Supabase instance/biến môi trường/CLI hoặc blocker từ các sprint trước).

---

## 1. Tóm tắt kiến trúc & liên kết liên-Sprint

Sprint 7 không xây dựng hệ thống rời rạc mà kết nối trực tiếp vào dữ liệu và dịch vụ nền tảng đã có từ Sprint 1–6:

1. **Tái sử dụng Auth & Profile (Sprint 1–2):**
   - Toàn bộ route `/api/student/*` dùng chung middleware `requireSupabaseAuth` (`/server/middleware/auth.ts`) để xác thực JWT từ Supabase Auth, tự suy diễn `authUser.id` từ token và tạo `supabaseUserClient` theo RLS.
   - Đọc `public.profiles` và `public.student_learning_profiles` để lấy thông tin học sinh, lớp hiện tại, `preferred_curriculum_id` và môn học quan tâm.

2. **Tái sử dụng Curriculum Tree & Knowledge Diagnosis (Sprint 3–4):**
   - Knowledge Map (`/server/knowledge-map/service.ts`) truy vấn `curricula`, `knowledge_nodes`, `knowledge_prerequisites`, `knowledge_mastery`, và `lesson_progress`.
   - Chuẩn hóa trạng thái từ công thức confidence của Sprint 4 (`server/diagnosis/assessmentService.ts`: `confidence = min(1, attempts * 0.25)`) sang 5 mức hiển thị rõ ràng (`NOT_ASSESSED`, `INSUFFICIENT_DATA`, `NEEDS_REVIEW`, `DEVELOPING`, `PROFICIENT`).
   - Learning Analytics (`/server/analytics/service.ts`) đọc trực tiếp `assessment_attempts` và `ai_practice_sessions` từ Sprint 4–5; luôn tách biệt rõ `null` (chưa có dữ liệu) với `0` (điểm 0).

3. **Tái sử dụng Learning Recommendations & AI Tutor (Sprint 4–5):**
   - Personalized Learning Path (`/server/learning-path/service.ts`) kết hợp `knowledge_mastery`, `knowledge_prerequisites` và `learning_recommendations` để sắp xếp lộ trình **bắt buộc tôn trọng điều kiện tiên quyết (topological prerequisite ordering)**: không bao giờ xếp chủ đề `B` trước khi tiên quyết `A` chưa đạt chuẩn `PROFICIENT`.
   - Giao diện Student Dashboard có nút hành động trực tiếp chuyển sang AI Tutor / Kiểm tra năng lực / Pomodoro gắn với ngữ cảnh chủ đề.

4. **Tích hợp Pomodoro Timer hiện có (`/src/app/(pomodoro)/pomodoro/page.tsx`):**
   - Khi học sinh hoàn thành phiên Pomodoro (khi đã đăng nhập), client tự động đồng bộ phiên hợp lệ về `POST /api/student/sessions/complete` kèm `clientSessionKey` chống trùng lặp; tuyệt đối **không** tính thời gian chỉ mở trang.

5. **Tách biệt an toàn với Admin Console (Sprint 6):**
   - Không chỉnh sửa bất kỳ module nào trong `/server/admin/*`, `/src/app/(admin)/*`, hay migration `001`–`013`.

---

## 2. Danh sách Module & Trạng thái Triển khai

| Module / Thành phần | Tệp tin chính | Trạng thái | Chi tiết thực tế & Phụ thuộc |
|---|---|---|---|
| **Database Schema Sprint 7 (`014`)** | `/supabase/migrations/014_student_dashboard_analytics_sprint7.sql` | `PARTIALLY_IMPLEMENTED` | Đã viết đầy đủ SQL (7 bảng mới, index, unique idempotency key, RLS, `REVOKE` chống giả mạo thành tích, RPC `sync_student_achievements`). **BLOCKED** khâu chạy live migration lên PostgreSQL do container thiếu `SUPABASE_*` và `psql`/`supabase` CLI. |
| **Student Input Validators & Router** | `/server/student/validators.ts`, `/server/student/routes.ts`, `/server.ts` | `IMPLEMENTED` | Gắn chặt `requireSupabaseAuth`, rate limiter đọc/ghi (`120`/`60` req/phút), validate UUID, thời lượng phiên (`30`–`28800` giây), trạng thái mục tiêu/lộ trình. Đã mount tại `/api/student` trong `/server.ts`. |
| **Dashboard Overview & Study Sessions** | `/server/dashboard/service.ts`, `/server/dashboard/controller.ts` | `PARTIALLY_IMPLEMENTED` | Tính tổng giờ học **chỉ từ phiên `status = 'completed' && duration_seconds > 0`**, dedup qua `client_session_key` và `learning_activity_events.dedup_key`, cập nhật `lesson_progress`, không sinh dữ liệu giả. Cần live DB để kiểm chứng E2E. |
| **Learning Analytics** | `/server/analytics/service.ts`, `/server/analytics/controller.ts` | `PARTIALLY_IMPLEMENTED` | Trả thống kê thời gian học (7d/30d/90d + so sánh kỳ trước), điểm đánh giá & xu hướng (`improving`/`stable`/`declining`/`insufficient_data`), hoạt động & heatmap 84 ngày có dedup sự kiện. |
| **Knowledge Map Engine** | `/server/knowledge-map/service.ts`, `/server/knowledge-map/controller.ts` | `PARTIALLY_IMPLEMENTED` | Dựng cây chương–bài từ `knowledge_nodes` + `knowledge_prerequisites` + `knowledge_mastery`, tính trạng thái 5 cấp và chi tiết từng nút kiến thức. |
| **Personalized Learning Path** | `/server/learning-path/service.ts`, `/server/learning-path/controller.ts` | `PARTIALLY_IMPLEMENTED` | Sinh/tái tạo lộ trình theo thuật toán ưu tiên điểm yếu + topological prerequisite order (`PREREQUISITE` trước `REVIEW`/`LEARN`), cập nhật trạng thái từng bước (`PENDING`/`IN_PROGRESS`/`COMPLETED`/`SKIPPED`). |
| **Daily Learning Goals** | `/server/goals/service.ts`, `/server/goals/controller.ts` | `PARTIALLY_IMPLEMENTED` | CRUD đầy đủ với kiểm tra sở hữu `existing.user_id !== userId` (HTTP `403`), **không bao giờ tự hoàn thành khi chỉ xem**, ghi nhận sự kiện khi học sinh bấm hoàn thành và kích hoạt đồng bộ thành tích server-side. |
| **Server-Verified Achievements** | `/server/achievements/service.ts`, `/server/achievements/controller.ts` | `IMPLEMENTED` (Logic) / `PARTIALLY_IMPLEMENTED` (DB) | Không có endpoint `POST /unlock` từ client. Tự động đánh giá và mở khóa idempotent qua RPC `sync_student_achievements` (fallback sang backend `adminClient`/service evaluator khi cần). |
| **Student Frontend & Shell Integration** | `/src/types/student.ts`, `/src/lib/studentApi.ts`, `/src/components/student/*`, `/src/app/(dashboard)/dashboard/page.tsx`, `/src/App.tsx`, `/src/app/(pomodoro)/pomodoro/page.tsx` | `IMPLEMENTED` | Giao diện 6 phân hệ (`Tổng quan`, `Phân tích học tập`, `Bản đồ kiến thức`, `Lộ trình học tập`, `Mục tiêu hằng ngày`, `Thành tích`), hỗ trợ deep-route (`/dashboard`, `/analytics`, `/knowledge-map`, `/learning-path`, `/goals`, `/achievements`), tách biệt rõ trạng thái chưa đăng nhập / chưa có dữ liệu. |

---

## 3. Các hạng mục bị BLOCKED & Ràng buộc từ Sprint 1–6

Ghi nhận trung thực từ `POST_SPRINT_6_READINESS.md` và môi trường hiện tại:

1. **Thực thi Migration `014` & RLS Live Check (`BLOCKED`):**
   - Workspace không có biến môi trường `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` và không có CLI `psql` / `supabase`.
   - Toàn bộ truy vấn SQL thật, RLS (`auth.uid() = user_id`), `REVOKE INSERT, UPDATE, DELETE` trên `user_achievements` và RPC `public.sync_student_achievements` chưa được thực thi trên PostgreSQL thật.
2. **Phụ thuộc Sprint 4 & Sprint 6 chưa vá:**
   - Nếu người dùng chưa chạy fix các lỗi đã ghi nhận ở `POST_SPRINT_6_READINESS.md` (như `curricula.verification_status` ở bản seed `005`, model `text-embedding-004` trả 404 với Gemini v1, hoặc lỗ hổng RPC `get_question_answer_keys`), phần chẩn đoán/AI Tutor đi kèm từ nút gợi ý trên Student Dashboard sẽ bị ảnh hưởng gián tiếp khi nối môi trường thật.
3. **Không có `SUPABASE_SERVICE_ROLE_KEY` khi fallback đánh giá thành tích:**
   - Trong môi trường production thật, cần đảm bảo hàm RPC `public.sync_student_achievements(p_user_id uuid)` đã được apply từ migration `014` hoặc backend có `SUPABASE_SERVICE_ROLE_KEY` để ghi bảng `public.user_achievements` (vì client `authenticated` đã bị `REVOKE INSERT` để chống hack thành tích).

---

## 4. Kết luận

Toàn bộ kiến trúc nền, API hợp đồng `/api/student/*`, thuật toán Knowledge Map & Prerequisite Learning Path, hệ thống Daily Goals, cơ chế Anti-tampering Achievements, migration SQL `014` và giao diện Student Dashboard 6 phân hệ đã được xây dựng đầy đủ, vượt qua `tsc --noEmit`, `vite build` và 12 kịch bản kiểm thử đơn vị/mock. Hệ thống ở trạng thái **`PARTIALLY_IMPLEMENTED` (Code Complete / Pending Live Supabase Environment)** và sẵn sàng kiểm chứng live ngay khi nạp đủ cấu hình Supabase và áp dụng tuần tự migrations `001`–`014`.
