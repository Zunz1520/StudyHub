import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import { LearningHttpError, assertValidUuid } from "./contentValidator";
import {
  getChapterLessonsList,
  getSubjectChaptersAndLessons,
  listLearningSubjects,
} from "./navigationService";
import { getPublishedLessonDetail } from "./lessonService";
import {
  getLessonProgressForStudent,
  updateLessonProgressVerified,
} from "./progressService";
import {
  createLessonBookmark,
  createLessonNote,
  deleteLessonBookmark,
  deleteLessonNote,
  listLessonNotes,
  listUserBookmarks,
  updateLessonNote,
} from "./notesService";
import { runLessonAiTutor } from "./lessonTutorService";

function assertStudentAuth(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new LearningHttpError(
      401,
      "UNAUTHORIZED",
      "Vui lòng đăng nhập để truy cập bài học tương tác."
    );
  }
  return {
    userId: req.authUser.id,
    supabase: req.supabaseUserClient,
  };
}

function sendLearningError(res: Response, err: unknown): void {
  if (err instanceof LearningHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  const classified = classifyDatabaseError(err);
  if (classified) {
    res.status(classified.statusCode).json({
      success: false,
      error: {
        code: classified.code,
        message: classified.message,
      },
    });
    return;
  }

  const msg = err instanceof Error ? err.message : "Đã xảy ra lỗi hệ thống.";
  console.error("Learning controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: msg,
    },
  });
}

export async function getLearningSubjectsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const data = await listLearningSubjects(supabase, userId);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function getSubjectChaptersController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const subjectId = decodeURIComponent(String(req.params.subjectId ?? ""));
    const gradeRaw = req.query.grade ? Number(req.query.grade) : undefined;
    const chapterId =
      typeof req.query.chapterId === "string" && req.query.chapterId.trim()
        ? assertValidUuid(req.query.chapterId, "chapterId")
        : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;

    const data = await getSubjectChaptersAndLessons(supabase, userId, {
      subjectOrCurriculumId: subjectId,
      grade: Number.isInteger(gradeRaw) ? gradeRaw : undefined,
      chapterId,
      search,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function getChapterLessonsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const chapterId = assertValidUuid(req.params.chapterId, "chapterId");
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const data = await getChapterLessonsList(supabase, userId, chapterId, search);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function getLessonDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const data = await getPublishedLessonDetail(supabase, userId, lessonId);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function getLessonProgressController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const data = await getLessonProgressForStudent(supabase, userId, lessonId);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function updateLessonProgressController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const data = await updateLessonProgressVerified(supabase, userId, lessonId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function listLessonNotesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const rawScope = typeof req.query.scope === "string" ? req.query.scope.toLowerCase() : "all";
    const scope =
      rawScope === "lesson" || rawScope === "chapter" || rawScope === "subject" ? rawScope : "all";
    const data = await listLessonNotes(supabase, userId, lessonId, search, scope);
    res.json({ success: true, data: { notes: data } });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function createLessonNoteController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const note = await createLessonNote(supabase, userId, lessonId, req.body);
    res.status(201).json({ success: true, data: { note } });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function updateLessonNoteController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const noteId = assertValidUuid(req.params.noteId, "noteId");
    const note = await updateLessonNote(supabase, userId, noteId, req.body);
    res.json({ success: true, data: { note } });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function deleteLessonNoteController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const noteId = assertValidUuid(req.params.noteId, "noteId");
    const result = await deleteLessonNote(supabase, userId, noteId);
    res.json({ success: true, data: result });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function listUserBookmarksController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const bookmarks = await listUserBookmarks(supabase, userId);
    res.json({ success: true, data: { bookmarks } });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function createLessonBookmarkController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const lessonId = assertValidUuid(req.params.lessonId, "lessonId");
    const bookmark = await createLessonBookmark(supabase, userId, lessonId, req.body);
    res.status(201).json({ success: true, data: { bookmark } });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function deleteLessonBookmarkController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const bookmarkId = assertValidUuid(req.params.bookmarkId, "bookmarkId");
    const result = await deleteLessonBookmark(supabase, userId, bookmarkId);
    res.json({ success: true, data: result });
  } catch (err) {
    sendLearningError(res, err);
  }
}

export async function lessonAiTutorController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const { userId, supabase } = assertStudentAuth(req);
    const data = await runLessonAiTutor(supabase, userId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    sendLearningError(res, err);
  }
}
