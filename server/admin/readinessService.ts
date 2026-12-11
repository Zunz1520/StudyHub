import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CANONICAL_SUBJECTS,
  SUBJECT_TAXONOMY,
  canonicalizeSubject,
  type CanonicalSubjectName,
} from "../learning/subjectTaxonomy";

export type SubjectReadinessStatus =
  | "EMPTY"
  | "METADATA_ONLY"
  | "CONTENT_READY"
  | "REVIEW_REQUIRED"
  | "PUBLISHED";

export interface SubjectReadinessItem {
  subject: CanonicalSubjectName;
  subjectId: string;
  grades: number[];
  educationLevels: string[];
  curriculaCount: number;
  chaptersCount: number;
  lessonsCount: number;
  publishedLessonsCount: number;
  lessonsWithRealContentCount: number;
  sectionsCount: number;
  actualContentChars: number;
  questionsCount: number;
  authorizedDocsCount: number;
  extractedDocsCount: number;
  indexedDocsCount: number;
  verifiedExternalLinksCount: number;
  unverifiedExternalLinksCount: number;
  status: SubjectReadinessStatus;
}

export interface ReadinessStatsInput {
  curriculaCount: number;
  chaptersCount: number;
  lessonsCount: number;
  publishedLessonsCount: number;
  lessonsWithRealContentCount: number;
  actualContentChars: number;
  questionsCount: number;
  authorizedDocsCount: number;
  extractedDocsCount: number;
  approvedDocsCount: number;
  indexedDocsCount: number;
}

/**
 * Pure classification logic enforcing that a subject is NEVER marked PUBLISHED
 * unless it has published lessons backed by actual lesson_sections body content.
 */
export function computeSubjectReadinessStatus(
  stats: ReadinessStatsInput & { sectionsCount?: number }
): SubjectReadinessStatus {
  return resolveStatus(stats);
}

function resolveStatus(stats: ReadinessStatsInput & { sectionsCount?: number }): SubjectReadinessStatus {
  const totalArtifacts =
    stats.curriculaCount +
    stats.chaptersCount +
    stats.lessonsCount +
    stats.authorizedDocsCount +
    stats.questionsCount;

  if (totalArtifacts === 0) {
    return "EMPTY";
  }

  if (
    stats.publishedLessonsCount > 0 &&
    stats.lessonsWithRealContentCount > 0 &&
    stats.actualContentChars >= 50
  ) {
    return "PUBLISHED";
  }

  if (stats.approvedDocsCount > 0 && stats.extractedDocsCount > 0) {
    return "CONTENT_READY";
  }

  if (stats.lessonsWithRealContentCount > 0 || stats.extractedDocsCount > 0) {
    return "REVIEW_REQUIRED";
  }

  return "METADATA_ONLY";
}

