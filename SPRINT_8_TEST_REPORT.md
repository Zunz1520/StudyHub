# STUDYHUB 2.0 — SPRINT 8 TEST REPORT

**Ngày kiểm thử:** 2026-12-08  
**Nguyên tắc báo cáo:** Tách biệt rõ giữa **Unit / Mock / Middleware / SSR Tests** đã chạy thật và **Live PostgreSQL / RLS / End-to-End Browser Tests** chưa thể chạy trong container.

---

## 1. Kết quả kiểm thử đã thực thi trực tiếp

### 1.1 Sprint 8 Automated Test Suite (`server/learning/__tests__/learning-sprint8.test.ts`)
- **Lệnh chạy:** `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/learning/__tests__/learning-sprint8.test.ts`
- **Loại kiểm thử:** Unit + In-memory Mock Supabase + RBAC Express Middleware + React SSR (`renderToStaticMarkup`)
- **Kết quả:** **15 / 15 PASS**

| # | Kịch bản kiểm thử | Loại | Kết quả |
|---|---|---|---|
| 1 | Điều hướng Subject -> Grade -> Curriculum -> Chapter -> Lesson & lọc tìm kiếm, không bịa nội dung giả | Mock DB / Unit | `PASS` |
| 2 | Bài học `published` trả về đúng các section đã xuất bản, mục tiêu, tiên quyết, công thức | Mock DB / Unit | `PASS` |
| 3 | Học sinh truy cập bài học `draft` / chưa xuất bản bị chặn `403 LESSON_NOT_PUBLISHED` | Mock DB / Unit | `PASS` |
| 4 | Validate đủ 8 loại section và 6 interactive widgets (`validateSectionsPayload`) | Unit | `PASS` |
| 5 | Chặn XSS (`<script>`, `onload=`, `\href{javascript:}`), URL HTTP, host video ngoài allowlist | Unit | `PASS` |
| 6 | Hành động `open` chỉ tăng `revisitCount`, giữ `IN_PROGRESS`, không tự `COMPLETED` | Mock DB / Unit | `PASS` |
| 7 | Hành động `view_section` ghi `lesson_section_progress` và giới hạn auto-progress tối đa `95%` | Mock DB / Unit | `PASS` |
| 8 | Ghi thời gian học `record_study` kiểm tra `[30..7200]` giây và chống trùng `clientSessionKey` | Mock DB / Unit | `PASS` |
| 9 | Hoàn thành bài học (`complete`) idempotent và không tự tăng `knowledge_mastery` | Mock DB / Unit | `PASS` |
| 10 | `resumeLesson` trả về đúng bài học và `lastSectionId` vừa học gần nhất | Mock DB / Unit | `PASS` |
| 11 | CRUD Ghi chú cá nhân cô lập chủ sở hữu (`403 FORBIDDEN` khi người khác sửa/xóa) | Mock DB / Unit | `PASS` |
| 12 | Bookmark chống trùng (`409 DUPLICATE_BOOKMARK`) và chặn xóa chéo tài khoản (`403`) | Mock DB / Unit | `PASS` |
| 13 | AI Tutor trong bài học dựng context đúng `learningMode` và chặn bài chưa xuất bản (`403`) | Unit / Mock DB | `PASS` |
| 14 | RBAC middleware + CMS lifecycle: `Content Manager` bị chặn `approve`/`publish` (`403`), `Reviewer` duyệt/xuất bản/thu hồi, snapshot bất biến & `audit_logs` | Middleware + Mock DB | `PASS` |
| 15 | `LessonRenderer` render SSR đủ 8 loại section với KaTeX an toàn, không crash và không sinh thẻ `<script>` | React SSR Unit | `PASS` |

### 1.2 Kiểm thử hồi quy (Regression) các Sprint trước
- `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/student/__tests__/student-sprint7.test.ts` → **PASS** (12/12)
- `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/admin/__tests__/admin-sprint6.test.ts` → **PASS** *(Ghi nhận log lỗi 404 từ Gemini `text-embedding-004` như đã tài liệu hóa tại Sprint 6)*
- `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/ai/__tests__/ai-tutor-sprint5.test.ts` → **PASS**
- `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/diagnosis/__tests__/phase3-curriculum.test.ts` → **PASS**

### 1.3 Kiểm tra TypeScript, Build & Quét bảo mật tĩnh
- `npm run lint` (`tsc --noEmit`) → **PASS** (0 lỗi)
- `npm run build` (`vite build` + `esbuild server.ts`) → **PASS** (`dist/index.html`, `dist/assets/*`, `dist/server.cjs`)
- `grep -rnE "dangerouslySetInnerHTML|eval\(|innerHTML" src server` → Chỉ có duy nhất `MathFormulaBlock.tsx` render HTML đầu ra từ `katex.renderToString(..., { trust: false, strict: false })` sau khi đã qua `isSafeTextContent`.

---

## 2. Các kiểm thử đang `BLOCKED` (Không giả lập là PASS)

| Hạng mục chưa chạy được | Trạng thái | Lý do |
|---|---|---|
| Áp dụng `015_interactive_learning_sprint8.sql` lên PostgreSQL/Supabase thật | `BLOCKED` | Không có Supabase CLI/project credentials chạy trong môi trường container. |
| Kiểm thử Supabase RLS Policy thực tế bằng 2 JWT học sinh/admin thật | `BLOCKED` | Cần Supabase instance live với `auth.uid()` và bảng `profiles`, `lessons`, `lesson_notes`, `lesson_versions`. |
| Kiểm thử AI Tutor End-to-End gọi Gemini + Hybrid RAG pgvector live trong LessonPlayer | `BLOCKED` | Phụ thuộc live Supabase + xử lý lỗi `text-embedding-004` 404 từ Sprint 6. |
