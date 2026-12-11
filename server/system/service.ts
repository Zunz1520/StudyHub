import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseAuthConfigured } from "../middleware/auth";
import { STUDYHUB_AI_MODEL } from "../ai/studyhubAi";

export type ServiceHealthLevel = "HEALTHY" | "DEGRADED" | "UNAVAILABLE" | "UNKNOWN";

export interface ServiceProbeResult {
  key: string;
  name: string;
  status: ServiceHealthLevel;
  latencyMs: number | null;
  summary: string;
  checkedAt: string;
}

export interface ModuleStatusInfo {
  moduleName: string;
  category: "core" | "learning" | "ai" | "administration";
  status: "implemented" | "partially_implemented" | "scaffolded" | "planned" | "blocked";
  description: string;
  endpointsOrTables: string[];
  notes?: string;
}

export async function getLiveSystemHealth(supabase: SupabaseClient | null): Promise<{
  overallStatus: ServiceHealthLevel;
  services: ServiceProbeResult[];
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  const services: ServiceProbeResult[] = [];

  // 1. Express API Runtime
  services.push({
    key: "api",
    name: "StudyHub API Server",
    status: "HEALTHY",
    latencyMs: 1,
    summary: `Express runtime hoạt động bình thường (Uptime ${Math.floor(process.uptime())}s).`,
    checkedAt,
  });

  // 2. Database (Supabase PostgreSQL)
  if (!supabase || !isSupabaseAuthConfigured()) {
    services.push({
      key: "database",
      name: "Supabase PostgreSQL",
      status: "UNAVAILABLE",
      latencyMs: null,
      summary: "Chưa cấu hình biến môi trường kết nối Supabase trên máy chủ.",
      checkedAt,
    });
  } else {
    const dbStart = Date.now();
    try {
      const { error } = await supabase.from("curricula").select("id", { head: true, count: "exact" });
      const latency = Date.now() - dbStart;
      if (error) {
        services.push({
          key: "database",
          name: "Supabase PostgreSQL",
          status: "DEGRADED",
          latencyMs: latency,
          summary: "Kết nối PostgreSQL phản hồi lỗi truy vấn schema.",
          checkedAt,
        });
      } else {
        services.push({
          key: "database",
          name: "Supabase PostgreSQL",
          status: latency > 1500 ? "DEGRADED" : "HEALTHY",
          latencyMs: latency,
          summary: `Kết nối PostgreSQL ổn định (${latency}ms).`,
          checkedAt,
        });
      }
    } catch {
      services.push({
        key: "database",
        name: "Supabase PostgreSQL",
        status: "UNAVAILABLE",
        latencyMs: Date.now() - dbStart,
        summary: "Không thể kết nối tới Supabase PostgreSQL.",
        checkedAt,
      });
    }
  }

  // 3. Supabase Storage
  if (!supabase) {
    services.push({
      key: "storage",
      name: "Private Document Storage",
      status: "UNKNOWN",
      latencyMs: null,
      summary: "Không có phiên kết nối quản trị để kiểm tra bucket lưu trữ.",
      checkedAt,
    });
  } else {
    const stStart = Date.now();
    try {
      const { data: files, error } = await supabase.storage
        .from("studyhub-private-docs")
        .list("uploads", { limit: 1 });
      const latency = Date.now() - stStart;
      if (error) {
        services.push({
          key: "storage",
          name: "Private Document Storage",
          status: "DEGRADED",
          latencyMs: latency,
          summary: "Bucket tài liệu riêng tư chưa khả dụng hoặc hạn chế quyền truy cập.",
          checkedAt,
        });
      } else {
        services.push({
          key: "storage",
          name: "Private Document Storage",
          status: "HEALTHY",
          latencyMs: latency,
          summary: `Bucket studyhub-private-docs sẵn sàng (${Array.isArray(files) ? files.length : 0} mục mẫu).`,
          checkedAt,
        });
      }
    } catch {
      services.push({
        key: "storage",
        name: "Private Document Storage",
        status: "UNAVAILABLE",
        latencyMs: Date.now() - stStart,
        summary: "Không thể truy cập dịch vụ Supabase Storage.",
        checkedAt,
      });
    }
  }

  // 4. Gemini API Configuration & Model Readiness (no secret exposure)
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const hasValidGeminiKey = Boolean(geminiKey && geminiKey !== "MY_GEMINI_API_KEY");
  services.push({
    key: "gemini",
    name: "Gemini AI Service",
    status: hasValidGeminiKey ? "HEALTHY" : "UNAVAILABLE",
    latencyMs: null,
    summary: hasValidGeminiKey
      ? `Đã cấu hình khóa máy chủ cho model ${STUDYHUB_AI_MODEL}.`
      : "Chưa cấu hình khóa GEMINI_API_KEY trên máy chủ.",
    checkedAt,
  });

  // 5. Embedding Provider
  const embeddingModel = (process.env.EMBEDDING_MODEL || "text-embedding-004").trim();
  if (!hasValidGeminiKey) {
    services.push({
      key: "embedding",
      name: "Embedding Provider",
      status: "UNAVAILABLE",
      latencyMs: null,
      summary: `Không thể tạo vector (${embeddingModel}) vì thiếu cấu hình GEMINI_API_KEY.`,
      checkedAt,
    });
  } else {
    services.push({
      key: "embedding",
      name: "Embedding Provider",
      status: embeddingModel === "text-embedding-004" ? "DEGRADED" : "HEALTHY",
      latencyMs: null,
      summary:
        embeddingModel === "text-embedding-004"
          ? `Model mặc định ${embeddingModel} có thể gặp lỗi 404 tùy API endpoint; kiểm tra khi chạy chunk embedding.`
          : `Model embedding ${embeddingModel} đã cấu hình.`,
      checkedAt,
    });
  }

  // 6. Document Processing & RAG Service
  if (!supabase) {
    services.push({
      key: "rag",
      name: "Hybrid RAG & Ingestion Pipeline",
      status: "UNKNOWN",
      latencyMs: null,
      summary: "Chưa kiểm tra được trạng thái pipeline do thiếu kết nối DB.",
      checkedAt,
    });
  } else {
    const ragStart = Date.now();
    try {
      const [{ count: failedJobs }, { count: completedChunks }] = await Promise.all([
        supabase
          .from("document_ingestion_jobs")
          .select("id", { head: true, count: "exact" })
          .eq("status", "failed"),
        supabase
          .from("document_chunks")
          .select("id", { head: true, count: "exact" })
          .eq("embedding_status", "completed"),
      ]);
      const latency = Date.now() - ragStart;
      const failedCount = failedJobs ?? 0;
      const chunkCount = completedChunks ?? 0;
      services.push({
        key: "rag",
        name: "Hybrid RAG & Ingestion Pipeline",
        status: failedCount > 5 ? "DEGRADED" : "HEALTHY",
        latencyMs: latency,
        summary: `${chunkCount} chunk đã lập chỉ mục; ${failedCount} job xử lý lỗi cần theo dõi.`,
        checkedAt,
      });
    } catch {
      services.push({
        key: "rag",
        name: "Hybrid RAG & Ingestion Pipeline",
        status: "DEGRADED",
        latencyMs: Date.now() - ragStart,
        summary: "Không thể đọc bảng document_chunks hoặc document_ingestion_jobs.",
        checkedAt,
      });
    }
  }

  const hasUnavailable = services.some((s) => s.status === "UNAVAILABLE");
  const hasDegraded = services.some((s) => s.status === "DEGRADED");
  const overallStatus: ServiceHealthLevel = hasUnavailable
    ? "DEGRADED"
    : hasDegraded
      ? "DEGRADED"
      : "HEALTHY";

  return {
    overallStatus,
    services,
    checkedAt,
  };
}

