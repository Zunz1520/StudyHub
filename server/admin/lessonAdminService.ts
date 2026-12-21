import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminLessonSummary,
  LessonPublicationStatus,
  LessonSectionItem,
  LessonSectionType,
} from "../../src/types/learning";
import type { AdminActor } from "./adminService";
import { recordAuditLog } from "./auditService";
import { hasPermission } from "../middleware/rbac";
import {
  LearningHttpError,
  assertSafeStringArray,
  assertSafeText,
  assertValidUuid,
  normalizeSlug,
  validateSectionsPayload,
} from "../learning/contentValidator";
import { canonicalizeSubject } from "../learning/subjectTaxonomy";

export interface AdminLessonDetailPayload {
  lesson: AdminLessonSummary & {
    learningObjectives: string[];
    reviewNotes: string | null;
    createdAt: string;
  };
  sections: LessonSectionItem[];
  versions: Array<{
    id: string;
    versionNumber: number;
    title: string;
    statusAtSnapshot: LessonPublicationStatus;
    changeSummary: string | null;
    createdAt: string;
  }>;
  reviews: Array<{
    id: string;
    versionNumber: number;
    reviewerId: string | null;
    actorRole: string;
    action: string;
    comment: string | null;
    createdAt: string;
  }>;
}

function mapAdminLessonSummary(
  row: Record<string, any>,
  currMap: Map<string, Record<string, any>>,
  nodeMap: Map<string, Record<string, any>>,
  sectionCounts: Map<string, number>
): AdminLessonSummary {
  const curr = currMap.get(String(row.curriculum_id));
  const kn = nodeMap.get(String(row.knowledge_node_id));
  const ch = row.chapter_node_id ? nodeMap.get(String(row.chapter_node_id)) : undefined;

  return {
    id: String(row.id),
    curriculumId: String(row.curriculum_id),
    curriculumTitle: String(curr?.title ?? "Chương trình học"),
    subject: canonicalizeSubject(curr?.subject) ?? String(curr?.subject ?? "Chưa phân môn"),
    grade: Number(curr?.grade ?? 10),
    chapterNodeId: (row.chapter_node_id as string | null) ?? null,
    chapterTitle: ch ? String(ch.title) : null,
    knowledgeNodeId: String(row.knowledge_node_id),
    knowledgeNodeCode: String(kn?.code ?? ""),
    knowledgeNodeTitle: String(kn?.title ?? row.title),
    slug: String(row.slug),
    title: String(row.title),
    summary: (row.summary as string | null) ?? null,
    estimatedMinutes: Number(row.estimated_minutes ?? 20),
    difficultyLevel: Number(row.difficulty_level ?? 2),
    status: row.status as LessonPublicationStatus,
    currentVersion: Number(row.current_version ?? 1),
    publishedVersion: row.published_version ? Number(row.published_version) : null,
    publishedAt: (row.published_at as string | null) ?? null,
    sectionsCount: sectionCounts.get(String(row.id)) ?? 0,
    updatedAt: String(row.updated_at),
  };
}

