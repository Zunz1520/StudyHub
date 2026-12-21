import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { createServer } from "http";
import { Server } from "socket.io";
import diagnosisRouter from "./server/diagnosis/routes";
import resourcesRouter from "./server/resources/routes";
import aiRouter from "./server/ai/routes";
import documentsRouter from "./server/documents/routes";
import systemRouter from "./server/system/routes";
import adminRouter from "./server/admin/routes";
import studentRouter from "./server/student/routes";
import learningRouter from "./server/learning/routes";
import { getAuthSessionController } from "./server/diagnosis/controller";
import {
  isDemoModeEnvironmentAllowed,
  isSupabaseAuthConfigured,
  requireSupabaseAuth,
  requireSupabaseAuthIfConfigured,
  validateSupabaseServerEnv,
  verifySupabaseAccessTokenDetailed,
  type AuthenticatedRequest,
} from "./server/middleware/auth";
import {
  extractBearerTokenFromRequest,
  issueDemoSessionToken,
  requireDemoSession,
  revokeDemoSessionToken,
  validateDemoCredentials,
  verifyDemoSessionToken,
  type DemoAuthenticatedRequest,
} from "./server/auth/demoAuth";
import { routeHybridAiRequest } from "./server/ai/hybridAiRouter";
import { GeminiServiceError } from "./server/ai/geminiService";
import { createRateLimiter } from "./server/middleware/rateLimit";
import {
  STUDYHUB_AI_MODEL,
  STUDYHUB_AI_RESPONSE_SCHEMA,
  buildStudyHubSystemInstruction,
  buildUntrustedDocumentsBlock,
  retrieveApprovedStudyChunks,
  validateAndSanitizeAiResponse,
  type StudyHubAiContext,
} from "./server/ai/studyhubAi";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));

const geminiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: "gemini",
});

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "auth",
});

// Non-secret runtime auth capability discovery endpoint
app.get("/api/auth/status", authRateLimiter, (_req, res) => {
  const validation = validateSupabaseServerEnv();
  res.status(200).json({
    success: true,
    data: {
      supabaseConfigured: validation.configured,
      configurationError: validation.configurationError,
      demoAllowed: isDemoModeEnvironmentAllowed(),
      keySupport: {
        serverAnonKeyType: validation.serverAnonKeyType,
        viteAnonKeyType: validation.viteAnonKeyType,
        serviceKeyType: validation.serviceKeyType,
        urlsMatch: validation.urlsMatch,
        supportedByBackendClient: validation.supportedByBackendClient,
      },
    },
  });
});

// Demo Authentication routes (strictly isolated from Supabase RBAC; never grants super_admin)
app.post("/api/auth/demo/login", authRateLimiter, (req, res) => {
  const { username, password } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
  };
  const check = validateDemoCredentials(username, password);
  if ("message" in check) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_DEMO_CREDENTIALS",
        message: check.message,
      },
    });
    return;
  }

  const { token, payload } = issueDemoSessionToken();
  res.status(200).json({
    success: true,
    data: {
      token,
      expiresAt: payload.exp * 1000,
      user: {
        id: payload.sub,
        username: payload.username,
        email: payload.email,
        role: payload.role,
        isDemo: true,
      },
    },
  });
});

app.get("/api/auth/demo/session", authRateLimiter, requireDemoSession, (req, res) => {
  const demoReq = req as DemoAuthenticatedRequest;
  res.status(200).json({
    success: true,
    data: {
      valid: true,
      user: demoReq.demoSession,
    },
  });
});

app.post("/api/auth/demo/logout", authRateLimiter, (req, res) => {
  const token = extractBearerTokenFromRequest(req);
  revokeDemoSessionToken(token);
  res.status(200).json({ success: true, data: { loggedOut: true } });
});

