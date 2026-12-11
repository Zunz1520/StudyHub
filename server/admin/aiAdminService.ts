import type { SupabaseClient } from "@supabase/supabase-js";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { STUDYHUB_AI_MODEL } from "../ai/studyhubAi";
import { getLiveSystemHealth } from "../system/service";
import { recordAuditLog } from "./auditService";
import type { AdminActor } from "./adminService";

export interface SanitizedAiSystemSettings {
  id: string;
  active_provider: string;
  chat_model: string;
  embedding_model: string;
  rag_enabled: boolean;
  tutor_enabled: boolean;
  socratic_enabled: boolean;
  practice_enabled: boolean;
  max_context_chunks: number;
  gemini_key_configured: boolean;
  updated_at: string | null;
}

export async function getAiAdminOverview(client: SupabaseClient) {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== "MY_GEMINI_API_KEY");

  const [
    settingsRes,
    promptsRes,
    conversationsRes,
    messagesRes,
    practiceRes,
    feedbackRes,
    chunksCompletedRes,
    chunksFailedRes,
    chunksRevokedRes,
    recentFailedJobsRes,
    health,
  ] = await Promise.all([
    client.from("ai_system_settings").select("*").eq("id", "default").maybeSingle(),
    client
      .from("ai_prompt_versions")
      .select("id, version_number, title, description, system_prompt, is_active, created_at, activated_at")
      .order("version_number", { ascending: false })
      .limit(30),
    client.from("ai_conversations").select("id", { head: true, count: "exact" }),
    client.from("ai_messages").select("id", { head: true, count: "exact" }),
    client.from("ai_practice_sessions").select("id", { head: true, count: "exact" }),
    client
      .from("ai_learning_feedback")
      .select("id, feedback_type, rating, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    client
      .from("document_chunks")
      .select("id", { head: true, count: "exact" })
      .eq("embedding_status", "completed"),
    client
      .from("document_chunks")
      .select("id", { head: true, count: "exact" })
      .eq("embedding_status", "failed"),
    client
      .from("document_chunks")
      .select("id", { head: true, count: "exact" })
      .eq("embedding_status", "revoked"),
    client
      .from("document_ingestion_jobs")
      .select("id, document_id, status, error_message, created_at")
      .eq("status", "failed")
      .order("created_at", { ascending: false })
      .limit(10),
    getLiveSystemHealth(client),
  ]);

  const row = settingsRes.data as any;
  const settings: SanitizedAiSystemSettings = {
    id: row?.id ?? "default",
    active_provider: row?.active_provider ?? "gemini",
    chat_model: row?.chat_model ?? STUDYHUB_AI_MODEL,
    embedding_model: row?.embedding_model ?? (process.env.EMBEDDING_MODEL || "text-embedding-004"),
    rag_enabled: row?.rag_enabled ?? true,
    tutor_enabled: row?.tutor_enabled ?? true,
    socratic_enabled: row?.socratic_enabled ?? true,
    practice_enabled: row?.practice_enabled ?? true,
    max_context_chunks: Number(row?.max_context_chunks ?? 6),
    gemini_key_configured: geminiConfigured,
    updated_at: row?.updated_at ?? null,
  };

  const feedbackRows = feedbackRes.data ?? [];
  const helpfulCount = feedbackRows.filter((f: any) => f.feedback_type === "helpful").length;
  const negativeCount = feedbackRows.filter((f: any) =>
    f.feedback_type === "unclear" || f.feedback_type === "incorrect_citation"
  ).length;

  return {
    settings,
    prompts: promptsRes.error ? [] : (promptsRes.data ?? []),
    usage: {
      conversationsCount: conversationsRes.count ?? 0,
      messagesCount: messagesRes.count ?? 0,
      practiceSessionsCount: practiceRes.count ?? 0,
      recentFeedbackCount: feedbackRows.length,
      helpfulFeedbackCount: helpfulCount,
      flaggedFeedbackCount: negativeCount,
    },
    ragStats: {
      completedChunks: chunksCompletedRes.count ?? 0,
      failedChunks: chunksFailedRes.count ?? 0,
      revokedChunks: chunksRevokedRes.count ?? 0,
    },
    recentErrors: recentFailedJobsRes.error ? [] : (recentFailedJobsRes.data ?? []),
    services: health.services.filter((s) => ["gemini", "embedding", "rag"].includes(s.key)),
  };
}

