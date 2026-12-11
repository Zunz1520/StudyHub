import type {
  AssessmentType,
  CognitiveLevel,
  EducationLevel,
  ErrorPatternDetail,
} from "../../types/diagnosis";
import type { LessonSectionItem } from "../../types/learning";
import type {
  DemoAdminCurriculumRecord,
  DemoAdminNodeRecord,
  DemoAssessmentDefinition,
  DemoQuestionItem,
  DemoStoredLesson,
} from "../demoTypes";

export interface LessonBlueprint {
  slug: string;
  code: string;
  title: string;
  summary: string;
  objectives: string[];
  estimatedMinutes: number;
  difficultyLevel: number;
  formula?: {
    code: string;
    name: string;
    latex: string;
    units: string;
    description: string;
    variables: Array<{ symbol: string; name: string; unit: string }>;
    usageExample: {
      problem: string;
      solutionSteps: string[];
      result: string;
    };
  };
  theoryHeading: string;
  theoryParagraphs: string[];
  theoryBullets: string[];
  comparisonTable?: {
    title: string;
    headers: string[];
    rows: string[][];
  };
  workedExample: {
    problemTitle: string;
    problemStatement: string;
    givenData: string[];
    steps: Array<{
      stepNumber: number;
      title: string;
      expression?: string;
      explanation: string;
    }>;
    finalAnswer: string;
    commonMistake: string;
  };
  flashcards: Array<{ front: string; back: string; hint?: string }>;
  quickCheck: {
    prompt: string;
    options: Array<{ id: string; label: string; text: string }>;
    correctAnswer: string;
    explanation: string;
  };
  summaryTakeaways: string[];
  questions: Array<{
    questionType: "multiple_choice" | "true_false" | "short_answer";
    cognitiveLevel: CognitiveLevel;
    difficulty: number;
    prompt: string;
    options?: Array<{ id: string; label: string; text: string }>;
    correctAnswer: string;
    acceptedAliases?: string[];
    explanation: string;
    hint?: string;
    errorTag: ErrorPatternDetail["category"];
  }>;
}

export interface ChapterBlueprint {
  code: string;
  title: string;
  summary: string;
  lessons: LessonBlueprint[];
}

export interface SubjectCurriculumBlueprint {
  curriculumId: string;
  code: string;
  title: string;
  subject: string;
  grade: number;
  educationLevel: EducationLevel;
  textbookSeries: string;
  description: string;
  chapters: ChapterBlueprint[];
  diagnosticTitle: string;
  diagnosticDescription: string;
  assessmentType?: AssessmentType;
}

export interface BuiltSeedCatalog {
  curricula: DemoAdminCurriculumRecord[];
  nodes: DemoAdminNodeRecord[];
  lessons: DemoStoredLesson[];
  questions: DemoQuestionItem[];
  assessments: DemoAssessmentDefinition[];
}