// Hybrid AI Router endpoint: Gemini live when configured + curriculum-filtered local fallback
app.post("/api/ai/hybrid", geminiRateLimiter, async (req, res) => {
  const token = extractBearerTokenFromRequest(req);
  const demoSession = verifyDemoSessionToken(token);
  const supabaseConfigured = isSupabaseAuthConfigured();

  // Require either a valid Demo session OR valid Supabase JWT (if Supabase configured) OR local unconfigured preview
  if (!demoSession && supabaseConfigured) {
    if (!token) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Vui lòng đăng nhập tài khoản Demo hoặc Supabase để sử dụng Hybrid AI.",
        },
      });
      return;
    }
    const verified = await verifySupabaseAccessTokenDetailed(token);
    if (!verified.ok) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Phiên đăng nhập không hợp lệ.",
        },
      });
      return;
    }
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const documentText =
    typeof body.documentText === "string" ? body.documentText.trim() : undefined;

  if (!prompt && !documentText) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Vui lòng nhập câu hỏi hoặc nội dung tài liệu.",
      },
    });
    return;
  }

  if (prompt.length > 8000 || (documentText && documentText.length > 20000)) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Nội dung yêu cầu vượt quá giới hạn ký tự cho phép.",
      },
    });
    return;
  }

  let response: Awaited<ReturnType<typeof routeHybridAiRequest>>;
  try {
    response = await routeHybridAiRequest({
      prompt: prompt || "Hãy tóm tắt tài liệu sau.",
      subject: typeof body.subject === "string" ? body.subject : undefined,
      grade: typeof body.grade === "number" ? body.grade : undefined,
      mode: typeof body.mode === "string" ? body.mode : undefined,
      sourceMode: typeof body.sourceMode === "string" ? body.sourceMode : undefined,
      lessonId: typeof body.lessonId === "string" ? body.lessonId : null,
      topicTitle: typeof body.topicTitle === "string" ? body.topicTitle : null,
      documentText,
      intentOverride:
        typeof body.intentOverride === "string"
          ? (body.intentOverride as any)
          : undefined,
    });
  } catch (err) {
    if (
      err instanceof GeminiServiceError &&
      err.category === "upstream_unavailable"
    ) {
      res.status(503).json({
        success: false,
        error: {
          code: "GEMINI_UNAVAILABLE",
          message: err.message,
        },
      });
      return;
    }
    throw err;
  }

  res.status(200).json({
    success: true,
    data: response,
  });
});

// Verified Supabase identity endpoint (derives identity strictly from Bearer JWT)
app.get("/api/auth/me", authRateLimiter, requireSupabaseAuth, getAuthSessionController);

// StudyHub 2.0 Knowledge Diagnosis API
app.use("/api/diagnosis", diagnosisRouter);

// StudyHub 2.0 External Learning Resources API
app.use("/api/learning-resources", resourcesRouter);

// StudyHub 2.0 AI Foundation API
app.use("/api/ai", aiRouter);

// StudyHub 2.0 Document Management API
app.use("/api/documents", documentsRouter);

// StudyHub 2.0 System Architecture & Status API
app.use("/api/system", systemRouter);

// StudyHub 2.0 Unified Admin Console API
app.use("/api/admin", adminRouter);

// StudyHub 2.0 Student Dashboard & Learning Analytics API
app.use("/api/student", studentRouter);

// StudyHub 2.0 Interactive Learning Experience API (Sprint 8)
app.use("/api/learning", learningRouter);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

interface ValidatedGeminiPayload {
  prompt: string;
  ocrText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  tutorMode: boolean;
  context?: StudyHubAiContext;
}

