import type { SupabaseClient } from "@supabase/supabase-js";
import type { LearningResource, UserRole } from "../../src/types/diagnosis";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { isSameCanonicalSubject } from "../learning/subjectTaxonomy";
import { verifyExternalUrl, type UrlVerificationResult } from "./urlVerifier";
import type {
  ResourcesQueryParams,
  UpsertLearningResourceInput,
  VerifyUrlInput,
} from "./validators";

function isStaffRoleName(role: UserRole): boolean {
  return (
    role === "admin" ||
    role === "super_admin" ||
    role === "content_reviewer" ||
    role === "reviewer" ||
    role === "content_manager"
  );
}

const RESOURCE_SELECT_WITH_META = `
  id,
  lesson_id,
  source_name,
  source_url,
  resource_type,
  verification_status,
  usage_notes,
  content_mode,
  pipeline_status,
  canonical_url,
  fetched_page_title,
  verified_domain,
  http_status,
  redirect_chain,
  verification_error_code,
  verification_details,
  last_verified_at,
  last_checked_at,
  created_at,
  updated_at,
  lesson:knowledge_nodes!inner(
    id,
    code,
    title,
    curriculum_id,
    is_active,
    curriculum:curricula!inner(
      id,
      title,
      subject,
      grade,
      education_level,
      textbook_series,
      is_active
    )
  )
`;

const RESOURCE_SELECT_LEGACY = `
  id,
  lesson_id,
  source_name,
  source_url,
  resource_type,
  verification_status,
  usage_notes,
  last_checked_at,
  created_at,
  updated_at,
  lesson:knowledge_nodes!inner(
    id,
    code,
    title,
    curriculum_id,
    is_active,
    curriculum:curricula!inner(
      id,
      title,
      subject,
      grade,
      education_level,
      textbook_series,
      is_active
    )
  )
`;

function isMissingColumnError(err: unknown): boolean {
  const msg = String((err as any)?.message || "").toLowerCase();
  return msg.includes("column") && msg.includes("does not exist");
}

async function resolveLessonVerificationContext(
  supabase: SupabaseClient,
  lessonId?: string
): Promise<{ subject?: string; grade?: number; lessonTitle?: string }> {
  if (!lessonId) return {};
  const { data } = await supabase
    .from("knowledge_nodes")
    .select("title, curriculum:curricula(subject, grade)")
    .eq("id", lessonId)
    .maybeSingle();

  if (!data) return {};
  const curr = Array.isArray((data as any).curriculum)
    ? (data as any).curriculum[0]
    : (data as any).curriculum;
  return {
    lessonTitle: (data as any).title,
    subject: curr?.subject,
    grade: typeof curr?.grade === "number" ? curr.grade : undefined,
  };
}

export async function verifyLearningResourceUrl(
  supabase: SupabaseClient,
  input: VerifyUrlInput
): Promise<UrlVerificationResult> {
  const lessonCtx = await resolveLessonVerificationContext(supabase, input.lesson_id);
  return verifyExternalUrl(input.url, {
    subject: input.subject || lessonCtx.subject,
    grade: input.grade ?? lessonCtx.grade,
    lessonTitle: input.lesson_title || lessonCtx.lessonTitle,
    expectedSourceName: input.source_name,
  });
}

