import type { Response } from "express";
import { classifyDatabaseError } from "../lib/errorClassifier";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  deleteConversation,
  getConversationById,
  listUserConversations,
  recordLearningFeedback,
  updateConversation,
  type SourceMode,
  type TutorMode,
} from "./conversationService";
import { resolveStudentTutorContext } from "./studentContextResolver";
import {
  generateTutorHint,
  runTutorChat,
  verifyPracticeAnswer,
} from "./tutorOrchestrator";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sendError(res: Response, err: unknown): void {
  if (err instanceof DiagnosisHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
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

  console.error("Unexpected AI Tutor controller error:", err);
  const message = err instanceof Error ? err.message : "An unexpected error occurred.";
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message,
    },
  });
}

function assertAuth(req: AuthenticatedRequest) {
  if (!req.authUser || !req.supabaseUserClient) {
    throw new DiagnosisHttpError(401, "UNAUTHORIZED", "Verified authentication context is required.");
  }
  return {
    authUser: req.authUser,
    supabase: req.supabaseUserClient,
  };
}

function parseTutorBody(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a JSON object.");
  }
  const body = raw as Record<string, unknown>;

  const conversationId =
    body.conversationId !== undefined && body.conversationId !== null && body.conversationId !== ""
      ? String(body.conversationId).trim()
      : null;
  if (conversationId && !UUID_REGEX.test(conversationId)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "conversationId must be a valid UUID.");
  }

  const lessonId =
    body.lessonId !== undefined && body.lessonId !== null && body.lessonId !== ""
      ? String(body.lessonId).trim()
      : null;
  if (lessonId && !UUID_REGEX.test(lessonId)) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "lessonId must be a valid UUID.");
  }

  const grade =
    body.grade === null
      ? null
      : typeof body.grade === "number" &&
          Number.isInteger(body.grade) &&
          body.grade >= 6 &&
          body.grade <= 12
        ? body.grade
        : undefined;

  const mode =
    typeof body.mode === "string" && ["tutor", "socratic", "explain", "practice", "general"].includes(body.mode)
      ? (body.mode as TutorMode)
      : undefined;

  const sourceMode =
    typeof body.sourceMode === "string" && ["grounded", "tutor", "general"].includes(body.sourceMode)
      ? (body.sourceMode as SourceMode)
      : undefined;

  const difficulty =
    typeof body.difficulty === "string" && ["easy", "medium", "hard"].includes(body.difficulty)
      ? (body.difficulty as "easy" | "medium" | "hard")
      : undefined;

  return {
    message: typeof body.message === "string" ? body.message : typeof body.prompt === "string" ? body.prompt : "",
    conversationId,
    mode,
    sourceMode,
    subject: typeof body.subject === "string" ? body.subject.trim() : undefined,
    grade,
    textbookSeries: typeof body.textbookSeries === "string" ? body.textbookSeries : undefined,
    lessonId,
    topicTitle: typeof body.topicTitle === "string" ? body.topicTitle : null,
    ocrText: typeof body.ocrText === "string" ? body.ocrText : undefined,
    imageBase64: typeof body.imageBase64 === "string" ? body.imageBase64 : undefined,
    imageMimeType: typeof body.imageMimeType === "string" ? body.imageMimeType : undefined,
    difficulty,
  };
}

