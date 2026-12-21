import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DiagnosisHttpError } from "../diagnosis/validators";
import { listCurricula, listKnowledgeNodes } from "../diagnosis/service";
import { getSubjectVariantsForQuery, canonicalizeSubject } from "../learning/subjectTaxonomy";
import { updateDocumentExtractionText } from "../documents/extractionService";
import { processDocumentEmbeddingPipeline } from "../ai/embeddingService";
import { verifyExternalUrl } from "../resources/urlVerifier";
import { recordAuditLog } from "./auditService";
import type { AdminActor } from "./adminService";

function isMissingColumnError(err: unknown): boolean {
  const msg = String((err as any)?.message || "").toLowerCase();
  return msg.includes("column") && msg.includes("does not exist");
}

export async function getAdminCurriculumOverview(client: SupabaseClient) {
  const { curricula, total } = await listCurricula(
    client,
    { include_drafts: true },
    "admin"
  );

  const { data: nodeCountsData } = await client
    .from("knowledge_nodes")
    .select("curriculum_id, node_type")
    .eq("is_active", true);

  const countsByCurriculum = new Map<string, { total: number; chapters: number; lessons: number }>();
  for (const n of nodeCountsData ?? []) {
    const cid = (n as any).curriculum_id as string;
    const entry = countsByCurriculum.get(cid) ?? { total: 0, chapters: 0, lessons: 0 };
    entry.total += 1;
    if ((n as any).node_type === "chapter") entry.chapters += 1;
    if ((n as any).node_type === "lesson") entry.lessons += 1;
    countsByCurriculum.set(cid, entry);
  }

  const subjects = Array.from(new Set(curricula.map((c) => c.subject))).sort();
  const grades = Array.from(new Set(curricula.map((c) => c.grade))).sort((a, b) => a - b);
  const textbooks = Array.from(new Set(curricula.map((c) => c.textbook_series))).sort();

  return {
    curricula: curricula.map((c) => ({
      ...c,
      node_stats: countsByCurriculum.get(c.id) ?? { total: 0, chapters: 0, lessons: 0 },
    })),
    total,
    taxonomy: {
      subjects,
      grades,
      textbooks,
    },
  };
}

