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
  pdf_page: number | null;
  printed_page: string | null;
  raw_start: number | null;
  raw_end: number | null;
  page_provenance: {
    version: 1;
    pages: Array<{
      pdf_page: number;
      printed_page: string | null;
      raw_start: number;
      raw_end: number;
    }>;
  };
}

export interface ExtractedPageText {
  pdf_page: number;
  text: string;
  printed_page?: string | null;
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

  const sections: Array<
    Omit<
      NormalizedDetectedSection,
      "pdf_page" | "printed_page" | "raw_start" | "raw_end" | "page_provenance"
    >
  > = [];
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

  return sections.map((section) => ({
    ...section,
    pdf_page: null,
    printed_page: null,
    raw_start: null,
    raw_end: null,
    page_provenance: { version: 1, pages: [] },
  }));
}

function normalizePrintedPageLabel(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return /^(?:\d+|[ivxlcdm]+|[a-z]+-\d+)$/i.test(label) ? label : null;
}

function detectRawBlocks(pageText: string): Array<{ content: string; start: number; end: number }> {
  const blocks: Array<{ content: string; start: number; end: number }> = [];
  let blockStart: number | null = null;
  let blockEnd = 0;
  let offset = 0;

  for (const line of pageText.split("\n")) {
    const lineWithoutCarriageReturn = line.replace(/\r$/, "");
    const firstContentCharacter = lineWithoutCarriageReturn.search(/\S/);
    if (firstContentCharacter < 0) {
      if (blockStart !== null) {
        const content = cleanExtractedText(pageText.slice(blockStart, blockEnd));
        if (content) blocks.push({ content, start: blockStart, end: blockEnd });
        blockStart = null;
      }
    } else {
      if (blockStart === null) blockStart = offset + firstContentCharacter;
      blockEnd = offset + lineWithoutCarriageReturn.trimEnd().length;
    }
    offset += line.length + 1;
  }

  if (blockStart !== null) {
    const content = cleanExtractedText(pageText.slice(blockStart, blockEnd));
    if (content) blocks.push({ content, start: blockStart, end: blockEnd });
  }

  return blocks;
}

export function detectPageAwareSections(
  pages: ExtractedPageText[]
): NormalizedDetectedSection[] {
  const sections: NormalizedDetectedSection[] = [];

  for (const page of pages) {
    if (!Number.isInteger(page.pdf_page) || page.pdf_page < 1) {
      throw new Error("PDF physical page numbers must be positive 1-based integers.");
    }
    const printedPage = normalizePrintedPageLabel(page.printed_page);

    for (const block of detectRawBlocks(page.text)) {
      const detected = detectNormalizedSections(block.content);
      for (const section of detected) {
        const pageRef = {
          pdf_page: page.pdf_page,
          printed_page: printedPage,
          raw_start: block.start,
          raw_end: block.end,
        };
        const nextSection: NormalizedDetectedSection = {
          ...section,
          index: sections.length + 1,
          pdf_page: page.pdf_page,
          printed_page: printedPage,
          raw_start: block.start,
          raw_end: block.end,
          page_provenance: { version: 1, pages: [pageRef] },
        };
        const previous = sections[sections.length - 1];
        if (
          previous?.kind === "paragraph" &&
          nextSection.kind === "paragraph" &&
          previous.heading === nextSection.heading &&
          previous.page_provenance.pages[previous.page_provenance.pages.length - 1]
            ?.pdf_page === page.pdf_page - 1
        ) {
          previous.content = `${previous.content}\n\n${nextSection.content}`;
          previous.page_provenance.pages.push(pageRef);
          previous.raw_end = nextSection.raw_end;
        } else {
          sections.push(nextSection);
        }
      }
    }
  }

  return sections.map((section, index) => ({ ...section, index: index + 1 }));
}

export function analyzeAndValidateExtractedContent(params: {
  title: string;
  subject?: string | null;
  grade?: number | null;
  rawText: string;
  pages?: ExtractedPageText[];
  rightsBasis?: string | null;
  sourceUrl?: string | null;
  contentMode?: ContentMode | string | null;
}): ContentQualityReport {
  const issues: QualityValidationIssue[] = [];
  const rawString = String(params.rawText || "");
  const normalizedText = cleanExtractedText(rawString);
  const normalizedSections = params.pages
    ? detectPageAwareSections(params.pages)
    : detectNormalizedSections(normalizedText);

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
    page_provenance: {
      version: 1;
      pages: Array<{
        pdf_page: number;
        printed_page: string | null;
        raw_start: number;
        raw_end: number;
      }>;
    };
  };
}

export function buildMetadataAwareChunks(
  normalizedText: string | NormalizedDetectedSection[],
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
  const sections = Array.isArray(normalizedText)
    ? normalizedText
    : detectNormalizedSections(cleanExtractedText(normalizedText));
  if (sections.length === 0) return [];

  const segments: Array<{
    heading: string | null;
    text: string;
    pages: NormalizedDetectedSection["page_provenance"]["pages"];
  }> = [];

  for (const s of sections) {
    if (s.kind === "heading") continue;
    segments.push({
      heading: s.heading || null,
      text: s.heading ? `[${s.heading}]\n${s.content}` : s.content,
      pages: s.page_provenance.pages,
    });
  }

  if (segments.length === 0) {
    const fallbackText = Array.isArray(normalizedText)
      ? normalizedText.map((section) => section.content).join("\n\n")
      : cleanExtractedText(normalizedText);
    if (!fallbackText) return [];
    segments.push({ heading: null, text: fallbackText, pages: [] });
  }

  const chunks: ChunkWithMetadata[] = [];
  let buffer = "";
  let activeHeading: string | null = null;
  let bufferPages: NormalizedDetectedSection["page_provenance"]["pages"] = [];

  const mergePageRefs = (
    left: NormalizedDetectedSection["page_provenance"]["pages"],
    right: NormalizedDetectedSection["page_provenance"]["pages"]
  ) => {
    const seen = new Set(left.map((page) => `${page.pdf_page}:${page.raw_start}:${page.raw_end}`));
    return [
      ...left,
      ...right.filter((page) => {
        const key = `${page.pdf_page}:${page.raw_start}:${page.raw_end}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    ];
  };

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
        page_provenance: { version: 1, pages: bufferPages },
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
        bufferPages = seg.pages;
        pushBuffer();
        buffer = "";
        bufferPages = [];
        if (end >= seg.text.length) break;
        start = Math.max(end - overlapChars, start + 1);
      }
      continue;
    }

    const candidate = buffer ? `${buffer}\n\n${seg.text}` : seg.text;
    if (candidate.length <= maxChunkChars) {
      if (!activeHeading && seg.heading) activeHeading = seg.heading;
      buffer = candidate;
      bufferPages = mergePageRefs(bufferPages, seg.pages);
    } else {
      pushBuffer();
      const tail = overlapChars > 0 ? buffer.slice(-overlapChars) : "";
      const previousPages = bufferPages;
      activeHeading = seg.heading;
      buffer = tail ? `${tail}\n${seg.text}` : seg.text;
      bufferPages = mergePageRefs(tail ? previousPages : [], seg.pages);
    }
  }

  if (buffer.trim()) {
    pushBuffer();
  }

  return chunks;
}
