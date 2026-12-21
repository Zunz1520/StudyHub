import type {
  InteractiveWidgetType,
  LessonSectionType,
} from "../../src/types/learning";

export class LearningHttpError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "LearningHttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || !UUID_REGEX.test(value.trim())) {
    throw new LearningHttpError(
      400,
      "INVALID_UUID",
      `Tham số ${fieldName} không phải UUID hợp lệ.`
    );
  }
  return value.trim();
}

export function isUuidString(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

const DANGEROUS_CONTENT_PATTERNS: RegExp[] = [
  /<\s*script\b/i,
  /<\/\s*script\s*>/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /<\s*svg[^>]*\bon\w+\s*=/i,
  /\bon(?:load|error|click|mouseover|focus|blur|submit)\s*=/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /\\href\s*\{\s*javascript:/i,
  /\\url\s*\{\s*javascript:/i,
];

export function assertSafeText(
  value: unknown,
  fieldName: string,
  options: { required?: boolean; maxLength?: number } = {}
): string {
  const maxLength = options.maxLength ?? 10000;
  if (value === undefined || value === null) {
    if (options.required) {
      throw new LearningHttpError(
        400,
        "INVALID_SECTION_CONTENT",
        `Trường ${fieldName} không được để trống.`
      );
    }
    return "";
  }
  if (typeof value !== "string") {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Trường ${fieldName} phải là chuỗi ký tự.`
    );
  }
  const trimmed = value.trim();
  if (options.required && trimmed.length === 0) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Trường ${fieldName} không được để trống.`
    );
  }
  if (trimmed.length > maxLength) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Trường ${fieldName} vượt quá độ dài tối đa ${maxLength} ký tự.`
    );
  }
  for (const pattern of DANGEROUS_CONTENT_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new LearningHttpError(
        400,
        "UNSAFE_CONTENT_REJECTED",
        `Nội dung ở trường ${fieldName} chứa mã nhúng hoặc cú pháp không an toàn và đã bị từ chối.`
      );
    }
  }
  return trimmed;
}

export function assertSafeStringArray(
  value: unknown,
  fieldName: string,
  maxItems = 40,
  itemMaxLength = 2000
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Trường ${fieldName} phải là một mảng.`
    );
  }
  if (value.length > maxItems) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Trường ${fieldName} tối đa ${maxItems} phần tử.`
    );
  }
  return value
    .map((item, idx) =>
      assertSafeText(item, `${fieldName}[${idx}]`, {
        required: true,
        maxLength: itemMaxLength,
      })
    );
}

export function validateSafeMediaUrl(
  rawUrl: unknown,
  fieldName: string,
  kind: "image" | "video"
): string {
  const urlStr = assertSafeText(rawUrl, fieldName, {
    required: true,
    maxLength: 1000,
  });

  // Relative internal asset path (e.g. /assets/... or /src/assets/...)
  if (urlStr.startsWith("/") && !urlStr.startsWith("//")) {
    if (urlStr.includes("..")) {
      throw new LearningHttpError(400, "UNSAFE_URL", `Đường dẫn ${fieldName} không hợp lệ.`);
    }
    return urlStr;
  }

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new LearningHttpError(
      400,
      "INVALID_URL",
      `Đường dẫn ${fieldName} không đúng định dạng URL.`
    );
  }

  if (parsed.protocol !== "https:") {
    throw new LearningHttpError(
      400,
      "UNSAFE_URL",
      `Đường dẫn ${fieldName} chỉ chấp nhận giao thức https:// hoặc đường dẫn nội bộ hợp lệ.`
    );
  }

  if (kind === "video") {
    const host = parsed.hostname.toLowerCase();
    const isYoutube =
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "youtu.be" ||
      host === "m.youtube.com";
    const isVimeo = host === "vimeo.com" || host === "player.vimeo.com";
    const isDirectVideo = /\.(mp4|webm|ogg)(\?.*)?$/i.test(parsed.pathname);

    if (!isYoutube && !isVimeo && !isDirectVideo) {
      throw new LearningHttpError(
        400,
        "DISALLOWED_VIDEO_HOST",
        "Video chỉ hỗ trợ nguồn YouTube, Vimeo hoặc tệp MP4/WebM HTTPS được phép."
      );
    }
  }

  return parsed.toString();
}

