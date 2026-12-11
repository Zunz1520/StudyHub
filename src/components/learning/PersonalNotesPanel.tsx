import React, { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Check,
  Edit3,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { learningApi } from "../../lib/learningApi";
import type {
  LessonBookmarkItem,
  LessonNoteItem,
  LessonNoteScope,
} from "../../types/learning";

interface PersonalNotesPanelProps {
  lessonOrNodeId: string;
  currentSectionId: string | null;
  currentSectionTitle: string | null;
  bookmarks: LessonBookmarkItem[];
  onBookmarksChange: (next: LessonBookmarkItem[]) => void;
}

const SCOPE_LABELS: Record<LessonNoteScope, string> = {
  lesson: "Bài học",
  chapter: "Chương",
  subject: "Môn học",
};

export default function PersonalNotesPanel({
  lessonOrNodeId,
  currentSectionId,
  currentSectionTitle,
  bookmarks,
  onBookmarksChange,
}: PersonalNotesPanelProps) {
  const [notes, setNotes] = useState<LessonNoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | LessonNoteScope>("all");

  const [noteScopeInput, setNoteScopeInput] = useState<LessonNoteScope>("lesson");
  const [titleInput, setTitleInput] = useState("");
  const [contentInput, setContentInput] = useState("");
  const [linkCurrentSection, setLinkCurrentSection] = useState(true);
  const [isImportantInput, setIsImportantInput] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [editingContent, setEditingContent] = useState("");
  const [editingScope, setEditingScope] = useState<LessonNoteScope>("lesson");
  const [error, setError] = useState<string | null>(null);

  const loadNotes = useCallback(
    async (q?: string, scope: "all" | LessonNoteScope = scopeFilter) => {
      setLoading(true);
      setError(null);
      try {
        const list = await learningApi.listLessonNotes(lessonOrNodeId, {
          search: q,
          scope,
        });
        setNotes(list);
      } catch (err: any) {
        setError(err?.message || "Không thể tải ghi chú cá nhân.");
      } finally {
        setLoading(false);
      }
    },
    [lessonOrNodeId, scopeFilter]
  );

  useEffect(() => {
    loadNotes(search, scopeFilter);
  }, [lessonOrNodeId, scopeFilter, loadNotes]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentInput.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await learningApi.createLessonNote(lessonOrNodeId, {
        title: titleInput.trim() || null,
        content: contentInput.trim(),
        sectionId:
          noteScopeInput === "lesson" && linkCurrentSection ? currentSectionId : null,
        noteScope: noteScopeInput,
        isImportant: isImportantInput,
      });
      if (scopeFilter === "all" || scopeFilter === created.noteScope) {
        setNotes((prev) => [created, ...prev]);
      } else {
        setScopeFilter("all");
      }
      setTitleInput("");
      setContentInput("");
      setIsImportantInput(false);
    } catch (err: any) {
      setError(err?.message || "Không thể lưu ghi chú.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleImportant = async (note: LessonNoteItem) => {
    try {
      const updated = await learningApi.updateLessonNote(note.id, {
        isImportant: !note.isImportant,
      });
      setNotes((prev) => prev.map((n) => (n.id === note.id ? updated : n)));
    } catch (err: any) {
      setError(err?.message || "Không thể cập nhật ghi chú.");
    }
  };

  const handleSaveEdit = async (noteId: string) => {
    if (!editingContent.trim()) return;
    try {
      const updated = await learningApi.updateLessonNote(noteId, {
        title: editingTitle.trim() || null,
        content: editingContent.trim(),
        noteScope: editingScope,
      });
      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
      setEditingId(null);
      setEditingTitle("");
      setEditingContent("");
    } catch (err: any) {
      setError(err?.message || "Không thể cập nhật nội dung ghi chú.");
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await learningApi.deleteLessonNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err: any) {
      setError(err?.message || "Không thể xóa ghi chú.");
    }
  };

  const currentSectionBookmark = bookmarks.find(
    (b) => (b.sectionId ?? null) === currentSectionId
  );

  const handleToggleSectionBookmark = async () => {
    setError(null);
    try {
      if (currentSectionBookmark) {
        await learningApi.deleteBookmark(currentSectionBookmark.id);
        onBookmarksChange(bookmarks.filter((b) => b.id !== currentSectionBookmark.id));
      } else {
        const created = await learningApi.createBookmark(lessonOrNodeId, {
          sectionId: currentSectionId,
          label: currentSectionTitle || "Đánh dấu bài học",
        });
        onBookmarksChange([created, ...bookmarks]);
      }
    } catch (err: any) {
      setError(err?.message || "Không thể cập nhật bookmark.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Section Bookmark Action */}
      <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
            {currentSectionTitle ? `Mục: ${currentSectionTitle}` : "Toàn bộ bài học"}
          </div>
          <div className="text-[11px] text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
            {bookmarks.length} dấu trang trong bài
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleSectionBookmark}
          className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
            currentSectionBookmark
              ? "bg-[#087D60] border-[#087D60] text-white"
              : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>{currentSectionBookmark ? "Đã đánh dấu" : "Đánh dấu"}</span>
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] text-xs text-[#9E382E] dark:text-[#F09A91]">
          {error}
        </div>
      )}

      {/* Create Note Form */}
      <form
        onSubmit={handleCreateNote}
        className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5"
      >
        {/* Scope segmented selector */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730]">
          {(["lesson", "chapter", "subject"] as LessonNoteScope[]).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setNoteScopeInput(sc)}
              className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                noteScopeInput === sc
                  ? "bg-[#087D60] text-white"
                  : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              {SCOPE_LABELS[sc]}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder="Tiêu đề ngắn (không bắt buộc)..."
          className="w-full px-3 py-1.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
        />
        <textarea
          rows={3}
          value={contentInput}
          onChange={(e) => setContentInput(e.target.value)}
          placeholder={`Ghi chú gắn với ${SCOPE_LABELS[noteScopeInput].toLowerCase()}...`}
          className="w-full px-3 py-2 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60] resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-3">
            {currentSectionId && noteScopeInput === "lesson" && (
              <label className="inline-flex items-center gap-1.5 text-[#858579] dark:text-[#9BA59B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkCurrentSection}
                  onChange={(e) => setLinkCurrentSection(e.target.checked)}
                  className="accent-[#087D60]"
                />
                <span>Gắn mục hiện tại</span>
              </label>
            )}
            <label className="inline-flex items-center gap-1 text-[#7A5418] dark:text-[#E9C98E] cursor-pointer">
              <input
                type="checkbox"
                checked={isImportantInput}
                onChange={(e) => setIsImportantInput(e.target.checked)}
                className="accent-[#087D60]"
              />
              <span>Quan trọng</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || !contentInput.trim()}
            className="px-3 py-1.5 rounded-lg bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? "Đang lưu..." : "Lưu ghi chú"}</span>
          </button>
        </div>
      </form>

      {/* Scope Filter & Search */}
      <div className="space-y-2">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
          {(
            [
              { key: "all", label: "Tất cả" },
              { key: "lesson", label: "Bài học" },
              { key: "chapter", label: "Chương" },
              { key: "subject", label: "Môn học" },
            ] as Array<{ key: "all" | LessonNoteScope; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setScopeFilter(item.key)}
              className={`flex-1 py-1 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                scopeFilter === item.key
                  ? "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#244B3B] dark:text-[#D5EBE1] shadow-sm"
                  : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              loadNotes(val, scopeFilter);
            }}
            placeholder="Tìm trong ghi chú..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
          />
        </div>
      </div>

      {/* Notes List */}
      {loading ? (
        <div className="text-xs text-[#858579] py-4 text-center">Đang tải ghi chú...</div>
      ) : notes.length === 0 ? (
        <div className="text-xs text-[#858579] dark:text-[#9BA59B] py-4 text-center">
          Chưa có ghi chú cá nhân nào cho phạm vi này.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
          {notes.map((note) => (
            <div
              key={note.id}
              className={`p-3 rounded-xl border space-y-1.5 ${
                note.isImportant
                  ? "bg-[#F6EEDF]/70 dark:bg-[#2B2418]/70 border-[#DFC99B] dark:border-[#4B3D24]"
                  : "bg-[#FCFCF9] dark:bg-[#18201B] border-[#E7E5DB] dark:border-[#2B3730]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                    {note.title || `Ghi chú ${SCOPE_LABELS[note.noteScope ?? "lesson"].toLowerCase()}`}
                  </div>
                  <div className="text-[10px] font-mono text-[#858579] dark:text-[#9BA59B] truncate">
                    Phạm vi: {SCOPE_LABELS[note.noteScope ?? "lesson"]}
                    {note.scopeLabel ? ` · ${note.scopeLabel}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleImportant(note)}
                    className={`p-1 rounded hover:bg-[#E7E5DB]/50 cursor-pointer ${
                      note.isImportant ? "text-[#7A5418]" : "text-[#858579]"
                    }`}
                    title="Đánh dấu quan trọng"
                  >
                    <Star className={`w-3.5 h-3.5 ${note.isImportant ? "fill-current" : ""}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(note.id);
                      setEditingTitle(note.title ?? "");
                      setEditingContent(note.content);
                      setEditingScope(note.noteScope ?? "lesson");
                    }}
                    className="p-1 rounded hover:bg-[#E7E5DB]/50 text-[#858579] hover:text-[#30342F] dark:hover:text-[#F1EFE6] cursor-pointer"
                    title="Chỉnh sửa"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(note.id)}
                    className="p-1 rounded hover:bg-[#F9E8E6] text-[#858579] hover:text-[#9E382E] cursor-pointer"
                    title="Xóa ghi chú"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingId === note.id ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-1">
                    {(["lesson", "chapter", "subject"] as LessonNoteScope[]).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setEditingScope(sc)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                          editingScope === sc
                            ? "bg-[#087D60] text-white"
                            : "bg-[#F5F3E8] dark:bg-[#141A16] text-[#858579]"
                        }`}
                      >
                        {SCOPE_LABELS[sc]}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    placeholder="Tiêu đề ghi chú..."
                    className="w-full px-2.5 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
                  />
                  <textarea
                    rows={3}
                    value={editingContent}
                    onChange={(e) => setEditingContent(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1 rounded-lg text-[11px] text-[#858579] cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(note.id)}
                      className="px-2.5 py-1 rounded-lg bg-[#087D60] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Lưu</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#30342F] dark:text-[#E5E3DA] leading-relaxed whitespace-pre-wrap">
                  {note.content}
                </p>
              )}

              <div className="text-[10px] font-mono text-[#858579] tabular-nums">
                {new Date(note.updatedAt).toLocaleString("vi-VN")}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
