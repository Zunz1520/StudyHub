# STUDYHUB 2.0 — TAB FUNCTIONALITY MATRIX

| Tab | Route | Component | Auth Required | API | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Trang chủ (Dashboard)** | `/` | `DashboardPage` | No (Guest preview / Live sync) | `/api/dashboard/overview` | ACTIVE |
| **Bài học tương tác** | `/learning` | `LearningPage` | No (Guest sample / Full progress for users) | `/api/learning/subjects` | ACTIVE |
| **Chẩn đoán kiến thức** | `/diagnosis` | `DiagnosisPage` | No (Guest sample / Full diagnosis for users) | `/api/diagnosis/...` | ACTIVE |
| **Phòng tập trung Pomodoro** | `/pomodoro` | `PomodoroPage` | No | Local / Timer | ACTIVE |
| **Thư viện học liệu** | `/learning-resources` | `LearningResourcesPage` | No (Sample & Supabase DB) | `/api/resources/...` | ACTIVE |
| **Kế hoạch & Ghi chú** | `/todo` | `TodoNotesPage` | Recommended (Cloud sync / Local fallback) | `/api/todos/...` | ACTIVE |
| **Lịch học tập** | `/calendar` | `CalendarPage` | Recommended | Local state | ACTIVE |
| **Phòng học nhóm** | `/study-room` | `StudyRoomPage` | No | Realtime / Local | ACTIVE |
| **Bảng vẽ cộng tác** | `/whiteboard` | `WhiteboardPage` | No | Canvas State | ACTIVE |
| **Trợ lý học tập AI** | `/ai-assistant` | `AIAssistantPage` | Recommended (API Key / Backend RAG) | `/api/ai/...` | ACTIVE |
| **Trung tâm Quản trị** | `/admin` | `AdminPage` | **Yes (Staff / Admin RBAC)** | `/api/admin/...` | ACTIVE |