const VALID_SECTION_TYPES = new Set<LessonSectionType>([
  "TEXT",
  "HEADING",
  "FORMULA",
  "IMAGE",
  "VIDEO",
  "EXAMPLE",
  "TABLE",
  "CALLOUT",
  "QUESTION",
  "INTERACTIVE",
  "SUMMARY",
]);

const VALID_WIDGET_TYPES = new Set<InteractiveWidgetType>([
  "formula_explorer",
  "concept_cards",
  "step_example",
  "quick_check",
  "interactive_diagram",
  "flashcards",
]);

function validateExamplePayload(obj: Record<string, unknown>, prefix: string) {
  const problemTitle = obj.problemTitle
    ? assertSafeText(obj.problemTitle, `${prefix}.problemTitle`, { maxLength: 240 })
    : undefined;
  const problemStatement = assertSafeText(
    obj.problemStatement,
    `${prefix}.problemStatement`,
    { required: true, maxLength: 4000 }
  );
  const givenData = assertSafeStringArray(obj.givenData, `${prefix}.givenData`, 20, 400);

  if (!Array.isArray(obj.steps) || obj.steps.length === 0 || obj.steps.length > 20) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `${prefix}.steps phải có từ 1 đến 20 bước giải.`
    );
  }

  const steps = obj.steps.map((rawStep, idx) => {
    if (!rawStep || typeof rawStep !== "object" || Array.isArray(rawStep)) {
      throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", `Bước ${idx + 1} không hợp lệ.`);
    }
    const step = rawStep as Record<string, unknown>;
    return {
      stepNumber: idx + 1,
      title: assertSafeText(step.title, `${prefix}.steps[${idx}].title`, {
        required: true,
        maxLength: 240,
      }),
      expression: step.expression
        ? assertSafeText(step.expression, `${prefix}.steps[${idx}].expression`, { maxLength: 1000 })
        : undefined,
      explanation: assertSafeText(step.explanation, `${prefix}.steps[${idx}].explanation`, {
        required: true,
        maxLength: 3000,
      }),
      why: step.why
        ? assertSafeText(step.why, `${prefix}.steps[${idx}].why`, { maxLength: 1500 })
        : undefined,
    };
  });

  const finalAnswer = assertSafeText(obj.finalAnswer, `${prefix}.finalAnswer`, {
    required: true,
    maxLength: 1500,
  });
  const commonMistake = obj.commonMistake
    ? assertSafeText(obj.commonMistake, `${prefix}.commonMistake`, { maxLength: 1500 })
    : undefined;

  return {
    ...(problemTitle ? { problemTitle } : {}),
    problemStatement,
    givenData,
    steps,
    finalAnswer,
    ...(commonMistake ? { commonMistake } : {}),
  };
}

