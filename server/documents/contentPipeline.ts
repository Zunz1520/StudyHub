import crypto from "node:crypto";
import { canonicalizeSubject, normalizeAsciiKey } from "../learning/subjectTaxonomy";

export type ContentMode = "AUTHORIZED_CONTENT" | "EXTERNAL_REFERENCE";

export type DocumentPipelineStatus =
  | "DISCOVERED"
  | "LINK_VERIFIED"
  | "METADATA_ONLY"
  | "EXTRACTION_PENDING"
  | "EXTRACTED"
  | "REVIEW_REQUIRED"
  | "APPROVED"
  | "INDEXED"
  | "FAILED"
  | "REVOKED";

export interface NormalizedDetectedSection {
  index: number;
  kind: "heading" | "paragraph" | "formula" | "list" | "table";
  heading?: string;
  content: string;
}

export interface QualityValidationIssue {
  code: string;
  severity: "error" | "warning";
  message: string;
}

export interface ContentQualityReport {
  qualityPassed: boolean;
  isMetadataOnly: boolean;
  issues: QualityValidationIssue[];
  metrics: {
    charCount: number;
    wordCount: number;
    lineCount: number;
    headingCount: number;
    paragraphCount: number;
    formulaCount: number;
    tableCount: number;
    replacementCharCount: number;
    replacementCharRatio: number;
    duplicateLineRatio: number;
  };
  normalizedText: string;
  normalizedSections: NormalizedDetectedSection[];
  contentHash: string;
}

export const MIN_AUTHORIZED_BODY_CHARS = 180;
export const MIN_AUTHORIZED_BODY_WORDS = 30;
const ALLOWED_RIGHTS_BASES = new Set([
  "public_domain",
  "creative_commons",
  "educational_fair_use",
  "explicit_license",
]);

export function cleanExtractedText(rawText: string): string {
  return String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "  ")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ ]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function detectNormalizedSections(normalizedText: string): NormalizedDetectedSection[] {
  if (!normalizedText) return [];
  const rawBlocks = normalizedText
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  // Split blocks where a markdown heading (# ...) is immediately followed by content on the next line
  const blocks: string[] = [];
  for (const rb of rawBlocks) {
    const rbLines = rb.split("\n");
    if (rbLines.length > 1 && /^#{1,4}\s+/.test(rbLines[0].trim())) {
      blocks.push(rbLines[0].trim());
      const rest = rbLines.slice(1).join("\n").trim();
      if (rest) blocks.push(rest);
    } else {
      blocks.push(rb);
    }
  }

  const sections: NormalizedDetectedSection[] = [];
  let currentHeading: string | undefined;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const firstLine = block.split("\n")[0]?.trim() || "";

    const isHeading =
      /^#{1,4}\s+/.test(firstLine) ||
      (/^(Chương|CHƯƠNG|Bài|BÀI|Phần|PHẦN|Chủ đề|Mục|Unit|Lesson|I+\.|[0-9]+\.)\s+/.test(
        firstLine
      ) &&
        block.length <= 160 &&
        !block.includes("\n"));

    if (isHeading) {
      const cleanHeading = firstLine.replace(/^#{1,4}\s+/, "").trim();
      currentHeading = cleanHeading;
      sections.push({
        index: sections.length + 1,
        kind: "heading",
        heading: cleanHeading,
        content: cleanHeading,
      });
      continue;
    }

    const lines = block.split("\n").map((l) => l.trim());
    const isTable =
      lines.length >= 2 && lines.filter((l) => l.includes("|")).length >= 2;
    if (isTable) {
      sections.push({
        index: sections.length + 1,
        kind: "table",
        heading: currentHeading,
        content: block,
      });
      continue;
    }

    const isList =
      lines.length >= 2 &&
      lines.filter((l) => /^([-*•]|\d+[.)])\s+/.test(l)).length >=
        Math.ceil(lines.length / 2);
    if (isList) {
      sections.push({
        index: sections.length + 1,
        kind: "list",
        heading: currentHeading,
        content: block,
      });
      continue;
    }

    const isFormula =
      /\$\$[\s\S]+\$\$/.test(block) ||
      (/\\frac|\\sqrt|\\Rightarrow|\\Delta|=/.test(block) && block.length <= 260 && lines.length <= 3);
    if (isFormula) {
      sections.push({
        index: sections.length + 1,
        kind: "formula",
        heading: currentHeading,
        content: block,
      });
      continue;
    }

    sections.push({
      index: sections.length + 1,
      kind: "paragraph",
      heading: currentHeading,
      content: block,
    });
  }

  return sections;
}