export async function updateAdminCurriculum(
  client: SupabaseClient,
  actor: AdminActor,
  curriculumId: string,
  updates: {
    title?: string;
    description?: string | null;
    textbook_series?: string;
    curriculum_framework?: string;
    verification_status?: "draft" | "needs_review" | "verified";
    is_active?: boolean;
    version?: string;
  }
) {
  const { data: existing, error: findErr } = await client
    .from("curricula")
    .select("id, title, verification_status, is_active")
    .eq("id", curriculumId)
    .maybeSingle();

  if (findErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi kiểm tra chương trình học: ${findErr.message}`);
  }
  if (!existing) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy chương trình học.");
  }

  const patch: Record<string, unknown> = {};
  if (typeof updates.title === "string" && updates.title.trim()) {
    patch.title = updates.title.trim().slice(0, 200);
  }
  if (updates.description !== undefined) {
    patch.description = typeof updates.description === "string" ? updates.description.trim() : null;
  }
  if (typeof updates.textbook_series === "string" && updates.textbook_series.trim()) {
    patch.textbook_series = updates.textbook_series.trim().slice(0, 120);
  }
  if (typeof updates.curriculum_framework === "string" && updates.curriculum_framework.trim()) {
    patch.curriculum_framework = updates.curriculum_framework.trim().slice(0, 120);
  }
  if (
    updates.verification_status === "draft" ||
    updates.verification_status === "needs_review" ||
    updates.verification_status === "verified"
  ) {
    patch.verification_status = updates.verification_status;
  }
  if (typeof updates.is_active === "boolean") {
    patch.is_active = updates.is_active;
  }
  if (typeof updates.version === "string" && updates.version.trim()) {
    patch.version = updates.version.trim().slice(0, 40);
  }

  const { data: updated, error: updErr } = await client
    .from("curricula")
    .update(patch)
    .eq("id", curriculumId)
    .select("*")
    .single();

  if (updErr || !updated) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể cập nhật chương trình: ${updErr?.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "curriculum.update",
    resourceType: "curriculum",
    resourceId: curriculumId,
    metadata: {
      previousStatus: (existing as any).verification_status,
      nextStatus: (updated as any).verification_status,
      isActive: (updated as any).is_active,
    },
  });

  return updated;
}

export async function getAdminCurriculumNodes(client: SupabaseClient, curriculumId: string) {
  return listKnowledgeNodes(
    client,
    {
      curriculum_id: curriculumId,
      include_tree: true,
      include_drafts: true,
    },
    "admin"
  );
}

export async function deleteAdminKnowledgeNodeSafely(
  client: SupabaseClient,
  actor: AdminActor,
  nodeId: string
) {
  const { data: existing, error: fetchErr } = await client
    .from("knowledge_nodes")
    .select("id, code, title, is_active")
    .eq("id", nodeId)
    .maybeSingle();

  if (fetchErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi kiểm tra đơn vị kiến thức: ${fetchErr.message}`);
  }
  if (!existing) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy đơn vị kiến thức.");
  }

  const [childRes, questionsRes, masteryRes, docLessonRes] = await Promise.all([
    client
      .from("knowledge_nodes")
      .select("id", { head: true, count: "exact" })
      .eq("parent_id", nodeId)
      .eq("is_active", true),
    client
      .from("questions")
      .select("id", { head: true, count: "exact" })
      .eq("knowledge_node_id", nodeId),
    client
      .from("knowledge_mastery")
      .select("id", { head: true, count: "exact" })
      .eq("knowledge_node_id", nodeId),
    client
      .from("documents")
      .select("id", { head: true, count: "exact" })
      .or(`chapter_id.eq.${nodeId},lesson_id.eq.${nodeId}`),
  ]);

  const dependencies = {
    childNodes: childRes.count ?? 0,
    questions: questionsRes.count ?? 0,
    masteryRecords: masteryRes.count ?? 0,
    documents: docLessonRes.count ?? 0,
  };

  const totalDeps =
    dependencies.childNodes +
    dependencies.questions +
    dependencies.masteryRecords +
    dependencies.documents;

  if (totalDeps > 0) {
    throw new DiagnosisHttpError(
      409,
      "DEPENDENCY_CONFLICT",
      `Không thể xóa đơn vị kiến thức "${(existing as any).title}" vì đang có dữ liệu phụ thuộc (${dependencies.childNodes} mục con, ${dependencies.questions} câu hỏi, ${dependencies.masteryRecords} hồ sơ năng lực, ${dependencies.documents} tài liệu).`,
      {
        dependencies: [
          `childNodes=${dependencies.childNodes}`,
          `questions=${dependencies.questions}`,
          `masteryRecords=${dependencies.masteryRecords}`,
          `documents=${dependencies.documents}`,
        ],
      }
    );
  }

  const { error: delErr } = await client
    .from("knowledge_nodes")
    .update({ is_active: false })
    .eq("id", nodeId);

  if (delErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể vô hiệu hóa đơn vị kiến thức: ${delErr.message}`);
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "curriculum.node_archive",
    resourceType: "knowledge_node",
    resourceId: nodeId,
    metadata: { code: (existing as any).code, title: (existing as any).title },
  });

  return { archived: true, id: nodeId };
}

export async function listAdminDocuments(
  client: SupabaseClient,
  filters: {
    search?: string;
    permissionStatus?: string;
    processingStatus?: string;
    grade?: number;
    subject?: string;
    page?: number;
    pageSize?: number;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.max(1, Math.min(filters.pageSize ?? 20, 100));
  const offset = (page - 1) * pageSize;

  let query = client
    .from("documents")
    .select(
      `
      *,
      permissions:document_permissions(*),
      uploader:profiles!documents_uploaded_by_fkey(id, full_name, email),
      jobs:document_ingestion_jobs(id, status, error_message, created_at, completed_at)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (filters.permissionStatus && filters.permissionStatus !== "all") {
    query = query.eq("permission_status", filters.permissionStatus);
  }
  if (filters.processingStatus && filters.processingStatus !== "all") {
    query = query.eq("processing_status", filters.processingStatus);
  }
  if (typeof filters.grade === "number" && filters.grade >= 6 && filters.grade <= 12) {
    query = query.eq("grade", filters.grade);
  }
  if (filters.subject && filters.subject.trim()) {
    const variants = getSubjectVariantsForQuery(filters.subject.trim());
    if (variants.length > 1) {
      query = query.in("subject", variants);
    } else {
      query = query.ilike("subject", `%${filters.subject.trim()}%`);
    }
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    query = query.or(`title.ilike.%${q}%,file_name.ilike.%${q}%`);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể tải danh sách tài liệu: ${error.message}`);
  }

  return {
    documents: data ?? [],
    total: count ?? (data ?? []).length,
    page,
    pageSize,
  };
}

export async function getAdminDocumentDetail(client: SupabaseClient, documentId: string) {
  const [{ data: doc, error: docErr }, { data: extraction }, { data: chunks }, { data: history }] =
    await Promise.all([
      client
        .from("documents")
        .select(
          `
          *,
          permissions:document_permissions(*),
          uploader:profiles!documents_uploaded_by_fkey(id, full_name, email),
            jobs:document_ingestion_jobs(id, document_id, job_type, status, error_message, attempt_count, max_attempts, next_retry_at, started_at, completed_at, created_at, updated_at, result_metadata)
        `
        )
        .eq("id", documentId)
        .maybeSingle(),
      client
        .from("document_extractions")
        .select("*")
        .eq("document_id", documentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("document_chunks")
        .select("id, chunk_index, embedding_status, token_count, content, metadata, error_message")
        .eq("document_id", documentId)
        .order("chunk_index", { ascending: true })
        .limit(50),
      client
        .from("document_status_history")
        .select(
          `
          *,
          actor:profiles!document_status_history_changed_by_fkey(id, full_name, email)
        `
        )
        .eq("document_id", documentId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  if (docErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi tải chi tiết tài liệu: ${docErr.message}`);
  }
  if (!doc) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy tài liệu.");
  }

  const normalizedExtraction = extraction
    ? {
        ...extraction,
        normalized_text:
          (extraction as any).normalized_text ?? (extraction as any).extracted_text ?? "",
        character_count:
          (extraction as any).character_count ??
          String((extraction as any).normalized_text ?? (extraction as any).extracted_text ?? "").length,
      }
    : null;

  const chunkRows = chunks ?? [];
  const chunkStats = {
    total: chunkRows.length,
    completed: chunkRows.filter((c: any) => c.embedding_status === "completed").length,
    pending: chunkRows.filter((c: any) => c.embedding_status === "pending").length,
    failed: chunkRows.filter((c: any) => c.embedding_status === "failed").length,
    revoked: chunkRows.filter((c: any) => c.embedding_status === "revoked").length,
  };

  return {
    document: doc,
    extraction: normalizedExtraction,
    chunkStats,
    chunks: chunkRows,
    statusHistory: history ?? [],
  };
}