function validateFormulaPayload(obj: Record<string, unknown>, prefix: string) {
  const title = obj.title
    ? assertSafeText(obj.title, `${prefix}.title`, { maxLength: 240 })
    : undefined;
  const latex = assertSafeText(obj.latex, `${prefix}.latex`, {
    required: true,
    maxLength: 1500,
  });
  const description = obj.description
    ? assertSafeText(obj.description, `${prefix}.description`, { maxLength: 2000 })
    : undefined;
  const siUnit = obj.siUnit
    ? assertSafeText(obj.siUnit, `${prefix}.siUnit`, { maxLength: 160 })
    : undefined;

  if (!Array.isArray(obj.variables) || obj.variables.length > 30) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `${prefix}.variables phải là mảng định nghĩa các đại lượng.`
    );
  }

  const variables = obj.variables.map((v, idx) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", `Biến ${idx + 1} không hợp lệ.`);
    }
    const item = v as Record<string, unknown>;
    return {
      symbol: assertSafeText(item.symbol, `${prefix}.variables[${idx}].symbol`, {
        required: true,
        maxLength: 80,
      }),
      name: assertSafeText(item.name, `${prefix}.variables[${idx}].name`, {
        required: true,
        maxLength: 240,
      }),
      unit: assertSafeText(item.unit, `${prefix}.variables[${idx}].unit`, {
        required: true,
        maxLength: 120,
      }),
      ...(item.description
        ? {
            description: assertSafeText(
              item.description,
              `${prefix}.variables[${idx}].description`,
              { maxLength: 500 }
            ),
          }
        : {}),
    };
  });

  let usageExample: Record<string, unknown> | undefined;
  if (obj.usageExample && typeof obj.usageExample === "object" && !Array.isArray(obj.usageExample)) {
    const u = obj.usageExample as Record<string, unknown>;
    usageExample = {
      problem: assertSafeText(u.problem, `${prefix}.usageExample.problem`, {
        required: true,
        maxLength: 1500,
      }),
      solutionSteps: assertSafeStringArray(
        u.solutionSteps,
        `${prefix}.usageExample.solutionSteps`,
        15,
        800
      ),
      result: assertSafeText(u.result, `${prefix}.usageExample.result`, {
        required: true,
        maxLength: 500,
      }),
    };
  }

  return {
    ...(title ? { title } : {}),
    latex,
    ...(description ? { description } : {}),
    variables,
    ...(siUnit ? { siUnit } : {}),
    ...(usageExample ? { usageExample } : {}),
  };
}

