import React, { useState, useEffect } from "react";
import {
  CheckSquare,
  Square,
  Clock,
  AlertCircle,
  Plus,
  Trash2,
  CloudLightning,
  Database,
  StickyNote as StickyIcon,
  CheckCircle2,
  SlidersHorizontal,
  Search,
  Tag,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { dbService, Todo, StickyNote, Profile, generateUuid } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import { localDataProvider } from "../../../data/LocalDataProvider";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EditorialCard, EditorialBadge, ProgressMeter } from "../../../components/ui/EditorialPrimitives";

const NOTE_SUBJECTS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

interface ExtendedStickyNote extends StickyNote {
  title?: string;
  subject?: string;
  tags?: string[];
}

interface TodoNotesPageProps {
  onProfileUpdate?: (updated: Profile) => void;
  onOpenAuth?: () => void;
}

export default function TodoNotesPage({ onProfileUpdate, onOpenAuth }: TodoNotesPageProps) {
  const {
    status: authStatus,
    mode: authMode,
    user: authUser,
    isDemoMode,
    supabaseConfigured,
    sessionEpoch,
    updateProfileLocally,
    refreshDemoProfile,
  } = useAuth();
  const requiresSupabaseAuth =
    (supabaseConfigured || authMode === "misconfigured") && !isDemoMode;
  const isBlockedByAuth = requiresSupabaseAuth
    ? isAuthBlockedStatus(authStatus)
    : authStatus === "INITIALIZING" ||
      authStatus === "CONFIGURATION_ERROR" ||
      authStatus === "PROFILE_LOADING" ||
      authStatus === "PROFILE_ERROR";

  const [todos, setTodos] = useState<Todo[]>([]);
  const [notes, setNotes] = useState<ExtendedStickyNote[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState<string>("");
  const [newPriority, setNewPriority] = useState<"low" | "medium" | "high">("medium");
  const [newDeadline, setNewDeadline] = useState<string>("");
  const [newTodoSubject, setNewTodoSubject] = useState<string>("Toán học");

  const [newNoteContent, setNewNoteContent] = useState<string>("");
  const [newNoteSubject, setNewNoteSubject] = useState<string>("Toán học");
  const [newNoteTagsText, setNewNoteTagsText] = useState<string>("");
  const [selectedColor, setSelectedColor] = useState<string>("indigo");

  const [noteSearchQuery, setNoteSearchQuery] = useState<string>("");
  const [noteSubjectFilter, setNoteSubjectFilter] = useState<string>("all");
  const [noteTagFilter, setNoteTagFilter] = useState<string>("all");

  const [filterPriority, setFilterPriority] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"created" | "deadline" | "priority">("created");

  useEffect(() => {
    let active = true;
    setSyncError(null);

    if (authStatus === "INITIALIZING" || authStatus === "PROFILE_LOADING") {
      setIsLoading(true);
      return () => {
        active = false;
      };
    }

    if (isBlockedByAuth) {
      setTodos([]);
      setNotes([]);
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    async function initData() {
      setIsLoading(true);
      try {
        if (isDemoMode) {
          const [demoTodos, demoNotes] = await Promise.all([
            localDataProvider.listTodos(),
            localDataProvider.listStandaloneNotes(),
          ]);
          if (!active) return;
          setTodos(
            demoTodos.map((t) => ({
              id: t.id,
              title: t.title,
              is_completed: t.completed,
              deadline: t.dueDate,
              priority: t.priority,
              created_at: t.createdAt,
            }))
          );
          setNotes(
            demoNotes.map((n) => ({
              id: n.id,
              title: n.title,
              content: n.title && !n.content.startsWith(n.title) ? `${n.title}\n${n.content}` : n.content,
              color:
                n.subject === "Vật lý"
                  ? "amber"
                  : n.subject === "Hóa học"
                    ? "rose"
                    : n.subject === "Sinh học" || n.subject === "Toán học"
                      ? "emerald"
                      : "indigo",
              subject: n.subject,
              tags: n.tags,
              created_at: n.createdAt,
            }))
          );
          return;
        }

        const [fetchedTodos, fetchedNotes] = await Promise.all([
          dbService.getTodos(),
          dbService.getNotes(authUser?.id),
        ]);
        if (active) {
          setTodos(fetchedTodos);
          setNotes(fetchedNotes);
        }
      } catch (err) {
        if (active) {
          setSyncError(
            err instanceof Error ? err.message : "Không tải được dữ liệu kế hoạch và ghi chú."
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    initData();

    return () => {
      active = false;
    };
  }, [authStatus, authUser?.id, isBlockedByAuth, isDemoMode, sessionEpoch]);

  const syncTodos = async (updated: Todo[]) => {
    setTodos(updated);
    setSyncError(null);
    if (isDemoMode) return;
    try {
      await dbService.saveTodos(updated);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : "Không thể lưu danh sách công việc."
      );
    }
  };

  const syncNotes = async (updated: ExtendedStickyNote[]) => {
    setNotes(updated);
    setSyncError(null);
    if (isDemoMode) return;
    try {
      await dbService.saveNotes(updated, authUser?.id);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : "Không thể lưu ghi chú nhanh."
      );
    }
  };

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    if (isDemoMode) {
      try {
        const created = await localDataProvider.upsertTodo({
          title: newTitle.trim(),
          completed: false,
          priority: newPriority,
          subject: newTodoSubject,
          dueDate: newDeadline ? new Date(newDeadline).toISOString() : null,
        });
        const newTodo: Todo = {
          id: created.id,
          title: created.title,
          is_completed: created.completed,
          deadline: created.dueDate,
          priority: created.priority,
          created_at: created.createdAt,
        };
        setTodos((prev) => [newTodo, ...prev]);
        setNewTitle("");
        setNewDeadline("");
        setNewPriority("medium");
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "Không thể thêm kế hoạch học tập."
        );
      }
      return;
    }

    const newTodo: Todo = {
      id: generateUuid(),
      title: newTitle.trim(),
      is_completed: false,
      deadline: newDeadline ? new Date(newDeadline).toISOString() : null,
      priority: newPriority,
      created_at: new Date().toISOString(),
    };

    const updated = [newTodo, ...todos];
    await syncTodos(updated);

    setNewTitle("");
    setNewDeadline("");
    setNewPriority("medium");
  };

  const handleToggleTodo = async (id: string) => {
    const targetTodo = todos.find((t) => t.id === id);
    const becomingCompleted = targetTodo && !targetTodo.is_completed;

    const updated = todos.map((t) =>
      t.id === id ? { ...t, is_completed: !t.is_completed } : t
    );

    if (isDemoMode && targetTodo) {
      setTodos(updated);
      try {
        await localDataProvider.upsertTodo({
          id: targetTodo.id,
          title: targetTodo.title,
          completed: !targetTodo.is_completed,
          priority: targetTodo.priority,
          dueDate: targetTodo.deadline,
        });
        if (becomingCompleted) {
          await refreshDemoProfile();
          confetti({
            particleCount: 50,
            spread: 50,
            origin: { y: 0.8 },
            colors: ["#087D60", "#244B3B", "#B47B2B", "#E4EEE9"],
          });
        }
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "Không thể cập nhật trạng thái công việc."
        );
      }
      return;
    }

    await syncTodos(updated);

    if (becomingCompleted && authStatus === "AUTHENTICATED") {
      try {
        const result = await dbService.recordProfileActivity("todo_complete", {
          referenceId: targetTodo.id,
          activityKey: `todo-${targetTodo.id}`,
        });
        if (result.updatedProfile) {
          updateProfileLocally(result.updatedProfile);
          if (onProfileUpdate) {
            onProfileUpdate(result.updatedProfile);
          }
        }

        confetti({
          particleCount: 50,
          spread: 50,
          origin: { y: 0.8 },
          colors: ["#087D60", "#244B3B", "#B47B2B", "#E4EEE9"],
        });

        if (result.levelUp || result.petLevelUp) {
          confetti({
            particleCount: 140,
            spread: 80,
            origin: { y: 0.5 },
            colors: ["#087D60", "#17A17D", "#DFC99B"],
          });
        }
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "Không thể cập nhật XP sau khi hoàn thành việc."
        );
      }
    }
  };

  const handleChangePriority = async (id: string, priority: "low" | "medium" | "high") => {
    const target = todos.find((t) => t.id === id);
    const updated = todos.map((t) => (t.id === id ? { ...t, priority } : t));
    if (isDemoMode && target) {
      setTodos(updated);
      await localDataProvider.upsertTodo({
        id: target.id,
        title: target.title,
        priority,
        completed: target.is_completed,
        dueDate: target.deadline,
      });
      return;
    }
    await syncTodos(updated);
  };

  const handleDeleteTodo = async (id: string) => {
    const updated = todos.filter((t) => t.id !== id);
    if (isDemoMode) {
      setTodos(updated);
      await localDataProvider.deleteTodo(id);
      return;
    }
    await syncTodos(updated);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim()) return;

    const parsedTags = newNoteTagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (isDemoMode) {
      try {
        const created = await localDataProvider.upsertStandaloneNote({
          title: newNoteContent.trim().split("\n")[0].slice(0, 48) || "Ghi chú mới",
          content: newNoteContent.trim(),
          subject: newNoteSubject,
          tags: parsedTags,
        });
        const newNote: ExtendedStickyNote = {
          id: created.id,
          title: created.title,
          content: created.content,
          color: selectedColor,
          subject: created.subject,
          tags: created.tags,
          created_at: created.createdAt,
        };
        setNotes((prev) => [newNote, ...prev]);
        setNewNoteContent("");
        setNewNoteTagsText("");
        await refreshDemoProfile();
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "Không thể lưu ghi chú nhanh."
        );
      }
      return;
    }

    const newNote: ExtendedStickyNote = {
      id: `note-${Date.now()}`,
      content: newNoteContent.trim(),
      color: selectedColor,
      subject: newNoteSubject,
      tags: parsedTags,
      created_at: new Date().toISOString(),
    };

    const updated = [newNote, ...notes];
    await syncNotes(updated);
    setNewNoteContent("");
    setNewNoteTagsText("");
  };

  const handleDeleteNote = async (id: string) => {
    const updated = notes.filter((n) => n.id !== id);
    if (isDemoMode) {
      setNotes(updated);
      await localDataProvider.deleteStandaloneNote(id);
      return;
    }
    await syncNotes(updated);
  };

  const filteredTodos = todos
    .filter((t) => {
      if (filterPriority !== "all" && t.priority !== filterPriority) return false;
      if (filterStatus === "active" && t.is_completed) return false;
      if (filterStatus === "completed" && !t.is_completed) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "deadline") {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortBy === "priority") {
        const priorityWeight = { high: 3, medium: 2, low: 1 };
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const allNoteTags = Array.from(
    new Set(notes.flatMap((n) => n.tags ?? []))
  ).sort();

  const filteredNotes = notes.filter((n) => {
    if (noteSubjectFilter !== "all" && (n.subject || "Khác") !== noteSubjectFilter) {
      return false;
    }
    if (noteTagFilter !== "all" && !(n.tags ?? []).includes(noteTagFilter)) {
      return false;
    }
    if (noteSearchQuery.trim()) {
      const q = noteSearchQuery.trim().toLowerCase();
      const hit =
        n.content.toLowerCase().includes(q) ||
        (n.title || "").toLowerCase().includes(q) ||
        (n.subject || "").toLowerCase().includes(q) ||
        (n.tags ?? []).some((tag) => tag.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });

  const totalCount = todos.length;
  const completedCount = todos.filter((t) => t.is_completed).length;
  const highPriorityPending = todos.filter((t) => t.priority === "high" && !t.is_completed).length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const getNoteStyles = (color: string) => {
    switch (color) {
      case "amber":
        return {
          bg: "bg-[#F6EEDF] dark:bg-[#2E2518] border-[#DFC99B] dark:border-[#534227] text-[#30342F] dark:text-[#F1EFE6]",
          accent: "bg-[#B47B2B]",
        };
      case "emerald":
        return {
          bg: "bg-[#E4EEE9] dark:bg-[#1E3127] border-[#B8D4C7] dark:border-[#2C473A] text-[#30342F] dark:text-[#F1EFE6]",
          accent: "bg-[#087D60]",
        };
      case "rose":
        return {
          bg: "bg-[#F9E8E6] dark:bg-[#311F1D] border-[#E8C5C0] dark:border-[#59322F] text-[#30342F] dark:text-[#F1EFE6]",
          accent: "bg-[#9E382E]",
        };
      case "indigo":
      default:
        return {
          bg: "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]",
          accent: "bg-[#244B3B]",
        };
    }
  };

  const priorityLabel = (priority: "low" | "medium" | "high") =>
    priority === "high" ? "Ưu tiên cao" : priority === "medium" ? "Trung bình" : "Ưu tiên thấp";

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden text-[#30342F] dark:text-[#F1EFE6] p-4 md:p-6 lg:p-8 transition-colors duration-200">
      {/* HEADER SECTION */}
      <header className="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#E7E5DB] dark:border-[#2B3730] pb-5 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
              <CheckSquare className="w-5 h-5" />
            </div>
            <h1 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6]">
              Kế hoạch & Ghi chú Học tập
            </h1>
            {authStatus === "CONFIGURATION_ERROR" || authMode === "misconfigured" ? (
              <EditorialBadge tone="rose">
                <AlertCircle className="w-3 h-3" /> Lỗi cấu hình Supabase
              </EditorialBadge>
            ) : authStatus === "AUTHENTICATED" && !isDemoMode && supabaseConfigured ? (
              <EditorialBadge tone="sage">
                <Database className="w-3 h-3" /> Đã đồng bộ Cloud
              </EditorialBadge>
            ) : isDemoMode ? (
              <EditorialBadge tone="amber">
                <CloudLightning className="w-3 h-3" /> Chế độ Demo cục bộ
              </EditorialBadge>
            ) : authStatus === "INITIALIZING" || authStatus === "PROFILE_LOADING" ? (
              <EditorialBadge tone="neutral">
                <CloudLightning className="w-3 h-3" /> Đang xác thực...
              </EditorialBadge>
            ) : (
              <EditorialBadge tone="neutral">
                <CloudLightning className="w-3 h-3" /> Chưa đăng nhập
              </EditorialBadge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] mt-1.5">
            Sắp xếp mục tiêu học tập theo mức ưu tiên, hạn hoàn thành và lưu nhanh ghi chú ôn tập.
          </p>
        </div>

        {/* Progress Summary */}
        <EditorialCard padding="sm" className="flex flex-wrap items-center gap-4 min-w-[260px]">
          <div className="flex-1 min-w-[160px]">
            <ProgressMeter
              label="Tiến độ công việc"
              value={progressPercent}
              valueText={`${completedCount}/${totalCount} (${progressPercent}%)`}
              height="md"
            />
          </div>
          {highPriorityPending > 0 && (
            <EditorialBadge tone="rose">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{highPriorityPending} việc ưu tiên cao</span>
            </EditorialBadge>
          )}
        </EditorialCard>
      </header>

      {syncError && (
        <div className="mb-4 rounded-xl border border-[#E8C5C0] bg-[#F9E8E6] px-4 py-2.5 text-xs text-[#9E382E] flex items-center justify-between gap-2 shrink-0">
          <span>{syncError}</span>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {isBlockedByAuth ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="max-w-xl w-full">
            <AuthStateNotice
              onOpenAuth={onOpenAuth}
              requireSupabaseInDemo={requiresSupabaseAuth}
              title="Đăng nhập để đồng bộ Kế hoạch & Ghi chú"
              unauthenticatedMessage="Danh sách việc cần làm và ghi chú cá nhân được gắn với tài khoản Supabase của bạn để đồng bộ an toàn giữa các thiết bị."
            />
          </div>
        </div>
      ) : (
      /* CORE WORKSPACE */
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0 overflow-y-auto">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 flex flex-col min-h-0 space-y-4">
          <EditorialCard padding="sm" className="shrink-0">
            <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#244B3B] dark:text-[#D5EBE1] mb-3 flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Thêm công việc mới
            </h3>

            <form onSubmit={handleAddTodo} className="space-y-3">
              <div className="flex flex-col md:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ví dụ: Ôn tập Định luật II Newton, Làm đề kiểm tra..."
                  className="flex-1 px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60] dark:focus:border-[#17A17D] transition-colors"
                />

                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Môn học của công việc"
                    value={newTodoSubject}
                    onChange={(e) => setNewTodoSubject(e.target.value)}
                    className="px-3 py-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] cursor-pointer"
                  >
                    {NOTE_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>

                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as "low" | "medium" | "high")}
                    className="px-3 py-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] cursor-pointer"
                  >
                    <option value="high">Cao</option>
                    <option value="medium">Trung bình</option>
                    <option value="low">Thấp</option>
                  </select>

                  <input
                    type="date"
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="px-3 py-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] cursor-pointer"
                    title="Đặt hạn hoàn thành"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#087D60] hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm kế hoạch
                </button>
              </div>
            </form>
          </EditorialCard>

          {/* Filtering and Sorting */}
          <div className="bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] px-4 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
              <span className="text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] uppercase tracking-wider">
                Bộ lọc
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-[#F3F1E6] dark:bg-[#18201B] px-2.5 py-1.5 border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] text-[11px]"
              >
                <option value="all">Trạng thái: Tất cả</option>
                <option value="active">Chưa hoàn thành</option>
                <option value="completed">Đã hoàn thành</option>
              </select>

              <select
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value)}
                className="bg-[#F3F1E6] dark:bg-[#18201B] px-2.5 py-1.5 border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] text-[11px]"
              >
                <option value="all">Ưu tiên: Tất cả</option>
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-[#F3F1E6] dark:bg-[#18201B] px-2.5 py-1.5 border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60] text-[11px]"
              >
                <option value="created">Sắp xếp: Ngày tạo</option>
                <option value="deadline">Sắp xếp: Hạn chót</option>
                <option value="priority">Sắp xếp: Độ ưu tiên</option>
              </select>
            </div>
          </div>

          {/* Todo List */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[280px] custom-scrollbar">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 text-[#858579] text-xs gap-2">
                <div className="w-5 h-5 border-2 border-[#087D60] border-t-transparent rounded-full animate-spin" />
                <span>Đang tải dữ liệu...</span>
              </div>
            ) : filteredTodos.length === 0 ? (
              <div className="text-center py-12 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] border-dashed rounded-2xl flex flex-col items-center justify-center p-6 text-[#858579] dark:text-[#9BA59B]">
                <CheckCircle2 className="w-8 h-8 opacity-40 mb-2" />
                <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
                  Chưa có công việc nào phù hợp
                </p>
                <p className="text-[11px] mt-1">
                  Hãy thêm một mục tiêu học tập mới ở biểu mẫu phía trên.
                </p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {filteredTodos.map((todo) => {
                  const isOverdue =
                    todo.deadline && new Date(todo.deadline).getTime() < Date.now() && !todo.is_completed;

                  return (
                    <motion.div
                      key={todo.id}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -15 }}
                      className={`group p-3.5 rounded-2xl border transition-colors flex items-start justify-between gap-3 ${
                        todo.is_completed
                          ? "bg-[#F3F1E6]/70 dark:bg-[#18201B]/60 border-[#E7E5DB] dark:border-[#2B3730] opacity-70"
                          : isOverdue
                          ? "bg-[#F9E8E6]/60 dark:bg-[#35201E]/60 border-[#E8C5C0] dark:border-[#59322F]"
                          : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/40"
                      }`}
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <button
                          onClick={() => handleToggleTodo(todo.id)}
                          className="mt-0.5 text-[#858579] hover:text-[#087D60] dark:hover:text-[#55C7A6] transition-colors cursor-pointer shrink-0"
                        >
                          {todo.is_completed ? (
                            <CheckCircle2 className="w-4.5 h-4.5 text-[#087D60] dark:text-[#55C7A6]" />
                          ) : (
                            <Square className="w-4.5 h-4.5" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <p
                            className={`text-xs sm:text-sm font-medium leading-relaxed break-words select-text ${
                              todo.is_completed
                                ? "line-through text-[#858579] dark:text-[#9BA59B]"
                                : "text-[#30342F] dark:text-[#F1EFE6]"
                            }`}
                          >
                            {todo.title}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <EditorialBadge
                              tone={
                                todo.priority === "high"
                                  ? "rose"
                                  : todo.priority === "medium"
                                  ? "amber"
                                  : "sage"
                              }
                            >
                              {priorityLabel(todo.priority)}
                            </EditorialBadge>

                            {todo.deadline && (
                              <span
                                className={`flex items-center gap-1 font-mono tabular-nums ${
                                  isOverdue
                                    ? "text-[#9E382E] dark:text-[#F0ABA4] font-medium"
                                    : "text-[#858579] dark:text-[#9BA59B]"
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {isOverdue ? "Quá hạn: " : "Hạn: "}
                                {new Date(todo.deadline).toLocaleDateString("vi-VN", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                        <div className="hidden sm:flex items-center gap-0.5 bg-[#F3F1E6] dark:bg-[#18201B] p-1 border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg">
                          {(["low", "medium", "high"] as const).map((pr) => (
                            <button
                              key={pr}
                              onClick={() => handleChangePriority(todo.id, pr)}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase transition-colors cursor-pointer ${
                                todo.priority === pr
                                  ? pr === "high"
                                    ? "bg-[#9E382E] text-white"
                                    : pr === "medium"
                                    ? "bg-[#9A6B21] text-white"
                                    : "bg-[#087D60] text-white"
                                  : "text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
                              }`}
                            >
                              {pr[0]}
                            </button>
                          ))}
                        </div>

                        <button
                          onClick={() => handleDeleteTodo(todo.id)}
                          className="p-1.5 text-[#858579] hover:text-[#9E382E] dark:hover:text-[#F0ABA4] transition-colors cursor-pointer"
                          title="Xóa công việc"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN - STICKY NOTES */}
        <div className="lg:col-span-5 flex flex-col min-h-0 space-y-4 border-t lg:border-t-0 lg:border-l lg:border-[#E7E5DB] dark:lg:border-[#2B3730] lg:pl-5 pt-5 lg:pt-0">
          <EditorialCard padding="sm" className="shrink-0 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-2">
              <StickyIcon className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" /> Ghi chú nhanh
            </h3>

            <form onSubmit={handleAddNote} className="space-y-3">
              <textarea
                required
                rows={2}
                value={newNoteContent}
                onChange={(e) => setNewNoteContent(e.target.value)}
                placeholder="Ghi lại công thức, từ khóa hoặc lời nhắc ôn tập..."
                className="w-full px-3.5 py-2.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60] dark:focus:border-[#17A17D] transition-colors resize-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Môn học ghi chú"
                  value={newNoteSubject}
                  onChange={(e) => setNewNoteSubject(e.target.value)}
                  className="px-3 py-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] focus:outline-none focus:border-[#087D60]"
                >
                  {NOTE_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newNoteTagsText}
                  onChange={(e) => setNewNoteTagsText(e.target.value)}
                  placeholder="Thẻ (vd: công thức, ôn thi)"
                  className="px-3 py-2 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder:text-[#858579] focus:outline-none focus:border-[#087D60]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  {[
                    { key: "indigo", bg: "bg-[#244B3B]", label: "Rừng thông" },
                    { key: "amber", bg: "bg-[#B47B2B]", label: "Giấy ấm" },
                    { key: "emerald", bg: "bg-[#087D60]", label: "Xanh xô thơm" },
                    { key: "rose", bg: "bg-[#9E382E]", label: "Đất nung" },
                  ].map((colorItem) => (
                    <button
                      key={colorItem.key}
                      type="button"
                      title={colorItem.label}
                      onClick={() => setSelectedColor(colorItem.key)}
                      className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                        selectedColor === colorItem.key
                          ? "scale-115 border-[#30342F] dark:border-[#F1EFE6]"
                          : "border-transparent"
                      } ${colorItem.bg}`}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={!newNoteContent.trim()}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                    newNoteContent.trim()
                      ? "bg-[#087D60] text-white hover:bg-[#244B3B] dark:bg-[#17A17D] dark:hover:bg-[#087D60]"
                      : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#858579] cursor-not-allowed border border-[#E7E5DB] dark:border-[#2B3730]"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" /> Lưu ghi chú
                </button>
              </div>
            </form>
          </EditorialCard>

          {/* Notes Search + Subject + Tag Filters */}
          <div className="bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-3 rounded-2xl space-y-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={noteSearchQuery}
                onChange={(e) => setNoteSearchQuery(e.target.value)}
                placeholder="Tìm kiếm ghi chú theo từ khóa, nội dung..."
                className="w-full pl-8 pr-3 py-1.5 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <select
                aria-label="Lọc ghi chú theo môn"
                value={noteSubjectFilter}
                onChange={(e) => setNoteSubjectFilter(e.target.value)}
                className="px-2.5 py-1 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg"
              >
                <option value="all">Môn: Tất cả</option>
                {NOTE_SUBJECTS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc ghi chú theo thẻ"
                value={noteTagFilter}
                onChange={(e) => setNoteTagFilter(e.target.value)}
                className="px-2.5 py-1 bg-[#F3F1E6] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] rounded-lg"
              >
                <option value="all">Thẻ: Tất cả</option>
                {allNoteTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[250px] custom-scrollbar">
            <h4 className="text-[11px] uppercase font-semibold tracking-[0.12em] text-[#858579] dark:text-[#9BA59B]">
              Tập hợp ghi chú ({filteredNotes.length}/{notes.length})
            </h4>

            {filteredNotes.length === 0 ? (
              <div className="text-center py-10 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] border-dashed rounded-2xl flex flex-col items-center justify-center p-4 text-[#858579] dark:text-[#9BA59B]">
                <StickyIcon className="w-7 h-7 opacity-40 mb-1.5" />
                <p className="text-xs font-medium">Chưa có ghi chú nào phù hợp</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                <AnimatePresence initial={false}>
                  {filteredNotes.map((note) => {
                    const style = getNoteStyles(note.color);
                    return (
                      <motion.div
                        key={note.id}
                        initial={{ opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 relative transition-colors group overflow-hidden ${style.bg}`}
                      >
                        <div className={`absolute top-0 left-0 right-0 h-1 ${style.accent}`} />

                        {(note.subject || (note.tags && note.tags.length > 0)) && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {note.subject && (
                              <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/10 text-[10px] font-semibold">
                                {note.subject}
                              </span>
                            )}
                            {(note.tags ?? []).map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/10 text-[10px] text-[#858579] dark:text-[#9BA59B]"
                              >
                                <Tag className="w-2.5 h-2.5" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        <p className="text-xs leading-relaxed select-text font-medium whitespace-pre-wrap pt-0.5">
                          {note.content}
                        </p>

                        <div className="flex items-center justify-between text-[10px] text-[#858579] dark:text-[#9BA59B] pt-2 border-t border-black/5 dark:border-white/10">
                          <span className="font-mono tabular-nums">
                            {new Date(note.created_at).toLocaleTimeString("vi-VN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            ·{" "}
                            {new Date(note.created_at).toLocaleDateString("vi-VN", {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>

                          <button
                            onClick={() => handleDeleteNote(note.id)}
                            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#9E382E] dark:hover:text-[#F0ABA4] transition-colors cursor-pointer shrink-0"
                            title="Gỡ ghi chú"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