export async function retryAdminDocumentIngestion(
  userClient: SupabaseClient,
  auditClient: SupabaseClient,
  actor: AdminActor,
  documentId: string
) {
  return enqueueAdminDocumentIngestion(userClient, auditClient, actor, documentId);
}

export async function enqueueAdminDocumentIngestion(
  userClient: SupabaseClient,
  auditClient: SupabaseClient,
  actor: AdminActor,
  documentId: string,
  idempotencyKey?: string
) {
  const key = idempotencyKey?.trim() || randomUUID();
  const { data, error } = await userClient.rpc("enqueue_document_ingestion_job", {
    p_document_id: documentId,
    p_idempotency_key: key,
  });

  if (error) {
    if (error.code === "42501") {
      throw new DiagnosisHttpError(
        403,
        "FORBIDDEN",
        "Document is not approved for background processing."
      );
    }
    if (error.code === "22023") {
      throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Invalid document ingestion request.");
    }
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      "Could not enqueue document extraction."
    );
  }

  const job = Array.isArray(data) ? data[0] : data;
  if (!job || typeof job.id !== "string") {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      "Document ingestion queue returned an invalid job."
    );
  }

  await recordAuditLog(auditClient, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "document.enqueue_ingestion",
    resourceType: "document",
    resourceId: documentId,
    metadata: { jobId: job.id, status: job.status, jobType: job.job_type },
  });

  return {
    jobId: job.id as string,
    status: job.status as string,
    attemptCount: job.attempt_count as number,
    maxAttempts: job.max_attempts as number,
  };
}

export async function editAdminDocumentExtraction(
  client: SupabaseClient,
  actor: AdminActor,
  documentId: string,
  text: string
) {
  const result = await updateDocumentExtractionText(client, documentId, actor.id, text);
  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "document.edit_extraction",
    resourceType: "document",
    resourceId: documentId,
    metadata: {
      characterCount: result.characterCount,
      pipelineStatus: result.pipelineStatus,
      qualityPassed: result.qualityReport.qualityPassed,
    },
  });
  return result;
}

export async function triggerAdminDocumentEmbedding(
  client: SupabaseClient,
  actor: AdminActor,
  documentId: string
) {
  const result = await processDocumentEmbeddingPipeline(client, documentId);
  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "document.embed_index",
    resourceType: "document",
    resourceId: documentId,
    metadata: result,
  });
  return result;
}

