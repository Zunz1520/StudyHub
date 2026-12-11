import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalizeSubject, isSameCanonicalSubject } from "../learning/subjectTaxonomy";

export interface ResolvedMasteryItem {
  nodeId: string;
  code: string;
  title: string;
  masteryScore: number;
  status: string;
  attemptsCount: number;
}

export interface ResolvedPrerequisiteItem {
  nodeId: string;
  code: string;
  title: string;
  masteryStatus: string;
}

export interface ResolvedAssessmentSummary {
  attemptId: string;
  title: string;
  score: number | null;
  maxScore: number | null;
  submittedAt: string | null;
}

export interface ResolvedLearningResourceItem {
  id: string;
  title: string;
  url: string;
  sourceName: string;
}

export interface StudentTutorContext {
  grade: number;
  subject: string;
  textbookSeries: string;
  curriculumId: string | null;
  chapterId: string | null;
  currentLesson: {
    id: string;
    code: string;
    title: string;
    summary: string | null;
  } | null;
  topicMasteryStatus: "assessed" | "not_assessed";
  masteredTopics: ResolvedMasteryItem[];
  knowledgeGaps: ResolvedMasteryItem[];
  prerequisiteTopics: ResolvedPrerequisiteItem[];
  recentAssessments: ResolvedAssessmentSummary[];
  approvedResources: ResolvedLearningResourceItem[];
}