export async function createAiPromptVersion(
  client: SupabaseClient,
  actor: AdminActor,
  input: {
    title?: string;
    description?: string;
    system_prompt: string;
    activate_immediately?: boolean;
  }
) {
  const promptText = typeof input.system_prompt === "string" ? input.system_prompt.trim() : "";
  if (!promptText || promptText.length < 20) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "System prompt phải dài ít nhất 20 ký tự.");
  }

  const { data: latest } = await client
    .from("ai_prompt_versions")
    .select("version_number")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = Number((latest as any)?.version_number ?? 0) + 1;

  if (input.activate_immediately) {
    await client.from("ai_prompt_versions").update({ is_active: false }).eq("is_active", true);
  }

  const { data: created, error } = await client
    .from("ai_prompt_versions")
    .insert({
      version_number: nextVersion,
      title: input.title?.trim().slice(0, 120) || `Phiên bản Prompt v${nextVersion}`,
      description: input.description?.trim().slice(0, 300) || null,
      system_prompt: promptText,
      is_active: Boolean(input.activate_immediately),
      created_by: actor.id,
      ...(input.activate_immediately
        ? { activated_by: actor.id, activated_at: new Date().toISOString() }
        : {}),
    })
    .select("id, version_number, title, description, system_prompt, is_active, created_at, activated_at")
    .single();

  if (error || !created) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể tạo phiên bản prompt: ${error?.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "ai.prompt_create",
    resourceType: "ai_prompt_version",
    resourceId: created.id,
    metadata: { versionNumber: nextVersion, activated: Boolean(input.activate_immediately) },
  });

  return created;
}

export async function activateAiPromptVersion(
  client: SupabaseClient,
  actor: AdminActor,
  promptId: string
) {
  const { data: target, error: findErr } = await client
    .from("ai_prompt_versions")
    .select("id, version_number, title")
    .eq("id", promptId)
    .maybeSingle();

  if (findErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi kiểm tra prompt: ${findErr.message}`);
  }
  if (!target) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy phiên bản prompt.");
  }

  await client.from("ai_prompt_versions").update({ is_active: false }).eq("is_active", true);

  const { data: activated, error: actErr } = await client
    .from("ai_prompt_versions")
    .update({
      is_active: true,
      activated_by: actor.id,
      activated_at: new Date().toISOString(),
    })
    .eq("id", promptId)
    .select("id, version_number, title, description, system_prompt, is_active, created_at, activated_at")
    .single();

  if (actErr || !activated) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể kích hoạt prompt: ${actErr?.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "ai.prompt_activate",
    resourceType: "ai_prompt_version",
    resourceId: promptId,
    metadata: { versionNumber: (target as any).version_number },
  });

  return activated;
}

export async function updateAiSystemSettings(
  client: SupabaseClient,
  actor: AdminActor,
  updates: {
    chat_model?: string;
    embedding_model?: string;
    rag_enabled?: boolean;
    tutor_enabled?: boolean;
    socratic_enabled?: boolean;
    practice_enabled?: boolean;
    max_context_chunks?: number;
  }
) {
  const patch: Record<string, unknown> = {
    id: "default",
    updated_by: actor.id,
  };

  if (typeof updates.chat_model === "string" && updates.chat_model.trim()) {
    patch.chat_model = updates.chat_model.trim().slice(0, 80);
  }
  if (typeof updates.embedding_model === "string" && updates.embedding_model.trim()) {
    patch.embedding_model = updates.embedding_model.trim().slice(0, 80);
  }
  if (typeof updates.rag_enabled === "boolean") patch.rag_enabled = updates.rag_enabled;
  if (typeof updates.tutor_enabled === "boolean") patch.tutor_enabled = updates.tutor_enabled;
  if (typeof updates.socratic_enabled === "boolean") patch.socratic_enabled = updates.socratic_enabled;
  if (typeof updates.practice_enabled === "boolean") patch.practice_enabled = updates.practice_enabled;
  if (typeof updates.max_context_chunks === "number") {
    const clamped = Math.max(1, Math.min(12, Math.round(updates.max_context_chunks)));
    patch.max_context_chunks = clamped;
  }

  const { data, error } = await client
    .from("ai_system_settings")
    .upsert(patch, { onConflict: "id" })
    .select("*")
    .single();

  if (error || !data) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể cập nhật cấu hình AI: ${error?.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "ai.settings_update",
    resourceType: "ai_system_settings",
    resourceId: "default",
    metadata: {
      chat_model: (data as any).chat_model,
      embedding_model: (data as any).embedding_model,
      rag_enabled: (data as any).rag_enabled,
      tutor_enabled: (data as any).tutor_enabled,
      socratic_enabled: (data as any).socratic_enabled,
      practice_enabled: (data as any).practice_enabled,
      max_context_chunks: (data as any).max_context_chunks,
    },
  });

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  return {
    ...(data as any),
    gemini_key_configured: Boolean(geminiKey && geminiKey !== "MY_GEMINI_API_KEY"),
  };
}