export async function listAdminExternalLinks(
  client: SupabaseClient,
  filters: { subject?: string; grade?: number; status?: string }
) {
  let lrQuery = client
    .from("learning_resources")
    .select(
      `
      *,
      lesson:knowledge_nodes(
        id, code, title, curriculum_id,
        curriculum:curricula(id, title, subject, grade, textbook_series)
      )
    `
    )
    .order("updated_at", { ascending: false })
    .limit(120);

  let delQuery = client
    .from("document_external_links")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(120);

  const [lrRes, delRes] = await Promise.all([lrQuery, delQuery]);
  if (lrRes.error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", lrRes.error.message);
  }

  const combined = [
    ...(lrRes.data || []).map((row: any) => {
      const curr = row.lesson?.curriculum;
      return {
        id: row.id,
        table: "learning_resources" as const,
        title: row.fetched_page_title || row.lesson?.title || row.source_name,
        source_name: row.source_name,
        url: row.source_url,
        canonical_url: row.canonical_url ?? null,
        fetched_page_title: row.fetched_page_title ?? null,
        verified_domain: row.verified_domain ?? null,
        http_status: row.http_status ?? null,
        verification_status: row.verification_status,
        pipeline_status:
          row.pipeline_status ||
          (row.verification_status === "verified" ? "LINK_VERIFIED" : "LINK_NOT_VERIFIED"),
        verification_error_code: row.verification_error_code ?? null,
        verification_details: row.verification_details ?? {},
        content_mode: "EXTERNAL_REFERENCE" as const,
        subject: curr?.subject || "Vật lý",
        grade: curr?.grade ?? 10,
        lesson_id: row.lesson_id,
        lesson_title: row.lesson?.title ?? null,
        usage_notes: row.usage_notes ?? null,
        last_verified_at: row.last_verified_at ?? row.last_checked_at,
        updated_at: row.updated_at,
      };
    }),
    ...(delRes.data || []).map((row: any) => ({
      id: row.id,
      table: "document_external_links" as const,
      title: row.title,
      source_name: row.source_name,
      url: row.url,
      canonical_url: row.canonical_url ?? null,
      fetched_page_title: row.fetched_page_title ?? null,
      verified_domain: row.verified_domain ?? null,
      http_status: row.http_status ?? null,
      verification_status: row.verification_status,
      pipeline_status:
        row.pipeline_status ||
        (row.verification_status === "verified" ? "LINK_VERIFIED" : "LINK_NOT_VERIFIED"),
      verification_error_code: row.verification_error_code ?? null,
      verification_details: row.verification_details ?? {},
      content_mode: "EXTERNAL_REFERENCE" as const,
      subject: row.subject,
      grade: row.grade,
      lesson_id: row.lesson_id ?? null,
      lesson_title: null,
      usage_notes: row.description || row.permission_notes || null,
      last_verified_at: row.last_verified_at ?? row.updated_at,
      updated_at: row.updated_at,
    })),
  ].filter((item) => {
    if (filters.subject && filters.subject !== "all") {
      const target = canonicalizeSubject(filters.subject);
      const itemCanon = canonicalizeSubject(item.subject);
      if (target && itemCanon && target !== itemCanon) return false;
      if (!target && !item.subject.toLowerCase().includes(filters.subject.toLowerCase())) return false;
    }
    if (filters.grade && item.grade !== filters.grade) return false;
    if (filters.status && filters.status !== "all") {
      if (item.pipeline_status !== filters.status && item.verification_status !== filters.status) {
        return false;
      }
    }
    return true;
  });

  return { links: combined, total: combined.length };
}

export async function createAdminExternalLink(
  client: SupabaseClient,
  actor: AdminActor,
  input: {
    title: string;
    url: string;
    source_name: string;
    subject: string;
    grade: number;
    curriculum_id?: string | null;
    lesson_id?: string | null;
    description?: string | null;
  }
) {
  const verification = await verifyExternalUrl(input.url, {
    subject: input.subject,
    grade: input.grade,
    lessonTitle: input.title,
    expectedSourceName: input.source_name,
  });

  const isVerified = verification.status === "LINK_VERIFIED";
  const canonSubject = canonicalizeSubject(input.subject) || input.subject;

  const insertPayload = {
    title: input.title.trim(),
    url: verification.finalUrl || input.url.trim(),
    source_name: input.source_name.trim(),
    subject: canonSubject,
    grade: input.grade,
    curriculum_id: input.curriculum_id || null,
    lesson_id: input.lesson_id || null,
    description: input.description?.trim() || null,
    permission_notes: "EXTERNAL_REFERENCE metadata-only (no third-party body scraping).",
    verification_status: isVerified ? "verified" : "needs_review",
    content_mode: "EXTERNAL_REFERENCE",
    pipeline_status: verification.status,
    canonical_url: verification.canonicalUrl,
    fetched_page_title: verification.pageTitle,
    verified_domain: verification.domain,
    http_status: verification.httpStatus,
    redirect_chain: verification.redirectChain,
    verification_error_code: verification.errorCode,
    verification_details: {
      reasons: verification.reasons,
      description: verification.description,
      checkedAt: verification.checkedAt,
    },
    last_verified_at: verification.checkedAt,
    created_by: actor.id,
  };

  let { data, error } = await client
    .from("document_external_links")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await client
      .from("document_external_links")
      .insert({
        title: input.title.trim(),
        url: verification.finalUrl || input.url.trim(),
        source_name: input.source_name.trim(),
        subject: canonSubject,
        grade: input.grade,
        curriculum_id: input.curriculum_id || null,
        lesson_id: input.lesson_id || null,
        description: input.description?.trim() || null,
        permission_notes: "EXTERNAL_REFERENCE metadata-only",
        verification_status: isVerified ? "verified" : "needs_review",
        created_by: actor.id,
      })
      .select("*")
      .single());
  }

  if (error || !data) {
    throw new DiagnosisHttpError(
      500,
      "DATABASE_ERROR",
      `Không thể lưu liên kết ngoài: ${error?.message}`
    );
  }

  await recordAuditLog(client, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "external_link.create",
    resourceType: "external_link",
    resourceId: data.id,
    metadata: {
      url: insertPayload.url,
      status: verification.status,
      errorCode: verification.errorCode,
    },
  });

  return { link: data, verification };
}