export async function tutorChatController(req: AuthenticatedRequest, res: Response): Promise<void> {
  const requestController = new AbortController();
  const abortOnDisconnect = () => {
    if (!res.writableEnded) {
      requestController.abort(new Error("CLIENT_DISCONNECTED"));
    }
  };
  res.once("close", abortOnDisconnect);

  try {
    const { authUser, supabase } = assertAuth(req);
    const input = parseTutorBody(req.body);
    const result = await runTutorChat(supabase, authUser.id, input, {
      useTutorModels: true,
      signal: requestController.signal,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    if (!requestController.signal.aborted) {
      sendError(res, err);
    }
  } finally {
    res.off("close", abortOnDisconnect);
  }
}

export async function tutorExplainController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const input = parseTutorBody(req.body);
    const result = await runTutorChat(supabase, authUser.id, {
      ...input,
      mode: "explain",
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendError(res, err);
  }
}

export async function tutorPracticeController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const input = parseTutorBody(req.body);
    const result = await runTutorChat(supabase, authUser.id, {
      ...input,
      mode: "practice",
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendError(res, err);
  }
}

export async function tutorPracticeVerifyController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const practiceId = typeof body.practiceId === "string" ? body.practiceId.trim() : "";
    if (!practiceId || !UUID_REGEX.test(practiceId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid practiceId is required.");
    }
    const studentAnswer = typeof body.answer === "string" ? body.answer : "";
    const result = await verifyPracticeAnswer(supabase, authUser.id, practiceId, studentAnswer);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendError(res, err);
  }
}

export async function tutorHintController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const question = typeof body.question === "string" ? body.question : typeof body.message === "string" ? body.message : "";
    const studentAttempt = typeof body.studentAttempt === "string" ? body.studentAttempt : undefined;
    const lessonId = typeof body.lessonId === "string" && UUID_REGEX.test(body.lessonId) ? body.lessonId : null;
    const result = await generateTutorHint(supabase, authUser.id, {
      question,
      studentAttempt,
      subject: typeof body.subject === "string" ? body.subject : undefined,
      grade: typeof body.grade === "number" ? body.grade : undefined,
      lessonId,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendError(res, err);
  }
}

export async function tutorFeedbackController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const feedbackType = typeof body.feedbackType === "string" ? body.feedbackType : "";
    if (!["helpful", "unclear", "too_hard", "too_easy", "incorrect_citation", "note"].includes(feedbackType)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid feedbackType.");
    }

    const conversationId =
      typeof body.conversationId === "string" && UUID_REGEX.test(body.conversationId) ? body.conversationId : null;
    const messageId =
      typeof body.messageId === "string" && UUID_REGEX.test(body.messageId) ? body.messageId : null;
    const topicId =
      typeof body.topicId === "string" && UUID_REGEX.test(body.topicId) ? body.topicId : null;

    const saved = await recordLearningFeedback(supabase, authUser.id, {
      conversationId,
      messageId,
      topicId,
      feedbackType: feedbackType as any,
      rating: typeof body.rating === "number" ? body.rating : null,
      comment: typeof body.comment === "string" ? body.comment : null,
      citationsUsed: Array.isArray(body.citationsUsed) ? body.citationsUsed : [],
    });

    res.status(201).json({ success: true, data: { feedback: saved } });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getTutorContextController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const subject = typeof req.query.subject === "string" ? req.query.subject : undefined;
    const grade = req.query.grade ? Number(req.query.grade) : undefined;
    const lessonId =
      typeof req.query.lessonId === "string" && UUID_REGEX.test(req.query.lessonId) ? req.query.lessonId : null;

    const context = await resolveStudentTutorContext(supabase, authUser.id, {
      subject,
      grade: Number.isInteger(grade) ? grade : undefined,
      lessonId,
    });
    res.status(200).json({ success: true, data: { context } });
  } catch (err) {
    sendError(res, err);
  }
}

export async function listTutorConversationsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const subjectId = typeof req.query.subject === "string" ? req.query.subject : undefined;
    const mode = typeof req.query.mode === "string" ? req.query.mode : undefined;
    const conversations = await listUserConversations(supabase, authUser.id, { subjectId, mode });
    res.status(200).json({ success: true, data: { conversations } });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getTutorConversationDetailController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid conversation ID is required.");
    }
    const isAdmin = authUser.appRole === "admin";
    const detail = await getConversationById(supabase, authUser.id, id, isAdmin);
    res.status(200).json({ success: true, data: detail });
  } catch (err) {
    sendError(res, err);
  }
}

export async function updateTutorConversationController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid conversation ID is required.");
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = await updateConversation(supabase, authUser.id, id, {
      title: typeof body.title === "string" ? body.title : undefined,
      mode:
        typeof body.mode === "string" && ["tutor", "socratic", "explain", "practice", "general"].includes(body.mode)
          ? (body.mode as TutorMode)
          : undefined,
      sourceMode:
        typeof body.sourceMode === "string" && ["grounded", "tutor", "general"].includes(body.sourceMode)
          ? (body.sourceMode as SourceMode)
          : undefined,
    });
    res.status(200).json({ success: true, data: { conversation: updated } });
  } catch (err) {
    sendError(res, err);
  }
}

export async function deleteTutorConversationController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid conversation ID is required.");
    }
    const isAdmin = authUser.appRole === "admin";
    const result = await deleteConversation(supabase, authUser.id, id, isAdmin);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    sendError(res, err);
  }
}