export async function resolveStudentTutorContext(
  supabase: SupabaseClient | null,
  userId: string,
  options: {
    subject?: string;
    grade?: number;
    textbookSeries?: string;
    curriculumId?: string | null;
    chapterId?: string | null;
    lessonId?: string | null;
    topicTitle?: string | null;
  }
): Promise<StudentTutorContext> {
  const requestedSubject =
    canonicalizeSubject(options.subject) || options.subject?.trim() || "";
  const defaultContext: StudentTutorContext = {
    grade:
      typeof options.grade === "number" && options.grade >= 6 && options.grade <= 12
        ? options.grade
        : 10,
    subject: requestedSubject || "Toán học",
    textbookSeries: options.textbookSeries?.trim() || "GDPT 2018 – Kết nối tri thức",
    curriculumId: options.curriculumId ?? null,
    chapterId: options.chapterId ?? null,
    currentLesson: null,
    topicMasteryStatus: "not_assessed",
    masteredTopics: [],
    knowledgeGaps: [],
    prerequisiteTopics: [],
    recentAssessments: [],
    approvedResources: [],
  };

  if (!supabase || !userId) {
    return defaultContext;
  }

  try {
    // 1. Load student learning profile
    const { data: profileRow } = await supabase
      .from("student_learning_profiles")
      .select("current_grade, selected_subjects, preferred_curriculum_id")
      .eq("user_id", userId)
      .maybeSingle();

    let effectiveGrade =
      options.grade ??
      (typeof profileRow?.current_grade === "number" ? profileRow.current_grade : 10);
    let effectiveSubject =
      requestedSubject ||
      (Array.isArray(profileRow?.selected_subjects) && profileRow.selected_subjects[0]
        ? canonicalizeSubject(String(profileRow.selected_subjects[0])) ||
          String(profileRow.selected_subjects[0])
        : "");
    let effectiveTextbook = options.textbookSeries?.trim() || "";
    let effectiveCurriculumId =
      options.curriculumId ||
      (profileRow?.preferred_curriculum_id ? String(profileRow.preferred_curriculum_id) : null);
    let effectiveChapterId = options.chapterId ?? null;

    // 2. Resolve current lesson / knowledge node and derive subject/grade/curriculum if present
    let currentLesson: StudentTutorContext["currentLesson"] = null;
    let resolvedNodeCurriculumId: string | null = null;

    if (options.lessonId) {
      const { data: nodeRow } = await supabase
        .from("knowledge_nodes")
        .select("id, curriculum_id, parent_id, code, title, summary, description")
        .eq("id", options.lessonId)
        .eq("is_active", true)
        .maybeSingle();

      if (nodeRow) {
        currentLesson = {
          id: nodeRow.id,
          code: nodeRow.code,
          title: nodeRow.title,
          summary: nodeRow.summary || nodeRow.description || null,
        };
        resolvedNodeCurriculumId = nodeRow.curriculum_id ? String(nodeRow.curriculum_id) : null;
        if (!effectiveChapterId && nodeRow.parent_id) {
          effectiveChapterId = String(nodeRow.parent_id);
        }
      } else {
        const { data: lessonRec } = await supabase
          .from("lessons")
          .select("id, curriculum_id, chapter_node_id, knowledge_node_id, title, summary")
          .eq("id", options.lessonId)
          .maybeSingle();
        if (lessonRec) {
          currentLesson = {
            id: String(lessonRec.knowledge_node_id || lessonRec.id),
            code: "",
            title: String(lessonRec.title),
            summary: (lessonRec.summary as string | null) ?? null,
          };
          resolvedNodeCurriculumId = lessonRec.curriculum_id
            ? String(lessonRec.curriculum_id)
            : null;
          if (!effectiveChapterId && lessonRec.chapter_node_id) {
            effectiveChapterId = String(lessonRec.chapter_node_id);
          }
        }
      }
    } else if (options.topicTitle?.trim()) {
      const { data: nodeMatch } = await supabase
        .from("knowledge_nodes")
        .select("id, curriculum_id, parent_id, code, title, summary, description")
        .eq("is_active", true)
        .ilike("title", `%${options.topicTitle.trim()}%`)
        .limit(1)
        .maybeSingle();
      if (nodeMatch) {
        currentLesson = {
          id: nodeMatch.id,
          code: nodeMatch.code,
          title: nodeMatch.title,
          summary: nodeMatch.summary || nodeMatch.description || null,
        };
        resolvedNodeCurriculumId = nodeMatch.curriculum_id ? String(nodeMatch.curriculum_id) : null;
        if (!effectiveChapterId && nodeMatch.parent_id) {
          effectiveChapterId = String(nodeMatch.parent_id);
        }
      }
    }

    if (resolvedNodeCurriculumId) {
      effectiveCurriculumId = resolvedNodeCurriculumId;
    }

    if (effectiveCurriculumId) {
      const { data: currRow } = await supabase
        .from("curricula")
        .select("id, subject, grade, textbook_series")
        .eq("id", effectiveCurriculumId)
        .maybeSingle();
      if (currRow) {
        if (!requestedSubject && currRow.subject) {
          effectiveSubject =
            canonicalizeSubject(String(currRow.subject)) || String(currRow.subject);
        }
        if (options.grade === undefined && typeof currRow.grade === "number") {
          effectiveGrade = currRow.grade;
        }
        if (!effectiveTextbook && currRow.textbook_series) {
          effectiveTextbook = String(currRow.textbook_series);
        }
      }
    }

    if (!effectiveSubject) {
      effectiveSubject = "Toán học";
    }
    if (!effectiveTextbook) {
      effectiveTextbook = "GDPT 2018 – Kết nối tri thức";
    }

    // 3. Load student's own knowledge_mastery (RLS: auth.uid() = user_id)
    const { data: masteryRows } = await supabase
      .from("knowledge_mastery")
      .select(`
        knowledge_node_id,
        mastery_score,
        status,
        attempts_count,
        node:knowledge_nodes(id, code, title)
      `)
      .eq("user_id", userId)
      .order("last_assessed_at", { ascending: false })
      .limit(20);

    const masteryMap = new Map<string, string>();
    const masteredTopics: ResolvedMasteryItem[] = [];
    const knowledgeGaps: ResolvedMasteryItem[] = [];

    for (const row of (masteryRows ?? []) as any[]) {
      const node = Array.isArray(row.node) ? row.node[0] : row.node;
      if (!node) continue;
      masteryMap.set(node.id, row.status);
      const item: ResolvedMasteryItem = {
        nodeId: node.id,
        code: node.code,
        title: node.title,
        masteryScore: Number(row.mastery_score ?? 0),
        status: row.status,
        attemptsCount: Number(row.attempts_count ?? 0),
      };
      if (row.status === "mastered") {
        if (masteredTopics.length < 5) masteredTopics.push(item);
      } else if (row.status === "needs_review" || row.status === "developing") {
        if (knowledgeGaps.length < 5) knowledgeGaps.push(item);
      }
    }

    // 4. Resolve prerequisite topics for current lesson
    const prerequisiteTopics: ResolvedPrerequisiteItem[] = [];
    if (currentLesson) {
      const { data: prereqRows } = await supabase
        .from("knowledge_prerequisites")
        .select(`
          prerequisite_node_id,
          prereq:knowledge_nodes!knowledge_prerequisites_prerequisite_node_id_fkey(id, code, title)
        `)
        .eq("knowledge_node_id", currentLesson.id)
        .limit(4);

      for (const pr of (prereqRows ?? []) as any[]) {
        const pNode = Array.isArray(pr.prereq) ? pr.prereq[0] : pr.prereq;
        if (!pNode) continue;
        prerequisiteTopics.push({
          nodeId: pNode.id,
          code: pNode.code,
          title: pNode.title,
          masteryStatus: masteryMap.get(pNode.id) || "not_assessed",
        });
      }
    }

    // 5. Recent graded assessments (max 3)
    const { data: attemptRows } = await supabase
      .from("assessment_attempts")
      .select("id, score, max_score, submitted_at, assessment:assessments(title)")
      .eq("user_id", userId)
      .eq("status", "graded")
      .order("submitted_at", { ascending: false })
      .limit(3);

    const recentAssessments: ResolvedAssessmentSummary[] = (attemptRows ?? []).map((a: any) => {
      const ass = Array.isArray(a.assessment) ? a.assessment[0] : a.assessment;
      return {
        attemptId: a.id,
        title: ass?.title || "Bài đánh giá kiến thức",
        score: a.score !== null ? Number(a.score) : null,
        maxScore: a.max_score !== null ? Number(a.max_score) : null,
        submittedAt: a.submitted_at ?? null,
      };
    });

    // 6. Verified external reference links matching canonical subject & grade (metadata-only!)
    const { data: resRows } = await supabase
      .from("document_external_links")
      .select("id, title, url, source_name, subject, grade")
      .eq("verification_status", "verified")
      .eq("grade", effectiveGrade)
      .limit(12);

    const approvedResources: ResolvedLearningResourceItem[] = (resRows ?? [])
      .filter((r: any) => !r.subject || isSameCanonicalSubject(r.subject, effectiveSubject))
      .slice(0, 3)
      .map((r: any) => ({
        id: r.id,
        title: r.title,
        url: r.url,
        sourceName: r.source_name,
      }));

    return {
      grade: effectiveGrade,
      subject: effectiveSubject,
      textbookSeries: effectiveTextbook,
      curriculumId: effectiveCurriculumId,
      chapterId: effectiveChapterId,
      currentLesson,
      topicMasteryStatus: (masteryRows ?? []).length > 0 ? "assessed" : "not_assessed",
      masteredTopics,
      knowledgeGaps,
      prerequisiteTopics,
      recentAssessments,
      approvedResources,
    };
  } catch (err) {
    console.warn("[StudentContextResolver] Context lookup fallback:", err);
    return defaultContext;
  }
}

