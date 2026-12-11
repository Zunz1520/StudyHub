# THAY ĐỔI DATABASE SPRINT 7 — MIGRATION `014`

**Tệp Migration:** `/supabase/migrations/014_student_dashboard_analytics_sprint7.sql`  
**Thứ tự áp dụng:** Chạy **sau** `/supabase_schema.sql` và các migration `001` → `013`.  
**Nguyên tắc tương thích:** Additive only (chỉ `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`); **không** sửa, xóa hoặc ghi đè bất kỳ file migration `001`–`013` nào.  
**Trạng thái kiểm chứng:** `PARTIALLY_IMPLEMENTED` (đã hoàn thiện mã SQL và đối chiếu chéo cột/kiểu dữ liệu với `001`–`013`; **BLOCKED** thực thi live trên Supabase PostgreSQL do môi trường hiện tại không có database instance và CLI).

---

## 1. Bảng cũ được tái sử dụng (Không nhân bản dữ liệu)

| Bảng hiện có | Migration nguồn | Cách Sprint 7 tái sử dụng |
|---|---|---|
| `public.profiles` | `supabase_schema.sql` | Khóa ngoại `user_id` và lấy tên/ảnh đại diện học sinh. |
| `public.student_learning_profiles` | `002` | Đọc lớp (`current_grade`), cấp học, `preferred_curriculum_id` và danh sách môn học. |
| `public.curricula` | `004` | Chương trình học chuẩn cho Dashboard, Knowledge Map và Learning Path. |
| `public.knowledge_nodes` | `004` | Các nút kiến thức chương/bài dùng cho Knowledge Map, Session, Lesson Progress và Learning Path. |
| `public.knowledge_prerequisites` | `004` | Ràng buộc thứ tự điều kiện tiên quyết khi xây dựng Learning Path. |
| `public.knowledge_mastery` | `003` | Nguồn dữ liệu chính thức về mức độ thành thạo (`mastery_score`, `confidence`, `attempts_count`, `status`). |
| `public.learning_recommendations` | `003` | Tín hiệu ưu tiên gợi ý từ Diagnosis Engine đưa vào Learning Path. |
| `public.assessment_attempts` | `003` | Điểm số, số bài đánh giá hoàn thành và lịch sử xu hướng điểm trong Analytics. |
| `public.ai_practice_sessions` | `012` | Thống kê số câu luyện tập AI và tỷ lệ đúng theo môn học (cũng dùng tính huy hiệu Vật lý). |

---

## 2. Các bảng mới được bổ sung trong Migration `014`

### 2.1. `public.study_sessions`
Lưu từng phiên học có kiểm chứng (`lesson`, `pomodoro`, `practice`, `review`, `assessment`).
- **Ràng buộc chống gian lận thời gian:**
  - `status IN ('in_progress', 'completed', 'cancelled')`
  - `duration_seconds >= 0 AND duration_seconds <= 28800` (tối đa 8 giờ/phiên)
  - Chỉ phiên có `status = 'completed' AND duration_seconds > 0` mới được tính vào tổng thời gian học.
- **Idempotency Index:** `idx_study_sessions_user_client_key` (`UNIQUE (user_id, client_session_key) WHERE client_session_key IS NOT NULL`).
- **RLS:** `SELECT`, `INSERT`, `UPDATE` giới hạn `auth.uid() = user_id`.

### 2.2. `public.learning_activity_events`
Nhật ký sự kiện học tập phục vụ biểu đồ nhiệt (heatmap 84 ngày), tính chuỗi học liên tiếp (streak) và bảng hoạt động gần đây.
- **Các loại sự kiện (`event_type`):** `'study_session_completed'`, `'lesson_completed'`, `'assessment_completed'`, `'practice_completed'`, `'goal_completed'`, `'path_item_completed'`.
- **Chống cộng trùng:** `idx_learning_activity_events_dedup` (`UNIQUE (user_id, dedup_key) WHERE dedup_key IS NOT NULL`).
- **Bảo vệ tính toàn vẹn:** `REVOKE UPDATE, DELETE ON TABLE public.learning_activity_events FROM anon, authenticated;` — người dùng không thể sửa hoặc xóa lịch sử hoạt động.

### 2.3. `public.lesson_progress`
Theo dõi tiến độ chi tiết từng bài học (`knowledge_node_id`) cho tính năng "Tiếp tục học" và đếm bài hoàn thành.
- **Unique Constraint:** `lesson_progress_unique_user_node UNIQUE (user_id, knowledge_node_id)`.
- **RLS:** `FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)`.

