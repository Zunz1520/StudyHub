import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ChapterExplorerItem,
  ChapterLessonListItem,
  LearningCurriculumSummary,
  LessonProgressStatus,
  LearningSubjectsPayload,
  SubjectChaptersPayload,
  SubjectNavigationGroup,
} from "../../src/types/learning";
import { LearningHttpError, isUuidString } from "./contentValidator";
import { canonicalizeSubject } from "./subjectTaxonomy";

export function normalizeDbProgressStatus(raw: unknown): LessonProgressStatus {
  const s = String(raw ?? "").toLowerCase();
  if (s === "completed") return "COMPLETED";
  if (s === "in_progress") return "IN_PROGRESS";
  return "NOT_STARTED";
}

const SUBJECT_METADATA_DEFAULTS: Record<
  string,
  { description: string; thumbnailUrl: string; sortOrder: number }
> = {
  "Toán học": {
    description:
      "Đại số, hàm số, hình học không gian, lượng giác và giải tích cơ bản theo chương trình GDPT 2018.",
    thumbnailUrl: "/assets/subjects/math.jpg",
    sortOrder: 1,
  },
  Toán: {
    description:
      "Đại số, hàm số, hình học không gian, lượng giác và giải tích cơ bản theo chương trình GDPT 2018.",
    thumbnailUrl: "/assets/subjects/math.jpg",
    sortOrder: 1,
  },
  "Vật lý": {
    description:
      "Cơ học, động học, định luật Newton, năng lượng, điện học và sóng cơ học gắn với thí nghiệm trực quan.",
    thumbnailUrl: "/assets/subjects/physics.jpg",
    sortOrder: 2,
  },
  "Hóa học": {
    description:
      "Cấu tạo nguyên tử, bảng tuần hoàn, liên kết hóa học, phản ứng oxi hóa khử và năng lượng phản ứng.",
    thumbnailUrl: "/assets/subjects/chemistry.jpg",
    sortOrder: 3,
  },
  "Sinh học": {
    description:
      "Sinh học tế bào, trao đổi chất, quang hợp, phân bào và di truyền học ở cấp độ phân tử.",
    thumbnailUrl: "/assets/subjects/biology.jpg",
    sortOrder: 4,
  },
  "Tin học": {
    description:
      "Thuật toán, biểu diễn dữ liệu, tư duy lập trình Python, mạng máy tính và an toàn số.",
    thumbnailUrl: "/assets/subjects/informatics.jpg",
    sortOrder: 5,
  },
  "Tiếng Anh": {
    description:
      "Ngữ pháp trọng tâm, từ vựng học thuật, kỹ năng đọc hiểu và giao tiếp theo chủ điểm GDPT 2018.",
    thumbnailUrl: "/assets/subjects/english.jpg",
    sortOrder: 6,
  },
};

export function resolveSubjectDefaults(subject: string): {
  description: string;
  thumbnailUrl: string;
  sortOrder: number;
} {
  const canonical = canonicalizeSubject(subject) ?? subject;
  return (
    SUBJECT_METADATA_DEFAULTS[canonical] ??
    SUBJECT_METADATA_DEFAULTS[subject] ?? {
      description: `Chương trình học ${subject} theo chuẩn GDPT 2018 với bài học tương tác và luyện tập.`,
      thumbnailUrl: "/assets/subjects/general.jpg",
      sortOrder: 99,
    }
  );
}

