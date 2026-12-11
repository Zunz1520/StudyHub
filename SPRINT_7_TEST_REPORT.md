# BÁO CÁO KIỂM THỬ SPRINT 7 — STUDENT DASHBOARD & LEARNING ANALYTICS

**Ngày thực hiện:** 2026-12-08  
**Tệp kiểm thử Sprint 7:** `/server/student/__tests__/student-sprint7.test.ts`  
**Nguyên tắc báo cáo:** Phân tách rạch ròi giữa **Unit test**, **Mocked service/integration test**, **Build/Typecheck**, **Database Integration** và **Live API Integration**; không dùng mock để kết luận `PASS` cho database hay môi trường thật.

---

## 1. Tổng hợp kết quả theo lớp kiểm thử

| Lớp kiểm thử | Lệnh / Phạm vi | Trạng thái | Ghi chú thực tế |
|---|---|---|---|
| **TypeScript Type-Check** | `npm run lint` (`tsc --noEmit`) | **PASS** | Mã thoát `0`, không có lỗi type trên cả frontend và backend. |
| **Production Build** | `npm run build` (`vite build && esbuild server.ts`) | **PASS** | Biên dịch `2452 modules`, sinh `dist/index.html`, `dist/assets/*`, `dist/server.cjs` (`467.7kb`). |
| **Sprint 7 Unit & Mock Service Tests** | `STUDYHUB_DISABLE_SERVER_START=1 npx tsx server/student/__tests__/student-sprint7.test.ts` | **PASS (Unit & Mock)** | Toàn bộ 12 kịch bản kiểm thử logic service, validator, RBAC, dedup & chống giả mạo đều đạt. |
| **Sprint 1–6 Regression Test Suites** | 6 bộ test cũ (`admin-sprint6`, `ai-foundation`, `ai-tutor-sprint5`, `studyhub-ai-v1`, `phase2-db-auth`, `phase3-curriculum`) | **PASS (Unit & Mock)** | Cả 6 bộ test thoát mã `0`. Lưu ý `admin-sprint6` và `studyhub-ai-v1` tiếp tục ghi nhận warning `404 models/text-embedding-004` từ Gemini v1 như đã nêu trong `POST_SPRINT_6_READINESS.md`. |
| **Static Security Scan (`grep`)** | Kiểm tra `dangerouslySetInnerHTML`, service key / API key lộ trong Sprint 7 files | **PASS** | Kết quả `CLEAN_GREP`: không có khóa bí mật hoặc XSS injection trong các module Sprint 7. |
| **Database Integration (PostgreSQL / RLS)** | Thực thi `014_student_dashboard_analytics_sprint7.sql`, RLS, `REVOKE` và RPC `sync_student_achievements` trên DB thật | **BLOCKED** | Môi trường container thiếu `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, không có `psql` hay `supabase` CLI. |
| **Live HTTP API Integration (JWT thật)** | Gọi HTTP `/api/student/*` với JWT Supabase thật của học sinh/giáo viên/admin | **BLOCKED** | Không có Supabase Auth instance kết nối để cấp JWT thật. |

---

## 2. Chi tiết 12 kịch bản kiểm thử Sprint 7 (`student-sprint7.test.ts`)

| # | Kịch bản kiểm thử | Loại kiểm thử | Kết quả | Bằng chứng kiểm chứng |
|---|---|---|---|---|
| 1 | Học sinh chưa đánh giá năng lực: Dashboard trả `overallProgressPercent = null`, `hasAssessmentData = false`, không sinh số giả | Mock Service Integration | **PASS** | `getStudentDashboardOverview` với DB rỗng trả `totalStudyMinutes = 0`, `overallProgressPercent = null`, `weakTopics = []`. |
| 2 | Học sinh có phiên học `completed` & mastery thật: Dashboard đồng bộ đúng số liệu và bỏ qua phiên `in_progress` | Mock Service Integration | **PASS** | Chỉ cộng phiên `1800s` (`30 phút`), bỏ qua phiên `in_progress` `600s`; hiển thị `overallProgressPercent = 42` và `weakTopics = [node1]`. |
| 3 | Xác thực thời lượng phiên học (`validateCompleteSessionInput`) & tổng hợp thời gian học chỉ từ phiên hợp lệ | Unit Test | **PASS** | Từ chối `< 30s` (`10s`) và `> 28800s` (`99999s`); `buildStudyTimeAnalytics` chỉ tính `2` phiên hợp lệ (`40 phút`) và tính chênh lệch `7d` hiện tại (`25m`) vs trước (`15m`). |
| 4 | Phân biệt `null` vs `0` & xu hướng điểm đánh giá (`buildAssessmentAnalytics`) | Unit Test | **PASS** | Khi `0` bài nộp: `averageScorePercent === null`, `trendDirection === "insufficient_data"`. Khi điểm tăng `60% -> 85%`: `averageScorePercent = 72.5`, `trendDirection = "improving"`, `trendDeltaPercent = 25`. |
| 5 | Loại trùng sự kiện hoạt động (`dedup_key`) & tính chuỗi học liên tiếp (`streak`) | Unit Test | **PASS** | 2 event trùng `dedup_key = "session:1"` chỉ tính `1` event trên ô heatmap `2026-12-08`; chuỗi 3 ngày liên tiếp tính đúng `currentStreak = 3`. |
| 6 | Knowledge Map 5 trạng thái tái sử dụng Sprint 4 mastery & dựng cây chương–bài | Unit Test | **PASS** | Ánh xạ đúng `NOT_ASSESSED`, `INSUFFICIENT_DATA` (confidence `0.25` / `1` lượt thử), `NEEDS_REVIEW`, `DEVELOPING`, `PROFICIENT`; `buildKnowledgeMapTree` lồng đúng bài vào chương. |
| 7 | Personalized Learning Path ép thứ tự điều kiện tiên quyết (`A -> B`) | Unit Test | **PASS** | Dù khuyến nghị nhắm thẳng `node-b` mức `high`, lộ trình vẫn xếp `node-a` (`PREREQUISITE`) trước `node-b`. |
| 8 | Tái tạo Learning Path sau khi hoàn thành điều kiện tiên quyết | Unit Test | **PASS** | Khi `node-a` chuyển sang `PROFICIENT`, lộ trình mới bỏ qua `node-a` và ưu tiên thẳng `node-b` với `taskType = "REVIEW"`. |
| 9 | Daily Goals CRUD, kiểm tra sở hữu `403` và không tự hoàn thành ngầm | Mock Service Integration | **PASS** | Khởi tạo ở `PENDING`; User B sửa/xóa mục tiêu của User A bị chặn HTTP `403`; User A cập nhật `COMPLETED` tính đúng `completionRatePercent = 100`. |
| 10 | Achievements: đánh giá idempotent phía server & không tồn tại route mở khóa từ client | Unit + Route Inspection | **PASS** | Lần 1 mở khóa `MILESTONE_FIRST_SESSION`, lần 2 với tập đã mở trả `0` bản ghi mới; kiểm tra `studentRouter.stack` xác nhận không có route `POST *unlock*`. |
| 11 | Bảo mật RBAC & Auth Fail-Closed | Unit Middleware Test | **PASS** | UUID sai bị từ chối; request thiếu Bearer token vào `requireSupabaseAuth` trả HTTP `401`; tài khoản `student` vào guard Admin trả HTTP `403`. |
| 12 | Hoàn thành phiên học idempotent & cập nhật `lesson_progress` | Mock Service Integration | **PASS** | Gọi lặp `completeStudySession` cùng `clientSessionKey = "pomo-abc-001"` lần 2 trả `deduplicated = true`, chỉ có `1` bản ghi trong `study_sessions` và `1` bản ghi trong `learning_activity_events`. |

---

## 3. Hạng mục cần chạy tiếp khi có môi trường Supabase thật

1. Chạy `/supabase/migrations/014_student_dashboard_analytics_sprint7.sql` sau `001`–`013` và kiểm thử RLS bằng tài khoản User A đọc/ghi dữ liệu User B (phải bị PostgreSQL từ chối).
2. Kiểm thử trực tiếp bằng JWT học sinh gọi PostgREST `INSERT` vào `public.user_achievements` và `UPDATE/DELETE` trên `public.learning_activity_events` (phải bị lỗi quyền `42501` do `REVOKE`).
3. Kiểm thử gọi `POST /api/student/sessions/complete` và `GET /api/student/achievements` end-to-end khi người dùng hoàn thành Pomodoro hoặc Daily Goal thật trên UI.
