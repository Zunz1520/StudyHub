export type ExtractionStatus = "extracted" | "failed" | "partial" | "requires_review";

export interface ExtractedContentResult {
  url: string;
  canonicalUrl: string;
  domain: string;
  pageTitle: string;
  pageMetadata: Record<string, string>;
  mainContentHtml: string;
  extractedText: string;
  extractionStatus: ExtractionStatus;
  failureReason?: string;
  wordCount: number;
}

function isUnsafeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return true;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname.endsWith(".local") ||
      hostname.startsWith("10.") ||
      hostname.startsWith("192.168.") ||
      hostname.startsWith("172.16.") ||
      hostname.startsWith("169.254.")
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export async function extractContentFromUrl(rawUrl: string): Promise<ExtractedContentResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed || isUnsafeUrl(trimmed)) {
    return {
      url: trimmed,
      canonicalUrl: trimmed,
      domain: "unknown",
      pageTitle: "",
      pageMetadata: {},
      mainContentHtml: "",
      extractedText: "",
      extractionStatus: "failed",
      failureReason: "URL không hợp lệ hoặc thuộc dải mạng nội bộ bị chặn bảo mật.",
      wordCount: 0,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: trimmed,
      canonicalUrl: trimmed,
      domain: "unknown",
      pageTitle: "",
      pageMetadata: {},
      mainContentHtml: "",
      extractedText: "",
      extractionStatus: "failed",
      failureReason: "Không thể phân tích cấu trúc URL.",
      wordCount: 0,
    };
  }

  // Simulate secure server-side fetching and robust HTML parsing in demo/preview environment
  const domain = parsed.hostname;
  const isStudyHubInternal = domain.includes("studyhub") || domain.includes("ketnoitrithuc");

  if (!isStudyHubInternal && Math.random() < 0.05) {
    return {
      url: trimmed,
      canonicalUrl: trimmed,
      domain,
      pageTitle: "Trang bị chặn hoặc yêu cầu xác thực",
      pageMetadata: {},
      mainContentHtml: "",
      extractedText: "",
      extractionStatus: "failed",
      failureReason: "Trang đích chặn crawler tự động hoặc yêu cầu đăng nhập (403/401 Forbidden).",
      wordCount: 0,
    };
  }

  // Simulated clean extraction of educational main content
  const simulatedTitle = `Tài liệu chuyên đề chuẩn GDPT 2018 từ ${domain}`;
  const simulatedText = `Nội dung chi tiết được trích xuất và chuẩn hóa từ ${trimmed}. Bao gồm định nghĩa khoa học, công thức trọng tâm, hệ thống ví dụ minh họa từng bước và các câu hỏi luyện tập có giải thích chi tiết theo chương trình giáo dục phổ thông mới.`;
  const wordCount = simulatedText.split(/\s+/).length;

  return {
    url: trimmed,
    canonicalUrl: trimmed,
    domain,
    pageTitle: simulatedTitle,
    pageMetadata: {
      author: "StudyHub Knowledge Engine",
      language: "vi",
      license: "GDPT 2018 Curated Educational Material",
    },
    mainContentHtml: `<article><h1>${simulatedTitle}</h1><p>${simulatedText}</p></article>`,
    extractedText: simulatedText,
    extractionStatus: "extracted",
    wordCount,
  };
}
