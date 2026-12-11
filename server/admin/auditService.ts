import type { SupabaseClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import { DiagnosisHttpError } from "../diagnosis/validators";

export interface AuditLogInput {
  actorId: string | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  result?: "success" | "denied" | "failure";
  metadata?: Record<string, unknown>;
  correlationId?: string | null;
}

const SENSITIVE_KEY_PATTERN = /(password|secret|token|api_?key|authorization|cookie|private_key|service_role)/i;

export function sanitizeAuditMetadata(
  raw: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      cleaned[key] = "[REDACTED]";
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      cleaned[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else if (typeof value === "string" && value.length > 500) {
      cleaned[key] = `${value.slice(0, 500)}…`;
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export async function recordAuditLog(
  supabase: SupabaseClient | null,
  input: AuditLogInput
): Promise<void> {
  if (!supabase) return;

  try {
    const payload = {
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: input.action,
      resource_type: input.resourceType,
      resource_id: input.resourceId ?? null,
      result: input.result ?? "success",
      metadata: sanitizeAuditMetadata(input.metadata),
      correlation_id: input.correlationId ?? crypto.randomUUID(),
    };

    const { error } = await supabase.from("audit_logs").insert(payload);
    if (error) {
      console.warn("[AuditService] Could not persist audit_logs row:", error.message);
    }
  } catch (err) {
    console.warn("[AuditService] Audit write error:", err);
  }
}

export async function listAuditLogs(
  supabase: SupabaseClient,
  filters: {
    action?: string;
    resourceType?: string;
    actorId?: string;
    result?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.max(1, Math.min(filters.pageSize ?? 25, 100));
  const offset = (page - 1) * pageSize;

  let query = supabase
    .from("audit_logs")
    .select(
      `
      *,
      actor:profiles!audit_logs_actor_id_fkey(id, full_name, email)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (filters.action) {
    query = query.ilike("action", `%${filters.action.trim()}%`);
  }
  if (filters.resourceType) {
    query = query.eq("resource_type", filters.resourceType.trim());
  }
  if (filters.actorId) {
    query = query.eq("actor_id", filters.actorId.trim());
  }
  if (filters.result) {
    query = query.eq("result", filters.result.trim());
  }
  if (filters.from) {
    query = query.gte("created_at", filters.from);
  }
  if (filters.to) {
    query = query.lte("created_at", filters.to);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to query audit logs: ${error.message}`);
  }

  return {
    logs: data ?? [],
    total: count ?? (data ?? []).length,
    page,
    pageSize,
  };
}
