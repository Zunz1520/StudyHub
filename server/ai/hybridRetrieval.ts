import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalizeSubject, isSameCanonicalSubject } from "../learning/subjectTaxonomy";
import { generateTextEmbedding } from "./embeddingService";
import type { ApprovedKnowledgeChunk, StudyHubAiContext } from "./studyhubAi";

export interface HybridRetrievalOptions {
  queryText: string;
  context?: StudyHubAiContext;
  limit?: number;
}

export interface RetrievalCandidateChunk {
  chunkId: string;
  documentId: string | null;
  content: string;
  title: string;
  curriculumTitle?: string;
  subject: string;
  grade: number;
  textbookSeries?: string | null;
  curriculumId?: string | null;
  chapterId?: string | null;
  lessonId?: string | null;
  sourceType?: string | null;
  contentMode?: string | null;
  approvalStatus?: string | null;
  nodeType?: string;
  sourceReference?: string | null;
  similarity?: number;
  baseRank?: number;
}

export function extractPlainTextFromLessonSection(section: {
  title?: string;
  section_type?: string;
  content_json?: Record<string, any> | null;
}): string {
  const c = section.content_json ?? {};
  const parts: string[] = [];
  if (section.title) parts.push(`[${section.title}]`);

  if (typeof c.text === "string") parts.push(c.text);
  if (typeof c.subtitle === "string") parts.push(c.subtitle);
  if (typeof c.heading === "string") parts.push(c.heading);
  if (Array.isArray(c.paragraphs)) {
    parts.push(c.paragraphs.map(String).join("\n"));
  }
  if (Array.isArray(c.bullets)) {
    parts.push(c.bullets.map((b: unknown) => `- ${String(b)}`).join("\n"));
  }
  if (typeof c.note === "string") parts.push(`Ghi chú: ${c.note}`);
  if (typeof c.title === "string") parts.push(c.title);
  if (typeof c.latex === "string") parts.push(`Công thức: ${c.latex}`);
  if (typeof c.description === "string") parts.push(c.description);
  if (typeof c.siUnit === "string" && c.siUnit) parts.push(`Đơn vị: ${c.siUnit}`);
  if (Array.isArray(c.variables)) {
    parts.push(
      c.variables
        .map((v: any) => `${v?.symbol ?? ""}: ${v?.name ?? ""} (${v?.unit ?? ""})`)
        .join("; ")
    );
  }
  if (Array.isArray(c.headers) && Array.isArray(c.rows)) {
    parts.push(c.headers.map(String).join(" | "));
    for (const r of c.rows.slice(0, 8)) {
      if (Array.isArray(r)) parts.push(r.map(String).join(" | "));
    }
  }
  if (typeof c.problemTitle === "string") parts.push(c.problemTitle);
  if (typeof c.problemStatement === "string") parts.push(c.problemStatement);
  if (Array.isArray(c.steps)) {
    for (const s of c.steps) {
      parts.push(
        `Bước ${s?.stepNumber ?? ""}: ${s?.title ?? ""} ${s?.expression ?? ""} ${s?.explanation ?? ""}`.trim()
      );
    }
  }
  if (typeof c.finalAnswer === "string") parts.push(`Đáp án: ${c.finalAnswer}`);
  if (typeof c.body === "string") parts.push(c.body);
  if (typeof c.prompt === "string") parts.push(`Câu hỏi: ${c.prompt}`);
  if (typeof c.explanation === "string") parts.push(`Giải thích: ${c.explanation}`);
  if (Array.isArray(c.keyTakeaways)) {
    parts.push(c.keyTakeaways.map((k: unknown) => `- ${String(k)}`).join("\n"));
  }
  if (typeof c.nextFocus === "string") parts.push(c.nextFocus);

  return parts.filter(Boolean).join("\n").trim();
}

/**
 * Pure ranking and subject-isolation filter (exported for deterministic unit testing).
 * Enforces:
 * 1. Zero cross-subject leakage when context.subject is provided.
 * 2. Strict exclusion of EXTERNAL_REFERENCE or unapproved items.
 * 3. Hierarchical priority: lesson_id > chapter_id > curriculum_id > textbook_series > grade > subject.
 */
