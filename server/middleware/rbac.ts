import type { NextFunction, Response } from "express";
import type { UserRole } from "../../src/types/diagnosis";
import type { AuthenticatedRequest } from "./auth";

export type RbacResource =
  | "overview"
  | "users"
  | "roles"
  | "curriculum"
  | "documents"
  | "questions"
  | "lessons"
  | "ai"
  | "audit"
  | "system";

export type RbacAction =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "submit_review"
  | "publish"
  | "approve"
  | "reject"
  | "revoke"
  | "assign"
  | "manage_prompts"
  | "manage_config"
  | "monitor";

export const ALL_TARGET_ROLES: UserRole[] = [
  "super_admin",
  "admin",
  "content_manager",
  "reviewer",
  "content_reviewer",
  "teacher",
  "student",
];

export const ROLE_RANK: Record<UserRole, number> = {
  student: 10,
  teacher: 20,
  content_reviewer: 30,
  reviewer: 30,
  content_manager: 40,
  admin: 50,
  super_admin: 100,
};

export const ROLE_LABELS_VI: Record<UserRole, string> = {
  super_admin: "Super Admin",
  admin: "Quản trị viên (Admin)",
  content_manager: "Quản lý học liệu",
  reviewer: "Kiểm duyệt viên",
  content_reviewer: "Kiểm duyệt viên",
  teacher: "Giáo viên",
  student: "Học sinh",
};

const PERMISSION_MATRIX: Record<UserRole, Record<RbacResource, RbacAction[]>> = {
  super_admin: {
    overview: ["read"],
    users: ["read", "create", "update", "delete"],
    roles: ["read", "assign"],
    curriculum: ["read", "create", "update", "delete", "publish"],
    documents: ["read", "create", "update", "delete", "approve", "reject", "revoke"],
    questions: ["read", "create", "update", "delete", "approve", "reject", "publish"],
    lessons: ["read", "create", "update", "delete", "submit_review", "approve", "reject", "publish", "revoke"],
    ai: ["read", "manage_prompts", "manage_config"],
    audit: ["read"],
    system: ["read", "monitor"],
  },
  admin: {
    overview: ["read"],
    users: ["read", "update"],
    roles: ["read", "assign"],
    curriculum: ["read", "create", "update", "delete", "publish"],
    documents: ["read", "create", "update", "delete", "approve", "reject", "revoke"],
    questions: ["read", "create", "update", "delete", "approve", "reject", "publish"],
    lessons: ["read", "create", "update", "delete", "submit_review", "approve", "reject", "publish", "revoke"],
    ai: ["read", "manage_prompts", "manage_config"],
    audit: ["read"],
    system: ["read", "monitor"],
  },
  content_manager: {
    overview: ["read"],
    users: [],
    roles: [],
    curriculum: ["read", "create", "update", "publish"],
    documents: ["read", "create", "update"],
    questions: ["read", "create", "update", "publish"],
    lessons: ["read", "create", "update", "submit_review"],
    ai: ["read"],
    audit: [],
    system: [],
  },
  reviewer: {
    overview: ["read"],
    users: [],
    roles: [],
    curriculum: ["read"],
    documents: ["read", "approve", "reject", "revoke"],
    questions: ["read", "approve", "reject"],
    lessons: ["read", "approve", "reject", "publish", "revoke"],
    ai: [],
    audit: [],
    system: [],
  },
  content_reviewer: {
    overview: ["read"],
    users: [],
    roles: [],
    curriculum: ["read"],
    documents: ["read", "approve", "reject", "revoke"],
    questions: ["read", "approve", "reject"],
    lessons: ["read", "approve", "reject", "publish", "revoke"],
    ai: [],
    audit: [],
    system: [],
  },
  teacher: {
    overview: ["read"],
    users: [],
    roles: [],
    curriculum: ["read"],
    documents: ["read", "create"],
    questions: ["read", "create"],
    lessons: ["read", "create", "update", "submit_review"],
    ai: [],
    audit: [],
    system: [],
  },
  student: {
    overview: [],
    users: [],
    roles: [],
    curriculum: ["read"],
    documents: ["read"],
    questions: [],
    lessons: ["read"],
    ai: [],
    audit: [],
    system: [],
  },
};

export function normalizeRole(role: string | null | undefined): UserRole {
  const cleaned = typeof role === "string" ? role.trim().toLowerCase() : "";
  if (
    cleaned === "super_admin" ||
    cleaned === "admin" ||
    cleaned === "content_manager" ||
    cleaned === "reviewer" ||
    cleaned === "content_reviewer" ||
    cleaned === "teacher" ||
    cleaned === "student"
  ) {
    return cleaned;
  }
  return "student";
}

export function hasPermission(
  role: UserRole | string,
  resource: RbacResource,
  action: RbacAction
): boolean {
  const normalized = normalizeRole(role);
  const allowed = PERMISSION_MATRIX[normalized]?.[resource] ?? [];
  return allowed.includes(action);
}

export function isStaffRole(role: UserRole | string): boolean {
  const normalized = normalizeRole(role);
  return normalized !== "student";
}

export function getPermissionsForRole(role: UserRole | string) {
  const normalized = normalizeRole(role);
  return PERMISSION_MATRIX[normalized];
}

export function getRbacMatrixSummary() {
  return (["super_admin", "admin", "content_manager", "reviewer", "teacher", "student"] as UserRole[]).map(
    (role) => ({
      role,
      label: ROLE_LABELS_VI[role],
      rank: ROLE_RANK[role],
      permissions: PERMISSION_MATRIX[role],
    })
  );
}

/**
 * Prevents privilege escalation and self-promotion:
 * - No user may elevate their own role.
 * - Only `super_admin` may assign `super_admin` or alter a `super_admin` user's role.
 * - Regular `admin` may only assign roles strictly below or equal to `admin` (never `super_admin`),
 *   and may not modify another `super_admin`.
 */
export function validateRoleAssignmentPolicy(params: {
  actorId: string;
  actorRole: UserRole;
  targetUserId: string;
  currentTargetRole: UserRole;
  nextRole: UserRole;
}): { allowed: boolean; reason?: string } {
  const { actorId, actorRole, targetUserId, currentTargetRole, nextRole } = params;

  if (!hasPermission(actorRole, "roles", "assign")) {
    return { allowed: false, reason: "Bạn không có quyền thay đổi vai trò người dùng." };
  }

  if (actorId === targetUserId) {
    return {
      allowed: false,
      reason: "Không cho phép tự thay đổi hoặc tự nâng quyền của chính mình.",
    };
  }

  if (actorRole !== "super_admin") {
    if (nextRole === "super_admin") {
      return {
        allowed: false,
        reason: "Chỉ Super Admin mới có quyền cấp vai trò Super Admin.",
      };
    }
    if (currentTargetRole === "super_admin") {
      return {
        allowed: false,
        reason: "Admin thông thường không thể thay đổi quyền của Super Admin.",
      };
    }
  }

  return { allowed: true };
}

export function requirePermission(resource: RbacResource, action: RbacAction) {
  return function permissionGuard(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    if (!req.authUser) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required.",
        },
      });
      return;
    }

    if (!hasPermission(req.authUser.appRole, resource, action)) {
      res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: `Thiếu quyền truy cập (${resource}:${action}).`,
        },
      });
      return;
    }

    next();
  };
}