export async function listLearningSubjects(
  supabase: SupabaseClient,
  userId: string
): Promise<LearningSubjectsPayload> {
  const [curriculaRes, nodesRes, lessonsRes, progressRes] = await Promise.all([
    supabase
      .from("curricula")
      .select(
        "id, code, title, description, thumbnail_url, education_level, grade, subject, textbook_series, is_active"
      )
      .eq("is_active", true)
      .order("subject", { ascending: true })
      .order("grade", { ascending: true }),
    supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, node_type")
      .eq("is_active", true)
      .in("node_type", ["chapter", "lesson"]),
    supabase
      .from("lessons")
      .select("id, curriculum_id, knowledge_node_id, status")
      .eq("status", "published"),
    supabase
      .from("lesson_progress")
      .select(
        "knowledge_node_id, lesson_id, curriculum_id, status, progress_percent, last_studied_at, last_section_id"
      )
      .eq("user_id", userId)
      .order("last_studied_at", { ascending: false }),
  ]);

  if (curriculaRes.error) {
    throw new LearningHttpError(
      500,
      "CURRICULA_LOAD_FAILED",
      "Không thể tải danh sách môn học và chương trình."
    );
  }

  const curriculaRows = (curriculaRes.data ?? []) as Array<Record<string, any>>;
  const nodeRows = (nodesRes.data ?? []) as Array<Record<string, any>>;
  const progressRows = (progressRes.data ?? []) as Array<Record<string, any>>;
  const publishedLessonsRows = (lessonsRes.data ?? []) as Array<Record<string, any>>;

  const publishedLessonByNode = new Map<string, string>();
  const publishedCountByCurr = new Map<string, number>();
  for (const l of publishedLessonsRows) {
    publishedLessonByNode.set(String(l.knowledge_node_id), String(l.id));
    const cid = String(l.curriculum_id);
    publishedCountByCurr.set(cid, (publishedCountByCurr.get(cid) ?? 0) + 1);
  }

  const completedNodeIds = new Set(
    progressRows
      .filter((p) => String(p.status).toLowerCase() === "completed")
      .map((p) => String(p.knowledge_node_id))
  );

  const chapterCountByCurr = new Map<string, number>();
  const lessonNodesByCurr = new Map<string, string[]>();
  for (const n of nodeRows) {
    const cid = String(n.curriculum_id);
    if (n.node_type === "chapter") {
      chapterCountByCurr.set(cid, (chapterCountByCurr.get(cid) ?? 0) + 1);
    } else if (n.node_type === "lesson") {
      const arr = lessonNodesByCurr.get(cid) ?? [];
      arr.push(String(n.id));
      lessonNodesByCurr.set(cid, arr);
    }
  }

  const curricula: LearningCurriculumSummary[] = curriculaRows.map((c) => {
    const cid = String(c.id);
    const rawSubject = String(c.subject);
    const subject = canonicalizeSubject(rawSubject) ?? rawSubject;
    const defaults = resolveSubjectDefaults(subject);
    const lessonIds = lessonNodesByCurr.get(cid) ?? [];
    const completedCount = lessonIds.filter((id) => completedNodeIds.has(id)).length;
    const progressPercent =
      lessonIds.length > 0 ? Math.round((completedCount / lessonIds.length) * 100) : 0;

    return {
      id: cid,
      code: String(c.code),
      title: String(c.title),
      description: (c.description as string | null) ?? defaults.description,
      thumbnailUrl: (c.thumbnail_url as string | null) ?? defaults.thumbnailUrl,
      educationLevel:
        c.education_level === "middle_school" ? "middle_school" : "high_school",
      grade: Number(c.grade),
      subject,
      textbookSeries: String(c.textbook_series ?? "GDPT 2018 – Kết nối tri thức"),
      chapterCount: chapterCountByCurr.get(cid) ?? 0,
      lessonCount: lessonIds.length,
      publishedLessonsCount: publishedCountByCurr.get(cid) ?? 0,
      completedLessonsCount: completedCount,
      progressPercent,
    };
  });

  // Group into Subject -> Grade -> Curricula hierarchy
  const subjectMap = new Map<string, Map<number, LearningCurriculumSummary[]>>();
  for (const item of curricula) {
    let gradeMap = subjectMap.get(item.subject);
    if (!gradeMap) {
      gradeMap = new Map();
      subjectMap.set(item.subject, gradeMap);
    }
    const list = gradeMap.get(item.grade) ?? [];
    list.push(item);
    gradeMap.set(item.grade, list);
  }

  const subjects: SubjectNavigationGroup[] = Array.from(subjectMap.entries())
    .sort(([a], [b]) => {
      const sa = resolveSubjectDefaults(a).sortOrder;
      const sb = resolveSubjectDefaults(b).sortOrder;
      if (sa !== sb) return sa - sb;
      return a.localeCompare(b, "vi");
    })
    .map(([subject, gradeMap]) => {
      const defaults = resolveSubjectDefaults(subject);
      const allCurriculaForSubject = Array.from(gradeMap.values()).flat();
      const totalChapters = allCurriculaForSubject.reduce((sum, c) => sum + c.chapterCount, 0);
      const totalLessons = allCurriculaForSubject.reduce((sum, c) => sum + c.lessonCount, 0);
      const publishedLessonsCount = allCurriculaForSubject.reduce(
        (sum, c) => sum + (c.publishedLessonsCount ?? 0),
        0
      );
      const completedLessonsCount = allCurriculaForSubject.reduce(
        (sum, c) => sum + c.completedLessonsCount,
        0
      );
      const progressPercent =
        totalLessons > 0 ? Math.round((completedLessonsCount / totalLessons) * 100) : 0;

      const customThumb =
        allCurriculaForSubject.find((c) => c.thumbnailUrl)?.thumbnailUrl ?? defaults.thumbnailUrl;
      const customDesc =
        allCurriculaForSubject.find((c) => c.description)?.description ?? defaults.description;

      return {
        subject,
        description: customDesc,
        thumbnailUrl: customThumb,
        totalChapters,
        totalLessons,
        publishedLessonsCount,
        completedLessonsCount,
        progressPercent,
        grades: Array.from(gradeMap.entries())
          .sort(([a], [b]) => a - b)
          .map(([grade, list]) => ({
            grade,
            curricula: list,
          })),
      };
    });

  // Resolve resumeLesson (most recent lesson studied with real last_studied_at)
  let resumeLesson: LearningSubjectsPayload["resumeLesson"] = null;
  const latestProgress = progressRows.find((p) => p.last_studied_at);
  if (latestProgress) {
    const nodeId = String(latestProgress.knowledge_node_id);
    const { data: nodeInfo } = await supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, title")
      .eq("id", nodeId)
      .maybeSingle();

    const matchedCurr = curricula.find(
      (c) => c.id === String(nodeInfo?.curriculum_id ?? latestProgress.curriculum_id ?? "")
    );
    if (nodeInfo) {
      resumeLesson = {
        knowledgeNodeId: nodeId,
        lessonId:
          (latestProgress.lesson_id as string | null) ??
          publishedLessonByNode.get(nodeId) ??
          null,
        curriculumId: matchedCurr?.id ?? (latestProgress.curriculum_id as string | null) ?? null,
        title: String(nodeInfo.title),
        subject: matchedCurr?.subject ?? "Chưa xác định",
        grade: matchedCurr?.grade ?? null,
        progressPercent: Number(latestProgress.progress_percent ?? 0),
        lastStudiedAt: String(latestProgress.last_studied_at),
        lastSectionId: (latestProgress.last_section_id as string | null) ?? null,
      };
    }
  }

  return {
    subjects,
    curricula,
    resumeLesson,
  };
}