export async function listAdminLessons(
  dbClient: SupabaseClient,
  filters: { curriculumId?: string; status?: string; search?: string }
) {
  const [lessonsRes, currRes, nodesRes, sectionsRes] = await Promise.all([
    dbClient
      .from("lessons")
      .select("*")
      .order("updated_at", { ascending: false }),
    dbClient
      .from("curricula")
      .select("id, code, title, subject, grade, textbook_series, is_active")
      .order("subject", { ascending: true })
      .order("grade", { ascending: true }),
    dbClient
      .from("knowledge_nodes")
      .select("id, curriculum_id, parent_id, code, title, node_type, sort_order")
      .eq("is_active", true)
      .in("node_type", ["chapter", "lesson"])
      .order("sort_order", { ascending: true }),
    dbClient.from("lesson_sections").select("id, lesson_id"),
  ]);

  if (lessonsRes.error) {
    throw new LearningHttpError(
      500,
      "ADMIN_LESSONS_QUERY_FAILED",
      `Không thể tải danh sách bài học: ${lessonsRes.error.message}`
    );
  }

  const curricula = (currRes.data ?? []) as Array<Record<string, any>>;
  const nodes = (nodesRes.data ?? []) as Array<Record<string, any>>;
  const rawLessons = (lessonsRes.data ?? []) as Array<Record<string, any>>;

  const currMap = new Map(curricula.map((c) => [String(c.id), c]));
  const nodeMap = new Map(nodes.map((n) => [String(n.id), n]));
  const sectionCounts = new Map<string, number>();
  for (const s of (sectionsRes.data ?? []) as Array<Record<string, any>>) {
    const lid = String(s.lesson_id);
    sectionCounts.set(lid, (sectionCounts.get(lid) ?? 0) + 1);
  }

  const searchLower = filters.search?.trim().toLowerCase() ?? "";

  const lessons = rawLessons
    .map((r) => mapAdminLessonSummary(r, currMap, nodeMap, sectionCounts))
    .filter((item) => {
      if (filters.curriculumId && item.curriculumId !== filters.curriculumId) return false;
      if (filters.status && filters.status !== "all" && item.status !== filters.status) return false;
      if (searchLower) {
        const hay = `${item.title} ${item.knowledgeNodeCode} ${item.knowledgeNodeTitle} ${item.subject}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

  const authoredNodeIds = new Set(rawLessons.map((l) => String(l.knowledge_node_id)));

  const availableCurricula = curricula.map((c) => ({
    id: String(c.id),
    code: String(c.code),
    title: String(c.title),
    subject: String(c.subject),
    grade: Number(c.grade),
    textbookSeries: String(c.textbook_series ?? ""),
  }));

  const availableLessonNodes = nodes
    .filter((n) => n.node_type === "lesson")
    .map((n) => ({
      id: String(n.id),
      curriculumId: String(n.curriculum_id),
      chapterNodeId: (n.parent_id as string | null) ?? null,
      code: String(n.code),
      title: String(n.title),
      hasLessonRecord: authoredNodeIds.has(String(n.id)),
    }));

  return {
    lessons,
    availableCurricula,
    availableLessonNodes,
  };
}

export async function getAdminLessonDetail(
  dbClient: SupabaseClient,
  lessonId: string
): Promise<AdminLessonDetailPayload> {
  assertValidUuid(lessonId, "lessonId");

  const { data: row, error } = await dbClient
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .maybeSingle();

  if (error || !row) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const [currRes, knRes, chRes, secRes, verRes, revRes] = await Promise.all([
    dbClient.from("curricula").select("*").eq("id", row.curriculum_id).maybeSingle(),
    dbClient.from("knowledge_nodes").select("*").eq("id", row.knowledge_node_id).maybeSingle(),
    row.chapter_node_id
      ? dbClient.from("knowledge_nodes").select("id, title").eq("id", row.chapter_node_id).maybeSingle()
      : Promise.resolve({ data: null }),
    dbClient
      .from("lesson_sections")
      .select("*")
      .eq("lesson_id", lessonId)
      .order("sort_order", { ascending: true }),
    dbClient
      .from("lesson_versions")
      .select("id, version_number, title, status_at_snapshot, change_summary, created_at")
      .eq("lesson_id", lessonId)
      .order("version_number", { ascending: false }),
    dbClient
      .from("lesson_content_reviews")
      .select("id, version_number, reviewer_id, actor_role, action, comment, created_at")
      .eq("lesson_id", lessonId)
      .order("created_at", { ascending: false }),
  ]);

  const sections: LessonSectionItem[] = ((secRes.data ?? []) as Array<Record<string, any>>).map(
    (s) => ({
      id: String(s.id),
      lessonId: String(s.lesson_id),
      sectionKey: String(s.section_key),
      title: String(s.title),
      sectionType: s.section_type as LessonSectionType,
      sortOrder: Number(s.sort_order ?? 0),
      contentJson: (s.content_json ?? {}) as Record<string, unknown>,
      metadata: (s.metadata ?? {}) as Record<string, unknown>,
      isPublished: Boolean(s.is_published),
      status: s.status as LessonSectionItem["status"],
      estimatedSeconds: Number(s.estimated_seconds ?? 120),
    })
  );

  const curr = currRes.data as Record<string, any> | null;
  const kn = knRes.data as Record<string, any> | null;
  const ch = chRes.data as Record<string, any> | null;

  return {
    lesson: {
      id: String(row.id),
      curriculumId: String(row.curriculum_id),
      curriculumTitle: String(curr?.title ?? "Chương trình học"),
      subject: canonicalizeSubject(curr?.subject) ?? String(curr?.subject ?? "Chưa phân môn"),
      grade: Number(curr?.grade ?? 10),
      chapterNodeId: (row.chapter_node_id as string | null) ?? null,
      chapterTitle: ch ? String(ch.title) : null,
      knowledgeNodeId: String(row.knowledge_node_id),
      knowledgeNodeCode: String(kn?.code ?? ""),
      knowledgeNodeTitle: String(kn?.title ?? row.title),
      slug: String(row.slug),
      title: String(row.title),
      summary: (row.summary as string | null) ?? null,
      estimatedMinutes: Number(row.estimated_minutes ?? 20),
      difficultyLevel: Number(row.difficulty_level ?? 2),
      status: row.status as LessonPublicationStatus,
      currentVersion: Number(row.current_version ?? 1),
      publishedVersion: row.published_version ? Number(row.published_version) : null,
      publishedAt: (row.published_at as string | null) ?? null,
      sectionsCount: sections.length,
      updatedAt: String(row.updated_at),
      learningObjectives: Array.isArray(row.learning_objectives)
        ? row.learning_objectives.map(String)
        : [],
      reviewNotes: (row.review_notes as string | null) ?? null,
      createdAt: String(row.created_at),
    },
    sections,
    versions: ((verRes.data ?? []) as Array<Record<string, any>>).map((v) => ({
      id: String(v.id),
      versionNumber: Number(v.version_number),
      title: String(v.title),
      statusAtSnapshot: v.status_at_snapshot as LessonPublicationStatus,
      changeSummary: (v.change_summary as string | null) ?? null,
      createdAt: String(v.created_at),
    })),
    reviews: ((revRes.data ?? []) as Array<Record<string, any>>).map((r) => ({
      id: String(r.id),
      versionNumber: Number(r.version_number),
      reviewerId: (r.reviewer_id as string | null) ?? null,
      actorRole: String(r.actor_role),
      action: String(r.action),
      comment: (r.comment as string | null) ?? null,
      createdAt: String(r.created_at),
    })),
  };
}

export async function createAdminLesson(
  dbClient: SupabaseClient,
  actor: AdminActor,
  rawBody: unknown
): Promise<AdminLessonDetailPayload> {
  if (!hasPermission(actor.role, "lessons", "create")) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền tạo bài học mới.");
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Dữ liệu tạo bài học không hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const knowledgeNodeId = assertValidUuid(body.knowledgeNodeId, "knowledgeNodeId");

  const { data: node, error: nodeErr } = await dbClient
    .from("knowledge_nodes")
    .select("id, curriculum_id, parent_id, code, title, node_type")
    .eq("id", knowledgeNodeId)
    .maybeSingle();

  if (nodeErr || !node) {
    throw new LearningHttpError(404, "KNOWLEDGE_NODE_NOT_FOUND", "Không tìm thấy chủ đề kiến thức.");
  }

  const { data: existingLesson } = await dbClient
    .from("lessons")
    .select("id")
    .eq("knowledge_node_id", knowledgeNodeId)
    .maybeSingle();

  if (existingLesson) {
    throw new LearningHttpError(
      409,
      "LESSON_ALREADY_EXISTS",
      "Chủ đề kiến thức này đã có bài học tương tác."
    );
  }

  const title = assertSafeText(body.title ?? node.title, "title", {
    required: true,
    maxLength: 240,
  });
  const summary = body.summary
    ? assertSafeText(body.summary, "summary", { maxLength: 2000 })
    : null;
  const learningObjectives = assertSafeStringArray(
    body.learningObjectives,
    "learningObjectives",
    20,
    500
  );

  const estimatedMinutesRaw = Number(body.estimatedMinutes ?? 20);
  if (!Number.isInteger(estimatedMinutesRaw) || estimatedMinutesRaw < 1 || estimatedMinutesRaw > 300) {
    throw new LearningHttpError(400, "INVALID_DURATION", "Thời lượng ước tính phải từ 1 đến 300 phút.");
  }

  const difficultyRaw = Number(body.difficultyLevel ?? 2);
  if (!Number.isInteger(difficultyRaw) || difficultyRaw < 1 || difficultyRaw > 5) {
    throw new LearningHttpError(400, "INVALID_DIFFICULTY", "Độ khó bài học phải từ 1 đến 5.");
  }

  const validatedSections =
    body.sections !== undefined ? validateSectionsPayload(body.sections) : [];

  const slugBase = normalizeSlug(body.slug ? String(body.slug) : `${node.code}-${title}`);
  const slug = slugBase || `lesson-${knowledgeNodeId.slice(0, 8)}`;

  const { data: insertedLesson, error: insErr } = await dbClient
    .from("lessons")
    .insert({
      curriculum_id: String(node.curriculum_id),
      chapter_node_id: node.parent_id ? String(node.parent_id) : null,
      knowledge_node_id: knowledgeNodeId,
      slug,
      title,
      summary,
      learning_objectives: learningObjectives,
      estimated_minutes: estimatedMinutesRaw,
      difficulty_level: difficultyRaw,
      status: "draft",
      current_version: 1,
      created_by: actor.id,
      updated_by: actor.id,
    })
    .select("*")
    .single();

  if (insErr || !insertedLesson) {
    throw new LearningHttpError(
      500,
      "LESSON_CREATE_FAILED",
      `Không thể tạo bài học mới: ${insErr?.message ?? "Unknown error"}`
    );
  }

  const lessonId = String(insertedLesson.id);

  if (validatedSections.length > 0) {
    const { error: secErr } = await dbClient.from("lesson_sections").insert(
      validatedSections.map((sec, idx) => ({
        lesson_id: lessonId,
        section_key: sec.sectionKey,
        title: sec.title,
        section_type: sec.sectionType,
        sort_order: idx + 1,
        content_json: sec.contentJson,
        metadata: sec.metadata,
        is_published: false,
        status: "draft",
        estimated_seconds: sec.estimatedSeconds,
        created_by: actor.id,
        updated_by: actor.id,
      }))
    );

    if (secErr) {
      throw new LearningHttpError(
        500,
        "SECTIONS_SAVE_FAILED",
        `Đã tạo bài học nhưng lưu sections thất bại: ${secErr.message}`
      );
    }
  }

  await dbClient.from("lesson_versions").insert({
    lesson_id: lessonId,
    version_number: 1,
    title,
    summary,
    learning_objectives: learningObjectives,
    sections_snapshot: validatedSections,
    status_at_snapshot: "draft",
    change_summary: "Khởi tạo bản nháp bài học đầu tiên",
    created_by: actor.id,
  });

  await recordAuditLog(dbClient, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "lesson.create",
    resourceType: "lesson",
    resourceId: lessonId,
    metadata: { title, knowledgeNodeId, sectionsCount: validatedSections.length },
  });

  return getAdminLessonDetail(dbClient, lessonId);
}

export async function updateAdminLesson(
  dbClient: SupabaseClient,
  actor: AdminActor,
  lessonId: string,
  rawBody: unknown
): Promise<AdminLessonDetailPayload> {
  if (!hasPermission(actor.role, "lessons", "update")) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền chỉnh sửa bài học.");
  }
  assertValidUuid(lessonId, "lessonId");
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Dữ liệu cập nhật bài học không hợp lệ.");
  }

  const { data: existing, error: findErr } = await dbClient
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .maybeSingle();

  if (findErr || !existing) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const body = rawBody as Record<string, unknown>;
  const title =
    body.title !== undefined
      ? assertSafeText(body.title, "title", { required: true, maxLength: 240 })
      : String(existing.title);
  const summary =
    body.summary !== undefined
      ? body.summary
        ? assertSafeText(body.summary, "summary", { maxLength: 2000 })
        : null
      : (existing.summary as string | null);
  const learningObjectives =
    body.learningObjectives !== undefined
      ? assertSafeStringArray(body.learningObjectives, "learningObjectives", 20, 500)
      : Array.isArray(existing.learning_objectives)
        ? existing.learning_objectives.map(String)
        : [];
  const estimatedMinutes =
    body.estimatedMinutes !== undefined
      ? Number(body.estimatedMinutes)
      : Number(existing.estimated_minutes ?? 20);
  if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1 || estimatedMinutes > 300) {
    throw new LearningHttpError(400, "INVALID_DURATION", "Thời lượng ước tính phải từ 1 đến 300 phút.");
  }
  const difficultyLevel =
    body.difficultyLevel !== undefined
      ? Number(body.difficultyLevel)
      : Number(existing.difficulty_level ?? 2);
  if (!Number.isInteger(difficultyLevel) || difficultyLevel < 1 || difficultyLevel > 5) {
    throw new LearningHttpError(400, "INVALID_DIFFICULTY", "Độ khó bài học phải từ 1 đến 5.");
  }

  const validatedSections =
    body.sections !== undefined ? validateSectionsPayload(body.sections) : null;

  const nextVersion = Number(existing.current_version ?? 1) + 1;

  // Editing any lesson transitions it back to 'draft' so unapproved edits NEVER reach students without Reviewer re-approval
  const { error: updErr } = await dbClient
    .from("lessons")
    .update({
      title,
      summary,
      learning_objectives: learningObjectives,
      estimated_minutes: estimatedMinutes,
      difficulty_level: difficultyLevel,
      status: "draft",
      current_version: nextVersion,
      updated_by: actor.id,
    })
    .eq("id", lessonId);

  if (updErr) {
    throw new LearningHttpError(
      500,
      "LESSON_UPDATE_FAILED",
      `Không thể cập nhật bài học: ${updErr.message}`
    );
  }

  if (validatedSections !== null) {
    await dbClient.from("lesson_sections").delete().eq("lesson_id", lessonId);

    if (validatedSections.length > 0) {
      const { error: secErr } = await dbClient.from("lesson_sections").insert(
        validatedSections.map((sec, idx) => ({
          lesson_id: lessonId,
          section_key: sec.sectionKey,
          title: sec.title,
          section_type: sec.sectionType,
          sort_order: idx + 1,
          content_json: sec.contentJson,
          metadata: sec.metadata,
          is_published: false,
          status: "draft",
          estimated_seconds: sec.estimatedSeconds,
          created_by: actor.id,
          updated_by: actor.id,
        }))
      );

      if (secErr) {
        throw new LearningHttpError(
          500,
          "SECTIONS_UPDATE_FAILED",
          `Lưu sections thất bại: ${secErr.message}`
        );
      }
    }
  } else {
    // Ensure existing sections are marked unpublished until reviewed again
    await dbClient
      .from("lesson_sections")
      .update({ is_published: false, status: "draft", updated_by: actor.id })
      .eq("lesson_id", lessonId);
  }

  const { data: latestSections } = await dbClient
    .from("lesson_sections")
    .select("section_key, title, section_type, sort_order, content_json, metadata, estimated_seconds")
    .eq("lesson_id", lessonId)
    .order("sort_order", { ascending: true });

  await dbClient.from("lesson_versions").insert({
    lesson_id: lessonId,
    version_number: nextVersion,
    title,
    summary,
    learning_objectives: learningObjectives,
    sections_snapshot: latestSections ?? [],
    status_at_snapshot: "draft",
    change_summary:
      body.changeSummary && typeof body.changeSummary === "string"
        ? assertSafeText(body.changeSummary, "changeSummary", { maxLength: 300 })
        : `Cập nhật bản nháp v${nextVersion}`,
    created_by: actor.id,
  });

  await recordAuditLog(dbClient, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "lesson.update",
    resourceType: "lesson",
    resourceId: lessonId,
    metadata: { version: nextVersion, previousStatus: existing.status },
  });

  return getAdminLessonDetail(dbClient, lessonId);
}

export async function submitLessonForReview(
  dbClient: SupabaseClient,
  actor: AdminActor,
  lessonId: string,
  note?: string
): Promise<AdminLessonDetailPayload> {
  if (!hasPermission(actor.role, "lessons", "submit_review")) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền gửi bài học kiểm duyệt.");
  }
  assertValidUuid(lessonId, "lessonId");

  const { data: existing } = await dbClient
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .maybeSingle();

  if (!existing) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const { data: sections } = await dbClient
    .from("lesson_sections")
    .select("id")
    .eq("lesson_id", lessonId);

  if (!sections || sections.length === 0) {
    throw new LearningHttpError(
      400,
      "EMPTY_LESSON_SECTIONS",
      "Bài học cần có ít nhất 1 section nội dung trước khi gửi kiểm duyệt."
    );
  }

  const safeNote = note ? assertSafeText(note, "note", { maxLength: 500 }) : null;

  const { error } = await dbClient
    .from("lessons")
    .update({
      status: "in_review",
      updated_by: actor.id,
      review_notes: safeNote ?? existing.review_notes,
    })
    .eq("id", lessonId);

  if (error) {
    throw new LearningHttpError(500, "SUBMIT_REVIEW_FAILED", error.message);
  }

  await dbClient.from("lesson_content_reviews").insert({
    lesson_id: lessonId,
    version_number: Number(existing.current_version ?? 1),
    reviewer_id: actor.id,
    actor_role: actor.role,
    action: "submit_review",
    comment: safeNote ?? "Gửi bài học lên hàng đợi kiểm duyệt",
  });

  await recordAuditLog(dbClient, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "lesson.submit_review",
    resourceType: "lesson",
    resourceId: lessonId,
    metadata: { version: existing.current_version },
  });

  return getAdminLessonDetail(dbClient, lessonId);
}

export async function reviewOrPublishAdminLesson(
  dbClient: SupabaseClient,
  actor: AdminActor,
  lessonId: string,
  decision: "approve" | "request_changes" | "publish" | "revoke",
  note?: string
): Promise<AdminLessonDetailPayload> {
  assertValidUuid(lessonId, "lessonId");

  const requiredAction =
    decision === "approve"
      ? "approve"
      : decision === "request_changes"
        ? "reject"
        : decision === "publish"
          ? "publish"
          : "revoke";

  if (!hasPermission(actor.role, "lessons", requiredAction)) {
    throw new LearningHttpError(
      403,
      "FORBIDDEN",
      `Vai trò ${actor.role} không có quyền thực hiện "${decision}" bài học. Content Manager không thể tự duyệt hoặc xuất bản.`
    );
  }

  const { data: existing } = await dbClient
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .maybeSingle();

  if (!existing) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const safeNote = note ? assertSafeText(note, "note", { maxLength: 600 }) : null;
  const nowIso = new Date().toISOString();

  if (decision === "approve") {
    if (existing.status !== "in_review") {
      throw new LearningHttpError(
        409,
        "INVALID_STATE_TRANSITION",
        "Chỉ có thể phê duyệt bài học đang ở trạng thái chờ duyệt (in_review)."
      );
    }
    await dbClient
      .from("lessons")
      .update({
        status: "approved",
        reviewed_by: actor.id,
        review_notes: safeNote,
        updated_by: actor.id,
      })
      .eq("id", lessonId);
  } else if (decision === "request_changes") {
    if (existing.status !== "in_review" && existing.status !== "approved") {
      throw new LearningHttpError(
        409,
        "INVALID_STATE_TRANSITION",
        "Chỉ có thể yêu cầu chỉnh sửa bài học đang chờ duyệt hoặc vừa phê duyệt."
      );
    }
    await dbClient
      .from("lessons")
      .update({
        status: "draft",
        reviewed_by: actor.id,
        review_notes: safeNote ?? "Cần bổ sung chỉnh sửa nội dung trước khi xuất bản",
        updated_by: actor.id,
      })
      .eq("id", lessonId);
  } else if (decision === "publish") {
    if (existing.status !== "approved" && existing.status !== "in_review") {
      throw new LearningHttpError(
        409,
        "INVALID_STATE_TRANSITION",
        "Bài học phải được gửi duyệt hoặc phê duyệt trước khi xuất bản."
      );
    }

    const { data: secRows } = await dbClient
      .from("lesson_sections")
      .select("*")
      .eq("lesson_id", lessonId)
      .order("sort_order", { ascending: true });

    if (!secRows || secRows.length === 0) {
      throw new LearningHttpError(
        400,
        "EMPTY_LESSON_SECTIONS",
        "Không thể xuất bản bài học chưa có section nội dung."
      );
    }

    const nextPublishedVersion = Number(existing.current_version ?? 1) + 1;

    await dbClient
      .from("lesson_sections")
      .update({ is_published: true, status: "published", updated_by: actor.id })
      .eq("lesson_id", lessonId);

    await dbClient
      .from("lessons")
      .update({
        status: "published",
        current_version: nextPublishedVersion,
        published_version: nextPublishedVersion,
        published_at: nowIso,
        reviewed_by: actor.id,
        review_notes: safeNote ?? existing.review_notes,
        updated_by: actor.id,
      })
      .eq("id", lessonId);

    await dbClient.from("lesson_versions").insert({
      lesson_id: lessonId,
      version_number: nextPublishedVersion,
      title: String(existing.title),
      summary: (existing.summary as string | null) ?? null,
      learning_objectives: existing.learning_objectives ?? [],
      sections_snapshot: secRows,
      status_at_snapshot: "published",
      change_summary: safeNote ?? `Xuất bản chính thức phiên bản v${nextPublishedVersion}`,
      created_by: actor.id,
    });
  } else if (decision === "revoke") {
    if (existing.status !== "published" && existing.status !== "approved") {
      throw new LearningHttpError(
        409,
        "INVALID_STATE_TRANSITION",
        "Bài học hiện không ở trạng thái đã xuất bản để thu hồi."
      );
    }

    await dbClient
      .from("lesson_sections")
      .update({ is_published: false, status: "draft", updated_by: actor.id })
      .eq("lesson_id", lessonId);

    await dbClient
      .from("lessons")
      .update({
        status: "archived",
        reviewed_by: actor.id,
        review_notes: safeNote ?? "Đã thu hồi xuất bản",
        updated_by: actor.id,
      })
      .eq("id", lessonId);
  }

  await dbClient.from("lesson_content_reviews").insert({
    lesson_id: lessonId,
    version_number: Number(existing.current_version ?? 1),
    reviewer_id: actor.id,
    actor_role: actor.role,
    action: decision,
    comment: safeNote,
  });

  await recordAuditLog(dbClient, {
    actorId: actor.id,
    actorRole: actor.role,
    action: `lesson.${decision}`,
    resourceType: "lesson",
    resourceId: lessonId,
    metadata: {
      previousStatus: existing.status,
      note: safeNote,
    },
  });

  return getAdminLessonDetail(dbClient, lessonId);
}