export function validateGeminiPayload(rawBody: unknown): ValidatedGeminiPayload {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new Error("VALIDATION_ERROR: Yêu cầu phải là một đối tượng JSON hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const ocrText = typeof body.ocrText === "string" ? body.ocrText.trim() : undefined;

  if (prompt.length > 12_000) {
    throw new Error("VALIDATION_ERROR: Nội dung câu hỏi vượt quá giới hạn 12.000 ký tự.");
  }
  if (ocrText && ocrText.length > 20_000) {
    throw new Error("VALIDATION_ERROR: Văn bản OCR vượt quá giới hạn 20.000 ký tự.");
  }

  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;
  if (body.imageBase64 !== undefined && body.imageBase64 !== null && body.imageBase64 !== "") {
    if (typeof body.imageBase64 !== "string" || body.imageBase64.length > 10_000_000) {
      throw new Error("VALIDATION_ERROR: Dữ liệu ảnh đính kèm không hợp lệ hoặc quá lớn.");
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(body.imageBase64)) {
      throw new Error("VALIDATION_ERROR: Định dạng Base64 của ảnh không hợp lệ.");
    }
    if (
      typeof body.imageMimeType !== "string" ||
      !ALLOWED_IMAGE_MIME_TYPES.has(body.imageMimeType.toLowerCase())
    ) {
      throw new Error("VALIDATION_ERROR: Định dạng MIME ảnh không được hỗ trợ.");
    }
    imageBase64 = body.imageBase64;
    imageMimeType = body.imageMimeType.toLowerCase();
  }

  if (!prompt && !ocrText && !imageBase64) {
    throw new Error("VALIDATION_ERROR: Vui lòng nhập câu hỏi hoặc đính kèm tài liệu/hình ảnh.");
  }

  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history) || body.history.length > 30) {
      throw new Error("VALIDATION_ERROR: Lịch sử trò chuyện không hợp lệ hoặc quá dài.");
    }
    for (const item of body.history) {
      if (
        !item ||
        typeof item !== "object" ||
        (item.role !== "user" && item.role !== "assistant") ||
        typeof item.content !== "string" ||
        item.content.length > 12_000
      ) {
        throw new Error("VALIDATION_ERROR: Phần tử trong lịch sử trò chuyện không hợp lệ.");
      }
      history.push({ role: item.role, content: item.content });
    }
  }

  if (body.tutorMode !== undefined && typeof body.tutorMode !== "boolean") {
    throw new Error("VALIDATION_ERROR: Tham số tutorMode phải là giá trị boolean.");
  }
  const tutorMode = body.tutorMode === true;

  let context: StudyHubAiContext | undefined;
  if (body.context !== undefined && body.context !== null) {
    if (typeof body.context !== "object" || Array.isArray(body.context)) {
      throw new Error("VALIDATION_ERROR: Ngữ cảnh học tập (context) không hợp lệ.");
    }
    const rawCtx = body.context as Record<string, unknown>;
    const parsedCtx: StudyHubAiContext = {};

    if (rawCtx.subject !== undefined) {
      if (typeof rawCtx.subject !== "string" || rawCtx.subject.trim().length > 80) {
        throw new Error("VALIDATION_ERROR: Tên môn học trong context không hợp lệ.");
      }
      if (rawCtx.subject.trim()) parsedCtx.subject = rawCtx.subject.trim();
    }
    if (rawCtx.grade !== undefined) {
      if (
        typeof rawCtx.grade !== "number" ||
        !Number.isInteger(rawCtx.grade) ||
        rawCtx.grade < 6 ||
        rawCtx.grade > 12
      ) {
        throw new Error("VALIDATION_ERROR: Khối lớp trong context phải từ lớp 6 đến lớp 12.");
      }
      parsedCtx.grade = rawCtx.grade;
    }
    if (rawCtx.textbookSeries !== undefined) {
      if (
        typeof rawCtx.textbookSeries !== "string" ||
        rawCtx.textbookSeries.trim().length > 120
      ) {
        throw new Error("VALIDATION_ERROR: Bộ sách trong context không hợp lệ.");
      }
      if (rawCtx.textbookSeries.trim()) {
        parsedCtx.textbookSeries = rawCtx.textbookSeries.trim();
      }
    }
    if (rawCtx.topicTitle !== undefined) {
      if (
        typeof rawCtx.topicTitle !== "string" ||
        rawCtx.topicTitle.trim().length > 200
      ) {
        throw new Error("VALIDATION_ERROR: Tên chủ đề trong context không hợp lệ.");
      }
      if (rawCtx.topicTitle.trim()) {
        parsedCtx.topicTitle = rawCtx.topicTitle.trim();
      }
    }
    context = parsedCtx;
  }

  return { prompt, ocrText, imageBase64, imageMimeType, history, tutorMode, context };
}

