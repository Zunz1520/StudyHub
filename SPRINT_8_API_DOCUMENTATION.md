# STUDYHUB 2.0 — SPRINT 8 API DOCUMENTATION

Tất cả endpoint Sprint 8 đều trả về JSON chuẩn `{ success: boolean, data?: ..., error?: { code, message, details? } }`.

---

## I. STUDENT INTERACTIVE LEARNING API (`/api/learning`)
Tất cả endpoint dưới `/api/learning/*` bắt buộc xác thực JWT thông qua middleware `requireSupabaseAuth` + rate limiter (`120 req/min` đọc, `60 req/min` ghi, `30 req/min` AI Tutor).

### 1. Điều hướng Chương trình & Bài học
- **`GET /api/learning/subjects`**
  - Trả về cây phân cấp `subjects` (`Subject -> Grade -> Curricula`), danh sách `curricula` có tiến độ hoàn thành thật từ `lesson_progress`, và `resumeLesson` (bài học gần nhất + `lastSectionId`).
- **`GET /api/learning/subjects/:subjectId/chapters?grade=&chapterId=&search=`**
  - `:subjectId` chấp nhận UUID `curriculum.id` hoặc tên môn/mã môn học (`Vật lý`, `PHYS10-KNTT`).
  - Trả về danh sách chương (`ChapterExplorerItem[]`) kèm các bài học (`hasPublishedContent: true/false`, `progressStatus: NOT_STARTED | IN_PROGRESS | COMPLETED`). Chỉ liên kết `lessons.status = 'published'`.
- **`GET /api/learning/chapters/:chapterId/lessons?search=`**
  - Trả về danh sách bài học trong chương theo `sort_order`.

### 2. Chi tiết Bài học (Student Published-Only)
- **`GET /api/learning/lessons/:lessonId`**
  - `:lessonId` chấp nhận `lessons.id` hoặc `knowledge_nodes.id`.
  - Nếu `lessons.id` tồn tại với `status !== 'published'`, hệ thống trả về **`403 LESSON_NOT_PUBLISHED`**.
  - Trả về `curriculum`, `chapter`, `knowledgeNode`, `lesson`, `hasPublishedContent`, `sections` (chỉ section `is_published = true` & `status = 'published'`), `prerequisites`, `keyFormulas`, `progress`, `bookmarks`, và `navigation` (`previousLesson`, `nextLesson`).

### 3. Tiến độ Học tập & Thời lượng Học
- **`GET /api/learning/lessons/:lessonId/progress`**
  - Lấy tiến độ `LessonProgressRecord` của chính học sinh đang đăng nhập.
- **`PATCH /api/learning/lessons/:lessonId/progress`**
  - Body `action`:
    - `"open"`: tăng `revisitCount`, cập nhật `lastOpenedAt`, chuyển `NOT_STARTED -> IN_PROGRESS`. **Không** bao giờ đánh dấu `COMPLETED` hoặc cộng thời gian học.
    - `"view_section"`: yêu cầu `sectionId` thuộc danh sách section đã xuất bản của bài; lưu `lesson_section_progress`, cập nhật `lastSectionId` và tỷ lệ hoàn thành (tối đa `95%` trước khi bấm hoàn thành).
    - `"record_study"`: yêu cầu `durationSeconds` trong `[30, 7200]` và hỗ trợ `clientSessionKey` chống ghi trùng (`deduplicated: true/false`); lưu vào `study_sessions` + `learning_activity_events` + đồng bộ `evaluateAndSyncAchievements`.
    - `"complete"`: đánh dấu `COMPLETED` (`100%`) một cách idempotent, không tự thay đổi `knowledge_mastery`.
  - Chặn từ chối `403 FORBIDDEN` nếu payload truyền `userId` khác tài khoản JWT.

### 4. Ghi chú Cá nhân & Dấu trang (Owner-Only)
- **`GET /api/learning/lessons/:lessonId/notes?search=`**
- **`POST /api/learning/lessons/:lessonId/notes`** (`{ title?, content, sectionId?, tags?, isImportant? }`)
- **`PATCH /api/learning/notes/:noteId`** (Chỉ chủ sở hữu; người khác trả `403 FORBIDDEN`)
- **`DELETE /api/learning/notes/:noteId`** (Chỉ chủ sở hữu; người khác trả `403 FORBIDDEN`)
- **`GET /api/learning/bookmarks`**
- **`POST /api/learning/lessons/:lessonId/bookmarks`** (`{ sectionId?, label? }` — trùng lặp trả `409 DUPLICATE_BOOKMARK`)
- **`DELETE /api/learning/bookmarks/:bookmarkId`** (Chỉ chủ sở hữu; người khác trả `403 FORBIDDEN`)

### 5. AI Tutor trong Bài học
- **`POST /api/learning/ai-tutor`**
  - Body: `{ subjectId, grade, curriculumId?, chapterId?, lessonId, currentSectionId?, currentTopicId?, learningMode: "explain" | "hint" | "socratic" | "example" | "practice", sourceMode: "grounded" | "tutor" | "general", message, conversationId?, studentAttempt? }`.
  - Chặn `403 LESSON_NOT_PUBLISHED` nếu trỏ tới bản nháp chưa xuất bản.
  - Luôn echo lại `lessonContext` và gọi `/server/ai/tutorOrchestrator.ts`.

---

## II. ADMIN LESSON CONTENT MANAGEMENT API (`/api/admin/lessons`)
Tất cả endpoint yêu cầu `requireSupabaseAuth`, `requirePermission("overview", "read")` (chặn `student` `403`), và quyền chi tiết trên resource `"lessons"`:

| Method & Path | Quyền RBAC yêu cầu | Mô tả |
|---|---|---|
| `GET /api/admin/lessons` | `lessons:read` | Liệt kê tất cả bài học (mọi trạng thái), kèm `availableCurricula` và `availableLessonNodes`. |
| `GET /api/admin/lessons/:id` | `lessons:read` | Chi tiết bài học, toàn bộ sections, `versions` (`lesson_versions`), và `reviews` (`lesson_content_reviews`). |
| `POST /api/admin/lessons` | `lessons:create` | Tạo bài học `draft` gắn với `knowledgeNodeId` và lưu snapshot v1. |
| `PATCH /api/admin/lessons/:id` | `lessons:update` | Cập nhật metadata/sections, validate XSS & URL, tăng `current_version`, đưa về `draft` để chờ duyệt lại. |
| `POST /api/admin/lessons/:id/submit-review` | `lessons:submit_review` | Content Manager/Teacher gửi bài lên trạng thái `in_review`. |
| `POST /api/admin/lessons/:id/approve` | `lessons:approve` | Reviewer phê duyệt (`approved`) hoặc yêu cầu chỉnh sửa (`request_changes` → `draft`). **`Content Manager` bị chặn 403.** |
| `POST /api/admin/lessons/:id/publish` | `lessons:publish` | Reviewer/Admin xuất bản chính thức (`published`), bật `is_published = true` trên sections và ghi snapshot bất biến. **`Content Manager` bị chặn 403.** |
| `POST /api/admin/lessons/:id/revoke` | `lessons:revoke` | Reviewer/Admin thu hồi xuất bản (`archived`), tắt `is_published = false` trên sections ngay lập tức. |