export function validateAndSanitizeSectionContent(
  sectionType: LessonSectionType,
  rawContent: unknown
): Record<string, unknown> {
  if (!VALID_SECTION_TYPES.has(sectionType)) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_TYPE",
      `Loại section "${String(sectionType)}" không được hỗ trợ.`
    );
  }
  if (!rawContent || typeof rawContent !== "object" || Array.isArray(rawContent)) {
    throw new LearningHttpError(
      400,
      "INVALID_SECTION_CONTENT",
      `Nội dung của section ${sectionType} phải là một đối tượng JSON hợp lệ.`
    );
  }

  const content = rawContent as Record<string, unknown>;

  switch (sectionType) {
    case "TEXT": {
      const heading = content.heading
        ? assertSafeText(content.heading, "content.heading", { maxLength: 240 })
        : undefined;
      const paragraphs = assertSafeStringArray(content.paragraphs, "content.paragraphs", 30, 5000);
      const bullets = assertSafeStringArray(content.bullets, "content.bullets", 30, 1000);
      if (paragraphs.length === 0 && bullets.length === 0) {
        throw new LearningHttpError(
          400,
          "INVALID_SECTION_CONTENT",
          "Section TEXT phải có ít nhất một đoạn văn hoặc danh sách."
        );
      }
      const note = content.note
        ? assertSafeText(content.note, "content.note", { maxLength: 1500 })
        : undefined;
      return {
        ...(heading ? { heading } : {}),
        paragraphs,
        ...(bullets.length > 0 ? { bullets } : {}),
        ...(note ? { note } : {}),
      };
    }

    case "HEADING": {
      const levelRaw = Number(content.level ?? 2);
      const level = Number.isInteger(levelRaw) && levelRaw >= 1 && levelRaw <= 4 ? levelRaw : 2;
      const text = assertSafeText(content.text, "content.text", { required: true, maxLength: 240 });
      const subtitle = content.subtitle
        ? assertSafeText(content.subtitle, "content.subtitle", { maxLength: 500 })
        : undefined;
      return { level, text, ...(subtitle ? { subtitle } : {}) };
    }

    case "TABLE": {
      const title = content.title
        ? assertSafeText(content.title, "content.title", { maxLength: 240 })
        : undefined;
      const headers = assertSafeStringArray(content.headers, "content.headers", 12, 200);
      if (headers.length === 0) {
        throw new LearningHttpError(
          400,
          "INVALID_SECTION_CONTENT",
          "Section TABLE phải có ít nhất 1 cột tiêu đề (headers)."
        );
      }
      if (!Array.isArray(content.rows) || content.rows.length === 0 || content.rows.length > 60) {
        throw new LearningHttpError(
          400,
          "INVALID_SECTION_CONTENT",
          "Section TABLE phải có từ 1 đến 60 dòng dữ liệu."
        );
      }
      const rows = content.rows.map((row, rIdx) => {
        if (!Array.isArray(row)) {
          throw new LearningHttpError(
            400,
            "INVALID_SECTION_CONTENT",
            `Dòng ${rIdx + 1} trong bảng phải là một mảng giá trị.`
          );
        }
        return row.slice(0, headers.length).map((cell, cIdx) =>
          assertSafeText(cell ?? "", `content.rows[${rIdx}][${cIdx}]`, {
            required: false,
            maxLength: 1000,
          })
        );
      });
      const caption = content.caption
        ? assertSafeText(content.caption, "content.caption", { maxLength: 600 })
        : undefined;
      return {
        ...(title ? { title } : {}),
        headers,
        rows,
        ...(caption ? { caption } : {}),
      };
    }

    case "QUESTION": {
      const qt =
        content.questionType === "multiple_choice" ||
        content.questionType === "true_false" ||
        content.questionType === "short_answer"
          ? content.questionType
          : "single_choice";
      const prompt = assertSafeText(content.prompt, "content.prompt", {
        required: true,
        maxLength: 2000,
      });
      const options = Array.isArray(content.options)
        ? content.options.slice(0, 8).map((opt: any, oIdx: number) => ({
            id: assertSafeText(opt?.id || String.fromCharCode(65 + oIdx), `content.options[${oIdx}].id`, {
              maxLength: 40,
            }),
            label: assertSafeText(
              opt?.label || String.fromCharCode(65 + oIdx),
              `content.options[${oIdx}].label`,
              { maxLength: 20 }
            ),
            text: assertSafeText(opt?.text, `content.options[${oIdx}].text`, {
              required: true,
              maxLength: 800,
            }),
          }))
        : undefined;
      const correctAnswer = assertSafeText(content.correctAnswer, "content.correctAnswer", {
        required: true,
        maxLength: 500,
      });
      const explanation = assertSafeText(content.explanation, "content.explanation", {
        required: true,
        maxLength: 2500,
      });
      const hint = content.hint
        ? assertSafeText(content.hint, "content.hint", { maxLength: 800 })
        : undefined;
      return {
        questionType: qt,
        prompt,
        ...(options ? { options } : {}),
        correctAnswer,
        explanation,
        ...(hint ? { hint } : {}),
      };
    }

    case "FORMULA":
      return validateFormulaPayload(content, "content");

    case "IMAGE": {
      const url = validateSafeMediaUrl(content.url, "content.url", "image");
      const alt = assertSafeText(content.alt, "content.alt", { required: true, maxLength: 300 });
      const caption = content.caption
        ? assertSafeText(content.caption, "content.caption", { maxLength: 600 })
        : undefined;
      const aspectRatio =
        content.aspectRatio === "16:9" || content.aspectRatio === "4:3" || content.aspectRatio === "1:1"
          ? content.aspectRatio
          : "16:9";
      return { url, alt, ...(caption ? { caption } : {}), aspectRatio };
    }

    case "VIDEO": {
      const url = validateSafeMediaUrl(content.url, "content.url", "video");
      const title = assertSafeText(content.title, "content.title", { required: true, maxLength: 240 });
      const caption = content.caption
        ? assertSafeText(content.caption, "content.caption", { maxLength: 600 })
        : undefined;
      const durationLabel = content.durationLabel
        ? assertSafeText(content.durationLabel, "content.durationLabel", { maxLength: 40 })
        : undefined;
      return { url, title, ...(caption ? { caption } : {}), ...(durationLabel ? { durationLabel } : {}) };
    }

    case "EXAMPLE":
      return validateExamplePayload(content, "content");

    case "CALLOUT": {
      const variant =
        content.variant === "remember" ||
        content.variant === "note" ||
        content.variant === "warning" ||
        content.variant === "key_point"
          ? content.variant
          : "remember";
      const title = assertSafeText(content.title, "content.title", { required: true, maxLength: 200 });
      const body = assertSafeText(content.body, "content.body", { required: true, maxLength: 4000 });
      const bullets = assertSafeStringArray(content.bullets, "content.bullets", 20, 600);
      return { variant, title, body, ...(bullets.length > 0 ? { bullets } : {}) };
    }

    case "INTERACTIVE": {
      const widgetType = content.widgetType as InteractiveWidgetType;
      if (!VALID_WIDGET_TYPES.has(widgetType)) {
        throw new LearningHttpError(
          400,
          "INVALID_INTERACTIVE_WIDGET",
          "widgetType tương tác không hợp lệ."
        );
      }
      const instructions = content.instructions
        ? assertSafeText(content.instructions, "content.instructions", { maxLength: 1000 })
        : undefined;
      const sanitized: Record<string, unknown> = {
        widgetType,
        ...(instructions ? { instructions } : {}),
      };

      if (widgetType === "formula_explorer") {
        sanitized.formulaExplorer = validateFormulaPayload(
          (content.formulaExplorer ?? {}) as Record<string, unknown>,
          "content.formulaExplorer"
        );
      } else if (widgetType === "step_example") {
        sanitized.stepExample = validateExamplePayload(
          (content.stepExample ?? {}) as Record<string, unknown>,
          "content.stepExample"
        );
      } else if (widgetType === "concept_cards") {
        if (!Array.isArray(content.conceptCards) || content.conceptCards.length === 0) {
          throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", "Cần ít nhất 1 thẻ khái niệm.");
        }
        sanitized.conceptCards = content.conceptCards.slice(0, 20).map((c: any, idx: number) => ({
          id: assertSafeText(c?.id || `concept-${idx + 1}`, `conceptCards[${idx}].id`, { maxLength: 80 }),
          term: assertSafeText(c?.term, `conceptCards[${idx}].term`, { required: true, maxLength: 200 }),
          definition: assertSafeText(c?.definition, `conceptCards[${idx}].definition`, { required: true, maxLength: 2000 }),
          example: assertSafeText(c?.example, `conceptCards[${idx}].example`, { required: true, maxLength: 1500 }),
          takeaway: assertSafeText(c?.takeaway, `conceptCards[${idx}].takeaway`, { required: true, maxLength: 1000 }),
        }));
      } else if (widgetType === "quick_check") {
        if (!Array.isArray(content.quickCheck) || content.quickCheck.length === 0) {
          throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", "Cần ít nhất 1 câu hỏi kiểm tra nhanh.");
        }
        sanitized.quickCheck = content.quickCheck.slice(0, 15).map((q: any, idx: number) => {
          const qt =
            q?.questionType === "true_false" || q?.questionType === "short_answer"
              ? q.questionType
              : "multiple_choice";
          const options = Array.isArray(q?.options)
            ? q.options.slice(0, 8).map((opt: any, oIdx: number) => ({
                id: assertSafeText(opt?.id || String(oIdx + 1), `quickCheck[${idx}].options[${oIdx}].id`, { maxLength: 40 }),
                label: assertSafeText(opt?.label || String.fromCharCode(65 + oIdx), `quickCheck[${idx}].options[${oIdx}].label`, { maxLength: 20 }),
                text: assertSafeText(opt?.text, `quickCheck[${idx}].options[${oIdx}].text`, { required: true, maxLength: 600 }),
              }))
            : undefined;
          return {
            id: assertSafeText(q?.id || `qc-${idx + 1}`, `quickCheck[${idx}].id`, { maxLength: 80 }),
            questionType: qt,
            prompt: assertSafeText(q?.prompt, `quickCheck[${idx}].prompt`, { required: true, maxLength: 1500 }),
            ...(options ? { options } : {}),
            correctAnswer: assertSafeText(q?.correctAnswer, `quickCheck[${idx}].correctAnswer`, { required: true, maxLength: 400 }),
            explanation: assertSafeText(q?.explanation, `quickCheck[${idx}].explanation`, { required: true, maxLength: 2000 }),
          };
        });
      } else if (widgetType === "interactive_diagram") {
        const d = (content.diagram ?? {}) as Record<string, unknown>;
        if (!Array.isArray(d.hotspots) || d.hotspots.length === 0) {
          throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", "Sơ đồ tương tác cần ít nhất 1 điểm chú thích.");
        }
        sanitized.diagram = {
          title: assertSafeText(d.title, "diagram.title", { required: true, maxLength: 240 }),
          ...(d.imageUrl ? { imageUrl: validateSafeMediaUrl(d.imageUrl, "diagram.imageUrl", "image") } : {}),
          ...(d.caption ? { caption: assertSafeText(d.caption, "diagram.caption", { maxLength: 600 }) } : {}),
          hotspots: d.hotspots.slice(0, 20).map((h: any, idx: number) => {
            const x = Number(h?.xPercent);
            const y = Number(h?.yPercent);
            if (!Number.isFinite(x) || x < 0 || x > 100 || !Number.isFinite(y) || y < 0 || y > 100) {
              throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", "Tọa độ điểm chú thích phải từ 0 đến 100.");
            }
            return {
              id: assertSafeText(h?.id || `hs-${idx + 1}`, `diagram.hotspots[${idx}].id`, { maxLength: 60 }),
              label: assertSafeText(h?.label, `diagram.hotspots[${idx}].label`, { required: true, maxLength: 160 }),
              xPercent: Math.round(x * 10) / 10,
              yPercent: Math.round(y * 10) / 10,
              description: assertSafeText(h?.description, `diagram.hotspots[${idx}].description`, { required: true, maxLength: 1200 }),
            };
          }),
        };
      } else if (widgetType === "flashcards") {
        if (!Array.isArray(content.flashcards) || content.flashcards.length === 0) {
          throw new LearningHttpError(400, "INVALID_SECTION_CONTENT", "Cần ít nhất 1 thẻ ghi nhớ.");
        }
        sanitized.flashcards = content.flashcards.slice(0, 40).map((f: any, idx: number) => ({
          id: assertSafeText(f?.id || `fc-${idx + 1}`, `flashcards[${idx}].id`, { maxLength: 80 }),
          front: assertSafeText(f?.front, `flashcards[${idx}].front`, { required: true, maxLength: 1000 }),
          back: assertSafeText(f?.back, `flashcards[${idx}].back`, { required: true, maxLength: 2000 }),
          ...(f?.hint ? { hint: assertSafeText(f.hint, `flashcards[${idx}].hint`, { maxLength: 500 }) } : {}),
        }));
      }

      return sanitized;
    }

    case "SUMMARY": {
      const heading = content.heading
        ? assertSafeText(content.heading, "content.heading", { maxLength: 240 })
        : undefined;
      const keyTakeaways = assertSafeStringArray(content.keyTakeaways, "content.keyTakeaways", 30, 1500);
      if (keyTakeaways.length === 0) {
        throw new LearningHttpError(
          400,
          "INVALID_SECTION_CONTENT",
          "Section SUMMARY phải có ít nhất 1 ý trọng tâm cần nhớ."
        );
      }
      const keyConcepts = content.keyConcepts !== undefined
        ? assertSafeStringArray(content.keyConcepts, "content.keyConcepts", 20, 300)
        : [];
      const importantFormulas = Array.isArray(content.importantFormulas)
        ? content.importantFormulas.slice(0, 20).map((f: any, idx: number) => ({
            label: assertSafeText(f?.label, `importantFormulas[${idx}].label`, { required: true, maxLength: 200 }),
            latex: assertSafeText(f?.latex, `importantFormulas[${idx}].latex`, { required: true, maxLength: 1000 }),
          }))
        : undefined;
      const nextFocus = content.nextFocus
        ? assertSafeText(content.nextFocus, "content.nextFocus", { maxLength: 800 })
        : undefined;
      return {
        ...(heading ? { heading } : {}),
        keyTakeaways,
        ...(keyConcepts.length > 0 ? { keyConcepts } : {}),
        ...(importantFormulas && importantFormulas.length > 0 ? { importantFormulas } : {}),
        ...(nextFocus ? { nextFocus } : {}),
      };
    }
  }
}