export async function getSubjectChaptersAndLessons(
  supabase: SupabaseClient,
  userId: string,
  params: {
    subjectOrCurriculumId: string;
    grade?: number;
    chapterId?: string;
    search?: string;
  }
): Promise<SubjectChaptersPayload> {
  const { data: curriculaData, error: currErr } = await supabase
    .from("curricula")
    .select("id, code, title, education_level, grade, subject, textbook_series, is_active")
    .eq("is_active", true);

  if (currErr) {
    throw new LearningHttpError(500, "CURRICULUM_QUERY_FAILED", "Không thể truy vấn chương trình học.");
  }

  const allCurricula = (curriculaData ?? []) as Array<Record<string, any>>;
  const target = params.subjectOrCurriculumId.trim();

  let matchedCurr: Record<string, any> | undefined;
  if (isUuidString(target)) {
    matchedCurr = allCurricula.find((c) => String(c.id) === target);
  }
  if (!matchedCurr) {
    const lowered = target.toLowerCase();
    matchedCurr = allCurricula.find(
      (c) =>
        (String(c.subject).toLowerCase() === lowered ||
          String(c.code).toLowerCase() === lowered) &&
        (params.grade === undefined || Number(c.grade) === params.grade)
    );
  }
  if (!matchedCurr) {
    throw new LearningHttpError(
      404,
      "CURRICULUM_NOT_FOUND",
      "Không tìm thấy chương trình học phù hợp."
    );
  }

  const curriculumId = String(matchedCurr.id);

  const [nodesRes, lessonsRes, progressRes] = await Promise.all([
    supabase
      .from("knowledge_nodes")
      .select(
        "id, curriculum_id, parent_id, code, title, node_type, sort_order, summary, description, difficulty_level"
      )
      .eq("curriculum_id", curriculumId)
      .eq("is_active", true)
      .in("node_type", ["chapter", "lesson"])
      .order("sort_order", { ascending: true }),
    // Students ONLY see published lessons
    supabase
      .from("lessons")
      .select(
        "id, curriculum_id, chapter_node_id, knowledge_node_id, title, summary, estimated_minutes, difficulty_level, status"
      )
      .eq("curriculum_id", curriculumId)
      .eq("status", "published"),
    supabase
      .from("lesson_progress")
      .select(
        "knowledge_node_id, lesson_id, status, progress_percent, total_study_seconds, last_studied_at"
      )
      .eq("user_id", userId),
  ]);

  if (nodesRes.error) {
    throw new LearningHttpError(500, "NODES_QUERY_FAILED", "Không thể tải danh sách chương và bài học.");
  }

  const nodes = (nodesRes.data ?? []) as Array<Record<string, any>>;
  const publishedLessons = (lessonsRes.data ?? []) as Array<Record<string, any>>;
  const progressRows = (progressRes.data ?? []) as Array<Record<string, any>>;

  const publishedByNodeId = new Map<string, Record<string, any>>();
  for (const l of publishedLessons) {
    publishedByNodeId.set(String(l.knowledge_node_id), l);
  }

  const progressByNodeId = new Map<string, Record<string, any>>();
  for (const p of progressRows) {
    progressByNodeId.set(String(p.knowledge_node_id), p);
  }

  const chapterNodes = nodes
    .filter((n) => n.node_type === "chapter")
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

  const lessonNodes = nodes
    .filter((n) => n.node_type === "lesson")
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

  const searchLower = params.search?.trim().toLowerCase() ?? "";

  const chapters: ChapterExplorerItem[] = [];
  let totalCompleted = 0;
  let totalLessons = 0;

  for (const ch of chapterNodes) {
    const chId = String(ch.id);
    if (params.chapterId && params.chapterId !== chId) {
      // Still count total curriculum stats properly
      const rawChildren = lessonNodes.filter((ln) => String(ln.parent_id) === chId);
      totalLessons += rawChildren.length;
      totalCompleted += rawChildren.filter(
        (ln) => normalizeDbProgressStatus(progressByNodeId.get(String(ln.id))?.status) === "COMPLETED"
      ).length;
      continue;
    }

    const chapterLessonsAll = lessonNodes.filter((ln) => String(ln.parent_id) === chId);
    totalLessons += chapterLessonsAll.length;

    const mappedLessons: ChapterLessonListItem[] = [];
    let chapterCompleted = 0;
    let chapterPublished = 0;

    for (const ln of chapterLessonsAll) {
      const nodeId = String(ln.id);
      const pubLesson = publishedByNodeId.get(nodeId);
      const prog = progressByNodeId.get(nodeId);
      const progStatus = normalizeDbProgressStatus(prog?.status);
      if (progStatus === "COMPLETED") {
        chapterCompleted += 1;
        totalCompleted += 1;
      }
      if (pubLesson) {
        chapterPublished += 1;
      }

      const item: ChapterLessonListItem = {
        knowledgeNodeId: nodeId,
        lessonId: pubLesson ? String(pubLesson.id) : null,
        chapterNodeId: chId,
        code: String(ln.code),
        title: String(pubLesson?.title ?? ln.title),
        summary: (pubLesson?.summary ?? ln.summary ?? ln.description ?? null) as string | null,
        sortOrder: Number(ln.sort_order ?? 0),
        difficultyLevel: Number(pubLesson?.difficulty_level ?? ln.difficulty_level ?? 2),
        estimatedMinutes: Number(pubLesson?.estimated_minutes ?? 20),
        hasPublishedContent: Boolean(pubLesson),
        publicationStatus: pubLesson ? "published" : "unauthored",
        progressStatus: progStatus,
        progressPercent: Number(prog?.progress_percent ?? 0),
        totalStudyMinutes: Math.round(Number(prog?.total_study_seconds ?? 0) / 60),
        lastStudiedAt: (prog?.last_studied_at as string | null) ?? null,
      };

      if (searchLower) {
        const haystack = `${item.code} ${item.title} ${item.summary ?? ""}`.toLowerCase();
        if (!haystack.includes(searchLower)) continue;
      }

      mappedLessons.push(item);
    }

    if (searchLower && mappedLessons.length === 0) {
      continue;
    }

    chapters.push({
      id: chId,
      curriculumId,
      code: String(ch.code),
      title: String(ch.title),
      summary: (ch.summary ?? ch.description ?? null) as string | null,
      sortOrder: Number(ch.sort_order ?? 0),
      lessonsCount: chapterLessonsAll.length,
      completedLessonsCount: chapterCompleted,
      publishedLessonsCount: chapterPublished,
      progressPercent:
        chapterLessonsAll.length > 0
          ? Math.round((chapterCompleted / chapterLessonsAll.length) * 100)
          : 0,
      lessons: mappedLessons,
    });
  }

  return {
    curriculum: {
      id: curriculumId,
      code: String(matchedCurr.code),
      title: String(matchedCurr.title),
      educationLevel:
        matchedCurr.education_level === "middle_school" ? "middle_school" : "high_school",
      grade: Number(matchedCurr.grade),
      subject: String(matchedCurr.subject),
      textbookSeries: String(
        matchedCurr.textbook_series ?? "GDPT 2018 – Kết nối tri thức"
      ),
      chapterCount: chapterNodes.length,
      lessonCount: totalLessons,
      completedLessonsCount: totalCompleted,
      progressPercent:
        totalLessons > 0 ? Math.round((totalCompleted / totalLessons) * 100) : 0,
    },
    chapters,
  };
}

export async function getChapterLessonsList(
  supabase: SupabaseClient,
  userId: string,
  chapterId: string,
  search?: string
): Promise<{ chapter: { id: string; code: string; title: string; curriculumId: string }; lessons: ChapterLessonListItem[] }> {
  const { data: chapterNode, error } = await supabase
    .from("knowledge_nodes")
    .select("id, curriculum_id, code, title, node_type")
    .eq("id", chapterId)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !chapterNode) {
    throw new LearningHttpError(404, "CHAPTER_NOT_FOUND", "Không tìm thấy chương học.");
  }

  const payload = await getSubjectChaptersAndLessons(supabase, userId, {
    subjectOrCurriculumId: String(chapterNode.curriculum_id),
    chapterId,
    search,
  });

  const chapter = payload.chapters[0];
  return {
    chapter: {
      id: String(chapterNode.id),
      code: String(chapterNode.code),
      title: String(chapterNode.title),
      curriculumId: String(chapterNode.curriculum_id),
    },
    lessons: chapter?.lessons ?? [],
  };
}
