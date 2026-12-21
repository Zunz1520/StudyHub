import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { getActiveSystemPrompt } from "./promptManager";
import { callGeminiStructuredChat } from "./geminiService";
import { canonicalizeSubject } from "../learning/subjectTaxonomy";
import {
  createConversation,
  deleteConversation,
  getConversationById,
  listUserConversations,
  storeMessage,
} from "./conversationService";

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

  console.error("Unexpected AI chat controller error:", err);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred while processing the AI request.",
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function chatController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Request body must be a valid JSON object.");
    }

    const body = req.body as Record<string, unknown>;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Message content is required.");
    }
    if (message.length > 12_000) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Message exceeds 12,000 character limit.");
    }

    let conversationId =
      body.conversationId !== undefined && body.conversationId !== null && body.conversationId !== ""
        ? String(body.conversationId).trim()
        : null;

    if (conversationId && !UUID_REGEX.test(conversationId)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "conversationId must be a valid UUID.");
    }

    const rawSubject =
      typeof body.subject === "string"
        ? body.subject.trim()
        : typeof body.subjectId === "string"
          ? body.subjectId.trim()
          : "";
    const subjectId = canonicalizeSubject(rawSubject) || rawSubject;
    const grade =
      typeof body.grade === "number" && Number.isInteger(body.grade) && body.grade >= 6 && body.grade <= 12
        ? body.grade
        : null;
    const mode = typeof body.mode === "string" ? body.mode.trim() : "general";

    let conversation: any;
    let historyMessages: any[] = [];

    if (conversationId) {
      // Verify conversation ownership
      const result = await getConversationById(supabase, authUser.id, conversationId);
      conversation = result.conversation;
      historyMessages = result.messages;
    } else {
      // Create new conversation
      const generatedTitle = message.length > 40 ? `${message.substring(0, 38)}...` : message;
      conversation = await createConversation(supabase, authUser.id, {
        title: generatedTitle,
        subjectId: subjectId || undefined,
        grade,
      });
      conversationId = conversation.id;
    }

    // Save user message
    await storeMessage(supabase, conversationId, "user", message);

    // Load active system prompt
    const systemInstruction = await getActiveSystemPrompt(supabase, {
      subject: subjectId,
      grade,
      textbookSeries: "GDPT 2018 – Kết nối tri thức",
    });

    // Build Gemini contents history
    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
    for (const m of historyMessages) {
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      });
    }
    contents.push({
      role: "user",
      parts: [{ text: message }],
    });

    // Call Gemini
    const rawAiText = await callGeminiStructuredChat({
      systemInstruction,
      contents,
    });

    // Parse structured JSON response or wrap safely
    let structuredAnswer = rawAiText;
    let evidenceStatus = "no_sources";
    let answerType = "supplementary";
    let sourceReferences: any[] = [];
    let relatedTopics: string[] = [];
    let suggestedQuestion: string | null = null;

    try {
      const cleaned = rawAiText.trim();
      const match = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      const jsonParsed = JSON.parse(match ? match[1] : cleaned);
      if (jsonParsed && typeof jsonParsed === "object") {
        structuredAnswer = typeof jsonParsed.answer === "string" ? jsonParsed.answer : rawAiText;
        evidenceStatus = jsonParsed.evidenceStatus || "no_sources";
        answerType = jsonParsed.answerType || "supplementary";
        sourceReferences = Array.isArray(jsonParsed.sourceReferences) ? jsonParsed.sourceReferences : [];
        relatedTopics = Array.isArray(jsonParsed.relatedTopics) ? jsonParsed.relatedTopics : [];
        suggestedQuestion = typeof jsonParsed.suggestedQuestion === "string" ? jsonParsed.suggestedQuestion : null;
      }
    } catch {
      // If model returned plain text markdown instead of strict JSON, treat answer as plain text
      structuredAnswer = rawAiText;
    }

    // Save assistant message
    await storeMessage(supabase, conversationId, "assistant", structuredAnswer);

    res.status(200).json({
      success: true,
      data: {
        conversationId,
        answer: structuredAnswer,
        evidenceStatus,
        answerType,
        sourceReferences,
        relatedTopics,
        suggestedQuestion,
        mode,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function listConversationsController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const conversations = await listUserConversations(supabase, authUser.id);
    res.status(200).json({
      success: true,
      data: { conversations },
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function getConversationDetailController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid conversation ID is required.");
    }
    const detail = await getConversationById(supabase, authUser.id, id);
    res.status(200).json({
      success: true,
      data: detail,
    });
  } catch (err) {
    sendError(res, err);
  }
}

export async function deleteConversationController(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { authUser, supabase } = assertAuth(req);
    const id = req.params.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Valid conversation ID is required.");
    }
    const result = await deleteConversation(supabase, authUser.id, id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    sendError(res, err);
  }
}