export async function getSystemArchitectureStatus(supabase: SupabaseClient) {
  const modules: ModuleStatusInfo[] = [
    {
      moduleName: "Authentication & Authorization",
      category: "core",
      status: "implemented",
      description:
        "Supabase Auth JWT verification, 6-tier RBAC (super_admin, admin, content_manager, reviewer, teacher, student), protected routes.",
      endpointsOrTables: ["/api/auth/me", "public.profiles", "public.user_roles", "public.has_diagnosis_role"],
    },
    {
      moduleName: "User Management & Profiles",
      category: "core",
      status: "implemented",
      description: "User listing, search, account lifecycle status, and role governance.",
      endpointsOrTables: ["/api/admin/users", "/api/admin/roles", "public.profiles", "public.user_roles"],
    },
    {
      moduleName: "Dashboard & Learning Overview",
      category: "core",
      status: "implemented",
      description: "Student diagnostic overview and unified Admin overview metrics.",
      endpointsOrTables: ["/api/diagnosis/summary", "/api/admin/overview"],
    },
    {
      moduleName: "Curriculum & Knowledge Tree Management",
      category: "learning",
      status: "implemented",
      description:
        "Subjects, grades (6-12), GDPT 2018 curricula, chapters, lessons, prerequisites, cycle prevention & dependency-safe deletion.",
      endpointsOrTables: ["/api/admin/curriculum", "public.curricula", "public.knowledge_nodes"],
    },
    {
      moduleName: "Document Management & Ingestion",
      category: "learning",
      status: "implemented",
      description:
        "Private Supabase Storage upload, PDF/DOCX/TXT extraction, approval/rejection/revocation synced with Hybrid RAG & history.",
      endpointsOrTables: ["/api/documents", "/api/admin/documents", "public.document_status_history"],
    },
    {
      moduleName: "Question Bank & Assessments",
      category: "learning",
      status: "implemented",
      description:
        "Server-isolated answer keys, revision tracking, AI-origin draft gating, and authoritative backend grading.",
      endpointsOrTables: ["/api/admin/questions", "/api/diagnosis/submit", "public.question_revisions"],
    },
    {
      moduleName: "Hybrid RAG & AI Tutor Engine",
      category: "ai",
      status: "implemented",
      description:
        "pgvector + PostgreSQL FTS RRF retrieval, Socratic/Tutor/Explain/Practice modes, citation enforcement, and prompt governance.",
      endpointsOrTables: ["/api/ai/chat", "/api/ai/practice", "/api/admin/ai", "public.ai_prompt_versions"],
    },
    {
      moduleName: "Audit Logs & System Health",
      category: "administration",
      status: "implemented",
      description: "Append-only sanitized audit log trail, non-secret AI settings, and live multi-service monitoring.",
      endpointsOrTables: ["/api/admin/audit", "/api/admin/system", "public.audit_logs", "public.ai_system_settings"],
    },
  ];

  const liveHealth = await getLiveSystemHealth(supabase);

  return {
    platform: "StudyHub 2.0",
    curriculum: "GDPT 2018 - Kết nối tri thức (Physics Grade 10 Pilot)",
    overallHealth: liveHealth.overallStatus,
    services: liveHealth.services,
    totalModules: modules.length,
    implementedCount: modules.filter((m) => m.status === "implemented").length,
    partiallyImplementedCount: modules.filter((m) => m.status === "partially_implemented").length,
    scaffoldedCount: modules.filter((m) => m.status === "scaffolded").length,
    modules,
    generatedAt: new Date().toISOString(),
  };
}