function estimateSectionTextChars(contentJson: unknown): number {
  if (!contentJson || typeof contentJson !== "object") return 0;
  try {
    const raw = JSON.stringify(contentJson)
      .replace(/[{}\[\]":,]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return raw.length;
  } catch {
    return 0;
  }
}

export async function computeSubjectReadinessMatrix(
  supabase: SupabaseClient
): Promise<{
  subjects: SubjectReadinessItem[];
  summary: {
    totalSubjects: number;
    publishedSubjects: number;
    metadataOnlySubjects: number;
    emptySubjects: number;
    totalPublishedLessons: number;
    totalVerifiedExternalLinks: number;
    totalUnverifiedExternalLinks: number;
  };
}> {
  const [
    curriculaRes,
    nodesRes,
    lessonsRes,
    sectionsRes,
    questionsRes,
    documentsRes,
    resourcesRes,
    extLinksRes,
  ] = await Promise.all([
    supabase
      .from("curricula")
      .select("id, subject, grade, education_level, is_active")
      .eq("is_active", true),
    supabase
      .from("knowledge_nodes")
      .select("id, curriculum_id, node_type, is_active")
      .eq("is_active", true),
    supabase
      .from("lessons")
      .select("id, curriculum_id, status"),
    supabase
      .from("lesson_sections")
      .select("id, lesson_id, is_published, status, content_json"),
    supabase
      .from("questions")
      .select("id, curriculum_id, is_published"),
    supabase
      .from("documents")
      .select("id, subject, permission_status, processing_status, content_mode, pipeline_status")
      .limit(2000),
    supabase
      .from("learning_resources")
      .select("id, lesson_id, verification_status, pipeline_status")
      .limit(2000),
    supabase
      .from("document_external_links")
      .select("id, subject, verification_status, pipeline_status")
      .limit(2000),
  ]);

  const curriculaRows = curriculaRes.data || [];
  const curriculumSubjectMap = new Map<string, CanonicalSubjectName>();

  const acc = new Map<
    CanonicalSubjectName,
    {
      grades: Set<number>;
      levels: Set<string>;
      curriculaCount: number;
      chaptersCount: number;
      lessonsCount: number;
      publishedLessonsCount: number;
      lessonsWithRealContent: Set<string>;
      sectionsCount: number;
      actualContentChars: number;
      questionsCount: number;
      authorizedDocsCount: number;
      extractedDocsCount: number;
      approvedDocsCount: number;
      indexedDocsCount: number;
      verifiedExternalLinksCount: number;
      unverifiedExternalLinksCount: number;
    }
  >();

  for (const subject of CANONICAL_SUBJECTS) {
    acc.set(subject, {
      grades: new Set<number>(),
      levels: new Set<string>(),
      curriculaCount: 0,
      chaptersCount: 0,
      lessonsCount: 0,
      publishedLessonsCount: 0,
      lessonsWithRealContent: new Set<string>(),
      sectionsCount: 0,
      actualContentChars: 0,
      questionsCount: 0,
      authorizedDocsCount: 0,
      extractedDocsCount: 0,
      approvedDocsCount: 0,
      indexedDocsCount: 0,
      verifiedExternalLinksCount: 0,
      unverifiedExternalLinksCount: 0,
    });
  }

  for (const c of curriculaRows as any[]) {
    const canon = canonicalizeSubject(c.subject);
    if (!canon) continue;
    curriculumSubjectMap.set(c.id, canon);
    const entry = acc.get(canon)!;
    entry.curriculaCount += 1;
    if (typeof c.grade === "number") entry.grades.add(c.grade);
    if (c.education_level) entry.levels.add(c.education_level);
  }

  const nodeSubjectMap = new Map<string, CanonicalSubjectName>();
  for (const n of (nodesRes.data || []) as any[]) {
    const canon = curriculumSubjectMap.get(n.curriculum_id);
    if (!canon) continue;
    nodeSubjectMap.set(n.id, canon);
    if (n.node_type === "chapter") {
      acc.get(canon)!.chaptersCount += 1;
    }
  }

  const lessonSubjectMap = new Map<string, { subject: CanonicalSubjectName; isPublished: boolean }>();
  for (const l of (lessonsRes.data || []) as any[]) {
    const canon = curriculumSubjectMap.get(l.curriculum_id);
    if (!canon) continue;
    const isPub = l.status === "published";
    lessonSubjectMap.set(l.id, { subject: canon, isPublished: isPub });
    const entry = acc.get(canon)!;
    entry.lessonsCount += 1;
    if (isPub) entry.publishedLessonsCount += 1;
  }

  for (const s of (sectionsRes.data || []) as any[]) {
    const lessonMeta = lessonSubjectMap.get(s.lesson_id);
    if (!lessonMeta) continue;
    const entry = acc.get(lessonMeta.subject)!;
    const chars = estimateSectionTextChars(s.content_json);
    const sectionActive = s.is_published === true || s.status === "published";
    if (chars >= 20 && (!lessonMeta.isPublished || sectionActive)) {
      entry.sectionsCount += 1;
      entry.actualContentChars += chars;
      entry.lessonsWithRealContent.add(s.lesson_id);
    }
  }

  for (const q of (questionsRes.data || []) as any[]) {
    if (!q.is_published) continue;
    const canon = curriculumSubjectMap.get(q.curriculum_id);
    if (!canon) continue;
    acc.get(canon)!.questionsCount += 1;
  }

  for (const d of (documentsRes.data || []) as any[]) {
    const canon = canonicalizeSubject(d.subject);
    if (!canon) continue;
    if (d.content_mode === "EXTERNAL_REFERENCE") continue;
    const entry = acc.get(canon)!;
    entry.authorizedDocsCount += 1;
    if (d.processing_status === "ready" || d.processing_status === "completed") {
      entry.extractedDocsCount += 1;
    }
    if (d.permission_status === "approved") {
      entry.approvedDocsCount += 1;
    }
    if (d.pipeline_status === "INDEXED") {
      entry.indexedDocsCount += 1;
    }
  }

  for (const r of (resourcesRes.data || []) as any[]) {
    const canon = nodeSubjectMap.get(r.lesson_id);
    if (!canon) continue;
    const entry = acc.get(canon)!;
    const isVerified =
      r.pipeline_status === "LINK_VERIFIED" ||
      (!r.pipeline_status && r.verification_status === "verified");
    if (isVerified) {
      entry.verifiedExternalLinksCount += 1;
    } else {
      entry.unverifiedExternalLinksCount += 1;
    }
  }

  for (const e of (extLinksRes.data || []) as any[]) {
    const canon = canonicalizeSubject(e.subject);
    if (!canon) continue;
    const entry = acc.get(canon)!;
    const isVerified =
      e.pipeline_status === "LINK_VERIFIED" ||
      (!e.pipeline_status && e.verification_status === "verified");
    if (isVerified) {
      entry.verifiedExternalLinksCount += 1;
    } else {
      entry.unverifiedExternalLinksCount += 1;
    }
  }

  const subjects: SubjectReadinessItem[] = CANONICAL_SUBJECTS.map((subject) => {
    const entry = acc.get(subject)!;
    const status = resolveStatus({
      curriculaCount: entry.curriculaCount,
      chaptersCount: entry.chaptersCount,
      lessonsCount: entry.lessonsCount,
      publishedLessonsCount: entry.publishedLessonsCount,
      lessonsWithRealContentCount: entry.lessonsWithRealContent.size,
      sectionsCount: entry.sectionsCount,
      actualContentChars: entry.actualContentChars,
      questionsCount: entry.questionsCount,
      authorizedDocsCount: entry.authorizedDocsCount,
      extractedDocsCount: entry.extractedDocsCount,
      approvedDocsCount: entry.approvedDocsCount,
      indexedDocsCount: entry.indexedDocsCount,
    });

    return {
      subject,
      subjectId: SUBJECT_TAXONOMY[subject].id,
      grades: Array.from(entry.grades).sort((a, b) => a - b),
      educationLevels: Array.from(entry.levels),
      curriculaCount: entry.curriculaCount,
      chaptersCount: entry.chaptersCount,
      lessonsCount: entry.lessonsCount,
      publishedLessonsCount: entry.publishedLessonsCount,
      lessonsWithRealContentCount: entry.lessonsWithRealContent.size,
      sectionsCount: entry.sectionsCount,
      actualContentChars: entry.actualContentChars,
      questionsCount: entry.questionsCount,
      authorizedDocsCount: entry.authorizedDocsCount,
      extractedDocsCount: entry.extractedDocsCount,
      indexedDocsCount: entry.indexedDocsCount,
      verifiedExternalLinksCount: entry.verifiedExternalLinksCount,
      unverifiedExternalLinksCount: entry.unverifiedExternalLinksCount,
      status,
    };
  });

  return {
    subjects,
    summary: {
      totalSubjects: subjects.length,
      publishedSubjects: subjects.filter((s) => s.status === "PUBLISHED").length,
      metadataOnlySubjects: subjects.filter((s) => s.status === "METADATA_ONLY").length,
      emptySubjects: subjects.filter((s) => s.status === "EMPTY").length,
      totalPublishedLessons: subjects.reduce((sum, s) => sum + s.publishedLessonsCount, 0),
      totalVerifiedExternalLinks: subjects.reduce((sum, s) => sum + s.verifiedExternalLinksCount, 0),
      totalUnverifiedExternalLinks: subjects.reduce(
        (sum, s) => sum + s.unverifiedExternalLinksCount,
        0
      ),
    },
  };
}
