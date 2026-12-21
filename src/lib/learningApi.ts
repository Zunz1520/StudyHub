import { apiFetch } from "./apiClient";
import { callHybridAiEngine } from "../ai/hybridAiClient";
import { isDemoDataModeActive } from "../data/DataMigrationAdapter";
import { localDataProvider } from "../data/LocalDataProvider";
import type {
  ChapterLessonListItem,
  LessonAiLearningMode,
  LessonBookmarkItem,
  LessonDetailPayload,
  LessonNoteItem,
  LessonProgressRecord,
  LearningSubjectsPayload,
  SubjectChaptersPayload,
} from "../types/learning";
import type { ResolvedSourceCitation, SourceMode } from "./tutorApi";

async function learningFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  return apiFetch<T>(path, {
    ...init,
    requireAuth: true,
    defaultErrorMessage: "Không thể thực hiện yêu cầu bài học tương tác.",
  });
}

export interface LessonAiTutorResponse {
  conversationId?: string;
  mode: string;
  sourceMode?: SourceMode;
  answer?: string;
  hint?: string;
  guidingQuestion?: string | null;
  evidenceStatus: "supported" | "partially_supported" | "no_sources";
  answerType?: "source_based" | "supplementary" | "mixed";
  aiEngineMode?: "live_gemini" | "local_fallback";
  sourceAttribution?: string;
  resolvedSources: ResolvedSourceCitation[];
  suggestedQuestion?: string | null;
  relatedTopics?: string[];
  lessonContext: {
    subjectId: string;
    grade: number | null;
    curriculumId: string | null;
    chapterId: string | null;
    lessonId: string;
    currentSectionId: string | null;
    currentTopicId: string | null;
    learningMode: LessonAiLearningMode;
  };
}

