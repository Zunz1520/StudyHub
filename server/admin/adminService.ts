import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "../../src/types/diagnosis";
import { DiagnosisHttpError } from "../diagnosis/validators";
import {
  getRbacMatrixSummary,
  normalizeRole,
  validateRoleAssignmentPolicy,
} from "../middleware/rbac";
import { getLiveSystemHealth } from "../system/service";
import { recordAuditLog } from "./auditService";

export type OverviewTimeRange = "7d" | "30d" | "all";

export interface AdminActor {
  id: string;
  role: UserRole;
  email: string | null;
}

const VALID_ACCOUNT_STATUSES = new Set(["active", "suspended", "locked", "pending"]);

function getRangeStartIso(range: OverviewTimeRange): string | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export async function getAdminOverview(
  client: SupabaseClient,
  range: OverviewTimeRange = "30d"
) {
  const sinceIso = getRangeStartIso(range);

  const countQuery = async (table: string, filterFn?: (q: any) => any): Promise<number> => {
    try {
      let q = client.from(table).select("id", { head: true, count: "exact" });
      if (filterFn) q = filterFn(q);
      const { count, error } = await q;
      if (error) return 0;
      return count ?? 0;
    } catch {
      return 0;
    }
  };

  const applySince = (q: any) => (sinceIso ? q.gte("created_at", sinceIso) : q);

  const [
    totalUsers,
    documentsTotal,
    documentsPending,
    documentsApproved,
    documentsRevoked,
    questionsTotal,
    questionsPublished,
    assessmentsTotal,
    aiMessagesCount,
    aiPracticeCount,
    roleRowsRes,
    recentAuditRes,
    systemHealth,
  ] = await Promise.all([
    countQuery("profiles"),
    countQuery("documents", applySince),
    countQuery("documents", (q) => q.eq("permission_status", "pending_review")),
    countQuery("documents", (q) => q.eq("permission_status", "approved")),
    countQuery("documents", (q) => q.eq("permission_status", "revoked")),
    countQuery("questions"),
    countQuery("questions", (q) => q.eq("is_published", true)),
    countQuery("assessments", applySince),
    countQuery("ai_messages", applySince),
    countQuery("ai_practice_sessions", applySince),
    client.from("user_roles").select("role"),
    client
      .from("audit_logs")
      .select("id, actor_id, actor_role, action, resource_type, resource_id, result, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    getLiveSystemHealth(client),
  ]);

  const roleCounts = {
    student: 0,
    teacher: 0,
    reviewer: 0,
    content_manager: 0,
    admin: 0,
    super_admin: 0,
  };

  for (const row of roleRowsRes.data ?? []) {
    const r = normalizeRole((row as any).role);
    if (r === "content_reviewer" || r === "reviewer") {
      roleCounts.reviewer += 1;
    } else if (r in roleCounts) {
      roleCounts[r as keyof typeof roleCounts] += 1;
    }
  }

  const assignedNonStudent =
    roleCounts.teacher +
    roleCounts.reviewer +
    roleCounts.content_manager +
    roleCounts.admin +
    roleCounts.super_admin;

  const estimatedStudents = Math.max(roleCounts.student, totalUsers - assignedNonStudent);

  return {
    range,
    sinceIso,
    kpis: {
      totalUsers,
      studentsCount: estimatedStudents,
      teachersCount: roleCounts.teacher,
      staffAdminsCount:
        roleCounts.super_admin +
        roleCounts.admin +
        roleCounts.content_manager +
        roleCounts.reviewer,
      roleBreakdown: {
        ...roleCounts,
        student: estimatedStudents,
      },
      documentsTotal,
      documentsPendingReview: documentsPending,
      documentsApproved,
      documentsRevoked,
      questionsTotal,
      questionsPublished,
      questionsDraft: Math.max(0, questionsTotal - questionsPublished),
      assessmentsTotal,
      aiCallsCount: aiMessagesCount + aiPracticeCount,
      aiMessagesCount,
      aiPracticeCount,
    },
    systemHealth,
    recentAuditLogs: recentAuditRes.error ? [] : (recentAuditRes.data ?? []),
    generatedAt: new Date().toISOString(),
  };
}

export async function listAdminUsers(
  client: SupabaseClient,
  filters: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.max(1, Math.min(filters.pageSize ?? 20, 100));

  let profileQuery = client
    .from("profiles")
    .select(
      "id, email, full_name, avatar_url, xp, level, current_streak, account_status, status_reason, status_updated_at, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (filters.search && filters.search.trim()) {
    const term = filters.search.trim();
    profileQuery = profileQuery.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
  }

  if (filters.status && VALID_ACCOUNT_STATUSES.has(filters.status.trim())) {
    profileQuery = profileQuery.eq("account_status", filters.status.trim());
  }

  const [{ data: profiles, error: profErr }, { data: roleRows }] = await Promise.all([
    profileQuery,
    client.from("user_roles").select("user_id, role, updated_at"),
  ]);

  if (profErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể tải danh sách người dùng: ${profErr.message}`);
  }

  const roleMap = new Map<string, { role: UserRole; role_updated_at: string | null }>();
  for (const r of roleRows ?? []) {
    roleMap.set((r as any).user_id, {
      role: normalizeRole((r as any).role),
      role_updated_at: (r as any).updated_at ?? null,
    });
  }

  let merged = (profiles ?? []).map((p: any) => {
    const roleEntry = roleMap.get(p.id);
    const resolvedRole = roleEntry?.role ?? "student";
    return {
      id: p.id,
      email: p.email ?? null,
      full_name: p.full_name ?? "Chưa cập nhật",
      avatar_url: p.avatar_url ?? null,
      xp: Number(p.xp ?? 0),
      level: Number(p.level ?? 1),
      current_streak: Number(p.current_streak ?? 0),
      account_status: (p.account_status ?? "active") as "active" | "suspended" | "locked" | "pending",
      status_reason: p.status_reason ?? null,
      status_updated_at: p.status_updated_at ?? null,
      role: resolvedRole,
      role_updated_at: roleEntry?.role_updated_at ?? null,
      created_at: p.created_at,
      updated_at: p.updated_at,
    };
  });

  if (filters.role && filters.role.trim() !== "all") {
    const wanted = normalizeRole(filters.role.trim());
    merged = merged.filter((u) => {
      if (wanted === "reviewer" || wanted === "content_reviewer") {
        return u.role === "reviewer" || u.role === "content_reviewer";
      }
      return u.role === wanted;
    });
  }

  const total = merged.length;
  const offset = (page - 1) * pageSize;
  const paged = merged.slice(offset, offset + pageSize);

  return {
    users: paged,
    total,
    page,
    pageSize,
  };
}

export async function getAdminUserDetail(client: SupabaseClient, userId: string) {
  const [{ data: profile, error: profErr }, { data: roleRow }, { data: learningProfile }, { count: attemptsCount }] =
    await Promise.all([
      client
        .from("profiles")
        .select(
          "id, email, full_name, avatar_url, xp, level, current_streak, account_status, status_reason, status_updated_at, created_at, updated_at"
        )
        .eq("id", userId)
        .maybeSingle(),
      client.from("user_roles").select("role, created_at, updated_at").eq("user_id", userId).maybeSingle(),
      client.from("student_learning_profiles").select("*").eq("user_id", userId).maybeSingle(),
      client.from("assessment_attempts").select("id", { head: true, count: "exact" }).eq("user_id", userId),
    ]);

  if (profErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to load user detail: ${profErr.message}`);
  }
  if (!profile) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy người dùng.");
  }

  return {
    user: {
      ...profile,
      account_status: (profile as any).account_status ?? "active",
      role: normalizeRole((roleRow as any)?.role),
    },
    learningProfile: learningProfile ?? null,
    stats: {
      assessmentAttemptsCount: attemptsCount ?? 0,
    },
  };
}

