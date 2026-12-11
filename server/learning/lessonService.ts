import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  LessonBookmarkItem,
  LessonDetailPayload,
  LessonSectionItem,
  LessonSectionType,
} from "../../src/types/learning";
import { LearningHttpError } from "./contentValidator";
import { normalizeDbProgressStatus } from "./navigationService";

export async function getPublishedLessonDetail(
  supabase: SupabaseClient,
  userId: string,
  lessonOrNodeId: string
): Promise<LessonDetailPayload> {
  // Check whether caller passed `lessons.id` or `knowledge_nodes.id`
  const [byLessonIdRes, byNodeIdRes] = await Promise.all([
    supabase
      .from("lessons")
      .select("*")
      .eq("id", lessonOrNodeId)
      .maybeSingle(),
    supabase
      .from("knowledge_nodes")
      .select(
        "id, curriculum_id, parent_id, code, title, node_type, sort_order, summary, description, difficulty_level, learning_objectives"
      )
      .eq("id", lessonOrNodeId)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  let lessonRow: Record<string, any> | null = byLessonIdRes.data as Record<string, any> | null;
  let knowledgeNodeRow: Record<string, any> | null = byNodeIdRes.data as Record<string, any> | null;

  // CRITICAL SECURITY RULE: If caller requested a `lessons.id` directly and it is NOT published, reject!
  if (lessonRow && lessonRow.status !== "published") {
    throw new LearningHttpError(
      403,
      "LESSON_NOT_PUBLISHED",
      "Bài học này đang ở trạng thái nháp hoặc chờ kiểm duyệt và chưa được xuất bản cho học sinh."
    );
  }

  if (lessonRow && !knowledgeNodeRow) {
    const { data: kn } = await supabase
      .from("knowledge_nodes")
      .select(
        "id, curriculum_id, parent_id, code, title, node_type, sort_order, summary, description, difficulty_level, learning_objectives"
      )
      .eq("id", lessonRow.knowledge_node_id)
      .maybeSingle();
    knowledgeNodeRow = kn as Record<string, any> | null;
  } else if (!lessonRow && knowledgeNodeRow) {
    const { data: pubLesson } = await supabase
      .from("lessons")
      .select("*")
      .eq("knowledge_node_id", knowledgeNodeRow.id)
      .eq("status", "published")
      .maybeSingle();
    lessonRow = (pubLesson as Record<string, any> | null) ?? null;
  }

  if (!knowledgeNodeRow) {
    throw new LearningHttpError(
      404,
      "LESSON_NOT_FOUND",
      "Không tìm thấy bài học hoặc chủ đề kiến thức."
    );
  }

  const knowledgeNodeId = String(knowledgeNodeRow.id);
  const curriculumId = String(knowledgeNodeRow.curriculum_id);

  const [
    currRes,
    chapterRes,
    allCurrNodesRes,
    allPublishedLessonsRes,
    sectionsRes,
    prereqRes,
    objectivesRes,
    conceptsRes,
    lessonProgressRes,
    allUserProgressRes,
    sectionProgressRes,
    bookmarksRes,
  ] = await Promise.all([
    supabase
      .from("curricula")
      .select("id, code, title, subject, grade, textbook_series")
      .eq("id", curriculumId)
      .maybeSingle(),
    knowledgeNodeRow.parent_id
      ? supabase
          .from("knowledge_nodes")
          .select("id, code, title")
          .eq("id", knowledgeNodeRow.parent_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("knowledge_nodes")
      .select("id, parent_id, code, title, node_type, sort_order")
      .eq("curriculum_id", curriculumId)
      .eq("is_active", true)
      .in("node_type", ["chapter", "lesson"]),
    supabase
      .from("lessons")
      .select("id, knowledge_node_id, title, status")
      .eq("curriculum_id", curriculumId)
      .eq("status", "published"),
    lessonRow
      ? supabase
          .from("lesson_sections")
          .select("*")
          .eq("lesson_id", lessonRow.id)
          .eq("is_published", true)
          .eq("status", "published")
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    supabase
      .from("knowledge_prerequisites")
      .select("prerequisite_node_id, dependency_type")
      .eq("knowledge_node_id", knowledgeNodeId),
    supabase
      .from("learning_objectives")
      .select("description")
      .eq("knowledge_node_id", knowledgeNodeId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("knowledge_node_concepts")
      .select("concept_id")
      .eq("knowledge_node_id", knowledgeNodeId),
    supabase
      .from("lesson_progress")
      .select("*")
      .eq("user_id", userId)
      .eq("knowledge_node_id", knowledgeNodeId)
      .maybeSingle(),
    supabase
      .from("lesson_progress")
      .select("knowledge_node_id, status, progress_percent")
      .eq("user_id", userId),
    lessonRow
      ? supabase
          .from("lesson_section_progress")
          .select("section_id, is_viewed, viewed_at")
          .eq("user_id", userId)
          .eq("lesson_id", lessonRow.id)
      : Promise.resolve({ data: [] }),
    supabase
      .from("lesson_bookmarks")
      .select("*")
      .eq("user_id", userId)
      .eq("knowledge_node_id", knowledgeNodeId)
      .order("created_at", { ascending: false }),
  ]);

  // Resolve prerequisite node names
  const prereqRows = (prereqRes.data ?? []) as Array<Record<string, any>>;
  const prereqIds = prereqRows.map((p) => String(p.prerequisite_node_id));
  const prereqMap = new Map<string, { code: string; title: string }>();
  if (prereqIds.length > 0) {
    const { data: pNodes } = await supabase
      .from("knowledge_nodes")
      .select("id, code, title")
      .in("id", prereqIds);
    for (const pn of pNodes ?? []) {
      prereqMap.set(String(pn.id), { code: String(pn.code), title: String(pn.title) });
    }
  }

  // Resolve key concepts & formulas
  const conceptIds = ((conceptsRes.data ?? []) as Array<Record<string, any>>).map((c) =>
    String(c.concept_id)
  );
  let keyFormulas: LessonDetailPayload["keyFormulas"] = [];
  if (conceptIds.length > 0) {
    const { data: cData } = await supabase
      .from("knowledge_concepts")
      .select("code, name, formula_latex, units, summary")
      .in("id", conceptIds);
    keyFormulas = (cData ?? []).map((c: any) => ({
      code: String(c.code),
      name: String(c.name),
      formulaLatex: (c.formula_latex as string | null) ?? null,
      units: (c.units as string | null) ?? null,
      summary: (c.summary as string | null) ?? null,
    }));
  }

  // Build prev / next navigation strictly ordered by chapter sort_order -> lesson sort_order
  const allNodes = (allCurrNodesRes.data ?? []) as Array<Record<string, any>>;
  const chapterOrderMap = new Map<string, number>();
  for (const n of allNodes) {
    if (n.node_type === "chapter") {
      chapterOrderMap.set(String(n.id), Number(n.sort_order ?? 0));
    }
  }
  const pubLessonMap = new Map<string, { id: string; title: string }>();
  for (const pl of (allPublishedLessonsRes.data ?? []) as Array<Record<string, any>>) {
    pubLessonMap.set(String(pl.knowledge_node_id), {
      id: String(pl.id),
      title: String(pl.title),
    });
  }

  const orderedLessons = allNodes
    .filter((n) => n.node_type === "lesson")
    .sort((a, b) => {
      const chA = chapterOrderMap.get(String(a.parent_id ?? "")) ?? 9999;
      const chB = chapterOrderMap.get(String(b.parent_id ?? "")) ?? 9999;
      if (chA !== chB) return chA - chB;
      return Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
    });

  const userProgMap = new Map<string, { status: string; progressPercent: number }>();
  for (const up of (allUserProgressRes.data ?? []) as Array<Record<string, any>>) {
    userProgMap.set(String(up.knowledge_node_id), {
      status: String(up.status ?? "not_started"),
      progressPercent: Number(up.progress_percent ?? 0),
    });
  }

  const curriculumOutline: LessonDetailPayload["curriculumOutline"] = allNodes
    .filter((n) => n.node_type === "chapter")
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    .map((ch) => {
      const chId = String(ch.id);
      const chLessons = orderedLessons
        .filter((ln) => String(ln.parent_id ?? "") === chId)
        .map((ln) => {
          const nid = String(ln.id);
          const pub = pubLessonMap.get(nid);
          const prog = userProgMap.get(nid);
          return {
            knowledgeNodeId: nid,
            lessonId: pub?.id ?? null,
            code: String(ln.code ?? ""),
            title: pub?.title ?? String(ln.title),
            sortOrder: Number(ln.sort_order ?? 0),
            hasPublishedContent: Boolean(pub),
            progressStatus: normalizeDbProgressStatus(prog?.status),
            progressPercent: prog?.progressPercent ?? 0,
          };
        });
      return {
        id: chId,
        code: String(ch.code ?? ""),
        title: String(ch.title),
        sortOrder: Number(ch.sort_order ?? 0),
        lessons: chLessons,
      };
    });

  const currentIdx = orderedLessons.findIndex((n) => String(n.id) === knowledgeNodeId);
  const prevNode = currentIdx > 0 ? orderedLessons[currentIdx - 1] : null;
  const nextNode =
    currentIdx >= 0 && currentIdx < orderedLessons.length - 1
      ? orderedLessons[currentIdx + 1]
      : null;

  // Map sections + viewed state
  const sectionProgMap = new Map<string, { isViewed: boolean; viewedAt: string | null }>();
  for (const sp of (sectionProgressRes.data ?? []) as Array<Record<string, any>>) {
    sectionProgMap.set(String(sp.section_id), {
      isViewed: Boolean(sp.is_viewed),
      viewedAt: (sp.viewed_at as string | null) ?? null,
    });
  }

  const sections: LessonSectionItem[] = ((sectionsRes.data ?? []) as Array<Record<string, any>>).map(
    (sec) => {
      const sp = sectionProgMap.get(String(sec.id));
      return {
        id: String(sec.id),
        lessonId: String(sec.lesson_id),
        sectionKey: String(sec.section_key),
        title: String(sec.title),
        sectionType: sec.section_type as LessonSectionType,
        sortOrder: Number(sec.sort_order ?? 0),
        contentJson: (sec.content_json ?? {}) as Record<string, unknown>,
        metadata: (sec.metadata ?? {}) as Record<string, unknown>,
        isPublished: Boolean(sec.is_published),
        status: sec.status as LessonSectionItem["status"],
        estimatedSeconds: Number(sec.estimated_seconds ?? 120),
        isViewed: sp?.isViewed ?? false,
        viewedAt: sp?.viewedAt ?? null,
      };
    }
  );

  const objectivesFromDb = ((objectivesRes.data ?? []) as Array<Record<string, any>>).map((o) =>
    String(o.description)
  );
  const objectivesFromLesson = Array.isArray(lessonRow?.learning_objectives)
    ? lessonRow.learning_objectives.map(String)
    : Array.isArray(knowledgeNodeRow.learning_objectives)
      ? knowledgeNodeRow.learning_objectives.map(String)
      : [];
  const mergedObjectives =
    objectivesFromLesson.length > 0 ? objectivesFromLesson : objectivesFromDb;

  const lp = lessonProgressRes.data as Record<string, any> | null;

  const bookmarks: LessonBookmarkItem[] = ((bookmarksRes.data ?? []) as Array<Record<string, any>>).map(
    (b) => ({
      id: String(b.id),
      userId: String(b.user_id),
      lessonId: (b.lesson_id as string | null) ?? null,
      knowledgeNodeId: String(b.knowledge_node_id),
      sectionId: (b.section_id as string | null) ?? null,
      label: (b.label as string | null) ?? null,
      createdAt: String(b.created_at),
    })
  );

  const currData = (currRes.data ?? {}) as Record<string, any>;
  const chData = (chapterRes.data ?? null) as Record<string, any> | null;

  return {
    curriculum: {
      id: curriculumId,
      code: String(currData.code ?? ""),
      title: String(currData.title ?? "Chương trình học"),
      subject: String(currData.subject ?? "Vật lý"),
      grade: Number(currData.grade ?? 10),
      textbookSeries: String(currData.textbook_series ?? "GDPT 2018 – Kết nối tri thức"),
    },
    chapter: chData
      ? {
          id: String(chData.id),
          code: String(chData.code),
          title: String(chData.title),
        }
      : null,
    knowledgeNode: {
      id: knowledgeNodeId,
      code: String(knowledgeNodeRow.code),
      title: String(knowledgeNodeRow.title),
      summary: (knowledgeNodeRow.summary ?? knowledgeNodeRow.description ?? null) as string | null,
      difficultyLevel: Number(knowledgeNodeRow.difficulty_level ?? 2),
      learningObjectives: objectivesFromDb.length > 0 ? objectivesFromDb : objectivesFromLesson,
    },
    lesson: lessonRow
      ? {
          id: String(lessonRow.id),
          slug: String(lessonRow.slug),
          title: String(lessonRow.title),
          summary: (lessonRow.summary as string | null) ?? null,
          learningObjectives: mergedObjectives,
          estimatedMinutes: Number(lessonRow.estimated_minutes ?? 20),
          difficultyLevel: Number(lessonRow.difficulty_level ?? 2),
          status: lessonRow.status,
          publishedVersion: lessonRow.published_version ? Number(lessonRow.published_version) : null,
          publishedAt: (lessonRow.published_at as string | null) ?? null,
        }
      : null,
    hasPublishedContent: Boolean(lessonRow && sections.length > 0),
    sections,
    prerequisites: prereqRows.map((p) => {
      const id = String(p.prerequisite_node_id);
      const meta = prereqMap.get(id);
      return {
        id,
        code: meta?.code ?? "",
        title: meta?.title ?? "Kiến thức nền tảng",
        dependencyType: String(p.dependency_type ?? "required"),
      };
    }),
    keyFormulas,
    progress: {
      knowledgeNodeId,
      lessonId: lessonRow ? String(lessonRow.id) : (lp?.lesson_id as string | null) ?? null,
      curriculumId,
      status: normalizeDbProgressStatus(lp?.status),
      progressPercent: Number(lp?.progress_percent ?? 0),
      totalStudySeconds: Number(lp?.total_study_seconds ?? 0),
      totalStudyMinutes: Math.round(Number(lp?.total_study_seconds ?? 0) / 60),
      revisitCount: Number(lp?.revisit_count ?? 0),
      lastSectionId: (lp?.last_section_id as string | null) ?? null,
      lastOpenedAt: (lp?.last_opened_at as string | null) ?? null,
      lastStudiedAt: (lp?.last_studied_at as string | null) ?? null,
      completedAt: (lp?.completed_at as string | null) ?? null,
      viewedSectionIds: Array.from(sectionProgMap.entries())
        .filter(([, v]) => v.isViewed)
        .map(([k]) => k),
    },
    bookmarks,
    curriculumOutline,
    navigation: {
      previousLesson: prevNode
        ? {
            knowledgeNodeId: String(prevNode.id),
            lessonId: pubLessonMap.get(String(prevNode.id))?.id ?? null,
            title: pubLessonMap.get(String(prevNode.id))?.title ?? String(prevNode.title),
          }
        : null,
      nextLesson: nextNode
        ? {
            knowledgeNodeId: String(nextNode.id),
            lessonId: pubLessonMap.get(String(nextNode.id))?.id ?? null,
            title: pubLessonMap.get(String(nextNode.id))?.title ?? String(nextNode.title),
          }
        : null,
    },
  };
}