export function analyzeAndValidateExtractedContent(params: {
  title: string;
  subject?: string | null;
  grade?: number | null;
  rawText: string;
  rightsBasis?: string | null;
  sourceUrl?: string | null;
  contentMode?: ContentMode | string | null;
}): ContentQualityReport {
  const issues: QualityValidationIssue[] = [];
  const rawString = String(params.rawText || "");
  const normalizedText = cleanExtractedText(rawString);
  const normalizedSections = detectNormalizedSections(normalizedText);

  const charCount = normalizedText.length;
  const words = normalizedText ? normalizedText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const lines = normalizedText
    ? normalizedText.split("\n").map((l) => l.trim()).filter(Boolean)
    : [];
  const lineCount = lines.length;

  const replacementCharCount = (normalizedText.match(/\uFFFD/g) || []).length;
  const replacementCharRatio = charCount > 0 ? replacementCharCount / charCount : 0;

  const uniqueLines = new Set(lines.map((l) => l.toLowerCase()));
  const duplicateLineRatio =
    lineCount >= 6 ? (lineCount - uniqueLines.size) / lineCount : 0;

  if (params.contentMode === "EXTERNAL_REFERENCE") {
    issues.push({
      code: "EXTERNAL_REFERENCE_NOT_INDEXABLE",
      severity: "error",
      message:
        "Tài nguyên EXTERNAL_REFERENCE chỉ lưu siêu dữ liệu và URL đã xác minh, không được đưa vào nội dung trích xuất hoặc RAG.",
    });
  }

  if (params.rightsBasis && !ALLOWED_RIGHTS_BASES.has(params.rightsBasis)) {
    issues.push({
      code: "INVALID_RIGHTS_BASIS",
      severity: "error",
      message: "Cơ sở bản quyền (rights_basis) không hợp lệ.",
    });
  }

  if (!params.rightsBasis) {
    issues.push({
      code: "MISSING_RIGHTS_BASIS",
      severity: "warning",
      message: "Chưa khai báo cơ sở bản quyền tài liệu.",
    });
  }

  // Detect title-only / metadata-only / empty
  const normTitle = normalizeAsciiKey(params.title || "");
  const normBody = normalizeAsciiKey(normalizedText);
  const bodyWithoutTitle = normTitle && normBody.startsWith(normTitle)
    ? normBody.slice(normTitle.length).trim()
    : normBody;

  const isMetadataOnly =
    charCount < MIN_AUTHORIZED_BODY_CHARS ||
    wordCount < MIN_AUTHORIZED_BODY_WORDS ||
    bodyWithoutTitle.length < 100;

  if (charCount === 0) {
    issues.push({
      code: "EMPTY_CONTENT",
      severity: "error",
      message: "Không có nội dung văn bản nào sau khi trích xuất.",
    });
  } else if (isMetadataOnly) {
    issues.push({
      code: "METADATA_ONLY_INSUFFICIENT_CONTENT",
      severity: "error",
      message: `Nội dung quá ngắn (${charCount} ký tự, ${wordCount} từ) hoặc chỉ chứa tiêu đề/siêu dữ liệu — không đủ kiến thức bài học tối thiểu (${MIN_AUTHORIZED_BODY_CHARS} ký tự, ${MIN_AUTHORIZED_BODY_WORDS} từ).`,
    });
  }

  if (replacementCharCount >= 5 || replacementCharRatio > 0.015) {
    issues.push({
      code: "GARBLED_ENCODING",
      severity: "error",
      message: `Phát hiện lỗi mã hóa ký tự (có ${replacementCharCount} ký tự lỗi '\\uFFFD'). Vui lòng kiểm tra font/UTF-8 trước khi duyệt.`,
    });
  }

  if (duplicateLineRatio > 0.55) {
    issues.push({
      code: "EXCESSIVE_REPETITION",
      severity: "error",
      message: "Nội dung có tỉ lệ dòng lặp bất thường (> 55%), nghi ngờ lỗi OCR hoặc header/footer lặp.",
    });
  }

  const canonSubject = canonicalizeSubject(params.subject);
  if (params.subject && !canonSubject) {
    issues.push({
      code: "NON_CANONICAL_SUBJECT",
      severity: "warning",
      message: `Tên môn "${params.subject}" chưa chuẩn hóa theo 6 môn cốt lõi của StudyHub.`,
    });
  }

  const hasError = issues.some((i) => i.severity === "error");
  const contentHash = crypto.createHash("sha256").update(normalizedText).digest("hex");

  return {
    qualityPassed: !hasError,
    isMetadataOnly,
    issues,
    metrics: {
      charCount,
      wordCount,
      lineCount,
      headingCount: normalizedSections.filter((s) => s.kind === "heading").length,
      paragraphCount: normalizedSections.filter((s) => s.kind === "paragraph").length,
      formulaCount: normalizedSections.filter((s) => s.kind === "formula").length,
      tableCount: normalizedSections.filter((s) => s.kind === "table").length,
      replacementCharCount,
      replacementCharRatio: Number(replacementCharRatio.toFixed(4)),
      duplicateLineRatio: Number(duplicateLineRatio.toFixed(4)),
    },
    normalizedText,
    normalizedSections,
    contentHash,
  };
}