export function filterAndRankRetrievalCandidates(
  candidates: RetrievalCandidateChunk[],
  context?: StudyHubAiContext,
  limit = 6
): ApprovedKnowledgeChunk[] {
  const filterSubject = canonicalizeSubject(context?.subject) || context?.subject?.trim() || null;
  const filterGrade = typeof context?.grade === "number" ? context.grade : null;
  const filterCurriculumId = context?.curriculumId || null;
  const filterChapterId = context?.chapterId || null;
  const filterLessonId = context?.lessonId || null;
  const filterTextbook = context?.textbookSeries?.trim().toLowerCase() || null;

  const kRrf = 60;
  const merged = new Map<string, { score: number; item: RetrievalCandidateChunk }>();

  candidates.forEach((cand, idx) => {
    if (!cand.content || !cand.content.trim()) return;
    if (cand.contentMode === "EXTERNAL_REFERENCE") return;
    if (cand.approvalStatus && cand.approvalStatus !== "approved" && cand.approvalStatus !== "published") {
      return;
    }

    if (filterSubject && !isSameCanonicalSubject(cand.subject, filterSubject)) {
      return;
    }

    const baseScore = 1 / (kRrf + (cand.baseRank ?? idx + 1));
    let hierarchyBoost = 0;

    if (filterLessonId && cand.lessonId && cand.lessonId === filterLessonId) {
      hierarchyBoost += 0.25;
    }
    if (filterChapterId && cand.chapterId && cand.chapterId === filterChapterId) {
      hierarchyBoost += 0.15;
    }
    if (filterCurriculumId && cand.curriculumId && cand.curriculumId === filterCurriculumId) {
      hierarchyBoost += 0.08;
    }
    if (
      filterTextbook &&
      cand.textbookSeries &&
      cand.textbookSeries.toLowerCase().includes(filterTextbook)
    ) {
      hierarchyBoost += 0.04;
    }
    if (filterGrade !== null && cand.grade === filterGrade) {
      hierarchyBoost += 0.02;
    }

    const total = baseScore + hierarchyBoost + (typeof cand.similarity === "number" ? cand.similarity * 0.05 : 0);
    const existing = merged.get(cand.chunkId);
    if (existing) {
      existing.score += baseScore;
    } else {
      merged.set(cand.chunkId, { score: total, item: cand });
    }
  });

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => {
      const canonicalSubj = canonicalizeSubject(item.subject) || item.subject;
      return {
        chunkId: item.chunkId,
        title: item.title,
        curriculumTitle:
          item.curriculumTitle || `Tài liệu chính thống — Lớp ${item.grade} (${canonicalSubj})`,
        subject: canonicalSubj,
        grade: item.grade,
        textbookSeries: item.textbookSeries || "GDPT 2018",
        nodeType: item.nodeType || "document_chunk",
        content: item.content,
        sourceReference:
          item.sourceReference ??
          (item.documentId ? `Document ID: ${item.documentId}` : "StudyHub Curriculum"),
        verificationStatus: "verified" as const,
      };
    });
}

