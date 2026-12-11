# STUDYHUB 2.0 — SPRINT 8 IMPLEMENTATION REPORT
## INTERACTIVE LEARNING EXPERIENCE

**Ngày báo cáo:** 2026-12-08  
**Trạng thái tổng quan:** `PARTIALLY_IMPLEMENTED` (Codebase, Backend APIs, RBAC, Lesson Renderer, 6 Interactive Widgets, Lesson Player, Admin Lesson Management, và Unit/Mock/SSR Tests đã hoàn chỉnh và build sạch; các kiểm thử PostgreSQL/RLS thực tế và runtime end-to-end với Supabase thật đang `BLOCKED` do chưa có Supabase instance/CLI chạy trong môi trường container và các blocker tồn đọng từ `POST_SPRINT_6_READINESS.md`).

---

## 1. Bảng phân loại trạng thái từng phân hệ

| Phân hệ / Module | Trạng thái | Bằng chứng triển khai & Ghi chú |
|---|---|---|
| **Database Schema & RLS (`015_interactive_learning_sprint8.sql`)** | `IMPLEMENTED` (SQL) / `BLOCKED` (Live DB execution) | File migration additive không phá vỡ `001`–`014`; chưa chạy trên Supabase production/staging thật. |
| **Subject & Course Navigation (`/api/learning/subjects*`, `/api/learning/chapters*`, `SubjectExplorer`)** | `IMPLEMENTED` (Code & Unit/Mock) | Tái sử dụng `curricula` + `knowledge_nodes`, không hardcode Vật lý 10, không bịa nội dung bài học giả (`hasPublishedContent: false` hiển thị trạng thái chờ biên soạn). |
| **Lesson Content Engine & Sanitizer (`contentValidator.ts`, `safeContent.ts`, `LessonRenderer.tsx`)** | `IMPLEMENTED` | Hỗ trợ đủ 8 loại section (`TEXT`, `FORMULA`, `IMAGE`, `VIDEO`, `EXAMPLE`, `CALLOUT`, `INTERACTIVE`, `SUMMARY`); chặn `<script>`, event handlers, `javascript:`, URL không phải `https://` hoặc host video ngoài allowlist. |
| **6 Interactive Learning Components (`/src/components/learning/interactive/*`)** | `IMPLEMENTED` | `FormulaExplorer` (+ KaTeX `MathFormulaBlock` `trust: false`), `ConceptCards`, `StepByStepExample`, `QuickCheckBlock`, `InteractiveDiagram`, `FlashcardsDeck`. |
| **Unified 5-Zone LessonPlayer (`/src/components/learning/LessonPlayer.tsx`, `/src/app/(learning)/learning/page.tsx`)** | `IMPLEMENTED` | Đủ 5 khu vực (Header + Progress, Left Section Nav, Main Content, Right Sidebar [Tổng quan/Ghi chú/AI Tutor], Footer Nav + Keyboard ArrowLeft/Right). |
| **AI Tutor in Lesson (`lessonTutorService.ts`, `LessonAiTutorPanel.tsx`)** | `PARTIALLY_IMPLEMENTED` | Tái sử dụng `/server/ai/tutorOrchestrator.ts`, truyền đủ `subjectId`, `grade`, `curriculumId`, `chapterId`, `lessonId`, `currentSectionId`, `currentTopicId`, `learningMode`; chặn draft chưa xuất bản (`403 LESSON_NOT_PUBLISHED`). **Lưu ý:** Vector search trên Hybrid RAG vẫn bị ảnh hưởng nếu Gemini model `text-embedding-004` trả về 404 (đã ghi nhận tại Sprint 6). |
| **Personal Notes & Bookmarks (`notesService.ts`, `PersonalNotesPanel.tsx`)** | `IMPLEMENTED` (Code & Unit/Mock) | CRUD ghi chú gắn bài học/section, tìm kiếm, đánh dấu quan trọng, bookmark chống trùng lặp (`409`), cô lập chủ sở hữu (`403`). |
| **Lesson Progress & Verified Study Timer (`progressService.ts`, `LessonPlayer.tsx`)** | `IMPLEMENTED` (Code & Unit/Mock) | Tích hợp `lesson_progress`, `study_sessions`, `learning_activity_events`, `evaluateAndSyncAchievements`. Mở bài không tự `COMPLETED`, không cộng idle time, `complete` idempotent và **không** tự nâng `knowledge_mastery`. |
| **Admin Lesson Content Management (`lessonAdminService.ts`, `lessonAdminController.ts`, `AdminLessonsSection.tsx`)** | `IMPLEMENTED` (Code & Unit/Mock) | Tích hợp vào `/admin` tab `"Quản lý Bài học"`. RBAC tách bạch `Content Manager`/`Teacher` (soạn thảo & `submit_review`) với `Reviewer` (`approve`, `request_changes`, `publish`, `revoke`), snapshot bất biến `lesson_versions` và `audit_logs`. |