export interface ChunkWithMetadata {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  metadata: {
    subject: string;
    grade: number;
    curriculum_id: string | null;
    chapter_id: string | null;
    lesson_id: string | null;
    textbook_series: string | null;
    source_type: string;
    approval_status: string;
    permission_status: string;
    content_mode: ContentMode;
    section_heading?: string | null;
  };
}

export function buildMetadataAwareChunks(
  normalizedText: string,
  meta: {
    subject: string;
    grade: number;
    curriculumId?: string | null;
    chapterId?: string | null;
    lessonId?: string | null;
    textbookSeries?: string | null;
    sourceType?: string | null;
    approvalStatus?: string;
    permissionStatus?: string;
    contentMode?: ContentMode;
  },
  maxChunkChars = 900,
  overlapChars = 140
): ChunkWithMetadata[] {
  const cleaned = cleanExtractedText(normalizedText);
  if (!cleaned) return [];

  const sections = detectNormalizedSections(cleaned);
  const segments: Array<{ heading: string | null; text: string }> = [];

  for (const s of sections) {
    if (s.kind === "heading") continue;
    segments.push({
      heading: s.heading || null,
      text: s.heading ? `[${s.heading}]\n${s.content}` : s.content,
    });
  }

  if (segments.length === 0) {
    segments.push({ heading: null, text: cleaned });
  }

  const chunks: ChunkWithMetadata[] = [];
  let buffer = "";
  let activeHeading: string | null = null;

  const pushBuffer = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    chunks.push({
      chunkIndex: chunks.length,
      content: trimmed,
      tokenCount: Math.max(1, Math.ceil(trimmed.length / 4)),
      metadata: {
        subject: canonicalizeSubject(meta.subject) || meta.subject,
        grade: meta.grade,
        curriculum_id: meta.curriculumId ?? null,
        chapter_id: meta.chapterId ?? null,
        lesson_id: meta.lessonId ?? null,
        textbook_series: meta.textbookSeries ?? null,
        source_type: meta.sourceType || "teacher_upload",
        approval_status: meta.approvalStatus || "approved",
        permission_status: meta.permissionStatus || "approved",
        content_mode: meta.contentMode || "AUTHORIZED_CONTENT",
        section_heading: activeHeading,
      },
    });
  };

  for (const seg of segments) {
    if (seg.text.length > maxChunkChars) {
      if (buffer.trim()) {
        pushBuffer();
        buffer = "";
      }
      // Split oversized segment along sentence/space boundary
      let start = 0;
      while (start < seg.text.length) {
        let end = Math.min(start + maxChunkChars, seg.text.length);
        if (end < seg.text.length) {
          const lastBreak = Math.max(
            seg.text.lastIndexOf("\n", end),
            seg.text.lastIndexOf(". ", end),
            seg.text.lastIndexOf(" ", end)
          );
          if (lastBreak > start + Math.floor(maxChunkChars * 0.5)) {
            end = lastBreak + 1;
          }
        }
        activeHeading = seg.heading;
        buffer = seg.text.slice(start, end);
        pushBuffer();
        buffer = "";
        if (end >= seg.text.length) break;
        start = Math.max(end - overlapChars, start + 1);
      }
      continue;
    }

    const candidate = buffer ? `${buffer}\n\n${seg.text}` : seg.text;
    if (candidate.length <= maxChunkChars) {
      if (!activeHeading && seg.heading) activeHeading = seg.heading;
      buffer = candidate;
    } else {
      pushBuffer();
      const tail = overlapChars > 0 ? buffer.slice(-overlapChars) : "";
      activeHeading = seg.heading;
      buffer = tail ? `${tail}\n${seg.text}` : seg.text;
    }
  }

  if (buffer.trim()) {
    pushBuffer();
  }

  return chunks;
}
