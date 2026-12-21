import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  BrainCircuit,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  ListChecks,
  NotebookPen,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { learningApi } from "../../lib/learningApi";
import type {
  LessonBookmarkItem,
  LessonDetailPayload,
  LessonProgressRecord,
} from "../../types/learning";
import LessonRenderer from "./LessonRenderer";
import PersonalNotesPanel from "./PersonalNotesPanel";
import LessonAiTutorPanel from "./LessonAiTutorPanel";
import MathFormulaBlock from "./interactive/MathFormulaBlock";

interface LessonPlayerProps {
  detail: LessonDetailPayload;
  onNavigateLesson: (targetId: string) => void;
  onBackToExplorer: () => void;
}

type SidebarTab = "overview" | "notes" | "ai";
type LeftNavTab = "sections" | "curriculum";

export default function LessonPlayer({
  detail,
  onNavigateLesson,
  onBackToExplorer,
}: LessonPlayerProps) {
  const { isDemoMode, refreshDemoProfile } = useAuth();
  const sections = detail.sections;
  const lessonTargetId = detail.lesson?.id ?? detail.knowledgeNode.id;

  const initialSectionIdx = useMemo(() => {
    if (sections.length === 0) return 0;
    if (detail.progress.lastSectionId) {
      const idx = sections.findIndex((s) => s.id === detail.progress.lastSectionId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [detail.progress.lastSectionId, sections]);

  const [activeIdx, setActiveIdx] = useState<number>(initialSectionIdx);
  const [progress, setProgress] = useState<LessonProgressRecord>(detail.progress);
  const [bookmarks, setBookmarks] = useState<LessonBookmarkItem[]>(detail.bookmarks);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("overview");
  const [leftNavTab, setLeftNavTab] = useState<LeftNavTab>("sections");
  const [activeSecondsBuffer, setActiveSecondsBuffer] = useState<number>(0);
  const [completing, setCompleting] = useState<boolean>(false);
  const [togglingSection, setTogglingSection] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const activeSection = sections[activeIdx] ?? null;
  const activeSectionOrigin = activeSection?.metadata.content_origin;
  const activeSourceTitle =
    typeof activeSection?.metadata.source_document_title === "string"
      ? activeSection.metadata.source_document_title
      : null;
  const activeSourceDocumentId =
    typeof activeSection?.metadata.source_document_id === "string"
      ? activeSection.metadata.source_document_id
      : null;
  const activeSourcePages = Array.isArray(activeSection?.metadata.source_pages)
    ? Array.from(
        new Set(
          activeSection.metadata.source_pages
            .map((source) =>
              source && typeof source === "object" && "pdf_page" in source
                ? Number((source as { pdf_page?: unknown }).pdf_page)
                : NaN
            )
            .filter((page) => Number.isInteger(page) && page > 0)
        )
      ).sort((a, b) => a - b)
    : [];
  const sessionKeyRef = useRef<string>(
    `lp-${lessonTargetId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const bufferRef = useRef<number>(0);
  const lastActivityRef = useRef<number>(Date.now());
  const manuallyUnviewedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setActiveIdx(initialSectionIdx);
    setProgress(detail.progress);
    setBookmarks(detail.bookmarks);
    bufferRef.current = 0;
    setActiveSecondsBuffer(0);
    manuallyUnviewedRef.current = new Set();
    sessionKeyRef.current = `lp-${lessonTargetId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }, [detail, initialSectionIdx, lessonTargetId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  // Record explicit "open" event (updates revisit count only, never marks complete)
  useEffect(() => {
    let active = true;
    learningApi
      .updateLessonProgress(lessonTargetId, { action: "open" })
      .then((res) => {
        if (active) setProgress(res.progress);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [lessonTargetId]);

  // Record "view_section" when user switches to a section (unless manually unchecked)
  useEffect(() => {
    if (!activeSection) return;
    if (manuallyUnviewedRef.current.has(activeSection.id)) return;
    let active = true;
    learningApi
      .updateLessonProgress(lessonTargetId, {
        action: "view_section",
        sectionId: activeSection.id,
      })
      .then((res) => {
        if (active) setProgress(res.progress);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [activeSection, lessonTargetId]);

  // Verified active study timer: pauses automatically if tab is hidden or idle > 90s
  const flushStudySeconds = useCallback(async () => {
    const secs = Math.min(7200, bufferRef.current);
    if (secs < 30) return;
    bufferRef.current = 0;
    setActiveSecondsBuffer(0);
    const flushKey = `${sessionKeyRef.current}-${Date.now()}`;
    try {
      const res = await learningApi.updateLessonProgress(lessonTargetId, {
        action: "record_study",
        durationSeconds: secs,
        sectionId: activeSection?.id ?? null,
        clientSessionKey: flushKey,
      });
      setProgress(res.progress);
      if (isDemoMode) {
        refreshDemoProfile();
      }
      if (res.newlyUnlockedAchievements.length > 0) {
        showToast(
          `Mở khóa thành tích mới: ${res.newlyUnlockedAchievements.map((a) => a.title).join(", ")}`
        );
      }
    } catch {
      bufferRef.current += secs;
    }
  }, [activeSection?.id, isDemoMode, lessonTargetId, refreshDemoProfile, showToast]);

  useEffect(() => {
    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("pointerdown", bumpActivity, { passive: true });
    window.addEventListener("keydown", bumpActivity, { passive: true });
    window.addEventListener("scroll", bumpActivity, { passive: true });

    const interval = setInterval(() => {
      const isVisible = document.visibilityState === "visible";
      const isRecentlyActive = Date.now() - lastActivityRef.current < 90_000;
      if (isVisible && isRecentlyActive) {
        bufferRef.current += 1;
        setActiveSecondsBuffer(bufferRef.current);
        if (bufferRef.current >= 60) {
          flushStudySeconds();
        }
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      window.removeEventListener("pointerdown", bumpActivity);
      window.removeEventListener("keydown", bumpActivity);
      window.removeEventListener("scroll", bumpActivity);
      if (bufferRef.current >= 30) {
        flushStudySeconds();
      }
    };
  }, [flushStudySeconds]);

  // Keyboard navigation Left / Right between sections
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" && activeIdx < sections.length - 1) {
        setActiveIdx((i) => i + 1);
      } else if (e.key === "ArrowLeft" && activeIdx > 0) {
        setActiveIdx((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIdx, sections.length]);

  const handleToggleCurrentSectionDone = async () => {
    if (!activeSection || togglingSection) return;
    const isViewed = progress.viewedSectionIds.includes(activeSection.id);
    setTogglingSection(true);
    try {
      if (isViewed) {
        manuallyUnviewedRef.current.add(activeSection.id);
      } else {
        manuallyUnviewedRef.current.delete(activeSection.id);
      }
      const res = await learningApi.updateLessonProgress(lessonTargetId, {
        action: isViewed ? "unview_section" : "complete_section",
        sectionId: activeSection.id,
      });
      setProgress(res.progress);
      showToast(
        isViewed
          ? "Đã bỏ đánh dấu hoàn thành mục này."
          : "Đã đánh dấu hoàn thành mục bài học."
      );
    } catch (err: any) {
      showToast(err?.message || "Không thể cập nhật trạng thái mục học.");
    } finally {
      setTogglingSection(false);
    }
  };

  const handleMarkComplete = async () => {
    setCompleting(true);
    try {
      if (bufferRef.current >= 30) {
        await flushStudySeconds();
      }
      const res = await learningApi.updateLessonProgress(lessonTargetId, {
        action: "complete",
        sectionId: activeSection?.id ?? null,
      });
      setProgress(res.progress);
      if (isDemoMode) {
        await refreshDemoProfile();
      }
      showToast(
        res.newlyUnlockedAchievements.length > 0
          ? `Đã hoàn thành bài học và mở khóa thành tích: ${res.newlyUnlockedAchievements[0].title}`
          : "Đã ghi nhận hoàn thành bài học."
      );
    } catch (err: any) {
      showToast(err?.message || "Không thể đánh dấu hoàn thành bài học.");
    } finally {
      setCompleting(false);
    }
  };

  const lessonBookmark = bookmarks.find((b) => (b.sectionId ?? null) === null);
  const handleToggleLessonBookmark = async () => {
    try {
      if (lessonBookmark) {
        await learningApi.deleteBookmark(lessonBookmark.id);
        setBookmarks((prev) => prev.filter((b) => b.id !== lessonBookmark.id));
      } else {
        const created = await learningApi.createBookmark(lessonTargetId, {
          sectionId: null,
          label: detail.lesson?.title ?? detail.knowledgeNode.title,
        });
        setBookmarks((prev) => [created, ...prev]);
      }
    } catch (err: any) {
      showToast(err?.message || "Không thể cập nhật đánh dấu bài học.");
    }
  };

  const objectives =
    detail.lesson?.learningObjectives.length
      ? detail.lesson.learningObjectives
      : detail.knowledgeNode.learningObjectives;

  const lessonTitle = detail.lesson?.title ?? detail.knowledgeNode.title;
  const isCurrentSectionViewed = activeSection
    ? progress.viewedSectionIds.includes(activeSection.id)
    : false;
  const outlineChapters = detail.curriculumOutline ?? [];

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F5F3E8] dark:bg-[#141A16]">
      {/* 1. LESSON PLAYER HEADER */}
      <header className="bg-[#FCFCF9] dark:bg-[#1E2721] border-b border-[#E7E5DB] dark:border-[#2B3730] px-4 sm:px-6 py-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#858579] dark:text-[#9BA59B]">
              <button
                type="button"
                onClick={onBackToExplorer}
                className="text-[#087D60] dark:text-[#55C7A6] hover:underline cursor-pointer"
              >
                {detail.curriculum.subject} Lớp {detail.curriculum.grade}
              </button>
              {detail.chapter && (
                <>
                  <span>·</span>
                  <span className="truncate max-w-[200px]">{detail.chapter.title}</span>
                </>
              )}
              <span>·</span>
              <span className="tabular-nums">
                {progress.status === "COMPLETED" ? "Đã hoàn thành" : `${progress.progressPercent}%`}
              </span>
            </div>
            <h1 className="font-serif text-base sm:text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
              {lessonTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
              <Clock className="w-3.5 h-3.5 text-[#087D60]" />
              <span>
                {progress.totalStudyMinutes} phút
                {activeSecondsBuffer >= 10 ? ` (+${activeSecondsBuffer}s)` : ""}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleLessonBookmark}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                lessonBookmark
                  ? "bg-[#087D60] border-[#087D60] text-white"
                  : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16]"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {lessonBookmark ? "Đã lưu bài" : "Lưu bài học"}
              </span>
            </button>
          </div>
        </div>

        {/* Completion progress bar */}
        <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden">
          <div
            className="h-full bg-[#087D60] transition-all duration-300"
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>
      </header>

      {toast && (
        <div className="mx-4 sm:mx-6 mt-3 px-4 py-2 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 text-xs text-[#244B3B] dark:text-[#D5EBE1] shrink-0">
          {toast}
        </div>
      )}

      {/* 2-3-4. THREE-COLUMN BODY */}
      <div className="flex-1 overflow-hidden flex flex-col lg:flex-row">
        {/* 2. LEFT NAVIGATION: Sections checklist + Curriculum Chapter/Lesson switcher */}
        <aside className="lg:w-72 border-b lg:border-b-0 lg:border-r border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9]/80 dark:bg-[#18201B] p-3 lg:p-4 overflow-y-auto custom-scrollbar shrink-0 space-y-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
            <button
              type="button"
              onClick={() => setLeftNavTab("sections")}
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                leftNavTab === "sections"
                  ? "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#244B3B] dark:text-[#D5EBE1] shadow-sm"
                  : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F]"
              }`}
            >
              Mục bài ({sections.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftNavTab("curriculum")}
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                leftNavTab === "curriculum"
                  ? "bg-[#FCFCF9] dark:bg-[#1E2721] text-[#244B3B] dark:text-[#D5EBE1] shadow-sm"
                  : "text-[#858579] dark:text-[#9BA59B] hover:text-[#30342F]"
              }`}
            >
              Chương & Bài
            </button>
          </div>

          {leftNavTab === "sections" ? (
            sections.length === 0 ? (
              <div className="text-xs text-[#858579] dark:text-[#9BA59B]">
                Chưa có mục nội dung được xuất bản.
              </div>
            ) : (
              <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
                {sections.map((sec, idx) => {
                  const isActive = idx === activeIdx;
                  const isViewed = progress.viewedSectionIds.includes(sec.id);
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`shrink-0 lg:w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 text-[#244B3B] dark:text-[#D5EBE1] font-semibold"
                          : "bg-transparent border-transparent hover:bg-[#F5F3E8] dark:hover:bg-[#1E2721] text-[#30342F] dark:text-[#E5E3DA]"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-[#858579] shrink-0">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate">{sec.title}</span>
                      </div>
                      {isViewed && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )
          ) : outlineChapters.length === 0 ? (
            <div className="text-xs text-[#858579] dark:text-[#9BA59B]">
              Đang đồng bộ danh mục chương bài học.
            </div>
          ) : (
            <div className="space-y-3">
              {outlineChapters.map((ch) => (
                <div key={ch.id} className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-semibold text-[#858579] dark:text-[#9BA59B] truncate">
                    {ch.code ? `${ch.code} · ` : ""}
                    {ch.title}
                  </div>
                  <div className="space-y-1">
                    {ch.lessons.map((l) => {
                      const isCurrent = l.knowledgeNodeId === detail.knowledgeNode.id;
                      const isDone = l.progressStatus === "COMPLETED";
                      return (
                        <button
                          key={l.knowledgeNodeId}
                          type="button"
                          onClick={() => onNavigateLesson(l.lessonId ?? l.knowledgeNodeId)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] font-semibold"
                              : "hover:bg-[#F5F3E8] dark:hover:bg-[#1E2721] text-[#30342F] dark:text-[#E5E3DA]"
                          }`}
                        >
                          <span className="truncate">{l.title}</span>
                          {isDone && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* 3. MAIN CONTENT AREA */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
          <div className="max-w-3xl mx-auto space-y-5">
            {activeSection ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
                      Mục {activeIdx + 1}/{sections.length} · {activeSection.sectionType}
                    </div>
                    <h2 className="font-serif text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] mt-0.5">
                      {activeSection.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={togglingSection}
                      onClick={handleToggleCurrentSectionDone}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        isCurrentSectionViewed
                          ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 text-[#087D60] dark:text-[#55C7A6]"
                          : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {isCurrentSectionViewed ? "Đã học mục này" : "Đánh dấu mục đã học"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSidebarTab("notes")}
                      className="px-3 py-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <NotebookPen className="w-3.5 h-3.5 text-[#087D60]" />
                      <span>Ghi chú</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSidebarTab("ai")}
                      className="px-3 py-1.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#087D60]" />
                      <span>Hỏi AI Tutor</span>
                    </button>
                  </div>
                </div>

                <LessonRenderer section={activeSection} />
                {activeSectionOrigin === "ai_supplement" ? (
                  <div className="rounded-xl border border-[#087D60]/25 bg-[#E4EEE9]/60 dark:bg-[#23382E]/60 px-4 py-3 text-xs text-[#244B3B] dark:text-[#D5EBE1]">
                    Phần AI bổ sung: nội dung giải thích/mở rộng được tạo thêm, không phải nội dung trích từ PDF.
                  </div>
                ) : activeSectionOrigin === "textbook_derived" ? (
                  <div className="rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] px-4 py-3 text-[11px] text-[#858579] dark:text-[#9BA59B]">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Nội dung dựa trên tài liệu</span>
                    </div>
                    <p className="mt-1">
                      {activeSourceTitle ?? "Tài liệu PDF"}
                      {activeSourceDocumentId ? ` · Document ID: ${activeSourceDocumentId}` : ""}
                    </p>
                    <p className="mt-0.5">
                      {activeSourcePages.length > 0
                        ? `Trang PDF: ${activeSourcePages.join(", ")}`
                        : "Không có trang nguồn kiểm chứng được."}
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-8 text-center space-y-3">
                <BookOpen className="w-8 h-8 text-[#087D60] mx-auto" />
                <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Bài học đang chờ biên soạn & xuất bản nội dung
                </h2>
                <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-md mx-auto leading-relaxed">
                  Chủ đề này đã được gắn kết vào cây tri thức chính thức nhưng chưa có nội dung bài giảng được kiểm duyệt xuất bản. Bạn vẫn có thể xem mục tiêu bài học, ghi chú cá nhân hoặc hỏi AI Tutor ở thanh bên phải.
                </p>
              </div>
            )}
          </div>
        </main>

        {/* 4. LEARNING SIDEBAR */}
        <aside className="lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] flex flex-col shrink-0">
          <div className="flex border-b border-[#E7E5DB] dark:border-[#2B3730] shrink-0">
            <button
              type="button"
              onClick={() => setSidebarTab("overview")}
              className={`flex-1 py-2.5 px-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                sidebarTab === "overview"
                  ? "border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                  : "border-transparent text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Tổng quan</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("notes")}
              className={`flex-1 py-2.5 px-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                sidebarTab === "notes"
                  ? "border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                  : "border-transparent text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Ghi chú</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("ai")}
              className={`flex-1 py-2.5 px-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                sidebarTab === "ai"
                  ? "border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                  : "border-transparent text-[#858579] hover:text-[#30342F]"
              }`}
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span>AI Tutor</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            {sidebarTab === "overview" && (
              <div className="space-y-5">
                {objectives.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                      Mục tiêu bài học
                    </h4>
                    <ul className="space-y-1.5">
                      {objectives.map((o, i) => (
                        <li
                          key={i}
                          className="text-xs text-[#30342F] dark:text-[#E5E3DA] flex items-start gap-2"
                        >
                          <span className="text-[#087D60] font-semibold">•</span>
                          <span>{o}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {detail.prerequisites.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                      Kiến thức tiên quyết
                    </h4>
                    <div className="space-y-1.5">
                      {detail.prerequisites.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#E5E3DA]"
                        >
                          {p.code ? `${p.code} · ` : ""}
                          {p.title}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {detail.keyFormulas.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#858579]">
                      Công thức trọng tâm
                    </h4>
                    <div className="space-y-2">
                      {detail.keyFormulas.map((f) => (
                        <div
                          key={f.code}
                          className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1"
                        >
                          <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                            {f.name}
                          </div>
                          {f.formulaLatex && (
                            <MathFormulaBlock latex={f.formulaLatex} displayMode={false} />
                          )}
                          {f.units && (
                            <div className="text-[11px] font-mono text-[#858579]">
                              Đơn vị: {f.units}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {objectives.length === 0 &&
                  detail.prerequisites.length === 0 &&
                  detail.keyFormulas.length === 0 && (
                    <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                      Mục tiêu và công thức trọng tâm đang đồng bộ từ cây tri thức.
                    </p>
                  )}
              </div>
            )}

            {sidebarTab === "notes" && (
              <PersonalNotesPanel
                lessonOrNodeId={lessonTargetId}
                currentSectionId={activeSection?.id ?? null}
                currentSectionTitle={activeSection?.title ?? null}
                bookmarks={bookmarks}
                onBookmarksChange={setBookmarks}
              />
            )}

            {sidebarTab === "ai" && (
              <LessonAiTutorPanel
                subjectId={detail.curriculum.subject}
                curriculumId={detail.curriculum.id}
                chapterId={detail.chapter?.id ?? null}
                lessonId={lessonTargetId}
                lessonTitle={lessonTitle}
                currentSectionId={activeSection?.id ?? null}
                currentSectionTitle={activeSection?.title ?? null}
                currentTopicId={detail.knowledgeNode.id}
              />
            )}
          </div>
        </aside>
      </div>

      {/* 5. FOOTER NAVIGATION */}
      <footer className="bg-[#FCFCF9] dark:bg-[#1E2721] border-t border-[#E7E5DB] dark:border-[#2B3730] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToExplorer}
            className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] cursor-pointer whitespace-nowrap"
          >
            Quay lại mục lục
          </button>

          {activeIdx > 0 ? (
            <button
              type="button"
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Mục trước</span>
            </button>
          ) : (
            detail.navigation.previousLesson && (
              <button
                type="button"
                onClick={() =>
                  onNavigateLesson(
                    detail.navigation.previousLesson!.lessonId ??
                      detail.navigation.previousLesson!.knowledgeNodeId
                  )
                }
                className="px-3 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] dark:hover:bg-[#141A16] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Bài trước</span>
              </button>
            )
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={completing || progress.status === "COMPLETED"}
            onClick={handleMarkComplete}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              progress.status === "COMPLETED"
                ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6] border border-[#087D60]/30"
                : "bg-[#244B3B] hover:bg-[#087D60] text-white"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>
              {progress.status === "COMPLETED"
                ? "Đã hoàn thành bài học"
                : completing
                  ? "Đang ghi nhận..."
                  : "Đánh dấu hoàn thành"}
            </span>
          </button>

          {activeIdx < sections.length - 1 ? (
            <button
              type="button"
              onClick={() => setActiveIdx((i) => Math.min(sections.length - 1, i + 1))}
              className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Mục tiếp theo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            detail.navigation.nextLesson && (
              <button
                type="button"
                onClick={() =>
                  onNavigateLesson(
                    detail.navigation.nextLesson!.lessonId ??
                      detail.navigation.nextLesson!.knowledgeNodeId
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <span>Bài tiếp theo</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </footer>
    </div>
  );
}