export interface ValidatedSectionInput {
  id?: string;
  sectionKey: string;
  title: string;
  sectionType: LessonSectionType;
  sortOrder: number;
  contentJson: Record<string, unknown>;
  metadata: Record<string, unknown>;
  isPublished?: boolean;
  estimatedSeconds: number;
}

export function validateSectionsPayload(rawSections: unknown): ValidatedSectionInput[] {
  if (!Array.isArray(rawSections)) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Danh sách sections phải là một mảng.");
  }
  if (rawSections.length > 60) {
    throw new LearningHttpError(400, "INVALID_PAYLOAD", "Một bài học tối đa 60 section.");
  }

  const seenKeys = new Set<string>();

  return rawSections.map((raw, idx) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new LearningHttpError(400, "INVALID_SECTION", `Section thứ ${idx + 1} không hợp lệ.`);
    }
    const item = raw as Record<string, unknown>;
    const sectionKey = assertSafeText(
      item.sectionKey || `sec-${idx + 1}`,
      `sections[${idx}].sectionKey`,
      { required: true, maxLength: 100 }
    );
    if (seenKeys.has(sectionKey)) {
      throw new LearningHttpError(
        400,
        "DUPLICATE_SECTION_KEY",
        `Mã section "${sectionKey}" bị trùng lặp trong cùng bài học.`
      );
    }
    seenKeys.add(sectionKey);

    const title = assertSafeText(item.title, `sections[${idx}].title`, {
      required: true,
      maxLength: 240,
    });
    const sectionType = item.sectionType as LessonSectionType;
    const contentJson = validateAndSanitizeSectionContent(sectionType, item.contentJson);

    const sortOrderRaw =
      item.sortOrder !== undefined ? Number(item.sortOrder) : idx + 1;
    const sortOrder =
      Number.isInteger(sortOrderRaw) && sortOrderRaw >= 0 ? sortOrderRaw : idx + 1;

    const estRaw =
      item.estimatedSeconds !== undefined ? Number(item.estimatedSeconds) : 120;
    if (!Number.isInteger(estRaw) || estRaw < 0 || estRaw > 7200) {
      throw new LearningHttpError(
        400,
        "INVALID_ESTIMATED_SECONDS",
        "Thời lượng ước tính của section phải từ 0 đến 7200 giây."
      );
    }

    const metadata =
      item.metadata && typeof item.metadata === "object" && !Array.isArray(item.metadata)
        ? (item.metadata as Record<string, unknown>)
        : {};

    return {
      ...(isUuidString(item.id) ? { id: item.id.trim() } : {}),
      sectionKey,
      title,
      sectionType,
      sortOrder,
      contentJson,
      metadata,
      ...(typeof item.isPublished === "boolean" ? { isPublished: item.isPublished } : {}),
      estimatedSeconds: estRaw,
    };
  });
}

export function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}
