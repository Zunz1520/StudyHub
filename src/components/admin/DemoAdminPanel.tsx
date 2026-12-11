import React, { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  HelpCircle,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { localDataProvider } from "../../data/LocalDataProvider";
import type { DemoQuestionItem, DemoStoredLesson } from "../../data/demoTypes";

const SUBJECT_FILTER_OPTIONS = [
  "all",
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
];

export default function DemoAdminPanel() {
  const { resetDemoData } = useAuth();
  const [activeTab, setActiveTab] = useState<"lessons" | "questions">("lessons");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [stats, setStats] = useState<Awaited<
    ReturnType<typeof localDataProvider.getDemoAdminStats>
  > | null>(null);
  const [lessons, setLessons] = useState<DemoStoredLesson[]>([]);
  const [questions, setQuestions] = useState<DemoQuestionItem[]>([]);
  const [editingLesson, setEditingLesson] = useState<DemoStoredLesson | null>(null);
  const [creatingQuestion, setCreatingQuestion] = useState(false);
  const [newQPrompt, setNewQPrompt] = useState("");
  const [newQSubject, setNewQSubject] = useState("Toán học");
  const [newQType, setNewQType] = useState<"multiple_choice" | "true_false" | "short_answer">(
    "multiple_choice"
  );
  const [newQAnswer, setNewQAnswer] = useState("A");
  const [newQExplanation, setNewQExplanation] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = async () => {
    const [st, ls, qs] = await Promise.all([
      localDataProvider.getDemoAdminStats(),
      localDataProvider.listAllDemoLessons(),
      localDataProvider.listAllDemoQuestions(),
    ]);
    setStats(st);
    setLessons(ls);
    setQuestions(qs);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson) return;
    await localDataProvider.upsertDemoLesson(editingLesson);
    setEditingLesson(null);
    await loadAll();
    showToast("Đã lưu thay đổi bài học vào DemoDatabase (IndexedDB).");
  };

  const handleToggleLessonPublish = async (lesson: DemoStoredLesson) => {
    await localDataProvider.upsertDemoLesson({
      ...lesson,
      status: lesson.status === "published" ? "draft" : "published",
    });
    await loadAll();
    showToast("Đã cập nhật trạng thái xuất bản bài học.");
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQPrompt.trim()) return;
    const curricula = await localDataProvider.listCurricula();
    const targetCurr =
      curricula.find((c) => c.subject === newQSubject) ?? curricula[0];
    const targetLesson =
      lessons.find((l) => l.curriculumId === targetCurr.id) ?? lessons[0];

    const item: DemoQuestionItem = {
      id: `q-demo-${Date.now()}`,
      curriculumId: targetCurr.id,
      knowledgeNodeId: targetLesson?.knowledgeNodeId ?? "node-toan10-b1-menh-de",
      subject: targetCurr.subject,
      grade: targetCurr.grade,
      questionType: newQType,
      cognitiveLevel: "comprehension",
      difficulty: 2,
      prompt: newQPrompt.trim(),
      options:
        newQType === "multiple_choice"
          ? [
              { id: "A", label: "A", text: "Phương án A" },
              { id: "B", label: "B", text: "Phương án B" },
              { id: "C", label: "C", text: "Phương án C" },
              { id: "D", label: "D", text: "Phương án D" },
            ]
          : newQType === "true_false"
            ? [
                { id: "true", label: "Đ", text: "Đúng" },
                { id: "false", label: "S", text: "Sai" },
              ]
            : [],
      correctAnswer: newQAnswer.trim() || "A",
      explanation:
        newQExplanation.trim() || "Câu hỏi được biên soạn qua Quản trị Demo cục bộ.",
      errorTag: "conceptual_misunderstanding",
      sourceAttribution: "GDPT 2018 · Tham khảo nội bộ",
      isPublished: true,
      origin: "user",
    };

    await localDataProvider.upsertDemoQuestion(item);
    setNewQPrompt("");
    setNewQExplanation("");
    setCreatingQuestion(false);
    await loadAll();
    showToast("Đã thêm câu hỏi mới vào ngân hàng đề Demo.");
  };

  const handleDeleteQuestion = async (id: string) => {
    await localDataProvider.deleteDemoQuestion(id);
    await loadAll();
    showToast("Đã xóa câu hỏi khỏi ngân hàng đề Demo.");
  };

  const handleResetAll = async () => {
    const res = await resetDemoData();
    await loadAll();
    showToast(
      `Đã khôi phục dữ liệu mẫu ban đầu (đã dọn ${res.userModifiedRecordsRemoved} bản ghi thay đổi).`
    );
  };

  const filteredLessons = lessons.filter((l) => {
    if (subjectFilter === "all") return true;
    const prefix =
      subjectFilter === "Toán học"
        ? "TOAN"
        : subjectFilter === "Vật lý"
          ? "VL"
          : subjectFilter === "Hóa học"
            ? "HOA"
            : subjectFilter === "Sinh học"
              ? "SINH"
              : subjectFilter === "Tin học"
                ? "TIN"
                : "ANH";
    return l.code.startsWith(prefix);
  });

  const filteredQuestions = questions.filter(
    (q) => subjectFilter === "all" || q.subject === subjectFilter
  );

  return (
    <div className="flex-1 overflow-y-auto bg-[#F5F3E8] dark:bg-[#141A16] p-4 sm:p-6 lg:p-8 custom-scrollbar">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Safety Notice Banner */}
        <header className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A6B21] dark:text-[#E9BE73]">
                <ShieldAlert className="w-4 h-4" />
                <span>Quản trị nội dung Demo cục bộ (Không phải super_admin Supabase)</span>
              </div>
              <h1 className="font-serif text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Bảng quản trị học liệu & Ngân hàng câu hỏi Demo
              </h1>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-2xl">
                Chỉnh sửa bài học, trạng thái xuất bản và câu hỏi kiểm tra trực tiếp trên IndexedDB cục bộ của trình duyệt. Dữ liệu thật trên Supabase được tách biệt hoàn toàn.
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetAll}
              className="px-3.5 py-2 rounded-xl border border-[#9E382E]/35 text-[#9E382E] dark:text-[#F09A91] hover:bg-[#F9E8E6] dark:hover:bg-[#35201E] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset dữ liệu Demo</span>
            </button>
          </div>

          {toast && (
            <div className="p-3 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {/* Real DemoDB Stats */}
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <span className="block text-[11px] text-[#858579]">Chương trình / Chương</span>
                <span className="font-mono tabular-nums text-lg font-bold text-[#244B3B] dark:text-[#F1EFE6]">
                  {stats.curriculaCount} / {stats.chaptersCount}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <span className="block text-[11px] text-[#858579]">Bài học / Câu hỏi</span>
                <span className="font-mono tabular-nums text-lg font-bold text-[#244B3B] dark:text-[#F1EFE6]">
                  {stats.lessonsCount} / {stats.questionsCount}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <span className="block text-[11px] text-[#858579]">Lượt thi / Phiên học</span>
                <span className="font-mono tabular-nums text-lg font-bold text-[#244B3B] dark:text-[#F1EFE6]">
                  {stats.attemptsCount} / {stats.studySessionsCount}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
                <span className="block text-[11px] text-[#858579]">Lưu trữ & Thay đổi</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#087D60] inline-flex items-center gap-1 mt-1">
                  <Database className="w-3.5 h-3.5" />
                  {stats.storageEngine} ({stats.userMutatedCount} mới)
                </span>
              </div>
            </div>
          )}
        </header>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("lessons")}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === "lessons"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Bài học ({filteredLessons.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("questions")}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === "questions"
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Câu hỏi ({filteredQuestions.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6]"
            >
              {SUBJECT_FILTER_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === "all" ? "Tất cả 6 môn học" : s}
                </option>
              ))}
            </select>

            {activeTab === "questions" && (
              <button
                type="button"
                onClick={() => setCreatingQuestion((v) => !v)}
                className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm câu hỏi</span>
              </button>
            )}
          </div>
        </div>

        {/* Lessons Management */}
        {activeTab === "lessons" && (
          <div className="space-y-4">
            {editingLesson && (
              <form
                onSubmit={handleSaveLesson}
                className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60] p-5 space-y-3"
              >
                <div className="text-xs font-semibold text-[#087D60]">
                  Chỉnh sửa bài học · {editingLesson.code}
                </div>
                <input
                  type="text"
                  value={editingLesson.title}
                  onChange={(e) =>
                    setEditingLesson({ ...editingLesson, title: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-sm font-medium"
                />
                <textarea
                  rows={2}
                  value={editingLesson.summary}
                  onChange={(e) =>
                    setEditingLesson({ ...editingLesson, summary: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingLesson(null)}
                    className="px-3 py-1.5 rounded-lg border border-[#E7E5DB] text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#087D60] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu bài học</span>
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {filteredLessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-[#858579]">
                      <span className="text-[#087D60] font-semibold">{lesson.code}</span>
                      <span>·</span>
                      <span>{lesson.sections.length} mục nội dung</span>
                      <span>·</span>
                      <span>{lesson.status === "published" ? "Đã xuất bản" : "Nháp"}</span>
                    </div>
                    <h3 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      {lesson.title}
                    </h3>
                    <p className="text-xs text-[#858579] line-clamp-1">{lesson.summary}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingLesson(lesson)}
                      className="px-3 py-1.5 rounded-lg border border-[#E7E5DB] dark:border-[#2B3730] text-xs inline-flex items-center gap-1 cursor-pointer hover:border-[#087D60]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLessonPublish(lesson)}
                      className="px-3 py-1.5 rounded-lg bg-[#E4EEE9] dark:bg-[#23382E] text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1] cursor-pointer"
                    >
                      {lesson.status === "published" ? "Chuyển nháp" : "Xuất bản"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Questions Management */}
        {activeTab === "questions" && (
          <div className="space-y-4">
            {creatingQuestion && (
              <form
                onSubmit={handleCreateQuestion}
                className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60] p-5 space-y-3"
              >
                <div className="text-xs font-semibold text-[#087D60]">
                  Thêm câu hỏi mới vào DemoDatabase
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={newQSubject}
                    onChange={(e) => setNewQSubject(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
                  >
                    {SUBJECT_FILTER_OPTIONS.filter((s) => s !== "all").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newQType}
                    onChange={(e) => setNewQType(e.target.value as any)}
                    className="px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
                  >
                    <option value="multiple_choice">Trắc nghiệm</option>
                    <option value="true_false">Đúng / Sai</option>
                    <option value="short_answer">Trả lời ngắn</option>
                  </select>
                  <input
                    type="text"
                    value={newQAnswer}
                    onChange={(e) => setNewQAnswer(e.target.value)}
                    placeholder="Đáp án đúng (A, true, 42...)"
                    className="px-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs font-mono"
                  />
                </div>
                <input
                  type="text"
                  value={newQPrompt}
                  onChange={(e) => setNewQPrompt(e.target.value)}
                  placeholder="Nội dung câu hỏi..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
                />
                <input
                  type="text"
                  value={newQExplanation}
                  onChange={(e) => setNewQExplanation(e.target.value)}
                  placeholder="Giải thích đáp án..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatingQuestion(false)}
                    className="px-3 py-1.5 rounded-lg border border-[#E7E5DB] text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#087D60] text-white text-xs font-medium cursor-pointer"
                  >
                    Lưu câu hỏi
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
              {filteredQuestions.map((q) => (
                <div
                  key={q.id}
                  className="p-4 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-[11px] font-mono text-[#087D60]">
                      {q.subject} Lớp {q.grade} · {q.questionType} · Đáp án: {q.correctAnswer}
                    </div>
                    <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                      {q.prompt}
                    </p>
                    <p className="text-[11px] text-[#858579]">{q.explanation}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(q.id)}
                    aria-label="Xóa câu hỏi"
                    className="p-2 rounded-lg text-[#9E382E] hover:bg-[#F9E8E6] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