### 2.4. `public.daily_learning_goals`
Lưu mục tiêu học tập hằng ngày do học sinh tự đặt.
- **Ràng buộc giá trị:** `target_minutes` (`5..600`), `completed_minutes` (`0..1440`), `target_exercises` (`0..200`), `completed_exercises` (`0..500`), `status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`.
- **RLS:** Chỉ cho phép người sở hữu đọc/tạo/sửa/xóa (`auth.uid() = user_id`).

### 2.5. `public.learning_paths` & `public.learning_path_items`
Lưu lộ trình học tập cá nhân hóa và từng bước học tập gắn với nút kiến thức.
- **`learning_paths`:** Quản lý phiên bản lộ trình (`status IN ('active', 'archived')`, `subject`, `grade`, `textbook_series`, `generation_summary`).
- **`learning_path_items`:** Gắn `path_id`, `knowledge_node_id`, `task_type IN ('LEARN', 'REVIEW', 'PRACTICE', 'ASSESS', 'PREREQUISITE')`, `priority_order >= 1`, `prerequisite_node_ids uuid[]`, `status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED')`, `source_recommendation_id`.
- **RLS:** Kiểm soát chặt `auth.uid() = user_id` trên cả hai bảng.

### 2.6. `public.achievements` & `public.user_achievements`
Danh mục huy hiệu và bản ghi mở khóa thành tích của học sinh.
- **Seed dữ liệu chuẩn (12 huy hiệu thuộc 4 nhóm):**
  - `streak`: `STREAK_3_DAYS`, `STREAK_7_DAYS`, `STREAK_30_DAYS`
  - `knowledge`: `KNOWLEDGE_FIRST_MASTERED`, `KNOWLEDGE_FIVE_MASTERED`, `KNOWLEDGE_WEAKNESS_RECOVERED`
  - `milestone`: `MILESTONE_FIRST_SESSION`, `MILESTONE_TEN_HOURS`, `MILESTONE_FIRST_ASSESSMENT`, `MILESTONE_FIVE_GOALS`
  - `subject`: `SUBJECT_PHYSICS_3_TOPICS`, `SUBJECT_PHYSICS_PRACTICE_10`
- **Chống giả mạo tuyệt đối (`Anti-Tampering`):**
  - `REVOKE INSERT, UPDATE, DELETE ON TABLE public.achievements FROM anon, authenticated;`
  - `REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_achievements FROM anon, authenticated;`
  - `user_achievements` có `UNIQUE (user_id, achievement_id)` đảm bảo không bao giờ mở khóa trùng lặp.
  - Học sinh chỉ có quyền `SELECT` các huy hiệu của chính mình (`auth.uid() = user_id`).

---

## 3. Stored Function (RPC) trong Migration `014`

### `public.sync_student_achievements(p_user_id uuid)`
- **Thuộc tính bảo mật:** `SECURITY DEFINER`, `SET search_path = ''`, kiểm tra `if auth.uid() is not null and auth.uid() <> p_user_id then raise exception ... errcode = '42501'`.
- **Chức năng:**
  1. Tổng hợp trực tiếp từ các bảng thật (`study_sessions` hợp lệ, `assessment_attempts` đã nộp/chấm, `knowledge_mastery`, `daily_learning_goals` trạng thái `COMPLETED`, `learning_path_items` ôn tập hoàn thành, `ai_practice_sessions` Vật lý đúng, và chuỗi ngày liên tiếp từ `learning_activity_events`).
  2. So khớp ngưỡng `condition_threshold` của từng thành tích đang hoạt động.
  3. Ghi vào `public.user_achievements` bằng `INSERT ... ON CONFLICT (user_id, achievement_id) DO NOTHING`, trả về danh sách thành tích mới mở khóa ở lần gọi đó.

---

## 4. Lưu ý vận hành

- Toàn bộ trigger `updated_at` trên các bảng mới tái sử dụng hàm `public.set_diagnosis_updated_at()` đã có từ migration `001_knowledge_diagnosis.sql`.
- Cần áp dụng tuần tự `/supabase_schema.sql` → `001`..`013` → `014_student_dashboard_analytics_sprint7.sql` trên Supabase PostgreSQL trước khi chạy kiểm thử live DB.