// Helper to initialize Gemini client safely
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    throw new Error(
      "GEMINI_API_KEY chưa được cấu hình trên máy chủ! Vui lòng làm theo hướng dẫn sau:\n\n" +
      "1. Nhấp vào **Settings** (biểu tượng Bánh răng ở góc trên/phải bên cạnh thanh menu) của AI Studio.\n" +
      "2. Chọn tab **Secrets** hoặc **Environment Variables**.\n" +
      "3. Thêm một biến mới với tên là `GEMINI_API_KEY`.\n" +
      "4. Dán mã API Key hợp lệ của bạn từ Google AI Studio vào đó và nhấn **Save**.\n" +
      "5. Hệ thống sẽ tự động khởi động lại dịch vụ với kết nối AI đã sẵn sàng!"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// API Route for Gemini Study Assistant (authenticated when Supabase is configured, rate-limited & validated)
app.post(
  "/api/gemini/generate",
  geminiRateLimiter,
  requireSupabaseAuthIfConfigured,
  async (req, res) => {
    try {
      const {
        prompt,
        ocrText,
        imageBase64,
        imageMimeType,
        history,
        tutorMode,
        context,
      } = validateGeminiPayload(req.body);

      const ai = getGeminiClient();

      // Retrieve ONLY verified, active curriculum chunks from Supabase (untrusted data block)
      const authReq = req as AuthenticatedRequest;
      const retrievalQuery = [prompt, ocrText].filter(Boolean).join(" ");
      const approvedChunks = await retrieveApprovedStudyChunks(
        authReq.supabaseUserClient ?? null,
        {
          queryText: retrievalQuery,
          context,
        }
      );

      const systemInstruction = buildStudyHubSystemInstruction({
        tutorMode,
        context,
        hasApprovedDocuments: approvedChunks.length > 0,
      });
      const untrustedDocumentsBlock = buildUntrustedDocumentsBlock(approvedChunks);

      const contents: Array<{
        role: "user" | "model";
        parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        >;
      }> = [];

      for (const msg of history) {
        contents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content }],
        });
      }

      const userTextSegments: string[] = [untrustedDocumentsBlock];

      if (ocrText) {
        userTextSegments.push(
          [
            "<STUDENT_OCR_DATA_ONLY>",
            ocrText,
            "</STUDENT_OCR_DATA_ONLY>",
          ].join("\n")
        );
      }

      userTextSegments.push(
        prompt ||
          "Hãy phân tích đề bài đính kèm, giải thích rõ bản chất và các bước thực hiện."
      );

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: userTextSegments.join("\n\n") }];

      if (imageBase64 && imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64,
          },
        });
      }

      contents.push({
        role: "user",
        parts,
      });

      const response = await ai.models.generateContent({
        model: STUDYHUB_AI_MODEL,
        contents,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: STUDYHUB_AI_RESPONSE_SCHEMA,
        },
      });

      const validatedResponse = validateAndSanitizeAiResponse(
        response?.text ?? "",
        approvedChunks
      );

      res.json({
        ...validatedResponse,
        tutorMode,
        retrievedChunkCount: approvedChunks.length,
        text: validatedResponse.answer,
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);

      let statusCode = 500;
      let errorMessage = error.message || "Đã xảy ra lỗi không xác định khi kết nối với máy chủ AI.";

      if (errorMessage.startsWith("VALIDATION_ERROR:")) {
        statusCode = 400;
        errorMessage = errorMessage.replace(/^VALIDATION_ERROR:\s*/, "");
      } else if (errorMessage.includes("GEMINI_API_KEY") || errorMessage.includes("API_KEY")) {
        statusCode = 400;
      } else if (
        errorMessage.toLowerCase().includes("quota") ||
        errorMessage.toLowerCase().includes("rate limit") ||
        errorMessage.toLowerCase().includes("exhausted")
      ) {
        errorMessage =
          "⚠️ **Lỗi giới hạn lượt gọi (Quota/Rate Limit):** API Key của bạn đã vượt quá giới hạn gọi miễn phí trong phút này. Vui lòng đợi khoảng 1 phút rồi thử gửi lại câu hỏi!";
        statusCode = 429;
      } else if (
        errorMessage.toLowerCase().includes("api key not valid") ||
        errorMessage.toLowerCase().includes("invalid api key") ||
        errorMessage.toLowerCase().includes("invalid key")
      ) {
        errorMessage =
          "❌ **API Key không hợp lệ:** Khóa `GEMINI_API_KEY` bạn cung cấp trong Settings không chính xác hoặc đã bị vô hiệu hóa. Vui lòng kiểm tra và thiết lập khóa mới.";
        statusCode = 401;
      }

      res.status(statusCode).json({ error: errorMessage });
    }
  }
);

function isAllowedSocketOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const configuredAppUrl = (process.env.APP_URL || "").trim();
  if (configuredAppUrl && configuredAppUrl !== "MY_APP_URL" && origin === configuredAppUrl) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return true;
    }
    if (parsed.protocol === "https:" && parsed.hostname.endsWith(".run.app")) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function isValidRoomId(roomId: unknown): roomId is string {
  return typeof roomId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(roomId);
}