export async function listLearningResources(
  supabase: SupabaseClient,
  params: ResourcesQueryParams,
  appRole: UserRole = "student"
): Promise<{ resources: LearningResource[]; total: number }> {
  const runQuery = async (selectFields: string) => {
    let query = supabase.from("learning_resources").select(selectFields, { count: "exact" });

    const canViewDrafts = isStaffRoleName(appRole);
    if (!canViewDrafts) {
      query = query.eq("verification_status", "verified");
    } else if (params.verification_status) {
      query = query.eq("verification_status", params.verification_status);
    }

    if (params.lesson_id) {
      query = query.eq("lesson_id", params.lesson_id);
    }

    if (params.source_name) {
      query = query.ilike("source_name", `%${params.source_name}%`);
    }

    if (params.search) {
      query = query.or(`source_name.ilike.%${params.search}%, usage_notes.ilike.%${params.search}%`);
    }

    return query.order("created_at", { ascending: false }).limit(120);
  };

  let { data, count, error } = await runQuery(RESOURCE_SELECT_WITH_META);
  if (error && isMissingColumnError(error)) {
    ({ data, count, error } = await runQuery(RESOURCE_SELECT_LEGACY));
  }

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to list learning resources: ${error.message}`);
  }

  let items = (data ?? []) as unknown as LearningResource[];

  if (params.education_level || params.grade || params.subject || params.textbook_series) {
    items = items.filter((item) => {
      const curr = item.lesson?.curriculum;
      if (!curr) return false;
      if (params.education_level && curr.education_level !== params.education_level) return false;
      if (params.grade && curr.grade !== params.grade) return false;
      if (params.subject && !isSameCanonicalSubject(curr.subject, params.subject)) return false;
      if (
        params.textbook_series &&
        !curr.textbook_series.toLowerCase().includes(params.textbook_series.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }

  return {
    resources: items,
    total: count ?? items.length,
  };
}

export async function createLearningResource(
  supabase: SupabaseClient,
  input: UpsertLearningResourceInput
): Promise<LearningResource & { verification_result?: UrlVerificationResult }> {
  const lessonCtx = await resolveLessonVerificationContext(supabase, input.lesson_id);

  let verification: UrlVerificationResult | null = null;
  if (!input.skip_remote_verification) {
    verification = await verifyExternalUrl(input.source_url, {
      subject: lessonCtx.subject,
      grade: lessonCtx.grade,
      lessonTitle: lessonCtx.lessonTitle,
      expectedSourceName: input.source_name,
    });
  }

  // Never allow unverified external URLs to enter as "verified"
  const effectiveStatus =
    verification && verification.status !== "LINK_VERIFIED"
      ? "needs_review"
      : input.verification_status === "verified" && !verification
        ? "needs_review"
        : input.verification_status;

  const pipelineStatus =
    verification?.status === "LINK_VERIFIED"
      ? "LINK_VERIFIED"
      : "LINK_NOT_VERIFIED";

  const fullPayload = {
    lesson_id: input.lesson_id,
    source_name: input.source_name,
    source_url: verification?.finalUrl || input.source_url,
    resource_type: input.resource_type,
    verification_status: effectiveStatus,
    usage_notes: input.usage_notes,
    content_mode: "EXTERNAL_REFERENCE",
    pipeline_status: pipelineStatus,
    canonical_url: verification?.canonicalUrl ?? null,
    fetched_page_title: verification?.pageTitle ?? null,
    verified_domain: verification?.domain ?? null,
    http_status: verification?.httpStatus ?? null,
    redirect_chain: verification?.redirectChain ?? [],
    verification_error_code: verification?.errorCode ?? null,
    verification_details: verification
      ? {
          reasons: verification.reasons,
          description: verification.description,
          checkedAt: verification.checkedAt,
        }
      : {},
    last_verified_at: verification ? verification.checkedAt : null,
    last_checked_at: new Date().toISOString(),
  };

  let { data, error } = await supabase
    .from("learning_resources")
    .insert(fullPayload)
    .select(RESOURCE_SELECT_WITH_META)
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from("learning_resources")
      .insert({
        lesson_id: input.lesson_id,
        source_name: input.source_name,
        source_url: verification?.finalUrl || input.source_url,
        resource_type: input.resource_type,
        verification_status: effectiveStatus,
        usage_notes: input.usage_notes,
        last_checked_at: new Date().toISOString(),
      })
      .select(RESOURCE_SELECT_LEGACY)
      .single());
  }

  if (error || !data) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to create learning resource: ${error?.message}`
    );
  }

  return {
    ...(data as unknown as LearningResource),
    ...(verification ? { verification_result: verification } : {}),
  };
}

export async function updateLearningResource(
  supabase: SupabaseClient,
  id: string,
  input: UpsertLearningResourceInput
): Promise<LearningResource & { verification_result?: UrlVerificationResult }> {
  const lessonCtx = await resolveLessonVerificationContext(supabase, input.lesson_id);

  let verification: UrlVerificationResult | null = null;
  if (!input.skip_remote_verification) {
    verification = await verifyExternalUrl(input.source_url, {
      subject: lessonCtx.subject,
      grade: lessonCtx.grade,
      lessonTitle: lessonCtx.lessonTitle,
      expectedSourceName: input.source_name,
    });
  }

  const effectiveStatus =
    verification && verification.status !== "LINK_VERIFIED"
      ? "needs_review"
      : input.verification_status;

  const pipelineStatus =
    verification?.status === "LINK_VERIFIED"
      ? "LINK_VERIFIED"
      : "LINK_NOT_VERIFIED";

  let { data, error } = await supabase
    .from("learning_resources")
    .update({
      lesson_id: input.lesson_id,
      source_name: input.source_name,
      source_url: verification?.finalUrl || input.source_url,
      resource_type: input.resource_type,
      verification_status: effectiveStatus,
      usage_notes: input.usage_notes,
      content_mode: "EXTERNAL_REFERENCE",
      pipeline_status: pipelineStatus,
      canonical_url: verification?.canonicalUrl ?? null,
      fetched_page_title: verification?.pageTitle ?? null,
      verified_domain: verification?.domain ?? null,
      http_status: verification?.httpStatus ?? null,
      redirect_chain: verification?.redirectChain ?? [],
      verification_error_code: verification?.errorCode ?? null,
      verification_details: verification
        ? {
            reasons: verification.reasons,
            description: verification.description,
            checkedAt: verification.checkedAt,
          }
        : {},
      last_verified_at: verification ? verification.checkedAt : null,
      last_checked_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(RESOURCE_SELECT_WITH_META)
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await supabase
      .from("learning_resources")
      .update({
        lesson_id: input.lesson_id,
        source_name: input.source_name,
        source_url: verification?.finalUrl || input.source_url,
        resource_type: input.resource_type,
        verification_status: effectiveStatus,
        usage_notes: input.usage_notes,
        last_checked_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select(RESOURCE_SELECT_LEGACY)
      .single());
  }

  if (error || !data) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Failed to update learning resource: ${error?.message}`
    );
  }

  return {
    ...(data as unknown as LearningResource),
    ...(verification ? { verification_result: verification } : {}),
  };
}

export async function deleteLearningResource(
  supabase: SupabaseClient,
  id: string
): Promise<{ success: boolean; id: string }> {
  const { error } = await supabase
    .from("learning_resources")
    .delete()
    .eq("id", id);

  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Failed to delete learning resource: ${error.message}`);
  }

  return { success: true, id };
}