export async function reverifyOrUpdateAdminExternalLink(
  client: SupabaseClient,
  actor: AdminActor,
  id: string,
  action: "verify" | "revoke",
  tableHint?: "learning_resources" | "document_external_links"
) {
  const targetTables: Array<"learning_resources" | "document_external_links"> = tableHint
    ? [tableHint]
    : ["document_external_links", "learning_resources"];

  for (const table of targetTables) {
    const { data: existing } = await client.from(table).select("*").eq("id", id).maybeSingle();
    if (!existing) continue;

    if (action === "revoke") {
      let { error } = await client
        .from(table)
        .update({ verification_status: "needs_review", pipeline_status: "REVOKED" })
        .eq("id", id);
      if (error && isMissingColumnError(error)) {
        await client.from(table).update({ verification_status: "needs_review" }).eq("id", id);
      }
      return { id, table, pipeline_status: "REVOKED" };
    }

    const urlToVerify = table === "learning_resources" ? existing.source_url : existing.url;
    const verification = await verifyExternalUrl(urlToVerify, {
      subject: existing.subject || undefined,
      grade: existing.grade || undefined,
      lessonTitle: existing.title || undefined,
      expectedSourceName: existing.source_name || undefined,
    });

    const isVerified = verification.status === "LINK_VERIFIED";
    const { error } = await client
      .from(table)
      .update({
        verification_status: isVerified ? "verified" : "needs_review",
        pipeline_status: verification.status,
        canonical_url: verification.canonicalUrl,
        fetched_page_title: verification.pageTitle,
        verified_domain: verification.domain,
        http_status: verification.httpStatus,
        redirect_chain: verification.redirectChain,
        verification_error_code: verification.errorCode,
        verification_details: {
          reasons: verification.reasons,
          description: verification.description,
          checkedAt: verification.checkedAt,
        },
        last_verified_at: verification.checkedAt,
      })
      .eq("id", id);

    if (error && isMissingColumnError(error)) {
      await client
        .from(table)
        .update({ verification_status: isVerified ? "verified" : "needs_review" })
        .eq("id", id);
    }

    await recordAuditLog(client, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "external_link.verify",
      resourceType: table,
      resourceId: id,
      metadata: { status: verification.status, errorCode: verification.errorCode },
    });

    return { id, table, verification };
  }

  throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy liên kết ngoài.");
}

export async function deleteAdminExternalLink(
  client: SupabaseClient,
  actor: AdminActor,
  id: string
) {
  const { data: delRes } = await client
    .from("document_external_links")
    .delete()
    .eq("id", id)
    .select("id");
  if (delRes && delRes.length > 0) {
    await recordAuditLog(client, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "external_link.delete",
      resourceType: "document_external_links",
      resourceId: id,
    });
    return { deleted: true, id, table: "document_external_links" };
  }

  const { data: lrRes } = await client
    .from("learning_resources")
    .delete()
    .eq("id", id)
    .select("id");
  if (lrRes && lrRes.length > 0) {
    await recordAuditLog(client, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "external_link.delete",
      resourceType: "learning_resources",
      resourceId: id,
    });
    return { deleted: true, id, table: "learning_resources" };
  }

  throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy liên kết cần xóa.");
}