export function buildSeedCatalogFromBlueprints(
  blueprints: SubjectCurriculumBlueprint[]
): BuiltSeedCatalog {
  const now = "2026-10-01T08:00:00.000Z";
  const curricula: DemoAdminCurriculumRecord[] = [];
  const nodes: DemoAdminNodeRecord[] = [];
  const lessons: DemoStoredLesson[] = [];
  const questions: DemoQuestionItem[] = [];
  const assessments: DemoAssessmentDefinition[] = [];

  for (const bp of blueprints) {
    curricula.push({
      id: bp.curriculumId,
      code: bp.code,
      title: bp.title,
      education_level: bp.educationLevel,
      grade: bp.grade,
      subject: bp.subject,
      curriculum_framework: "GDPT 2018",
      textbook_series: bp.textbookSeries,
      academic_year: "2025-2026",
      description: bp.description,
      version: 1,
      verification_status: "verified",
      source_reference: `${bp.textbookSeries} · Nội dung tham khảo GDPT 2018`,
      is_active: true,
      created_at: now,
      updated_at: now,
      origin: "seed",
    });

    const assessmentQuestionIds: string[] = [];
    let prevLessonNodeId: string | null = null;

    bp.chapters.forEach((ch, chIndex) => {
      const chapterNodeId = `node-${bp.curriculumId}-ch-${chIndex + 1}`;
      nodes.push({
        id: chapterNodeId,
        curriculum_id: bp.curriculumId,
        parent_id: null,
        code: ch.code,
        name: ch.title,
        title: ch.title,
        slug: ch.code.toLowerCase(),
        node_type: "chapter",
        depth: 0,
        sort_order: chIndex + 1,
        summary: ch.summary,
        description: ch.summary,
        learning_objectives: [ch.summary],
        difficulty_level: 2,
        prerequisite_node_ids: [],
        verification_status: "verified",
        source_reference: "GDPT 2018 · Tham khảo nội bộ",
        is_active: true,
        created_at: now,
        updated_at: now,
        origin: "seed",
      });

      ch.lessons.forEach((l, lIndex) => {
        const lessonNodeId = `node-${l.slug}`;
        const lessonId = `lesson-${l.slug}`;
        const prerequisites = prevLessonNodeId ? [prevLessonNodeId] : [];
        prevLessonNodeId = lessonNodeId;

        nodes.push({
          id: lessonNodeId,
          curriculum_id: bp.curriculumId,
          parent_id: chapterNodeId,
          code: l.code,
          name: l.title,
          title: l.title,
          slug: l.slug,
          node_type: "lesson",
          depth: 1,
          sort_order: lIndex + 1,
          summary: l.summary,
          description: l.summary,
          learning_objectives: l.objectives,
          difficulty_level: l.difficultyLevel,
          prerequisite_node_ids: prerequisites,
          verification_status: "verified",
          source_reference: "GDPT 2018 · Nội dung tham khảo biên soạn nội bộ",
          is_active: true,
          created_at: now,
          updated_at: now,
          origin: "seed",
        });

        const sections: LessonSectionItem[] = [];
        let sortOrder = 1;

        sections.push({
          id: `${lessonId}-sec-theory`,
          lessonId,
          sectionKey: "theory",
          title: l.theoryHeading,
          sectionType: "TEXT",
          sortOrder: sortOrder++,
          contentJson: {
            heading: l.theoryHeading,
            paragraphs: l.theoryParagraphs,
            bullets: l.theoryBullets,
            note: "Lưu ý nguồn học liệu: Nội dung tham khảo biên soạn theo định hướng chương trình GDPT 2018.",
          },
          metadata: { attribution: "nội dung tham khảo" },
          isPublished: true,
          status: "published",
          estimatedSeconds: 240,
        });

        if (l.formula) {
          sections.push({
            id: `${lessonId}-sec-formula`,
            lessonId,
            sectionKey: "formula",
            title: `Trọng tâm: ${l.formula.name}`,
            sectionType: "FORMULA",
            sortOrder: sortOrder++,
            contentJson: {
              title: l.formula.name,
              latex: l.formula.latex,
              description: l.formula.description,
              variables: l.formula.variables,
              siUnit: l.formula.units,
              usageExample: l.formula.usageExample,
            },
            metadata: {},
            isPublished: true,
            status: "published",
            estimatedSeconds: 180,
          });
        }

        if (l.comparisonTable) {
          sections.push({
            id: `${lessonId}-sec-table`,
            lessonId,
            sectionKey: "table",
            title: l.comparisonTable.title,
            sectionType: "TABLE",
            sortOrder: sortOrder++,
            contentJson: {
              title: l.comparisonTable.title,
              headers: l.comparisonTable.headers,
              rows: l.comparisonTable.rows,
              caption: "Bảng tổng hợp kiến thức trọng tâm (nội dung tham khảo)",
            },
            metadata: {},
            isPublished: true,
            status: "published",
            estimatedSeconds: 120,
          });
        }

        sections.push({
          id: `${lessonId}-sec-example`,
          lessonId,
          sectionKey: "example",
          title: l.workedExample.problemTitle,
          sectionType: "EXAMPLE",
          sortOrder: sortOrder++,
          contentJson: {
            problemTitle: l.workedExample.problemTitle,
            problemStatement: l.workedExample.problemStatement,
            givenData: l.workedExample.givenData,
            steps: l.workedExample.steps,
            finalAnswer: l.workedExample.finalAnswer,
            commonMistake: l.workedExample.commonMistake,
          },
          metadata: {},
          isPublished: true,
          status: "published",
          estimatedSeconds: 240,
        });

        sections.push({
          id: `${lessonId}-sec-flashcards`,
          lessonId,
          sectionKey: "flashcards",
          title: "Thẻ ghi nhớ nhanh (Flashcards)",
          sectionType: "INTERACTIVE",
          sortOrder: sortOrder++,
          contentJson: {
            widgetType: "flashcards",
            instructions: "Lật từng thẻ để tự kiểm tra khả năng nhớ khái niệm cốt lõi.",
            flashcards: l.flashcards.map((fc, idx) => ({
              id: `${lessonId}-fc-${idx + 1}`,
              front: fc.front,
              back: fc.back,
              hint: fc.hint,
            })),
          },
          metadata: {},
          isPublished: true,
          status: "published",
          estimatedSeconds: 150,
        });

        sections.push({
          id: `${lessonId}-sec-quickcheck`,
          lessonId,
          sectionKey: "quickcheck",
          title: "Kiểm tra nhanh tại bài",
          sectionType: "INTERACTIVE",
          sortOrder: sortOrder++,
          contentJson: {
            widgetType: "quick_check",
            instructions: "Chọn đáp án đúng rồi xem lời giải chi tiết.",
            quickCheck: [
              {
                id: `${lessonId}-qc-1`,
                questionType: "multiple_choice",
                prompt: l.quickCheck.prompt,
                options: l.quickCheck.options,
                correctAnswer: l.quickCheck.correctAnswer,
                explanation: l.quickCheck.explanation,
              },
            ],
          },
          metadata: {},
          isPublished: true,
          status: "published",
          estimatedSeconds: 150,
        });

        sections.push({
          id: `${lessonId}-sec-summary`,
          lessonId,
          sectionKey: "summary",
          title: "Tổng kết bài học",
          sectionType: "SUMMARY",
          sortOrder: sortOrder++,
          contentJson: {
            heading: `Ghi nhớ sau bài ${l.title}`,
            keyTakeaways: l.summaryTakeaways,
            importantFormulas: l.formula
              ? [{ label: l.formula.name, latex: l.formula.latex }]
              : undefined,
            nextFocus:
              "Làm bài kiểm tra chẩn đoán hoặc luyện tập trắc nghiệm để AI cập nhật bản đồ năng lực.",
          },
          metadata: {},
          isPublished: true,
          status: "published",
          estimatedSeconds: 90,
        });

        lessons.push({
          id: lessonId,
          curriculumId: bp.curriculumId,
          chapterNodeId,
          knowledgeNodeId: lessonNodeId,
          code: l.code,
          slug: l.slug,
          title: l.title,
          summary: l.summary,
          learningObjectives: l.objectives,
          estimatedMinutes: l.estimatedMinutes,
          difficultyLevel: l.difficultyLevel,
          status: "published",
          contentAttribution: "GDPT 2018 · Nội dung tham khảo biên soạn nội bộ",
          keyFormulas: l.formula
            ? [
                {
                  code: l.formula.code,
                  name: l.formula.name,
                  formulaLatex: l.formula.latex,
                  units: l.formula.units,
                  summary: l.formula.description,
                },
              ]
            : [],
          sections,
          updatedAt: now,
          origin: "seed",
        });

        l.questions.forEach((q, qIdx) => {
          const qId = `q-${l.slug}-${qIdx + 1}`;
          assessmentQuestionIds.push(qId);
          questions.push({
            id: qId,
            curriculumId: bp.curriculumId,
            knowledgeNodeId: lessonNodeId,
            subject: bp.subject,
            grade: bp.grade,
            questionType: q.questionType,
            cognitiveLevel: q.cognitiveLevel,
            difficulty: q.difficulty,
            prompt: q.prompt,
            options:
              q.options ??
              (q.questionType === "true_false"
                ? [
                    { id: "true", label: "Đ", text: "Đúng" },
                    { id: "false", label: "S", text: "Sai" },
                  ]
                : []),
            correctAnswer: q.correctAnswer,
            acceptedAliases: q.acceptedAliases,
            explanation: q.explanation,
            hint: q.hint,
            errorTag: q.errorTag,
            sourceAttribution: "GDPT 2018 · Tham khảo nội bộ",
            isPublished: true,
            origin: "seed",
          });
        });
      });
    });

    assessments.push({
      id: `assess-${bp.curriculumId}`,
      curriculumId: bp.curriculumId,
      subject: bp.subject,
      grade: bp.grade,
      code: `DIAG-${bp.code}`,
      title: bp.diagnosticTitle,
      description: bp.diagnosticDescription,
      assessmentType: bp.assessmentType ?? "diagnostic",
      timeLimitMinutes: 15,
      questionIds: assessmentQuestionIds,
      isPublished: true,
      origin: "seed",
    });
  }

  return { curricula, nodes, lessons, questions, assessments };
}