export const learningApi = {
  getSubjects: async (): Promise<LearningSubjectsPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getLearningSubjects();
    }
    return learningFetch<LearningSubjectsPayload>("/api/learning/subjects");
  },

  getSubjectChapters: async (
    subjectOrCurriculumId: string,
    params?: { grade?: number; chapterId?: string; search?: string }
  ): Promise<SubjectChaptersPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getSubjectChapters(subjectOrCurriculumId, params);
    }
    const qs = new URLSearchParams();
    if (params?.grade !== undefined) qs.set("grade", String(params.grade));
    if (params?.chapterId) qs.set("chapterId", params.chapterId);
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return learningFetch<SubjectChaptersPayload>(
      `/api/learning/subjects/${encodeURIComponent(subjectOrCurriculumId)}/chapters${suffix}`
    );
  },

  getChapterLessons: async (chapterId: string, search?: string) => {
    if (isDemoDataModeActive()) {
      const subs = await localDataProvider.getLearningSubjects();
      for (const c of subs.curricula) {
        const payload = await localDataProvider.getSubjectChapters(c.id, {
          chapterId,
          search,
        });
        const found = payload.chapters.find((ch) => ch.id === chapterId);
        if (found) {
          return {
            chapter: {
              id: found.id,
              code: found.code,
              title: found.title,
              curriculumId: found.curriculumId,
            },
            lessons: found.lessons,
          };
        }
      }
      return {
        chapter: { id: chapterId, code: "", title: "", curriculumId: "" },
        lessons: [] as ChapterLessonListItem[],
      };
    }
    const suffix = search ? `?search=${encodeURIComponent(search)}` : "";
    return learningFetch<{
      chapter: { id: string; code: string; title: string; curriculumId: string };
      lessons: ChapterLessonListItem[];
    }>(`/api/learning/chapters/${encodeURIComponent(chapterId)}/lessons${suffix}`);
  },

  getLessonDetail: async (lessonOrNodeId: string): Promise<LessonDetailPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getLessonDetail(lessonOrNodeId);
    }
    return learningFetch<LessonDetailPayload>(
      `/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}`
    );
  },

  getLessonProgress: async (lessonOrNodeId: string): Promise<LessonProgressRecord> => {
    if (isDemoDataModeActive()) {
      const detail = await localDataProvider.getLessonDetail(lessonOrNodeId);
      return detail.progress;
    }
    return learningFetch<LessonProgressRecord>(
      `/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}/progress`
    );
  },

  updateLessonProgress: async (
    lessonOrNodeId: string,
    payload: {
      action:
        | "open"
        | "view_section"
        | "complete_section"
        | "unview_section"
        | "record_study"
        | "complete";
      sectionId?: string | null;
      durationSeconds?: number;
      clientSessionKey?: string | null;
      interactionState?: Record<string, unknown>;
    }
  ) => {
    if (isDemoDataModeActive()) {
      return localDataProvider.updateLessonProgress(lessonOrNodeId, payload);
    }
    return learningFetch<{
      progress: LessonProgressRecord;
      deduplicated: boolean;
      newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
    }>(`/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}/progress`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  listLessonNotes: async (
    lessonOrNodeId: string,
    params?: string | { search?: string; scope?: "all" | "lesson" | "chapter" | "subject" }
  ): Promise<LessonNoteItem[]> => {
    const search = typeof params === "string" ? params : params?.search;
    const scope = typeof params === "object" && params !== null ? params.scope : undefined;
    if (isDemoDataModeActive()) {
      return localDataProvider.listLessonNotes(lessonOrNodeId, { search, scope });
    }
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (scope && scope !== "all") qs.set("scope", scope);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const data = await learningFetch<{ notes: LessonNoteItem[] }>(
      `/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}/notes${suffix}`
    );
    return data.notes;
  },

  createLessonNote: async (
    lessonOrNodeId: string,
    payload: {
      title?: string | null;
      content: string;
      sectionId?: string | null;
      noteScope?: "lesson" | "chapter" | "subject";
      tags?: string[];
      isImportant?: boolean;
    }
  ): Promise<LessonNoteItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.createLessonNote(lessonOrNodeId, payload);
    }
    const data = await learningFetch<{ note: LessonNoteItem }>(
      `/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}/notes`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return data.note;
  },

  updateLessonNote: async (
    noteId: string,
    payload: {
      title?: string | null;
      content?: string;
      noteScope?: "lesson" | "chapter" | "subject";
      tags?: string[];
      isImportant?: boolean;
    }
  ): Promise<LessonNoteItem> => {
    if (isDemoDataModeActive()) {
      const notes = await localDataProvider.listLessonNotes("", { scope: "all" });
      const found = notes.find((n) => n.id === noteId);
      if (found) {
        return {
          ...found,
          ...payload,
          title: payload.title !== undefined ? payload.title : found.title,
          content: payload.content ?? found.content,
          updatedAt: new Date().toISOString(),
        };
      }
    }
    const data = await learningFetch<{ note: LessonNoteItem }>(
      `/api/learning/notes/${encodeURIComponent(noteId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    return data.note;
  },

  deleteLessonNote: async (noteId: string) => {
    if (isDemoDataModeActive()) {
      await localDataProvider.deleteLessonNote(noteId);
      return { deletedId: noteId };
    }
    return learningFetch<{ deletedId: string }>(
      `/api/learning/notes/${encodeURIComponent(noteId)}`,
      { method: "DELETE" }
    );
  },

  listBookmarks: async () => {
    if (isDemoDataModeActive()) {
      return localDataProvider.listBookmarks();
    }
    const data = await learningFetch<{
      bookmarks: Array<
        LessonBookmarkItem & {
          lessonTitle: string;
          sectionTitle: string | null;
        }
      >;
    }>("/api/learning/bookmarks");
    return data.bookmarks;
  },

  createBookmark: async (
    lessonOrNodeId: string,
    payload: { sectionId?: string | null; label?: string | null }
  ): Promise<LessonBookmarkItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.createBookmark(lessonOrNodeId, payload);
    }
    const data = await learningFetch<{ bookmark: LessonBookmarkItem }>(
      `/api/learning/lessons/${encodeURIComponent(lessonOrNodeId)}/bookmarks`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return data.bookmark;
  },

  deleteBookmark: async (bookmarkId: string) => {
    if (isDemoDataModeActive()) {
      await localDataProvider.deleteBookmark(bookmarkId);
      return { deletedId: bookmarkId };
    }
    return learningFetch<{ deletedId: string }>(
      `/api/learning/bookmarks/${encodeURIComponent(bookmarkId)}`,
      { method: "DELETE" }
    );
  },

  askLessonTutor: async (payload: {
    subjectId: string;
    grade?: number | null;
    curriculumId: string | null;
    chapterId: string | null;
    lessonId: string;
    currentSectionId: string | null;
    currentTopicId: string | null;
    learningMode: LessonAiLearningMode;
    sourceMode: SourceMode;
    message: string;
    conversationId?: string | null;
    studentAttempt?: string;
  }): Promise<LessonAiTutorResponse> => {
    if (isDemoDataModeActive()) {
      const hybrid = await callHybridAiEngine({
        prompt: payload.message,
        subject: payload.subjectId,
        grade: payload.grade ?? undefined,
        mode: payload.learningMode,
        sourceMode: payload.sourceMode,
        lessonId: payload.lessonId,
      });
      return {
        conversationId: payload.conversationId ?? `demo-lesson-conv-${payload.lessonId}`,
        mode: payload.learningMode,
        sourceMode: payload.sourceMode,
        answer: hybrid.answer,
        hint: payload.learningMode === "hint" ? hybrid.answer : undefined,
        guidingQuestion: hybrid.suggestedQuestion,
        evidenceStatus: hybrid.evidenceStatus,
        answerType:
          hybrid.evidenceStatus === "no_sources"
            ? "supplementary"
            : hybrid.aiEngineMode === "live_gemini"
              ? "mixed"
              : "source_based",
        aiEngineMode: hybrid.aiEngineMode,
        sourceAttribution: hybrid.sourceAttribution,
        resolvedSources: hybrid.citations,
        suggestedQuestion: hybrid.suggestedQuestion,
        relatedTopics: hybrid.relatedTopics,
        lessonContext: {
          subjectId: payload.subjectId,
          grade: payload.grade ?? null,
          curriculumId: payload.curriculumId,
          chapterId: payload.chapterId,
          lessonId: payload.lessonId,
          currentSectionId: payload.currentSectionId,
          currentTopicId: payload.currentTopicId,
          learningMode: payload.learningMode,
        },
      };
    }

    return learningFetch<LessonAiTutorResponse>("/api/learning/ai-tutor", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