export async function listAdminQuestions(
  client: SupabaseClient,
  filters: {
    curriculumId?: string;
    knowledgeNodeId?: string;
    questionType?: string;
    cognitiveLevel?: string;
    reviewStatus?: string;
    originType?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.max(1, Math.min(filters.pageSize ?? 20, 100));
  const offset = (page - 1) * pageSize;

  let query = client
    .from("questions")
    .select(
      `
      id, curriculum_id, knowledge_node_id, question_type, cognitive_level, difficulty, difficulty_level,
      prompt, estimated_seconds, is_published, review_status, reviewed_by, reviewed_at,
      source_reference, version, origin_type, created_at, updated_at,
      knowledge_node:knowledge_nodes(id, code, title, node_type),
      curriculum:curricula(id, title, subject, grade)
    `,
      { count: "exact" }
    )
    .order("updated_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (filters.curriculumId) {
    query = query.eq("curriculum_id", filters.curriculumId);
  }
  if (filters.knowledgeNodeId) {
    query = query.eq("knowledge_node_id", filters.knowledgeNodeId);
  }
  if (filters.questionType && filters.questionType !== "all") {
    query = query.eq("question_type", filters.questionType);
  }
  if (filters.cognitiveLevel && filters.cognitiveLevel !== "all") {
    query = query.eq("cognitive_level", filters.cognitiveLevel);
  }
  if (filters.reviewStatus && filters.reviewStatus !== "all") {
    if (filters.reviewStatus === "published") {
      query = query.eq("is_published", true);
    } else if (filters.reviewStatus === "unpublished") {
      query = query.eq("is_published", false);
    } else {
      query = query.eq("review_status", filters.reviewStatus);
    }
  }
  if (filters.originType && filters.originType !== "all") {
    query = query.eq("origin_type", filters.originType);
  }
  if (filters.search && filters.search.trim()) {
    const term = filters.search.trim();
    query = query.or(`prompt.ilike.%${term}%,source_reference.ilike.%${term}%`);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể tải ngân hàng câu hỏi: ${error.message}`);
  }

  return {
    questions: data ?? [],
    total: count ?? (data ?? []).length,
    page,
    pageSize,
  };
}

export async function getAdminQuestionDetail(
  client: SupabaseClient,
  adminClient: SupabaseClient | null,
  questionId: string
) {
  const reader = adminClient ?? client;
  const [{ data: question, error: qErr }, { data: options }, { data: revisions }] = await Promise.all([
    reader
      .from("questions")
      .select(
        `
        *,
        knowledge_node:knowledge_nodes(id, code, title),
        curriculum:curricula(id, title, subject, grade)
      `
      )
      .eq("id", questionId)
      .maybeSingle(),
    reader
      .from("question_options")
      .select("*")
      .eq("question_id", questionId)
      .order("sort_order", { ascending: true }),
    reader
      .from("question_revisions")
      .select("*")
      .eq("question_id", questionId)
      .order("version", { ascending: false })
      .limit(15),
  ]);

  if (qErr) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Lỗi tải chi tiết câu hỏi: ${qErr.message}`);
  }
  if (!question) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy câu hỏi.");
  }

  let answerKey: any = null;
  if (adminClient) {
    const { data: akRow } = await adminClient
      .from("question_answer_keys")
      .select("*")
      .eq("question_id", questionId)
      .maybeSingle();
    answerKey = akRow ?? null;
  }

  return {
    question,
    options: options ?? [],
    answerKey,
    revisions: revisions ?? [],
  };
}