export function formatStudentContextForPrompt(ctx: StudentTutorContext): string {
  const lines: string[] = [
    `Môn học: ${ctx.subject} | Khối lớp: ${ctx.grade} | Bộ sách: ${ctx.textbookSeries}`,
  ];

  if (ctx.currentLesson) {
    lines.push(
      `Bài học đang chọn: ${ctx.currentLesson.code ? `[${ctx.currentLesson.code}] ` : ""}${ctx.currentLesson.title}` +
        (ctx.currentLesson.summary ? ` — ${ctx.currentLesson.summary.slice(0, 180)}` : "")
    );
  }

  if (ctx.topicMasteryStatus === "not_assessed") {
    lines.push(
      "Trạng thái năng lực: CHƯA ĐƯỢC ĐÁNH GIÁ (NOT_ASSESSED — tuyệt đối không suy diễn trình độ học sinh)."
    );
  } else {
    if (ctx.knowledgeGaps.length > 0) {
      lines.push(
        "Chủ đề cần củng cố (từ kết quả đánh giá thực tế): " +
          ctx.knowledgeGaps
            .map((g) => `${g.title} (${g.masteryScore}%, ${g.status})`)
            .join("; ")
      );
    }
    if (ctx.masteredTopics.length > 0) {
      lines.push(
        "Chủ đề đã nắm vững: " +
          ctx.masteredTopics.map((m) => `${m.title} (${m.masteryScore}%)`).join("; ")
      );
    }
  }

  if (ctx.prerequisiteTopics.length > 0) {
    lines.push(
      "Kiến thức tiên quyết của bài học: " +
        ctx.prerequisiteTopics
          .map((p) => `${p.title} [${p.masteryStatus}]`)
          .join("; ")
    );
  }

  if (ctx.recentAssessments.length > 0) {
    lines.push(
      "Đánh giá gần đây: " +
        ctx.recentAssessments
          .map((a) => `${a.title}: ${a.score ?? 0}/${a.maxScore ?? 0}`)
          .join("; ")
    );
  }

  return lines.join("\n");
}
