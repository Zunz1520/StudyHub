import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Bookmark, BookOpen, RefreshCw, Trash2 } from "lucide-react";
import type { Profile } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { learningApi } from "../../../lib/learningApi";
import type {
  ChapterLessonListItem,
  LessonBookmarkItem,
  LessonDetailPayload,
  LearningSubjectsPayload,
  SubjectChaptersPayload,
} from "../../../types/learning";
import SubjectExplorer from "../../../components/learning/SubjectExplorer";
import LessonOverviewCard from "../../../components/learning/LessonOverviewCard";
import LessonPlayer from "../../../components/learning/LessonPlayer";

interface LearningPageProps {
  profile: Profile | null;
  isDemoMode?: boolean;
  sessionEpoch?: number;
  onOpenAuth: () => void;
  initialLessonId?: string | null;
  onLessonUrlChange?: (lessonId: string | null) => void;
}

type ViewStage = "explorer" | "overview" | "player";

export default function LearningPage({
  profile: profileProp,
  isDemoMode: isDemoModeProp,
  sessionEpoch: sessionEpochProp,
  onOpenAuth,
  initialLessonId = null,
  onLessonUrlChange,
}: LearningPageProps) {
  const {
    status: authStatus,
    profile: ctxProfile,
    isDemoMode: ctxIsDemoMode,
    sessionEpoch: ctxSessionEpoch,
    refreshDemoProfile,
  } = useAuth();
  const profile = profileProp ?? ctxProfile;
  const isDemoMode = isDemoModeProp ?? ctxIsDemoMode;
  const sessionEpoch = sessionEpochProp ?? ctxSessionEpoch;

  const [stage, setStage] = useState<ViewStage>("explorer");
  const [subjectsPayload, setSubjectsPayload] = useState<LearningSubjectsPayload | null>(null);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<string>("");
  const [chaptersPayload, setChaptersPayload] = useState<SubjectChaptersPayload | null>(null);
  const [lessonDetail, setLessonDetail] = useState<LessonDetailPayload | null>(null);
  const [bookmarks, setBookmarks] = useState<
    Array<LessonBookmarkItem & { lessonTitle: string; sectionTitle: string | null }>
  >([]);

  const [loadingSubjects, setLoadingSubjects] = useState<boolean>(false);
  const [loadingChapters, setLoadingChapters] = useState<boolean>(false);
  const [loadingLesson, setLoadingLesson] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const canQueryLearningBackend = Boolean(
    authStatus === "AUTHENTICATED" && profile
  );

  useEffect(() => {
    setStage("explorer");
    setLessonDetail(null);
    setSelectedCurriculumId("");
    setChaptersPayload(null);
    setSubjectsPayload(null);
    setBookmarks([]);
    setError(null);
  }, [sessionEpoch]);

  const loadWorkspace = useCallback(async () => {
    if (!canQueryLearningBackend) {
      setSubjectsPayload(null);
      setChaptersPayload(null);
      setBookmarks([]);
      setLoadingSubjects(false);
      return;
    }

    setLoadingSubjects(true);
    setError(null);
    try {
      const [subData, bmList] = await Promise.all([
        learningApi.getSubjects(),
        learningApi.listBookmarks(),
      ]);
      setSubjectsPayload(subData);
      setBookmarks(bmList);

      const firstCurrId =
        subData.resumeLesson?.curriculumId ?? subData.curricula[0]?.id ?? "";
      if (firstCurrId) {
        setSelectedCurriculumId(firstCurrId);
        setLoadingChapters(true);
        try {
          const chData = await learningApi.getSubjectChapters(firstCurrId);
          setChaptersPayload(chData);
        } finally {
          setLoadingChapters(false);
        }
      } else {
        setSelectedCurriculumId("");
        setChaptersPayload(null);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          "Không thể tải danh mục bài học tương tác từ máy chủ."
      );
      setSubjectsPayload(null);
      setChaptersPayload(null);
    } finally {
      setLoadingSubjects(false);
    }
  }, [canQueryLearningBackend]);

  const openLessonById = useCallback(
    async (lessonOrNodeId: string, directToPlayer = false) => {
      if (!canQueryLearningBackend) {
        setError("Vui lòng đăng nhập tài khoản Supabase để mở bài học tương tác.");
        return;
      }
      setLoadingLesson(true);
      setError(null);
      try {
        const detail = await learningApi.getLessonDetail(lessonOrNodeId);
        setLessonDetail(detail);
        setStage(directToPlayer ? "player" : "overview");
        if (onLessonUrlChange) {
          onLessonUrlChange(detail.lesson?.id ?? detail.knowledgeNode.id);
        }
      } catch (err: any) {
        setError(err?.message || "Không thể mở bài học này.");
      } finally {
        setLoadingLesson(false);
      }
    },
    [canQueryLearningBackend, onLessonUrlChange]
  );

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace, sessionEpoch]);

  useEffect(() => {
    if (!canQueryLearningBackend || !initialLessonId) return;
    if (
      lessonDetail &&
      (lessonDetail.lesson?.id === initialLessonId ||
        lessonDetail.knowledgeNode.id === initialLessonId)
    ) {
      return;
    }
    openLessonById(initialLessonId, true);
  }, [canQueryLearningBackend, initialLessonId, lessonDetail, openLessonById]);

  const handleSelectCurriculum = async (curriculumId: string) => {
    setSelectedCurriculumId(curriculumId);
    if (!canQueryLearningBackend) return;
    setLoadingChapters(true);
    setError(null);
    try {
      const chData = await learningApi.getSubjectChapters(curriculumId);
      setChaptersPayload(chData);
    } catch (err: any) {
      setError(err?.message || "Không thể tải danh sách chương bài học.");
    } finally {
      setLoadingChapters(false);
    }
  };

  const handleBackToExplorer = () => {
    setStage("explorer");
    setLessonDetail(null);
    if (onLessonUrlChange) onLessonUrlChange(null);
    if (isDemoMode) {
      refreshDemoProfile();
    }
    if (canQueryLearningBackend) loadWorkspace();
  };

  if (stage === "player" && lessonDetail && canQueryLearningBackend) {
    return (
      <LessonPlayer
        detail={lessonDetail}
        onNavigateLesson={(targetId) => openLessonById(targetId, true)}
        onBackToExplorer={handleBackToExplorer}
      />
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-[#087D60]" />
              <span>Hệ thống Bài học Tương tác</span>
            </h1>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B] mt-0.5">
              Học bài có cấu trúc chương trình · Công thức trực quan · Ghi chú & AI Tutor theo ngữ cảnh
            </p>
          </div>

          {stage === "explorer" && canQueryLearningBackend && (
            <button
              type="button"
              onClick={loadWorkspace}
              className="px-3 py-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#087D60]" />
              <span>Làm mới</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#9E382E]/30 text-xs text-[#9E382E] dark:text-[#F09A91] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {canQueryLearningBackend && (
              <button
                type="button"
                onClick={loadWorkspace}
                className="px-3 py-1 rounded-lg bg-[#9E382E] text-white text-[11px] font-medium cursor-pointer shrink-0"
              >
                Thử lại
              </button>
            )}
          </div>
        )}

        {!canQueryLearningBackend || isAuthBlockedStatus(authStatus) ? (
          <AuthStateNotice
            onOpenAuth={onOpenAuth}
            requireSupabaseInDemo={true}
            title="Đăng nhập để tải nội dung bài học tương tác theo tài khoản"
            unauthenticatedMessage="Nội dung bài học GDPT 2018, tiến độ từng mục, ghi chú cá nhân và lịch sử ôn tập được lưu theo tài khoản xác thực trên hệ thống."
            demoMessage="Bạn đang ở chế độ Demo cục bộ chưa cấu hình Supabase. Hệ thống không hiển thị dữ liệu bài học giả lập; khi cấu hình Supabase và đăng nhập, chương trình GDPT 2018, tiến độ từng mục, dấu trang và AI Tutor sẽ đồng bộ trực tiếp."
          />
        ) : loadingSubjects || loadingLesson ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] animate-pulse"
              />
            ))}
          </div>
        ) : stage === "overview" && lessonDetail ? (
          <LessonOverviewCard
            detail={lessonDetail}
            onStartPlayer={() => setStage("player")}
            onBackToExplorer={handleBackToExplorer}
          />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
            <div className="xl:col-span-3">
              <SubjectExplorer
                subjectsPayload={subjectsPayload}
                selectedCurriculumId={selectedCurriculumId}
                chaptersPayload={chaptersPayload}
                loadingChapters={loadingChapters}
                onSelectCurriculum={handleSelectCurriculum}
                onOpenLesson={(item: ChapterLessonListItem) =>
                  openLessonById(item.lessonId ?? item.knowledgeNodeId, false)
                }
                onResumeRecent={() => {
                  const target =
                    subjectsPayload?.resumeLesson?.lessonId ??
                    subjectsPayload?.resumeLesson?.knowledgeNodeId;
                  if (target) openLessonById(target, true);
                }}
              />
            </div>

            {/* Bookmarks Sidebar */}
            <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[#087D60]" />
                <h3 className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Dấu trang đã lưu ({bookmarks.length})
                </h3>
              </div>

              {bookmarks.length === 0 ? (
                <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed">
                  Bạn có thể đánh dấu bài học hoặc mục công thức quan trọng ngay trong Lesson Player để quay lại ôn tập nhanh.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto custom-scrollbar">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex items-start justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          openLessonById(bm.lessonId ?? bm.knowledgeNodeId, true)
                        }
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate hover:text-[#087D60]">
                          {bm.lessonTitle}
                        </div>
                        <div className="text-[11px] text-[#858579] dark:text-[#9BA59B] truncate">
                          {bm.sectionTitle || bm.label || "Toàn bộ bài học"}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await learningApi.deleteBookmark(bm.id);
                            setBookmarks((prev) => prev.filter((x) => x.id !== bm.id));
                          } catch (err: any) {
                            setError(err?.message || "Không thể xóa dấu trang.");
                          }
                        }}
                        className="p-1 rounded text-[#858579] hover:text-[#9E382E] cursor-pointer shrink-0"
                        title="Xóa dấu trang"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