export async function createAdminQuestion(
  client: SupabaseClient,
  adminClient: SupabaseClient | null,
  actor: AdminActor,
  input: {
    curriculum_id: string;
    knowledge_node_id: string;
    question_type: "single_choice" | "multiple_choice" | "true_false" | "short_answer";
    cognitive_level: "recognition" | "comprehension" | "application" | "high_application";
    difficulty_level: number;
    prompt: string;
    source_reference?: string | null;
    origin_type?: "manual" | "curriculum_import" | "ai_generated";
    estimated_seconds?: number;
    options?: Array<{ option_label: string; option_text: string; is_correct?: boolean }>;
    accepted_text_answers?: string[];
    explanation?: string;
  }
) {
  const writer = adminClient ?? client;
  const prompt = (input.prompt || "").trim();
  if (!prompt || prompt.length < 5) {
    throw new DiagnosisHttpError(400, "VALIDATION_ERROR", "Nội dung câu hỏi phải dài ít nhất 5 ký tự.");
  }

  const originType = input.origin_type ?? "manual";
  // CRITICAL: AI-generated questions must stay unapproved drafts until explicit human review
  const initialReviewStatus = originType === "ai_generated" ? "draft" : "needs_review";
  const difficultyLevel = Math.max(1, Math.min(5, Math.round(input.difficulty_level || 2)));
  const difficultyNormalized = Number((difficultyLevel / 5).toFixed(2));

  const { data: createdQ, error: qErr } = await writer
    .from("questions")
    .insert({
      curriculum_id: input.curriculum_id,
      knowledge_node_id: input.knowledge_node_id,
      question_type: input.question_type,
      cognitive_level: input.cognitive_level,
      difficulty: difficultyNormalized,
      difficulty_level: difficultyLevel,
      prompt,
      source_reference: input.source_reference?.trim() || null,
      estimated_seconds: input.estimated_seconds ?? 60,
      is_published: false,
      review_status: initialReviewStatus,
      origin_type: originType,
      version: 1,
      updated_by: actor.id,
    })
    .select("*")
    .single();

  if (qErr || !createdQ) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể tạo câu hỏi: ${qErr?.message}`);
  }

  const insertedOptions: Array<{ id: string; is_correct: boolean }> = [];
  if (Array.isArray(input.options) && input.options.length > 0) {
    for (let i = 0; i < input.options.length; i += 1) {
      const opt = input.options[i];
      const { data: optRow, error: optErr } = await writer
        .from("question_options")
        .insert({
          question_id: createdQ.id,
          option_label: opt.option_label.trim(),
          option_text: opt.option_text.trim(),
          sort_order: i,
        })
        .select("id")
        .single();
      if (!optErr && optRow) {
        insertedOptions.push({ id: optRow.id, is_correct: Boolean(opt.is_correct) });
      }
    }
  }

  const correctIds = insertedOptions.filter((o) => o.is_correct).map((o) => o.id);
  const { error: keyErr } = await writer.from("question_answer_keys").insert({
    question_id: createdQ.id,
    correct_option_id: correctIds[0] ?? null,
    correct_option_ids: correctIds,
    accepted_text_answers: Array.isArray(input.accepted_text_answers) ? input.accepted_text_answers : [],
    explanation: input.explanation?.trim() || null,
  });

  if (keyErr) {
    console.warn("[QuestionAdmin] Could not persist answer key (ensure service role key is set):", keyErr.message);
  }

  await writer.from("question_revisions").insert({
    question_id: createdQ.id,
    version: 1,
    prompt,
    question_type: input.question_type,
    cognitive_level: input.cognitive_level,
    difficulty_level: difficultyLevel,
    review_status: initialReviewStatus,
    source_reference: input.source_reference?.trim() || null,
    changed_by: actor.id,
    change_note: originType === "ai_generated" ? "Khởi tạo nháp từ nguồn AI" : "Tạo mới câu hỏi",
  });

  await recordAuditLog(writer, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "question.create",
    resourceType: "question",
    resourceId: createdQ.id,
    metadata: { originType, reviewStatus: initialReviewStatus },
  });

  return createdQ;
}

export async function updateAdminQuestion(
  client: SupabaseClient,
  adminClient: SupabaseClient | null,
  actor: AdminActor,
  questionId: string,
  input: {
    prompt?: string;
    cognitive_level?: "recognition" | "comprehension" | "application" | "high_application";
    difficulty_level?: number;
    source_reference?: string | null;
    explanation?: string | null;
    accepted_text_answers?: string[];
    options?: Array<{ option_label: string; option_text: string; is_correct?: boolean }>;
    change_note?: string;
  }
) {
  const writer = adminClient ?? client;
  const { data: existing, error: fetchErr } = await writer
    .from("questions")
    .select("*")
    .eq("id", questionId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy câu hỏi cần cập nhật.");
  }

  const nextVersion = Number((existing as any).version ?? 1) + 1;
  const nextDifficulty =
    typeof input.difficulty_level === "number"
      ? Math.max(1, Math.min(5, Math.round(input.difficulty_level)))
      : (existing as any).difficulty_level ?? 2;

  const patch: Record<string, unknown> = {
    version: nextVersion,
    updated_by: actor.id,
  };
  if (typeof input.prompt === "string" && input.prompt.trim()) {
    patch.prompt = input.prompt.trim();
  }
  if (input.cognitive_level) {
    patch.cognitive_level = input.cognitive_level;
  }
  if (typeof input.difficulty_level === "number") {
    patch.difficulty_level = nextDifficulty;
    patch.difficulty = Number((nextDifficulty / 5).toFixed(2));
  }
  if (input.source_reference !== undefined) {
    patch.source_reference = input.source_reference ? input.source_reference.trim() : null;
  }

  const { data: updated, error: updErr } = await writer
    .from("questions")
    .update(patch)
    .eq("id", questionId)
    .select("*")
    .single();

  if (updErr || !updated) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể cập nhật câu hỏi: ${updErr?.message}`);
  }

  if (Array.isArray(input.options)) {
    await writer.from("question_options").delete().eq("question_id", questionId);
    const insertedOpts: Array<{ id: string; is_correct: boolean }> = [];
    for (let i = 0; i < input.options.length; i += 1) {
      const opt = input.options[i];
      const { data: optRow } = await writer
        .from("question_options")
        .insert({
          question_id: questionId,
          option_label: opt.option_label.trim(),
          option_text: opt.option_text.trim(),
          sort_order: i,
        })
        .select("id")
        .single();
      if (optRow) insertedOpts.push({ id: optRow.id, is_correct: Boolean(opt.is_correct) });
    }
    const correctIds = insertedOpts.filter((o) => o.is_correct).map((o) => o.id);
    await writer.from("question_answer_keys").upsert(
      {
        question_id: questionId,
        correct_option_id: correctIds[0] ?? null,
        correct_option_ids: correctIds,
        ...(Array.isArray(input.accepted_text_answers)
          ? { accepted_text_answers: input.accepted_text_answers }
          : {}),
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      },
      { onConflict: "question_id" }
    );
  } else if (input.explanation !== undefined || Array.isArray(input.accepted_text_answers)) {
    await writer.from("question_answer_keys").upsert(
      {
        question_id: questionId,
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        ...(Array.isArray(input.accepted_text_answers)
          ? { accepted_text_answers: input.accepted_text_answers }
          : {}),
      },
      { onConflict: "question_id" }
    );
  }

  await writer.from("question_revisions").insert({
    question_id: questionId,
    version: nextVersion,
    prompt: (updated as any).prompt,
    question_type: (updated as any).question_type,
    cognitive_level: (updated as any).cognitive_level,
    difficulty_level: nextDifficulty,
    review_status: (updated as any).review_status,
    source_reference: (updated as any).source_reference ?? null,
    changed_by: actor.id,
    change_note: input.change_note?.trim() || "Cập nhật nội dung câu hỏi",
  });

  await recordAuditLog(writer, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "question.update",
    resourceType: "question",
    resourceId: questionId,
    metadata: { version: nextVersion },
  });

  return updated;
}