function isSafeTrackUrl(trackUrl: unknown): trackUrl is string {
  if (typeof trackUrl !== "string" || trackUrl.length > 512) return false;
  try {
    const parsed = new URL(trackUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// Setup Vite middleware for development or serve built files for production
async function setupApp() {
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedSocketOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error("Origin not allowed"));
        }
      },
      methods: ["GET", "POST"],
    },
  });

  // Authenticate Socket.io connections via Supabase JWT or Demo session token
  io.use(async (socket, next) => {
    const isDemo =
      process.env.APP_MODE === "demo" ||
      !isDemoModeEnvironmentAllowed() === false;

    const token =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token.trim()
        : "";

    if (token) {
      const demoUser = verifyDemoSessionToken(token);
      if (demoUser) {
        socket.data.userId = demoUser.sub;
        next();
        return;
      }
    }

    if (isDemo) {
      socket.data.userId = "demo-user-id";
      next();
      return;
    }

    const validation = validateSupabaseServerEnv();
    if (validation.partialOrMalformed || validation.configurationError) {
      next(new Error("SUPABASE_NOT_CONFIGURED"));
      return;
    }
    if (!validation.configured) {
      socket.data.userId = null;
      next();
      return;
    }

    if (!token) {
      next(new Error("UNAUTHORIZED"));
      return;
    }

    try {
      const verified = await verifySupabaseAccessTokenDetailed(token);
      if (verified.ok === false) {
        next(new Error(verified.reason));
        return;
      }
      socket.data.userId = verified.authUser.id;
      next();
    } catch {
      next(new Error("AUTH_VERIFICATION_FAILED"));
    }
  });

  // Track room music states and host ownership in memory
  interface RoomMusicState {
    hostIdentity: string;
    currentTrackUrl: string | null;
    isPlaying: boolean;
    trackProgress: number;
    lastUpdated: number;
  }
  const roomMusicStates = new Map<string, RoomMusicState>();

  io.on("connection", (socket) => {
    let currentRoom: string | null = null;
    const actorIdentity =
      typeof socket.data.userId === "string" && socket.data.userId
        ? `user:${socket.data.userId}`
        : `socket:${socket.id}`;

    socket.on("join-room", (roomId: unknown) => {
      if (!isValidRoomId(roomId)) return;
      if (currentRoom) {
        socket.leave(currentRoom);
      }
      currentRoom = roomId;
      socket.join(roomId);

      let state = roomMusicStates.get(roomId);
      if (!state) {
        state = {
          hostIdentity: actorIdentity,
          currentTrackUrl: null,
          isPlaying: false,
          trackProgress: 0,
          lastUpdated: Date.now(),
        };
        roomMusicStates.set(roomId, state);
      } else {
        let currentProgress = state.trackProgress;
        if (state.isPlaying) {
          const elapsedSecs = Math.floor((Date.now() - state.lastUpdated) / 1000);
          currentProgress += elapsedSecs;
        }
        socket.emit("sync-music", {
          trackUrl: state.currentTrackUrl,
          isPlaying: state.isPlaying,
          progress: currentProgress,
        });
      }
    });

    socket.on("host-play-music", (payload: { roomId?: unknown; trackUrl?: unknown; progress?: unknown }) => {
      if (!payload || !isValidRoomId(payload.roomId) || !isSafeTrackUrl(payload.trackUrl)) return;
      const progress =
        typeof payload.progress === "number" && Number.isFinite(payload.progress) && payload.progress >= 0
          ? payload.progress
          : 0;
      const existing = roomMusicStates.get(payload.roomId);
      if (existing && existing.hostIdentity !== actorIdentity) {
        return;
      }

      roomMusicStates.set(payload.roomId, {
        hostIdentity: existing?.hostIdentity ?? actorIdentity,
        currentTrackUrl: payload.trackUrl,
        isPlaying: true,
        trackProgress: progress,
        lastUpdated: Date.now(),
      });
      socket.to(payload.roomId).emit("play-music", { trackUrl: payload.trackUrl, progress });
    });

    socket.on("host-pause-music", (payload: { roomId?: unknown }) => {
      if (!payload || !isValidRoomId(payload.roomId)) return;
      const state = roomMusicStates.get(payload.roomId);
      if (!state || state.hostIdentity !== actorIdentity) return;

      const elapsedSecs = state.isPlaying
        ? Math.floor((Date.now() - state.lastUpdated) / 1000)
        : 0;
      state.isPlaying = false;
      state.trackProgress += Math.max(0, elapsedSecs);
      state.lastUpdated = Date.now();
      socket.to(payload.roomId).emit("pause-music");
    });

    socket.on("host-change-track", (payload: { roomId?: unknown; trackUrl?: unknown }) => {
      if (!payload || !isValidRoomId(payload.roomId) || !isSafeTrackUrl(payload.trackUrl)) return;
      const existing = roomMusicStates.get(payload.roomId);
      if (existing && existing.hostIdentity !== actorIdentity) return;

      roomMusicStates.set(payload.roomId, {
        hostIdentity: existing?.hostIdentity ?? actorIdentity,
        currentTrackUrl: payload.trackUrl,
        isPlaying: true,
        trackProgress: 0,
        lastUpdated: Date.now(),
      });
      socket.to(payload.roomId).emit("change-track", { trackUrl: payload.trackUrl });
    });

    socket.on("disconnect", () => {
      if (currentRoom) {
        socket.leave(currentRoom);
      }
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running at http://localhost:${PORT}`);
    console.log(`🔌 WebSockets/Socket.io service initialized and listening on port ${PORT}`);
  });
}

// Allow importing validateGeminiPayload in tests without starting the server listener
if (process.env.STUDYHUB_DISABLE_SERVER_START !== "1") {
  setupApp();
}