export async function updateAdminUserProfile(
  client: SupabaseClient,
  actor: AdminActor,
  targetUserId: string,
  updates: {
    full_name?: string;
    account_status?: "active" | "suspended" | "locked" | "pending";
    status_reason?: string | null;
  }
) {
  const { data: existingProfile, error: fetchErr } = await client
    .from("profiles")
    .select("id, full_name, account_status, status_reason")
    .eq("id", targetUserId)
    .maybeSingle();

  if (fetchErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi truy vấn hồ sơ người dùng: ${fetchErr.message}`);
  }
  if (!existingProfile) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy hồ sơ người dùng.");
  }

  if (updates.account_status !== undefined) {
    if (!VALID_ACCOUNT_STATUSES.has(updates.account_status)) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Trạng thái tài khoản không hợp lệ.");
    }
    if (actor.id === targetUserId && updates.account_status !== "active") {
      throw new DiagnosisHttpError(403, "FORBIDDEN", "Không thể tự khóa hoặc đình chỉ tài khoản của chính mình.");
    }
    const { data: targetRoleRow } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", targetUserId)
      .maybeSingle();
    const targetRole = normalizeRole((targetRoleRow as any)?.role);
    if (targetRole === "super_admin" && actor.role !== "super_admin") {
      throw new DiagnosisHttpError(403, "FORBIDDEN", "Chỉ Super Admin mới có quyền thay đổi trạng thái Super Admin.");
    }
  }

  const patch: Record<string, unknown> = {
    updated_by: actor.id,
  };
  if (typeof updates.full_name === "string") {
    const trimmed = updates.full_name.trim();
    if (!trimmed || trimmed.length > 120) {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Họ tên phải từ 1 đến 120 ký tự.");
    }
    patch.full_name = trimmed;
  }
  if (updates.account_status !== undefined) {
    patch.account_status = updates.account_status;
    patch.status_updated_at = new Date().toISOString();
    patch.status_reason =
      typeof updates.status_reason === "string" ? updates.status_reason.trim().slice(0, 500) : null;
  } else if (updates.status_reason !== undefined) {
    patch.status_reason =
      typeof updates.status_reason === "string" ? updates.status_reason.trim().slice(0, 500) : null;
  }

  const { data: updated, error: updErr } = await client
    .from("profiles")
    .update(patch)
    .eq("id", targetUserId)
    .select(
      "id, email, full_name, avatar_url, xp, level, account_status, status_reason, status_updated_at, updated_at"
    )
    .single();

  if (updErr || !updated) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể cập nhật tài khoản: ${updErr?.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "user.profile_update",
    resourceType: "user",
    resourceId: targetUserId,
    metadata: {
      previousStatus: (existingProfile as any).account_status ?? "active",
      nextStatus: (updated as any).account_status,
      reason: (updated as any).status_reason ?? null,
    },
  });

  return updated;
}

export async function assignAdminUserRole(
  client: SupabaseClient,
  actor: AdminActor,
  targetUserId: string,
  rawNextRole: string,
  reason?: string
) {
  const nextRole = normalizeRole(rawNextRole);

  const [{ data: targetProfile }, { data: currentRoleRow }] = await Promise.all([
    client.from("profiles").select("id, email, full_name").eq("id", targetUserId).maybeSingle(),
    client.from("user_roles").select("role").eq("user_id", targetUserId).maybeSingle(),
  ]);

  if (!targetProfile) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy người dùng mục tiêu.");
  }

  const currentTargetRole = normalizeRole((currentRoleRow as any)?.role);
  const policyCheck = validateRoleAssignmentPolicy({
    actorId: actor.id,
    actorRole: actor.role,
    targetUserId,
    currentTargetRole,
    nextRole,
  });

  if (!policyCheck.allowed) {
    await recordAuditLog(client, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "role.assign_denied",
      resourceType: "user_role",
      resourceId: targetUserId,
      result: "denied",
      metadata: {
        currentTargetRole,
        attemptedNextRole: nextRole,
        reason: policyCheck.reason,
      },
    });
    throw new DiagnosisHttpError(403, "FORBIDDEN", policyCheck.reason || "Không đủ thẩm quyền phân quyền.");
  }

  const dbRoleValue = nextRole === "content_reviewer" ? "reviewer" : nextRole;
  const { error: upsertErr } = await client
    .from("user_roles")
    .upsert(
      {
        user_id: targetUserId,
        role: dbRoleValue,
      },
      { onConflict: "user_id" }
    );

  if (upsertErr) {
    throw new DiagnosisHttpError(
      500,
      "ROLE_ASSIGN_FAILED",
      `Không thể lưu vai trò mới (${upsertErr.message}). Kiểm tra SUPABASE_SERVICE_ROLE_KEY và migration 013.`
    );
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "role.assign",
    resourceType: "user_role",
    resourceId: targetUserId,
    metadata: {
      previousRole: currentTargetRole,
      nextRole: dbRoleValue,
      reason: reason?.trim().slice(0, 300) ?? null,
    },
  });

  return {
    userId: targetUserId,
    previousRole: currentTargetRole,
    role: dbRoleValue as UserRole,
  };
}

export function getRbacOverview(actorRole: UserRole) {
  return {
    currentRole: actorRole,
    roles: getRbacMatrixSummary(),
  };
}
