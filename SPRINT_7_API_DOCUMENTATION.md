# TÀI LIỆU API SPRINT 7 — STUDENT DASHBOARD & LEARNING ANALYTICS

**Base Path:** `/api/student`  
**Router File:** `/server/student/routes.ts` (mounted in `/server.ts`)  
**Xác thực bắt buộc:** Toàn bộ endpoint yêu cầu `Authorization: Bearer <Supabase_Access_Token>` qua `requireSupabaseAuth`.  
**Fail-closed Behavior:** Thiếu hoặc sai token trả HTTP `401`; chưa cấu hình Supabase trả `503 SUPABASE_NOT_CONFIGURED`. Identity (`user_id`) luôn lấy từ JWT đã xác thực, **không bao giờ** tin tham số `userId` từ body/query.  
**Rate Limiting:**  
- Read routes (`GET`): tối đa `120 requests / 60s` (`student-read`).  
- Write routes (`POST`/`PATCH`/`DELETE`): tối đa `60 requests / 60s` (`student-write`).

**Định dạng phản hồi chuẩn:**
- Thành công: `{ "success": true, "data": { ... } }`
- Lỗi: `{ "success": false, "error": { "code": "<ERROR_CODE>", "message": "<Thông điệp tiếng Việt>" } }`

---

## 1. Dashboard Overview & Verified Study Sessions

### `GET /api/student/dashboard/overview`
Trả tổng quan học tập thực tế của học sinh, dữ liệu tiếp tục học, mục tiêu hôm nay và cảnh báo lỗ hổng kiến thức.
- **Query Params (tùy chọn):**
  - `subject`: Tên môn học (tối đa 80 ký tự; `"all"` để bỏ lọc).
  - `curriculumId`: UUID chương trình học.
- **Response `200` (`StudentDashboardOverviewPayload`):**
  - `student`: `{ id, fullName, email, grade, educationLevel, preferredCurriculumId, selectedSubjects }`
  - `activeCurriculum`: `{ id, code, title, subject, grade, textbookSeries } | null`
  - `overview`:
    - `totalStudySeconds`, `totalStudyMinutes`, `totalStudyHours`: chỉ tính từ `study_sessions` có `status = 'completed' && duration_seconds > 0`.
    - `completedSessionsCount`, `completedAssessmentsCount`, `completedLessonsCount`, `totalTopicsCount`
    - `overallProgressPercent`: `number | null` (**trả `null` nếu chưa có đánh giá năng lực / mastery, không giả lập `0%` hay số ngẫu nhiên**).
    - `currentStreakDays`, `longestStreakDays`, `unlockedAchievementsCount`
  - `continueLearning`: danh sách tối đa 5 bài học đang học/vừa học từ `lesson_progress`.
  - `todayGoals`: danh sách mục tiêu có `goal_date = hôm nay (UTC)`.
  - `weaknessAlerts`: `{ hasAssessmentData, weakTopics[] }` lấy từ `knowledge_mastery` có `status = 'needs_review'` hoặc `mastery_score < 60`.

### `GET /api/student/dashboard/recent-activity`
Trả tối đa 15 sự kiện hoạt động gần nhất của học sinh từ `learning_activity_events` (fallback tổng hợp từ `study_sessions` và `assessment_attempts` nếu chưa có event).

### `POST /api/student/sessions/start`
Bắt đầu một phiên học `in_progress` (hỗ trợ idempotency qua `clientSessionKey`).
- **Body:**
  ```json
  {
    "curriculumId": "uuid | null",
    "knowledgeNodeId": "uuid | null",
    "subject": "Vật lý",
    "sessionType": "lesson | pomodoro | practice | review | assessment",
    "clientSessionKey": "optional-string-max-128",
    "notes": "optional-string-max-300"
  }
  ```
- **Response `201`** (hoặc `200` nếu trùng `clientSessionKey` với `deduplicated: true`): `{ session, deduplicated }`.

