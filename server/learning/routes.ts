import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  createLessonBookmarkController,
  createLessonNoteController,
  deleteLessonBookmarkController,
  deleteLessonNoteController,
  getChapterLessonsController,
  getLearningSubjectsController,
  getLessonDetailController,
  getLessonProgressController,
  getSubjectChaptersController,
  lessonAiTutorController,
  listLessonNotesController,
  listUserBookmarksController,
  updateLessonNoteController,
  updateLessonProgressController,
} from "./controller";

const learningRouter = Router();

const learningReadLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: "learning-read",
});

const learningWriteLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "learning-write",
});

const learningAiLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: "learning-ai",
});

// Strict authentication on ALL Sprint 8 student learning routes
learningRouter.use(requireSupabaseAuth);

// 1. Subject, Curriculum, Chapter & Lesson Navigation
learningRouter.get("/subjects", learningReadLimiter, getLearningSubjectsController);
learningRouter.get(
  "/subjects/:subjectId/chapters",
  learningReadLimiter,
  getSubjectChaptersController
);
learningRouter.get(
  "/chapters/:chapterId/lessons",
  learningReadLimiter,
  getChapterLessonsController
);

// 2. Published Lesson Content Player
learningRouter.get("/lessons/:lessonId", learningReadLimiter, getLessonDetailController);

// 3. Verified Lesson Progress & Study Time
learningRouter.get(
  "/lessons/:lessonId/progress",
  learningReadLimiter,
  getLessonProgressController
);
learningRouter.patch(
  "/lessons/:lessonId/progress",
  learningWriteLimiter,
  updateLessonProgressController
);

// 4. Personal Notes & Bookmarks (owner-isolated)
learningRouter.get("/lessons/:lessonId/notes", learningReadLimiter, listLessonNotesController);
learningRouter.post("/lessons/:lessonId/notes", learningWriteLimiter, createLessonNoteController);
learningRouter.patch("/notes/:noteId", learningWriteLimiter, updateLessonNoteController);
learningRouter.delete("/notes/:noteId", learningWriteLimiter, deleteLessonNoteController);

learningRouter.get("/bookmarks", learningReadLimiter, listUserBookmarksController);
learningRouter.post(
  "/lessons/:lessonId/bookmarks",
  learningWriteLimiter,
  createLessonBookmarkController
);
learningRouter.delete(
  "/bookmarks/:bookmarkId",
  learningWriteLimiter,
  deleteLessonBookmarkController
);

// 5. Contextual AI Tutor inside Lesson Player
learningRouter.post("/ai-tutor", learningAiLimiter, lessonAiTutorController);

export default learningRouter;
