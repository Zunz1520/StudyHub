import { Type, type Schema } from "@google/genai";
import { callGeminiStructuredChat } from "../ai/geminiService";
import type { DocumentExtractionPersistencePayload } from "./extractionService";

export interface PdfLessonAnalysis {
  title: string;
  learning_objectives: string[];
  theory_sections: Array<{
    title: string;
    paragraphs: string[];
    source_section_indices: number[];
  }>;
  summary: {
    key_takeaways: string[];
    key_concepts: string[];
    important_formulas: Array<{ label: string; latex: string }>;
    source_section_indices: number[];
  };
  ai_supplement: {
    explanation: string;
    examples: string[];
    extensions: string[];
  };
}

export class PdfLessonAnalysisFailure extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean
  ) {
    super(message);
    this.name = "PdfLessonAnalysisFailure";
  }
}

const LESSON_ANALYSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    learning_objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    theory_sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          paragraphs: { type: Type.ARRAY, items: { type: Type.STRING } },
          source_section_indices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
        },
        required: ["title", "paragraphs", "source_section_indices"],
      },
    },
    summary: {
      type: Type.OBJECT,
      properties: {
        key_takeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
        key_concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        important_formulas: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              latex: { type: Type.STRING },
            },
            required: ["label", "latex"],
          },
        },
        source_section_indices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
      },
      required: [
        "key_takeaways",
        "key_concepts",
        "important_formulas",
        "source_section_indices",
      ],
    },
    ai_supplement: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        examples: { type: Type.ARRAY, items: { type: Type.STRING } },
        extensions: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["explanation", "examples", "extensions"],
    },
  },
  required: [
    "title",
    "learning_objectives",
    "theory_sections",
    "summary",
    "ai_supplement",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function boundedStrings(value: unknown, min: number, max: number, field: string): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new PdfLessonAnalysisFailure(`Gemini response has invalid ${field}.`, false);
  }
  const strings = value.map((item) => (typeof item === "string" ? item.trim() : ""));
  if (strings.some((item) => !item || item.length > 5_000)) {
    throw new PdfLessonAnalysisFailure(`Gemini response has invalid ${field}.`, false);
  }
  return strings;
}

function validateSourceIndices(value: unknown, knownIndices: Set<number>, field: string): number[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 30) {
    throw new PdfLessonAnalysisFailure(`Gemini response has no verifiable PDF sources for ${field}.`, false);
  }
  const indices = value.map(Number);
  if (indices.some((index) => !Number.isInteger(index) || !knownIndices.has(index))) {
    throw new PdfLessonAnalysisFailure(`Gemini response cites unknown PDF sections for ${field}.`, false);
  }
  return [...new Set(indices)];
}

function parseAndValidateAnalysis(
  raw: string,
  extraction: DocumentExtractionPersistencePayload
): PdfLessonAnalysis {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new PdfLessonAnalysisFailure("Gemini returned invalid JSON for PDF analysis.", false);
  }
  if (!isRecord(value) || !isRecord(value.summary) || !isRecord(value.ai_supplement)) {
    throw new PdfLessonAnalysisFailure("Gemini returned an invalid PDF lesson schema.", false);
  }

  const extractedSections = extraction.normalized_sections;
  const knownIndices = new Set(
    extractedSections
      .filter((section) => section.page_provenance.pages.length > 0)
      .map((section) => section.index)
  );
  if (knownIndices.size === 0 || !extraction.quality_passed) {
    throw new PdfLessonAnalysisFailure("PDF extraction has insufficient page-aware content.", false);
  }

  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!title || title.length > 240) {
    throw new PdfLessonAnalysisFailure("Gemini response has an invalid lesson title.", false);
  }
  const learningObjectives = boundedStrings(value.learning_objectives, 1, 12, "learning objectives");
  if (!Array.isArray(value.theory_sections) || value.theory_sections.length === 0 || value.theory_sections.length > 12) {
    throw new PdfLessonAnalysisFailure("Gemini response contains no substantive theory sections.", false);
  }
  const theorySections = value.theory_sections.map((section, index) => {
    if (!isRecord(section) || typeof section.title !== "string") {
      throw new PdfLessonAnalysisFailure(`Gemini response has invalid theory section ${index + 1}.`, false);
    }
    return {
      title: section.title.trim().slice(0, 240),
      paragraphs: boundedStrings(section.paragraphs, 1, 12, `theory section ${index + 1}`),
      source_section_indices: validateSourceIndices(
        section.source_section_indices,
        knownIndices,
        `theory section ${index + 1}`
      ),
    };
  });
  if (theorySections.some((section) => !section.title)) {
    throw new PdfLessonAnalysisFailure("Gemini response has an empty theory section title.", false);
  }

  const summary = value.summary;
  const keyTakeaways = boundedStrings(summary.key_takeaways, 1, 20, "summary");
  const keyConcepts = boundedStrings(summary.key_concepts, 1, 12, "key concepts");
  const summarySources = validateSourceIndices(
    summary.source_section_indices,
    knownIndices,
    "summary"
  );
  if (!Array.isArray(summary.important_formulas) || summary.important_formulas.length > 20) {
    throw new PdfLessonAnalysisFailure("Gemini response has invalid summary formulas.", false);
  }
  const importantFormulas = summary.important_formulas.map((formula) => {
    if (!isRecord(formula) || typeof formula.label !== "string" || typeof formula.latex !== "string") {
      throw new PdfLessonAnalysisFailure("Gemini response has an invalid formula.", false);
    }
    return {
      label: formula.label.trim().slice(0, 200),
      latex: formula.latex.trim().slice(0, 1_000),
    };
  });
  const supplement = value.ai_supplement;
  if (typeof supplement.explanation !== "string" || supplement.explanation.trim().length < 20) {
    throw new PdfLessonAnalysisFailure("Gemini response has no substantive AI supplement.", false);
  }

  return {
    title,
    learning_objectives: learningObjectives,
    theory_sections: theorySections,
    summary: {
      key_takeaways: keyTakeaways,
      key_concepts: keyConcepts,
      important_formulas: importantFormulas,
      source_section_indices: summarySources,
    },
    ai_supplement: {
      explanation: supplement.explanation.trim().slice(0, 5_000),
      examples: boundedStrings(supplement.examples, 0, 10, "supplement examples"),
      extensions: boundedStrings(supplement.extensions, 0, 10, "supplement extensions"),
    },
  };
}

