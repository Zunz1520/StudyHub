# STUDYHUB 2.0 — SPRINT 8 DATABASE CHANGES

**Migration File:** `/supabase/migrations/015_interactive_learning_sprint8.sql`  
**Tính chất:** Additive, non-destructive (không chỉnh sửa các migration `001`–`014`).  
**Trạng thái thực thi lên Supabase thật:** `BLOCKED` (chưa thực thi lên production/staging vì container hiện tại không kết nối tới Supabase CLI/PostgreSQL server; đã xác minh cú pháp SQL và tích hợp logic qua mock schema).

---

## 1. Bảng mới tạo

### 1.1 `public.lessons`
Lưu metadata bài học tương tác gắn 1-1 với `knowledge_nodes(id)` (`unique (knowledge_node_id)`).
- Cột chính: `id`, `curriculum_id`, `chapter_node_id`, `knowledge_node_id`, `slug`, `title`, `summary`, `learning_objectives` (`jsonb`), `estimated_minutes`, `difficulty_level`, `status` (`draft | in_review | approved | published | archived`), `current_version`, `published_version`, `published_at`, `created_by`, `updated_by`, `reviewed_by`, `review_notes`.
- RLS:
  - Học sinh (`authenticated`) chỉ `SELECT` được dòng có `status = 'published'`.
  - Nhân sự nội dung (`super_admin`, `admin`, `content_manager`, `reviewer`, `content_reviewer`, `teacher`) được xem mọi trạng thái; chỉ `reviewer`/`admin`/`super_admin` mới được cập nhật sang `approved`/`published`/`archived`.

### 1.2 `public.lesson_sections`
Lưu từng khối nội dung có cấu trúc thuộc bài học.
- Cột chính: `id`, `lesson_id`, `section_key`, `title`, `section_type` (`TEXT | FORMULA | IMAGE | VIDEO | EXAMPLE | CALLOUT | INTERACTIVE | SUMMARY`), `sort_order`, `content_json` (`jsonb`), `metadata` (`jsonb`), `is_published`, `status`, `estimated_seconds`.
- RLS: Học sinh chỉ `SELECT` được section khi `is_published = true AND status = 'published'` và bài học cha cũng đang `status = 'published'`.

### 1.3 `public.lesson_versions` & `public.lesson_content_reviews`
- `lesson_versions`: Lưu snapshot bất biến của tiêu đề, mục tiêu và `sections_snapshot` theo từng `version_number`. Áp dụng `REVOKE UPDATE, DELETE ON TABLE ... FROM anon, authenticated`.
- `lesson_content_reviews`: Lưu lịch sử duyệt bài (`submit_review`, `approve`, `request_changes`, `publish`, `revoke`, `archive`). Áp dụng `REVOKE UPDATE, DELETE`.

### 1.4 `public.lesson_section_progress`
Theo dõi từng mục bài học đã xem của học sinh (`unique (user_id, section_id)`), có RLS `auth.uid() = user_id`.

### 1.5 `public.lesson_notes` & `public.lesson_bookmarks`
- `lesson_notes`: Ghi chú cá nhân gắn `lesson_id` / `knowledge_node_id` / `section_id`, hỗ trợ `tags` và `is_important`. RLS chặt chẽ `auth.uid() = user_id`.
- `lesson_bookmarks`: Dấu trang cá nhân có unique index `idx_lesson_bookmarks_unique_user_target` chống trùng lặp trên `(user_id, knowledge_node_id, coalesce(section_id, zero_uuid))`. RLS `auth.uid() = user_id`.

---

## 2. Bảng cũ được mở rộng (Additive `ALTER TABLE`)

1. **`public.lesson_progress` (từ Sprint 7 `014`):**
   - Thêm: `lesson_id uuid`, `last_section_id uuid`, `revisit_count integer default 0`, `last_opened_at timestamptz`.
2. **`public.ai_conversations` (từ Sprint 5 `012`):**
   - Thêm: `curriculum_id uuid`, `chapter_id uuid`, `lesson_content_id uuid`, `current_section_id uuid`, `learning_mode text`.