async function retrievePublishedLessonSectionChunks(
  supabase: SupabaseClient,
  context: StudyHubAiContext | undefined,
  filterSubject: string | null,
  limit: number
): Promise<RetrievalCandidateChunk[]> {
  try {
    const targetLessonOrNodeId = context?.lessonId || null;
    if (!targetLessonOrNodeId && !context?.curriculumId) {
      return [];
    }

    let lessonsQuery = supabase
      .from("lessons")
      .select("id, curriculum_id, chapter_node_id, knowledge_node_id, title, status")
      .eq("status", "published")
      .limit(5);

    if (targetLessonOrNodeId) {
      lessonsQuery = lessonsQuery.or(
        `id.eq.${targetLessonOrNodeId},knowledge_node_id.eq.${targetLessonOrNodeId}`
      );
    } else if (context?.curriculumId) {
      lessonsQuery = lessonsQuery.eq("curriculum_id", context.curriculumId);
    }

    const { data: lessonRows, error: lessonErr } = await lessonsQuery;
    if (lessonErr || !Array.isArray(lessonRows) || lessonRows.length === 0) {
      return [];
    }

    const lessonIds = lessonRows.map((l: any) => String(l.id));
    const curriculumIds = Array.from(new Set(lessonRows.map((l: any) => String(l.curriculum_id))));

    const [currRes, secRes] = await Promise.all([
      supabase
        .from("curricula")
        .select("id, title, subject, grade, textbook_series")
        .in("id", curriculumIds),
      supabase
        .from("lesson_sections")
        .select("id, lesson_id, title, section_type, content_json, sort_order, is_published, status")
        .in("lesson_id", lessonIds)
        .eq("is_published", true)
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .limit(limit * 2),
    ]);

    const currMap = new Map<string, any>((currRes.data ?? []).map((c: any) => [String(c.id), c]));
    const lessonMap = new Map<string, any>(lessonRows.map((l: any) => [String(l.id), l]));

    const results: RetrievalCandidateChunk[] = [];
    for (const sec of (secRes.data ?? []) as any[]) {
      const lesson = lessonMap.get(String(sec.lesson_id));
      if (!lesson) continue;
      const curr = currMap.get(String(lesson.curriculum_id));
      const subj = canonicalizeSubject(curr?.subject) || String(curr?.subject || "");
      if (filterSubject && subj && !isSameCanonicalSubject(subj, filterSubject)) continue;

      const text = extractPlainTextFromLessonSection(sec);
      if (!text || text.length < 25) continue;

      results.push({
        chunkId: `lesson_sec:${sec.id}`,
        documentId: null,
        content: text,
        title: `${lesson.title} — ${sec.title}`,
        curriculumTitle: curr?.title || `Bài học chính thức (${subj})`,
        subject: subj || filterSubject || "Tổng hợp",
        grade: Number(curr?.grade ?? context?.grade ?? 10),
        textbookSeries: curr?.textbook_series ?? "GDPT 2018",
        curriculumId: String(lesson.curriculum_id),
        chapterId: lesson.chapter_node_id ? String(lesson.chapter_node_id) : null,
        lessonId: String(lesson.knowledge_node_id),
        sourceType: "official_curriculum",
        contentMode: "AUTHORIZED_CONTENT",
        approvalStatus: "published",
        nodeType: "lesson_section",
        sourceReference: `StudyHub Lesson: ${lesson.title}`,
        baseRank: results.length + 1,
      });
    }
    return results;
  } catch (err) {
    console.warn("[HybridRetrieval] Lesson section lookup skipped:", err);
    return [];
  }
}

/**
 * Perform Hybrid Retrieval combining pgvector Vector Search, PostgreSQL Full-Text Keyword Search,
 * and published StudyHub lesson sections, fused with hierarchical prioritization & strict subject isolation.
 */