export async function analyzePdfIntoLesson(
  document: { id: string; title: string; subject: string; grade: number },
  extraction: DocumentExtractionPersistencePayload,
  generate: typeof callGeminiStructuredChat = callGeminiStructuredChat
): Promise<PdfLessonAnalysis> {
  if (!extraction.quality_passed || extraction.character_count < 180) {
    throw new PdfLessonAnalysisFailure("PDF extraction did not pass the content quality gate.", false);
  }
  const sourceSections = extraction.normalized_sections
    .filter((section) => section.page_provenance.pages.length > 0)
    .map((section) => ({
      index: section.index,
      kind: section.kind,
      heading: section.heading ?? null,
      text: section.content,
      pages: section.page_provenance.pages.map((page) => page.pdf_page),
    }));
  if (sourceSections.length === 0) {
    throw new PdfLessonAnalysisFailure("PDF has no verifiable page provenance for lesson analysis.", false);
  }

  try {
    const raw = await generate({
      systemInstruction: [
        "You create a complete Vietnamese student lesson from the supplied authorized PDF extraction.",
        "Return only the requested JSON schema. Include substantial, accurate theory and learning objectives, then a concise summary.",
        "The theory and summary are textbook_derived and every such section must cite exact source_section_indices from the supplied list.",
        "Never invent section indices, pages, formulas, examples, or quotations. Only state textbook facts supported by the cited source sections.",
        "AI supplement must be clearly additional teaching explanation/examples/extensions, not attributed to the PDF.",
        "Use both theory exposition and student-friendly explanations. Do not copy long passages verbatim.",
      ].join(" "),
      contents: [
        {
          role: "user",
          parts: [
            {
              text: JSON.stringify({
                document: {
                  id: document.id,
                  title: document.title,
                  subject: document.subject,
                  grade: document.grade,
                },
                sourceSections,
              }),
            },
          ],
        },
      ],
      responseSchema: LESSON_ANALYSIS_SCHEMA,
      timeoutMs: 60_000,
    });
    return parseAndValidateAnalysis(raw, extraction);
  } catch (error) {
    if (error instanceof PdfLessonAnalysisFailure) throw error;
    const message = error instanceof Error ? error.message : "";
    const retryable =
      /timeout|timed out|deadline|quota|rate limit|temporary|network|5\d\d|429|phản hồi chậm|thời gian chờ/i.test(
        message
      );
    const noKey = /GEMINI_API_KEY/i.test(message);
    throw new PdfLessonAnalysisFailure(
      noKey
        ? "GEMINI_API_KEY is not configured on the server."
        : retryable
          ? "Gemini PDF analysis temporarily failed."
          : "Gemini PDF analysis failed.",
      retryable
    );
  }
}