---

## 2. Những module đã tái sử dụng (Không trùng lặp)

1. **`curricula`, `knowledge_nodes`, `knowledge_prerequisites`, `knowledge_concepts`, `learning_objectives`**: Được tái sử dụng trực tiếp cho cây điều hướng Môn → Lớp → Bộ sách → Chương → Bài học và Sidebar mục tiêu/tiên quyết/công thức.
2. **`lesson_progress`, `study_sessions`, `learning_activity_events` (Sprint 7) & `evaluateAndSyncAchievements`**: Tái sử dụng và mở rộng additive trong `015_interactive_learning_sprint8.sql`, giữ tính thống nhất số liệu với Student Dashboard.
3. **`/server/ai/tutorOrchestrator.ts` & `/server/ai/studyhubAi.ts`**: AI Tutor trong Lesson Player dùng chung pipeline orchestrator, prompt guard, RAG approved-only và lưu metadata mở rộng vào `ai_conversations`.
4. **`/server/middleware/auth.ts`, `/server/middleware/rbac.ts`, `/server/admin/auditService.ts`, `/src/app/(admin)/admin/page.tsx`**: Tích hợp trực tiếp vào Trung tâm Quản trị Sprint 6.

---

## 3. Các vấn đề đang `BLOCKED` hoặc phụ thuộc Sprint 1–6 chưa xử lý

1. **Chưa có PostgreSQL/Supabase live instance trong môi trường phát triển hiện tại:** Không thể chạy `015_interactive_learning_sprint8.sql` trực tiếp lên database thật hoặc chạy test RLS bằng Supabase JWT thực.
2. **Blocker từ `POST_SPRINT_6_READINESS.md` chưa được sửa trong Sprint 8 (theo đúng phạm vi không sửa code nền tảng cũ ngoài phạm vi):**
   - `server/ai/embeddingService.ts` gọi `models/text-embedding-004` đang trả về `404 NOT_FOUND` (đã thấy lại khi chạy regression `admin-sprint6.test.ts`), dẫn đến Hybrid RAG phải fallback sang Keyword search khi vector embedding lỗi.
   - Các vấn đề schema/RPC đã báo cáo ở Sprint 6 (`get_question_answer_keys`...) vẫn cần được đội hạ tầng xử lý riêng trên Supabase project.

---

## 4. Danh sách file mới tạo và chỉnh sửa trong Sprint 8

- **Migration:** `/supabase/migrations/015_interactive_learning_sprint8.sql`
- **Shared Types & Client Helpers:** `/src/types/learning.ts`, `/src/lib/learningApi.ts`, `/src/lib/safeContent.ts`, `/src/lib/adminApi.ts` (mở rộng)
- **Backend Learning & Admin:** `/server/middleware/rbac.ts` (mở rộng `lessons`), `/server/learning/contentValidator.ts`, `/server/learning/navigationService.ts`, `/server/learning/lessonService.ts`, `/server/learning/progressService.ts`, `/server/learning/notesService.ts`, `/server/learning/lessonTutorService.ts`, `/server/learning/controller.ts`, `/server/learning/routes.ts`, `/server/admin/lessonAdminService.ts`, `/server/admin/lessonAdminController.ts`, `/server/admin/routes.ts` (mở rộng), `/server.ts` (mount `/api/learning`)
- **Frontend Components & Pages:**
  - `/src/components/learning/interactive/MathFormulaBlock.tsx`
  - `/src/components/learning/interactive/FormulaExplorer.tsx`
  - `/src/components/learning/interactive/ConceptCards.tsx`
  - `/src/components/learning/interactive/StepByStepExample.tsx`
  - `/src/components/learning/interactive/QuickCheckBlock.tsx`
  - `/src/components/learning/interactive/InteractiveDiagram.tsx`
  - `/src/components/learning/interactive/FlashcardsDeck.tsx`
  - `/src/components/learning/LessonRenderer.tsx`
  - `/src/components/learning/SubjectExplorer.tsx`
  - `/src/components/learning/LessonOverviewCard.tsx`
  - `/src/components/learning/PersonalNotesPanel.tsx`
  - `/src/components/learning/LessonAiTutorPanel.tsx`
  - `/src/components/learning/LessonPlayer.tsx`
  - `/src/app/(learning)/learning/page.tsx`
  - `/src/components/admin/AdminLessonsSection.tsx`
  - `/src/app/(admin)/admin/page.tsx` (thêm tab `"Quản lý Bài học"`), `/src/App.tsx` (route `/learning`, `/learning/lessons/:id` và sidebar), `/src/main.tsx` (CSS KaTeX)
- **Tests:** `/server/learning/__tests__/learning-sprint8.test.ts`
