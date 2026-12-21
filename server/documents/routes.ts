import { Router } from "express";
import multer from "multer";
import { requireRole, requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  approveDocumentController,
  deleteDocumentController,
  getDocumentDetailController,
  getDocumentExtractionController,
  getDocumentStatusController,
  getDocumentViewController,
  getIngestionJobController,
  listDocumentsController,
  processDocumentController,
  rejectDocumentController,
  revokeDocumentController,
  uploadDocumentController,
  uploadDocumentTextController,
} from "./controller";
import {
  processDocumentEmbeddingController,
  getDocumentChunksController,
  getRagStatsController,
} from "./embeddingController";

const documentsRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 22 * 1024 * 1024, // 22 MB limit
  },
});

const docRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 50,
  keyPrefix: "documents",
});

documentsRouter.use(requireSupabaseAuth);
documentsRouter.use(docRateLimiter);

documentsRouter.get("/", listDocumentsController);
documentsRouter.post("/upload", upload.single("file"), uploadDocumentController);
documentsRouter.post("/upload-text", uploadDocumentTextController);
documentsRouter.get("/:id/view", getDocumentViewController);
documentsRouter.get(
  "/rag-stats",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer", "content_manager"),
  getRagStatsController
);
documentsRouter.get("/:id", getDocumentDetailController);
documentsRouter.get("/:id/status", getDocumentStatusController);
documentsRouter.delete("/:id", deleteDocumentController);

// Sprint 2 / Step 2: Document Processing & Extraction Routes
documentsRouter.post(
  "/:id/process",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer", "content_manager"),
  processDocumentController
);
documentsRouter.get("/:id/extraction", getDocumentExtractionController);
documentsRouter.get(
  "/jobs/:jobId",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer", "content_manager"),
  getIngestionJobController
);

// Sprint 3: Hybrid RAG Embedding Routes
documentsRouter.post(
  "/:id/embed",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer", "content_manager"),
  processDocumentEmbeddingController
);
documentsRouter.get("/:id/chunks", getDocumentChunksController);

// Administrative approval workflows
documentsRouter.post(
  "/:id/approve",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer"),
  approveDocumentController
);
documentsRouter.post(
  "/:id/reject",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer"),
  rejectDocumentController
);
documentsRouter.post(
  "/:id/revoke",
  requireRole("super_admin", "admin", "content_reviewer", "reviewer"),
  revokeDocumentController
);

documentsRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Document endpoint not found.",
    },
  });
});

export default documentsRouter;