### `POST /api/student/sessions/complete`
Ghi nhận hoàn thành một phiên học hợp lệ, cập nhật `lesson_progress`, ghi sự kiện `learning_activity_events` (dedup) và kích hoạt đánh giá thành tích phía server.
- **Body Validation (`validateCompleteSessionInput`):**
  - `durationSeconds`: **bắt buộc**, số nguyên/số hữu hạn trong khoảng `30` đến `28800` giây (8 giờ). Ngoài khoảng này trả `400 INVALID_SESSION_DURATION`.
  - `sessionId`: UUID tùy chọn (nếu hoàn thành phiên đã start trước đó; kiểm tra quyền sở hữu `user_id`).
  - `clientSessionKey`: khóa chống gửi trùng tối đa 128 ký tự.
  - `curriculumId`, `knowledgeNodeId`: UUID tùy chọn.
  - `subject`: chuỗi tối đa 80 ký tự.
  - `sessionType`: `'lesson' | 'pomodoro' | 'practice' | 'review' | 'assessment'`.
  - `progressPercent`: `0..100` (tùy chọn, cập nhật `lesson_progress`).
- **Response `201` / `200`:** `{ session, deduplicated, newlyUnlockedAchievements }`.

---

## 2. Learning Analytics

### `GET /api/student/analytics/overview`
Tổng hợp toàn bộ phân tích học tập (`studyTime`, `assessments`, `activity`).
- **Query Params:** `range` (`"7d" | "30d" | "90d"` hoặc số ngày `1..365`, mặc định `30`), `subject` (tùy chọn).

### `GET /api/student/analytics/study-time`
Thống kê thời lượng học hợp lệ theo ngày, theo môn, theo loại phiên và so sánh 7 ngày gần nhất vs 7 ngày liền trước.
- **Query Params:** `range`, `subject`.
- **Response (`StudyTimeAnalyticsPayload`):** `{ rangeDays, totalMinutes, validSessionsCount, averageSessionMinutes, periodComparison, dailySeries, bySubject, bySessionType }`.

### `GET /api/student/analytics/assessments`
Thống kê năng lực đánh giá từ `assessment_attempts` và `knowledge_mastery`.
- **Query Params:** `subject` (tùy chọn).
- **Quy tắc chống dữ liệu giả:** Khi `gradedAttemptsCount === 0`, `averageScorePercent`, `latestScorePercent`, `bestScorePercent` đều trả `null` và `trendDirection` là `"insufficient_data"`.
- **Response (`AssessmentAnalyticsPayload`):** `{ hasData, gradedAttemptsCount, averageScorePercent, latestScorePercent, bestScorePercent, trendDirection, trendDeltaPercent, scoreHistory, topicMasteryBreakdown }`.

### `GET /api/student/analytics/activity`
Thống kê chuỗi học tập (`currentStreakDays`, `longestStreakDays`), tổng ngày hoạt động, heatmap 84 ngày gần nhất và thống kê luyện tập (`ai_practice_sessions`).
- **Query Params:** `subject` (tùy chọn).
- **Deduplication:** Loại trùng theo `dedup_key` (fallback `${event_type}:${reference_id}:${occurred_at}`) trước khi đếm.

---

## 3. Knowledge Map

### `GET /api/student/knowledge-map`
Trả cây kiến thức đầy đủ theo chương trình học kèm trạng thái làm chủ 5 cấp.
- **Query Params:** `curriculumId`, `subject`, `grade`.
- **5 trạng thái chuẩn (`KnowledgeMapStatus`):**
  1. `NOT_ASSESSED`: Chưa đánh giá (`attempts_count === 0` hoặc chưa có bản ghi `knowledge_mastery`).
  2. `INSUFFICIENT_DATA`: Đã làm thử nhưng độ tin cậy chưa đủ (`confidence < 0.5 || attempts_count < 2`).
  3. `NEEDS_REVIEW`: Cần ôn tập (`mastery_score < 60` hoặc `status === 'needs_review'`).
  4. `DEVELOPING`: Đang tiến bộ (`60 <= mastery_score < 80` hoặc `status === 'developing'`).
  5. `PROFICIENT`: Thành thạo (`mastery_score >= 80` hoặc `status === 'mastered'`).
- **Response:** `{ curriculum, summary, tree, flatNodes }`.

### `GET /api/student/knowledge-map/:topicId`
Trả chi tiết một nút kiến thức, điều kiện tiên quyết, các chủ đề mở khóa tiếp theo, tiến độ bài học, khuyến nghị từ Diagnosis và bài tập/đánh giá liên quan.
- **Path Param:** `topicId` (UUID hợp lệ; sai định dạng trả `400 INVALID_UUID`; không tồn tại trả `404`).

---

