import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonBookmarkItem, LessonNoteItem } from "../../src/types/learning";
import {
  LearningHttpError,
  assertSafeStringArray,
  assertSafeText,
  assertValidUuid,
  isUuidString,
} from "./contentValidator";

function normalizeNoteScope(raw: unknown): "lesson" | "chapter" | "subject" {
  const s = String(raw ?? "lesson").toLowerCase();
  if (s === "subject") return "subject";
  if (s === "chapter") return "chapter";
  return "lesson";
}

function mapNoteRow(
  row: Record<string, any>,
  labels?: { subject?: string; chapterTitle?: string | null; lessonTitle?: string | null }
): LessonNoteItem {
  const scope = normalizeNoteScope(row.note_scope);
  let scopeLabel: string | null = null;
  if (scope === "subject" && labels?.subject) {
    scopeLabel = `Môn ${labels.subject}`;
  } else if (scope === "chapter" && labels?.chapterTitle) {
    scopeLabel = labels.chapterTitle;
  } else if (labels?.lessonTitle) {
    scopeLabel = labels.lessonTitle;
  }

  return {
    id: String(row.id),
    userId: String(row.user_id),
    curriculumId: (row.curriculum_id as string | null) ?? null,
    chapterNodeId: (row.chapter_node_id as string | null) ?? null,
    lessonId: (row.lesson_id as string | null) ?? null,
    knowledgeNodeId: (row.knowledge_node_id as string | null) ?? null,
    sectionId: (row.section_id as string | null) ?? null,
    noteScope: scope,
    scopeLabel,
    title: (row.title as string | null) ?? null,
    content: String(row.content),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    isImportant: Boolean(row.is_important),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapBookmarkRow(row: Record<string, any>): LessonBookmarkItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    lessonId: (row.lesson_id as string | null) ?? null,
    knowledgeNodeId: String(row.knowledge_node_id),
    sectionId: (row.section_id as string | null) ?? null,
    label: (row.label as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

async function resolveLessonAndNodeIds(
  supabase: SupabaseClient,
  lessonOrNodeId: string
): Promise<{
  lessonId: string | null;
  knowledgeNodeId: string;
  curriculumId: string | null;
  chapterNodeId: string | null;
  subject: string;
  chapterTitle: string | null;
  lessonTitle: string;
}> {
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, curriculum_id, chapter_node_id, knowledge_node_id, title")
    .eq("id", lessonOrNodeId)
    .maybeSingle();

  let node: Record<string, any> | null = null;
  let lessonId: string | null = null;
  let lessonTitle = "";

  if (lesson) {
    lessonId = String(lesson.id);
    lessonTitle = String(lesson.title ?? "");
    const { data: kn } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, parent_id, title")
      .eq("id", lesson.knowledge_node_id)
      .maybeSingle();
    node = (kn as Record<string, any> | null) ?? null;
  } else {
    const { data: kn } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, parent_id, title")
      .eq("id", lessonOrNodeId)
      .maybeSingle();
    node = (kn as Record<string, any> | null) ?? null;
    if (node) {
      const { data: pubLesson } = await supabase
        .from("lessons")
        .select("id, title")
        .eq("knowledge_node_id", node.id)
        .eq("status", "published")
        .maybeSingle();
      if (pubLesson) {
        lessonId = String(pubLesson.id);
        lessonTitle = String(pubLesson.title ?? "");
      }
    }
  }

  if (!node && !lesson) {
    throw new LearningHttpError(404, "LESSON_NOT_FOUND", "Không tìm thấy bài học.");
  }

  const knowledgeNodeId = String(node?.id ?? lesson?.knowledge_node_id);
  const curriculumId =
    (node?.curriculum_id as string | null) ?? (lesson?.curriculum_id as string | null) ?? null;
  const chapterNodeId =
    (node?.parent_id as string | null) ?? (lesson?.chapter_node_id as string | null) ?? null;
  lessonTitle = lessonTitle || String(node?.title ?? "Bài học");

  let subject = "Vật lý";
  let chapterTitle: string | null = null;

  const [currRes, chRes] = await Promise.all([
    curriculumId
      ? supabase.from("curricula").select("subject").eq("id", curriculumId).maybeSingle()
      : Promise.resolve({ data: null }),
    chapterNodeId
      ? supabase.from("knowledge_nodes").select("title").eq("id", chapterNodeId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (currRes.data?.subject) subject = String(currRes.data.subject);
  if (chRes.data?.title) chapterTitle = String(chRes.data.title);

  return {
    lessonId,
    knowledgeNodeId,
    curriculumId,
    chapterNodeId,
    subject,
    chapterTitle,
    lessonTitle,
  };
}

export async function listLessonNotes(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string,
  search?: string,
  scopeFilter?: "all" | "lesson" | "chapter" | "subject"
): Promise<LessonNoteItem[]> {
  const target = await resolveLessonAndNodeIds(supabase, lessonOrNodeId);

  const { data, error } = await supabase
    .from("lesson_notes")
    .select("*")
    .eq("user_id", userId)
    .order("is_important", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error) {
    throw new LearningHttpError(500, "NOTES_QUERY_FAILED", "Không thể tải ghi chú cá nhân.");
  }

  const q = search?.trim().toLowerCase() ?? "";
  return ((data ?? []) as Array<Record<string, any>>)
    .filter((row) => {
      const scope = normalizeNoteScope(row.note_scope);
      if (scope === "subject") {
        return Boolean(target.curriculumId && row.curriculum_id === target.curriculumId);
      }
      if (scope === "chapter") {
        return Boolean(
          (target.chapterNodeId && row.chapter_node_id === target.chapterNodeId) ||
            row.knowledge_node_id === target.knowledgeNodeId
        );
      }
      return row.knowledge_node_id === target.knowledgeNodeId;
    })
    .map((row) =>
      mapNoteRow(row, {
        subject: target.subject,
        chapterTitle: target.chapterTitle,
        lessonTitle: target.lessonTitle,
      })
    )
    .filter((n) => {
      if (scopeFilter && scopeFilter !== "all" && n.noteScope !== scopeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        n.content.toLowerCase().includes(q) ||
        (n.title ?? "").toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
}

export async function createLessonNote(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string,
  rawBody: unknown
): Promise<LessonNoteItem> {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Dữ liệu ghi chú không hợp lệ.");
  }
  const body = rawBody as Record<string, unknown>;
  const target = await resolveLessonAndNodeIds(supabase, lessonOrNodeId);

  const noteScope = normalizeNoteScope(body.noteScope);
  const content = assertSafeText(body.content, "content", { required: true, maxLength: 8000 });
  const title = body.title
    ? assertSafeText(body.title, "title", { maxLength: 180 })
    : null;
  const tags = assertSafeStringArray(body.tags, "tags", 10, 40);
  const sectionId =
    noteScope === "lesson" && isUuidString(body.sectionId) ? body.sectionId.trim() : null;
  const isImportant = Boolean(body.isImportant);

  const { data, error } = await supabase
    .from("lesson_notes")
    .insert({
      user_id: userId,
      curriculum_id: target.curriculumId,
      chapter_node_id: noteScope === "subject" ? null : target.chapterNodeId,
      lesson_id: noteScope === "lesson" ? target.lessonId : null,
      knowledge_node_id: noteScope === "lesson" ? target.knowledgeNodeId : null,
      section_id: sectionId,
      note_scope: noteScope,
      title,
      content,
      tags,
      is_important: isImportant,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new LearningHttpError(500, "NOTE_CREATE_FAILED", "Không thể lưu ghi chú mới.");
  }

  return mapNoteRow(data as Record<string, any>, {
    subject: target.subject,
    chapterTitle: target.chapterTitle,
    lessonTitle: target.lessonTitle,
  });
}

export async function updateLessonNote(
  supabase: SupabaseClient,
  userId: string,
  noteId: string,
  rawBody: unknown
): Promise<LessonNoteItem> {
  assertValidUuid(noteId, "noteId");
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Dữ liệu cập nhật ghi chú không hợp lệ.");
  }

  const { data: existing, error: findErr } = await supabase
    .from("lesson_notes")
    .select("*")
    .eq("id", noteId)
    .maybeSingle();

  if (findErr) {
    throw new LearningHttpError(500, "NOTE_LOOKUP_FAILED", "Không thể kiểm tra ghi chú.");
  }
  if (!existing) {
    throw new LearningHttpError(404, "NOTE_NOT_FOUND", "Không tìm thấy ghi chú.");
  }
  if (String(existing.user_id) !== userId) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền chỉnh sửa ghi chú của người khác.");
  }

  const body = rawBody as Record<string, unknown>;
  const patch: Record<string, unknown> = {};

  if (body.content !== undefined) {
    patch.content = assertSafeText(body.content, "content", { required: true, maxLength: 8000 });
  }
  if (body.title !== undefined) {
    patch.title = body.title ? assertSafeText(body.title, "title", { maxLength: 180 }) : null;
  }
  if (body.tags !== undefined) {
    patch.tags = assertSafeStringArray(body.tags, "tags", 10, 40);
  }
  if (body.isImportant !== undefined) {
    patch.is_important = Boolean(body.isImportant);
  }
  if (body.noteScope !== undefined) {
    patch.note_scope = normalizeNoteScope(body.noteScope);
  }

  if (Object.keys(patch).length === 0) {
    throw new LearningHttpError(400, "EMPTY_UPDATE", "Không có thông tin mới để cập nhật.");
  }

  const { data: updated, error: updErr } = await supabase
    .from("lesson_notes")
    .update(patch)
    .eq("id", noteId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (updErr || !updated) {
    throw new LearningHttpError(500, "NOTE_UPDATE_FAILED", "Không thể cập nhật ghi chú.");
  }

  return mapNoteRow(updated as Record<string, any>);
}

export async function deleteLessonNote(
  supabase: SupabaseClient,
  userId: string,
  noteId: string
): Promise<{ deletedId: string }> {
  assertValidUuid(noteId, "noteId");

  const { data: existing, error: findErr } = await supabase
    .from("lesson_notes")
    .select("id, user_id")
    .eq("id", noteId)
    .maybeSingle();

  if (findErr) {
    throw new LearningHttpError(500, "NOTE_LOOKUP_FAILED", "Không thể kiểm tra ghi chú.");
  }
  if (!existing) {
    throw new LearningHttpError(404, "NOTE_NOT_FOUND", "Không tìm thấy ghi chú.");
  }
  if (String(existing.user_id) !== userId) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền xóa ghi chú của người khác.");
  }

  const { error: delErr } = await supabase
    .from("lesson_notes")
    .delete()
    .eq("id", noteId)
    .eq("user_id", userId);

  if (delErr) {
    throw new LearningHttpError(500, "NOTE_DELETE_FAILED", "Không thể xóa ghi chú.");
  }

  return { deletedId: noteId };
}

export async function createLessonBookmark(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string,
  rawBody: unknown
): Promise<LessonBookmarkItem> {
  const body =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};

  const { lessonId, knowledgeNodeId } = await resolveLessonAndNodeIds(supabase, lessonOrNodeId);
  const sectionId = isUuidString(body.sectionId) ? body.sectionId.trim() : null;
  const label = body.label ? assertSafeText(body.label, "label", { maxLength: 200 }) : null;

  // Prevent duplicate bookmarks on the same (userId, knowledgeNodeId, sectionId)
  const { data: existingList } = await supabase
    .from("lesson_bookmarks")
    .select("*")
    .eq("user_id", userId)
    .eq("knowledge_node_id", knowledgeNodeId);

  const duplicate = (existingList ?? []).find(
    (b: any) => (b.section_id ?? null) === sectionId
  );
  if (duplicate) {
    throw new LearningHttpError(
      409,
      "DUPLICATE_BOOKMARK",
      "Bạn đã đánh dấu bookmark cho nội dung này rồi."
    );
  }

  const { data, error } = await supabase
    .from("lesson_bookmarks")
    .insert({
      user_id: userId,
      lesson_id: lessonId,
      knowledge_node_id: knowledgeNodeId,
      section_id: sectionId,
      label,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new LearningHttpError(500, "BOOKMARK_CREATE_FAILED", "Không thể tạo bookmark.");
  }

  return mapBookmarkRow(data as Record<string, any>);
}

export async function deleteLessonBookmark(
  supabase: SupabaseClient,
  userId: string,
  bookmarkId: string
): Promise<{ deletedId: string }> {
  assertValidUuid(bookmarkId, "bookmarkId");

  const { data: existing, error: findErr } = await supabase
    .from("lesson_bookmarks")
    .select("id, user_id")
    .eq("id", bookmarkId)
    .maybeSingle();

  if (findErr) {
    throw new LearningHttpError(500, "BOOKMARK_LOOKUP_FAILED", "Không thể kiểm tra bookmark.");
  }
  if (!existing) {
    throw new LearningHttpError(404, "BOOKMARK_NOT_FOUND", "Không tìm thấy bookmark.");
  }
  if (String(existing.user_id) !== userId) {
    throw new LearningHttpError(403, "FORBIDDEN", "Bạn không có quyền xóa bookmark của người khác.");
  }

  const { error: delErr } = await supabase
    .from("lesson_bookmarks")
    .delete()
    .eq("id", bookmarkId)
    .eq("user_id", userId);

  if (delErr) {
    throw new LearningHttpError(500, "BOOKMARK_DELETE_FAILED", "Không thể xóa bookmark.");
  }

  return { deletedId: bookmarkId };
}

export async function listUserBookmarks(
  supabase: SupabaseClient,
  userId: string
): Promise<
  Array<
    LessonBookmarkItem & {
      lessonTitle: string;
      sectionTitle: string | null;
    }
  >
> {
  const { data, error } = await supabase
    .from("lesson_bookmarks")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new LearningHttpError(
      500,
      "BOOKMARKS_QUERY_FAILED",
      "Không thể tải danh sách bookmark."
    );
  }

  const rows = (data ?? []) as Array<Record<string, any>>;
  if (rows.length === 0) return [];

  const nodeIds = Array.from(new Set(rows.map((r) => String(r.knowledge_node_id))));
  const sectionIds = Array.from(
    new Set(rows.map((r) => r.section_id).filter(Boolean).map(String))
  );

  const [nodesRes, sectionsRes] = await Promise.all([
    supabase.from("knowledge_nodes").select("id, title").in("id", nodeIds),
    sectionIds.length > 0
      ? supabase.from("lesson_sections").select("id, title").in("id", sectionIds)
      : Promise.resolve({ data: [] }),
  ]);

  const nodeTitles = new Map<string, string>();
  for (const n of (nodesRes.data ?? []) as Array<Record<string, any>>) {
    nodeTitles.set(String(n.id), String(n.title));
  }

  const sectionTitles = new Map<string, string>();
  for (const s of (sectionsRes.data ?? []) as Array<Record<string, any>>) {
    sectionTitles.set(String(s.id), String(s.title));
  }

  return rows.map((row) => ({
    ...mapBookmarkRow(row),
    lessonTitle: nodeTitles.get(String(row.knowledge_node_id)) ?? "Bài học",
    sectionTitle: row.section_id ? sectionTitles.get(String(row.section_id)) ?? null : null,
  }));
}