export async function performHybridRetrieval(
  supabase: SupabaseClient | null,
  options: HybridRetrievalOptions
): Promise<ApprovedKnowledgeChunk[]> {
  if (!supabase) return [];

  const queryText = (options.queryText || "").trim();
  if (!queryText) return [];

  const limit = Math.max(1, Math.min(options.limit ?? 6, 8));
  const filterSubject =
    canonicalizeSubject(options.context?.subject) || options.context?.subject?.trim() || null;
  const filterGrade = typeof options.context?.grade === "number" ? options.context.grade : null;
  const filterCurriculumId = options.context?.curriculumId || null;
  const filterChapterId = options.context?.chapterId || null;
  const filterLessonId = options.context?.lessonId || null;
  const filterTextbookSeries = options.context?.textbookSeries?.trim() || null;

  const candidates: RetrievalCandidateChunk[] = [];

  try {
    // 1. Vector Search via pgvector match_document_chunks RPC
    try {
      const queryEmbedding = await generateTextEmbedding(queryText);
      let vecRes = await supabase.rpc("match_document_chunks", {
        query_embedding: `[${queryEmbedding.join(",")}]`,
        match_threshold: 0.15,
        match_count: limit * 2,
        filter_subject: filterSubject,
        filter_grade: filterGrade,
        filter_curriculum_id: filterCurriculumId,
        filter_chapter_id: filterChapterId,
        filter_lesson_id: filterLessonId,
        filter_textbook_series: filterTextbookSeries,
      });

      // Fallback for pre-017 5-argument RPC signature
      if (vecRes.error) {
        vecRes = await supabase.rpc("match_document_chunks", {
          query_embedding: `[${queryEmbedding.join(",")}]`,
          match_threshold: 0.15,
          match_count: limit * 2,
          filter_subject: filterSubject,
          filter_grade: filterGrade,
        });
      }

      if (!vecRes.error && Array.isArray(vecRes.data)) {
        vecRes.data.forEach((row: any, idx: number) => {
          candidates.push({
            chunkId: `chunk:${row.chunk_id}`,
            documentId: row.document_id ? String(row.document_id) : null,
            content: String(row.content || ""),
            title: String(row.document_title || "Tài liệu học tập"),
            subject: String(row.subject || ""),
            grade: Number(row.grade ?? 10),
            textbookSeries: row.textbook_series ?? row.metadata?.textbook_series ?? null,
            curriculumId: row.curriculum_id ?? row.metadata?.curriculum_id ?? null,
            chapterId: row.chapter_id ?? row.metadata?.chapter_id ?? null,
            lessonId: row.lesson_id ?? row.metadata?.lesson_id ?? null,
            sourceType: row.source_type ?? row.metadata?.source_type ?? null,
            contentMode: row.metadata?.content_mode ?? "AUTHORIZED_CONTENT",
            approvalStatus: "approved",
            similarity: typeof row.similarity === "number" ? row.similarity : undefined,
            baseRank: idx + 1,
          });
        });
      }
    } catch (vectorErr) {
      console.warn("[HybridRetrieval] Vector search skipped or failed:", vectorErr);
    }

    // 2. Keyword Full-Text Search (FTS) on document_chunks with strict gating
    try {
      const { data: ftsData, error: ftsErr } = await supabase
        .from("document_chunks")
        .select("*")
        .eq("embedding_status", "completed")
        .textSearch("content", queryText)
        .limit(limit * 2);

      if (!ftsErr && Array.isArray(ftsData) && ftsData.length > 0) {
        const docIds = Array.from(new Set(ftsData.map((d: any) => d.document_id)));
        const { data: docsData } = await supabase
          .from("documents")
          .select("*, permissions:document_permissions(ai_processing_permission, storage_permission, verification_status)")
          .in("id", docIds)
          .eq("permission_status", "approved")
          .in("processing_status", ["ready", "completed"]);

        const docMap = new Map<string, any>();
        if (Array.isArray(docsData)) {
          for (const doc of docsData) {
            if (doc.content_mode === "EXTERNAL_REFERENCE") continue;
            const perm = Array.isArray((doc as any).permissions)
              ? (doc as any).permissions[0]
              : (doc as any).permissions;
            if (
              !perm ||
              perm.ai_processing_permission !== true ||
              perm.storage_permission !== true ||
              (perm.verification_status && perm.verification_status !== "approved")
            ) {
              continue;
            }
            docMap.set(doc.id, doc);
          }
        }

        ftsData.forEach((item: any, idx: number) => {
          const doc = docMap.get(item.document_id);
          if (!doc) return;
          if (item.content_mode === "EXTERNAL_REFERENCE") return;
          if (filterSubject && !isSameCanonicalSubject(doc.subject, filterSubject)) return;
          if (filterGrade !== null && Number(doc.grade) !== filterGrade) return;

          candidates.push({
            chunkId: `chunk:${item.id}`,
            documentId: String(item.document_id),
            content: String(item.content || ""),
            title: String(doc.title || "Tài liệu học tập"),
            subject: String(doc.subject || ""),
            grade: Number(doc.grade ?? 10),
            textbookSeries: item.textbook_series ?? doc.textbook_series ?? null,
            curriculumId: item.curriculum_id ?? doc.curriculum_id ?? null,
            chapterId: item.chapter_id ?? doc.chapter_id ?? null,
            lessonId: item.lesson_id ?? doc.lesson_id ?? null,
            sourceType: item.source_type ?? doc.source_type ?? null,
            contentMode: item.content_mode ?? doc.content_mode ?? "AUTHORIZED_CONTENT",
            approvalStatus: doc.permission_status,
            baseRank: idx + 1,
          });
        });
      }
    } catch (ftsErr) {
      console.warn("[HybridRetrieval] FTS keyword search skipped or failed:", ftsErr);
    }

    // 3. Published Lesson Sections (Primary StudyHub interactive curriculum grounding)
    const sectionCandidates = await retrievePublishedLessonSectionChunks(
      supabase,
      options.context,
      filterSubject,
      limit
    );
    candidates.push(...sectionCandidates);

    return filterAndRankRetrievalCandidates(candidates, options.context, limit);
  } catch (err) {
    console.warn("[HybridRetrieval] Error during hybrid retrieval execution:", err);
    return [];
  }
}