## 4. Personalized Learning Path

### `GET /api/student/learning-path`
Lấy lộ trình học tập `active` mới nhất của học sinh kèm các bước (`items`) đã gắn trạng thái kiến thức hiện tại. Nếu chưa có lộ trình và có `curriculum`, hệ thống trả trạng thái rỗng hợp lệ hoặc tạo khi người dùng yêu cầu.
- **Query Params:** `curriculumId` (tùy chọn).

### `POST /api/student/learning-path/generate` & `POST /api/student/learning-path/regenerate`
Tạo mới (hoặc lưu trữ lộ trình cũ thành `archived` và tái tạo lộ trình mới) dựa trên `knowledge_mastery`, `learning_recommendations` và đồ thị `knowledge_prerequisites`.
- **Body (tùy chọn):** `{ curriculumId?: string, subject?: string, grade?: number }`.
- **Ràng buộc nghiệp vụ:** Chủ đề tiên quyết chưa đạt `PROFICIENT` luôn được xếp trước chủ đề phụ thuộc với `taskType = 'PREREQUISITE'`.

### `PATCH /api/student/learning-path/items/:itemId`
Cập nhật trạng thái của một bước trong lộ trình cá nhân.
- **Path Param:** `itemId` (UUID).
- **Body:** `{ "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED" }`.
- **Ownership:** Chỉ cập nhật được item có `user_id = authUser.id`; khác chủ sở hữu trả `403`. Khi chuyển sang `COMPLETED`, hệ thống ghi nhận event dedup (`path_item:${itemId}`) và đồng bộ thành tích.

---

## 5. Daily Learning Goals

### `GET /api/student/goals`
Liệt kê toàn bộ mục tiêu học tập hằng ngày của học sinh (nhóm `todayGoals`, `historyGoals` và `weeklyStats` gồm tỷ lệ hoàn thành).

### `POST /api/student/goals`
Tạo mục tiêu học tập mới với trạng thái khởi tạo luôn là `PENDING`.
- **Body:**
  - `title` (bắt buộc, 2–200 ký tự)
  - `subject` (tùy chọn, mặc định `"Vật lý"`)
  - `goalDate` (`YYYY-MM-DD`, mặc định hôm nay UTC)
  - `targetMinutes` (số nguyên `5..600`, mặc định `30`)
  - `targetExercises` (số nguyên `0..200`, mặc định `0`)
  - `curriculumId`, `knowledgeNodeId` (UUID tùy chọn)
- **Response `201`:** `DailyGoalItem`.

### `PATCH /api/student/goals/:id`
Cập nhật tiến độ hoặc đánh dấu hoàn thành mục tiêu (kiểm tra ownership `user_id` -> `403` nếu không thuộc về người dùng).
- **Body (ít nhất 1 trường):** `title`, `subject`, `targetMinutes`, `completedMinutes` (`0..1440`), `targetExercises`, `completedExercises` (`0..500`), `status` (`PENDING | IN_PROGRESS | COMPLETED | CANCELLED`).
- Khi `status` chuyển thành `COMPLETED`, server tự đóng dấu `completed_at`, ghi sự kiện dedup `goal:${goalId}` và chạy đánh giá thành tích.

### `DELETE /api/student/goals/:id`
Xóa mục tiêu thuộc quyền sở hữu của học sinh (`403` nếu của người dùng khác, `404` nếu không tồn tại).

---

## 6. Server-Verified Achievements (Read-Only Evaluation)

> **Quy tắc bảo mật:** Tuyệt đối **không** cung cấp `POST /api/student/achievements/unlock` hay bất kỳ route mở khóa thủ công nào từ phía client. Việc mở khóa chỉ do server/PostgreSQL tính toán dựa trên bằng chứng học tập thật và ghi idempotent.

### `GET /api/student/achievements`
Đồng bộ kiểm tra điều kiện thành tích phía server (`sync_student_achievements`) rồi trả toàn bộ danh mục 12 huy hiệu theo 4 nhóm (`streak`, `knowledge`, `milestone`, `subject`) kèm tiến độ hiện tại (`currentValue`, `threshold`, `progressPercent`, `unlocked`, `unlockedAt`).

### `GET /api/student/achievements/unlocked`
Chỉ trả danh sách huy hiệu đã mở khóa thật sự (`unlockedCount`, `items`).