export async function reviewAdminQuestion(
  client: SupabaseClient,
  adminClient: SupabaseClient | null,
  actor: AdminActor,
  questionId: string,
  decision: "approve" | "reject" | "publish" | "unpublish",
  note?: string
) {
  const writer = adminClient ?? client;
  const { data: existing, error: fetchErr } = await writer
    .from("questions")
    .select("*")
    .eq("id", questionId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new DiagnosisHttpError(404, "NOT_FOUND", "Không tìm thấy câu hỏi.");
  }

  const patch: Record<string, unknown> = {
    reviewed_by: actor.id,
    reviewed_at: new Date().toISOString(),
    updated_by: actor.id,
  };

  if (decision === "approve") {
    patch.review_status = "verified";
  } else if (decision === "publish") {
    patch.review_status = "verified";
    patch.is_published = true;
  } else if (decision === "unpublish") {
    patch.is_published = false;
  } else if (decision === "reject") {
    patch.review_status = "rejected";
    patch.is_published = false;
  }

  const nextVersion = Number((existing as any).version ?? 1) + 1;
  patch.version = nextVersion;

  const { data: updated, error: updErr } = await writer
    .from("questions")
    .update(patch)
    .eq("id", questionId)
    .select("*")
    .single();

  if (updErr || !updated) {
    throw new DiagnosisHttpError(500, "DATABASE_ERROR", `Không thể xử lý trạng thái câu hỏi: ${updErr?.message}`);
  }

  await writer.from("question_revisions").insert({
    question_id: questionId,
    version: nextVersion,
    prompt: (updated as any).prompt,
    question_type: (updated as any).question_type,
    cognitive_level: (updated as any).cognitive_level,
    difficulty_level: (updated as any).difficulty_level ?? 2,
    review_status: (updated as any).review_status,
    source_reference: (updated as any).source_reference ?? null,
    changed_by: actor.id,
    change_note: note?.trim() || `Quyết định kiểm duyệt: ${decision}`,
  });

  await recordAuditLog(writer, {
    actorId: actor.id,
    actorRole: actor.role,
    action: `question.${decision}`,
    resourceType: "question",
    resourceId: questionId,
    metadata: {
      previousReviewStatus: (existing as any).review_status,
      nextReviewStatus: (updated as any).review_status,
      isPublished: (updated as any).is_published,
      note: note?.trim() ?? null,
    },
  });

  return updated;
}
