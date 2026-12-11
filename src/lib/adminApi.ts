import { apiFetch, isAuthApiError } from "./apiClient";
import { getValidAccessToken } from "./supabase";
import type { UserRole } from "../types/diagnosis";

export type OverviewRange = "7d" | "30d" | "all";

export interface AuthMeSummary {
  user: {
    id: string;
    email: string | null;
    app_role: UserRole;
    is_staff?: boolean;
    permissions?: Record<string, string[]>;
  };
  profile: Record<string, any> | null;
}

async function adminFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  return apiFetch<T>(path, {
    ...init,
    requireAuth: true,
    defaultErrorMessage: "Yêu cầu quản trị thất bại.",
  });
}

export const adminApi = {
  getAuthMeStrict: (): Promise<AuthMeSummary> =>
    apiFetch<AuthMeSummary>("/api/auth/me", {
      requireAuth: true,
      defaultErrorMessage: "Không thể xác minh quyền tài khoản.",
    }),

  getAuthMe: async (): Promise<AuthMeSummary | null> => {
    const token = await getValidAccessToken();
    if (!token) return null;
    try {
      return await apiFetch<AuthMeSummary>("/api/auth/me", {
        requireAuth: true,
      });
    } catch (err) {
      if (isAuthApiError(err)) return null;
      return null;
    }
  },

  getOverview: (range: OverviewRange = "30d") =>
    adminFetch(`/api/admin/overview?range=${encodeURIComponent(range)}`),

  listUsers: (params: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.role && params.role !== "all") qs.set("role", params.role);
    if (params.status && params.status !== "all") qs.set("status", params.status);
    qs.set("page", String(params.page ?? 1));
    qs.set("pageSize", String(params.pageSize ?? 15));
    return adminFetch(`/api/admin/users?${qs.toString()}`);
  },

  getUserDetail: (id: string) => adminFetch(`/api/admin/users/${id}`),

  updateUser: (
    id: string,
    payload: {
      full_name?: string;
      account_status?: "active" | "suspended" | "locked" | "pending";
      status_reason?: string | null;
    }
  ) =>
    adminFetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getRolesMatrix: () => adminFetch("/api/admin/roles"),

  assignUserRole: (id: string, role: string, reason?: string) =>
    adminFetch(`/api/admin/users/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role, reason }),
    }),

  getCurriculumOverview: () => adminFetch("/api/admin/curriculum"),

  createCurriculum: (payload: Record<string, any>) =>
    adminFetch("/api/admin/curriculum", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCurriculum: (id: string, payload: Record<string, any>) =>
    adminFetch(`/api/admin/curriculum/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getCurriculumNodes: (id: string) => adminFetch(`/api/admin/curriculum/${id}/nodes`),

  createNode: (payload: Record<string, any>) =>
    adminFetch("/api/admin/curriculum/nodes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateNode: (id: string, payload: Record<string, any>) =>
    adminFetch(`/api/admin/curriculum/nodes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteNodeSafely: (id: string) =>
    adminFetch(`/api/admin/curriculum/nodes/${id}`, {
      method: "DELETE",
    }),

  getSubjectReadiness: () => adminFetch("/api/admin/subjects/readiness"),

  listDocuments: (params: {
    search?: string;
    permission_status?: string;
    processing_status?: string;
    subject?: string;
    grade?: number;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.permission_status && params.permission_status !== "all") {
      qs.set("permission_status", params.permission_status);
    }
    if (params.processing_status && params.processing_status !== "all") {
      qs.set("processing_status", params.processing_status);
    }
    if (params.subject && params.subject !== "all") {
      qs.set("subject", params.subject);
    }
    if (typeof params.grade === "number" && params.grade >= 6 && params.grade <= 12) {
      qs.set("grade", String(params.grade));
    }
    qs.set("page", String(params.page ?? 1));
    qs.set("pageSize", String(params.pageSize ?? 15));
    return adminFetch(`/api/admin/documents?${qs.toString()}`);
  },

  getDocumentDetail: (id: string) => adminFetch(`/api/admin/documents/${encodeURIComponent(id)}`),

  uploadDocumentFile: (formData: FormData) =>
    adminFetch("/api/admin/documents/upload", {
      method: "POST",
      body: formData,
    }),

  uploadDocumentText: (payload: {
    title: string;
    description?: string | null;
    subject: string;
    grade: number;
    textbook_series?: string | null;
    source_type?: string;
    rights_basis?: string;
    content_text: string;
    curriculum_id?: string | null;
    chapter_id?: string | null;
    lesson_id?: string | null;
  }) =>
    adminFetch("/api/admin/documents/text", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateDocumentExtraction: (id: string, normalizedText: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/extraction`, {
      method: "PATCH",
      body: JSON.stringify({ normalized_text: normalizedText }),
    }),

  approveDocument: (id: string, reason?: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  rejectDocument: (id: string, reason?: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  revokeDocument: (id: string, reason?: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  retryDocumentIngestion: (id: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/retry`, { method: "POST" }),

  embedDocument: (id: string) =>
    adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/embed`, { method: "POST" }),

  listExternalLinks: (params?: { subject?: string; grade?: number; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    if (typeof params?.grade === "number" && params.grade >= 6 && params.grade <= 12) {
      qs.set("grade", String(params.grade));
    }
    if (params?.status && params.status !== "all") qs.set("status", params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return adminFetch(`/api/admin/external-links${suffix}`);
  },

  verifyExternalUrl: (payload: {
    url: string;
    subject?: string;
    grade?: number;
    lesson_title?: string;
    source_name?: string;
  }) =>
    adminFetch("/api/admin/external-links/verify", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createExternalLink: (payload: {
    title: string;
    url: string;
    source_name: string;
    subject: string;
    grade: number;
    curriculum_id?: string | null;
    lesson_id?: string | null;
    description?: string | null;
  }) =>
    adminFetch("/api/admin/external-links", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  reverifyExternalLink: (
    id: string,
    action: "verify" | "revoke" = "verify",
    table?: "learning_resources" | "document_external_links"
  ) =>
    adminFetch(`/api/admin/external-links/${encodeURIComponent(id)}/verify`, {
      method: "POST",
      body: JSON.stringify({ action, table }),
    }),

  deleteExternalLink: (id: string) =>
    adminFetch(`/api/admin/external-links/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  listQuestions: (params: {
    search?: string;
    reviewStatus?: string;
    originType?: string;
    questionType?: string;
    curriculumId?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.reviewStatus && params.reviewStatus !== "all") {
      qs.set("reviewStatus", params.reviewStatus);
    }
    if (params.originType && params.originType !== "all") {
      qs.set("originType", params.originType);
    }
    if (params.questionType && params.questionType !== "all") {
      qs.set("questionType", params.questionType);
    }
    if (params.curriculumId) qs.set("curriculumId", params.curriculumId);
    qs.set("page", String(params.page ?? 1));
    qs.set("pageSize", String(params.pageSize ?? 15));
    return adminFetch(`/api/admin/questions?${qs.toString()}`);
  },

  getQuestionDetail: (id: string) => adminFetch(`/api/admin/questions/${id}`),

  createQuestion: (payload: Record<string, any>) =>
    adminFetch("/api/admin/questions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateQuestion: (id: string, payload: Record<string, any>) =>
    adminFetch(`/api/admin/questions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  reviewQuestion: (
    id: string,
    decision: "approve" | "reject" | "publish" | "unpublish",
    note?: string
  ) =>
    adminFetch(`/api/admin/questions/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),

  getAiOverview: () => adminFetch("/api/admin/ai"),

  createAiPrompt: (payload: {
    title?: string;
    description?: string;
    system_prompt: string;
    activate_immediately?: boolean;
  }) =>
    adminFetch("/api/admin/ai/prompts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  activateAiPrompt: (id: string) =>
    adminFetch(`/api/admin/ai/prompts/${id}/activate`, { method: "POST" }),

  updateAiSettings: (payload: Record<string, any>) =>
    adminFetch("/api/admin/ai/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listAuditLogs: (params: {
    action?: string;
    resourceType?: string;
    result?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.action) qs.set("action", params.action);
    if (params.resourceType && params.resourceType !== "all") {
      qs.set("resourceType", params.resourceType);
    }
    if (params.result && params.result !== "all") qs.set("result", params.result);
    qs.set("page", String(params.page ?? 1));
    qs.set("pageSize", String(params.pageSize ?? 25));
    return adminFetch(`/api/admin/audit?${qs.toString()}`);
  },

  getSystemHealth: () => adminFetch("/api/admin/system"),

  listAdminLessons: (params?: { curriculumId?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.curriculumId) qs.set("curriculumId", params.curriculumId);
    if (params?.status && params.status !== "all") qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return adminFetch(`/api/admin/lessons${suffix}`);
  },

  getAdminLessonDetail: (id: string) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}`),

  createAdminLesson: (payload: Record<string, any>) =>
    adminFetch("/api/admin/lessons", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateAdminLesson: (id: string, payload: Record<string, any>) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  submitAdminLessonReview: (id: string, note?: string) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}/submit-review`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),

  approveAdminLesson: (id: string, decision: "approve" | "request_changes", note?: string) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),

  publishAdminLesson: (id: string, note?: string) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),

  revokeAdminLesson: (id: string, note?: string) =>
    adminFetch(`/api/admin/lessons/${encodeURIComponent(id)}/revoke`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
};
