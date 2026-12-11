import dns from "node:dns/promises";
import net from "node:net";
import { canonicalizeSubject, normalizeAsciiKey } from "../learning/subjectTaxonomy";

export type LinkVerificationStatus = "LINK_VERIFIED" | "LINK_NOT_VERIFIED";

export interface UrlVerificationContext {
  subject?: string | null;
  grade?: number | null;
  lessonTitle?: string | null;
  expectedSourceName?: string | null;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  fetcher?: (
    url: string,
    init: RequestInit
  ) => Promise<{
    status: number;
    headers: { get(name: string): string | null };
    text: () => Promise<string>;
    body?: ReadableStream<Uint8Array> | null;
  }>;
  dnsLookup?: (hostname: string) => Promise<string[]>;
}

export interface UrlVerificationResult {
  status: LinkVerificationStatus;
  contentMode: "EXTERNAL_REFERENCE";
  originalUrl: string;
  finalUrl: string;
  canonicalUrl: string | null;
  domain: string;
  httpStatus: number | null;
  pageTitle: string | null;
  description: string | null;
  redirectChain: string[];
  errorCode: string | null;
  reasons: string[];
  checkedAt: string;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!cleaned) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (cleaned.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(cleaned.slice(7));
  }

  const version = net.isIP(cleaned);
  if (version === 4) {
    const parts = cleaned.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (version === 6) {
    if (cleaned === "::" || cleaned === "::1") return true;
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true; // ULA
    if (/^fe[89ab]/i.test(cleaned)) return true; // Link-local fe80::/10
    if (cleaned.startsWith("ff")) return true; // Multicast
    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!lower) return true;
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIP(lower) !== 0) {
    return isPrivateOrReservedIp(lower);
  }
  return false;
}

async function assertSafeUrlForFetch(
  rawUrl: string,
  dnsLookup?: (hostname: string) => Promise<string[]>
): Promise<{ parsed: URL } | { errorCode: string; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { errorCode: "INVALID_URL_SYNTAX", reason: "Định dạng URL không hợp lệ." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      errorCode: "UNSUPPORTED_PROTOCOL",
      reason: "Chỉ chấp nhận liên kết HTTP hoặc HTTPS công khai.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      errorCode: "CREDENTIALS_IN_URL_FORBIDDEN",
      reason: "Không cho phép nhúng thông tin đăng nhập trong URL.",
    };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return {
      errorCode: "SSRF_BLOCKED_HOST",
      reason: "Tên miền nội bộ, loopback hoặc IP riêng tư bị chặn vì lý do an toàn.",
    };
  }

  if (net.isIP(parsed.hostname) === 0) {
    try {
      const addresses = dnsLookup
        ? await dnsLookup(parsed.hostname)
        : (await dns.lookup(parsed.hostname, { all: true })).map((item) => item.address);

      if (!addresses || addresses.length === 0) {
        return {
          errorCode: "DNS_RESOLUTION_FAILED",
          reason: `Không phân giải được địa chỉ DNS cho ${parsed.hostname}.`,
        };
      }
      if (addresses.some((addr) => isPrivateOrReservedIp(addr))) {
        return {
          errorCode: "SSRF_BLOCKED_DNS_IP",
          reason: "Địa chỉ IP phân giải thuộc mạng nội bộ hoặc vùng bị chặn.",
        };
      }
    } catch {
      return {
        errorCode: "DNS_RESOLUTION_FAILED",
        reason: `Không thể truy vấn DNS cho ${parsed.hostname}.`,
      };
    }
  }

  return { parsed };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractHtmlMetadata(html: string, baseUrl: string): {
  pageTitle: string | null;
  canonicalUrl: string | null;
  description: string | null;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, "")) : null;

  let canonicalUrl: string | null = null;
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    if (/\brel\s*=\s*["']?canonical["']?/i.test(tag)) {
      const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (hrefMatch?.[1]) {
        try {
          canonicalUrl = new URL(hrefMatch[1].trim(), baseUrl).toString();
        } catch {
          canonicalUrl = null;
        }
        break;
      }
    }
  }

  let description: string | null = null;
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    if (
      /\bname\s*=\s*["']description["']/i.test(tag) ||
      /\bproperty\s*=\s*["']og:description["']/i.test(tag)
    ) {
      const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
      if (contentMatch?.[1]) {
        description = decodeHtmlEntities(contentMatch[1]);
        break;
      }
    }
  }

  return {
    pageTitle: pageTitle || null,
    canonicalUrl,
    description: description || null,
  };
}

function isHomepageOrSearchOrHubUrl(parsed: URL, hasLessonContext: boolean): {
  rejected: boolean;
  errorCode?: string;
  reason?: string;
} {
  const path = parsed.pathname.toLowerCase();
  if (!path || path === "/" || path === "/index.html" || path === "/index.php") {
    return {
      rejected: true,
      errorCode: "HOMEPAGE_NOT_ALLOWED",
      reason: "URL trỏ tới trang chủ gốc, không phải bài học/tài liệu cụ thể.",
    };
  }

  if (
    /\/(search|tim-kiem|tag|tags|category|danh-muc)(\/|$)/i.test(path) ||
    parsed.searchParams.has("q") ||
    parsed.searchParams.has("s") ||
    parsed.searchParams.has("keyword")
  ) {
    return {
      rejected: true,
      errorCode: "SEARCH_PAGE_NOT_ALLOWED",
      reason: "URL là trang tìm kiếm hoặc trang thẻ danh mục, không được tính là liên kết bài học đã xác minh.",
    };
  }

  if (
    hasLessonContext &&
    (/\/index\.jsp$/i.test(path) ||
      /loigiaihay\.com$/i.test(parsed.hostname) &&
        /^\/giai-bai-tap-[a-z0-9-]+\.html$/i.test(path))
  ) {
    return {
      rejected: true,
      errorCode: "GENERIC_CATEGORY_HUB_URL",
      reason: "URL chỉ trỏ tới mục lục/danh mục chung của bộ sách, chưa phải trang bài học cụ thể.",
    };
  }

  return { rejected: false };
}

function checkRelevance(
  context: UrlVerificationContext,
  pageTitle: string | null,
  description: string | null,
  finalUrl: string
): { relevant: boolean; reasons: string[]; errorCode: string | null } {
  const reasons: string[] = [];
  const haystack = normalizeAsciiKey(
    [pageTitle || "", description || "", finalUrl].join(" ")
  );

  if (!pageTitle || pageTitle.trim().length < 3) {
    return {
      relevant: false,
      errorCode: "MISSING_PAGE_TITLE",
      reasons: ["Trang đích không trả về tiêu đề `<title>` hợp lệ."],
    };
  }

  if (
    /\b(404|not found|khong tim thay|page not found|access denied|cloudflare)\b/i.test(
      normalizeAsciiKey(pageTitle)
    )
  ) {
    return {
      relevant: false,
      errorCode: "SOFT_404_OR_BLOCKED",
      reasons: [`Tiêu đề trang báo lỗi hoặc chặn truy cập: "${pageTitle}".`],
    };
  }

  const targetCanon = canonicalizeSubject(context.subject);
  if (targetCanon) {
    const subjectKeywords: Record<string, string[]> = {
      "Toán học": ["toan", "math", "dai so", "hinh hoc", "menh de", "tap hop"],
      "Vật lý": ["vat li", "vat ly", "physics", "chuyen dong", "luc", "gia toc", "khtn"],
      "Hóa học": ["hoa hoc", "hoa", "chemistry", "nguyen tu", "phan ung", "khtn"],
      "Sinh học": ["sinh hoc", "sinh", "biology", "te bao", "di truyen", "khtn"],
      "Tin học": ["tin hoc", "informatics", "python", "thuat toan", "may tinh", "du lieu"],
      "Tiếng Anh": ["tieng anh", "english", "global success", "unit", "grammar", "lesson"],
    };

    const allowedTokens = subjectKeywords[targetCanon] || [normalizeAsciiKey(targetCanon)];
    const hasOwnSubject = allowedTokens.some((tok) => haystack.includes(tok));

    // Check explicit other-subject collision
    const collidingSubjects = Object.entries(subjectKeywords).filter(([other]) => other !== targetCanon);
    const matchesOtherSubject = collidingSubjects.some(([, tokens]) =>
      tokens.some((tok) => haystack.includes(tok) && tok.length >= 4)
    );

    if (!hasOwnSubject && matchesOtherSubject) {
      return {
        relevant: false,
        errorCode: "SUBJECT_MISMATCH",
        reasons: [
          `Tiêu đề trang ("${pageTitle}") không khớp với môn học mục tiêu (${targetCanon}).`,
        ],
      };
    }
  }

  if (context.lessonTitle) {
    const lessonTokens = normalizeAsciiKey(context.lessonTitle)
      .split(" ")
      .filter(
        (w) =>
          w.length >= 3 &&
          !["bai", "chuong", "unit", "lesson", "chu", "voi", "cua", "cac", "trong"].includes(w)
      );
    if (lessonTokens.length > 0) {
      const matchedCount = lessonTokens.filter((tok) => haystack.includes(tok)).length;
      if (matchedCount === 0 && targetCanon && !haystack.includes(normalizeAsciiKey(targetCanon))) {
        reasons.push(
          `Không tìm thấy từ khóa chủ đề bài học ("${context.lessonTitle}") trong tiêu đề trang "${pageTitle}".`
        );
        return {
          relevant: false,
          errorCode: "LESSON_TOPIC_MISMATCH",
          reasons,
        };
      }
    }
  }

  return { relevant: true, reasons: [], errorCode: null };
}

async function readResponseTextBounded(
  res: {
    text: () => Promise<string>;
    body?: ReadableStream<Uint8Array> | null;
  },
  maxBytes: number
): Promise<string> {
  if (!res.body || typeof res.body.getReader !== "function") {
    const raw = await res.text();
    return raw.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel();
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return merged.toString("utf8");
}

/**
 * Verifies an external reference URL safely (SSRF protection, manual redirect validation,
 * metadata-only fetch, homepage/search rejection, canonical URL & title alignment).
 * Never extracts or stores external copyrighted lesson body content.
 */
export async function verifyExternalUrl(
  rawUrl: string,
  context: UrlVerificationContext = {}
): Promise<UrlVerificationResult> {
  const checkedAt = new Date().toISOString();
  const timeoutMs = context.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = context.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBytes = context.maxBytes ?? DEFAULT_MAX_BYTES;
  const fetcher = context.fetcher ?? ((url: string, init: RequestInit) => fetch(url, init));

  const trimmedUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
  const redirectChain: string[] = [];

  let currentUrl = trimmedUrl;
  let initialParsedDomain = "";

  const initialSafety = await assertSafeUrlForFetch(currentUrl, context.dnsLookup);
  if ("errorCode" in initialSafety) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl: trimmedUrl,
      canonicalUrl: null,
      domain: initialParsedDomain,
      httpStatus: null,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: initialSafety.errorCode,
      reasons: [initialSafety.reason],
      checkedAt,
    };
  }

  initialParsedDomain = initialSafety.parsed.hostname.replace(/^www\./, "");
  const initialStructure = isHomepageOrSearchOrHubUrl(
    initialSafety.parsed,
    Boolean(context.lessonTitle || context.subject)
  );
  if (initialStructure.rejected) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl: trimmedUrl,
      canonicalUrl: null,
      domain: initialParsedDomain,
      httpStatus: null,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: initialStructure.errorCode || "INVALID_TARGET_PAGE",
      reasons: [initialStructure.reason || "URL không phải trang bài học hợp lệ."],
      checkedAt,
    };
  }

  let response: Awaited<ReturnType<typeof fetcher>> | null = null;
  let finalUrl = currentUrl;

  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const safety = await assertSafeUrlForFetch(currentUrl, context.dnsLookup);
      if ("errorCode" in safety) {
        return {
          status: "LINK_NOT_VERIFIED",
          contentMode: "EXTERNAL_REFERENCE",
          originalUrl: trimmedUrl,
          finalUrl: currentUrl,
          canonicalUrl: null,
          domain: initialParsedDomain,
          httpStatus: null,
          pageTitle: null,
          description: null,
          redirectChain,
          errorCode: safety.errorCode,
          reasons: [safety.reason],
          checkedAt,
        };
      }

      finalUrl = safety.parsed.toString();
      response = await fetcher(finalUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "User-Agent": "StudyHub-LinkVerifier/2.0 (+metadata-check)",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get("location");
        if (!loc) {
          return {
            status: "LINK_NOT_VERIFIED",
            contentMode: "EXTERNAL_REFERENCE",
            originalUrl: trimmedUrl,
            finalUrl,
            canonicalUrl: null,
            domain: safety.parsed.hostname.replace(/^www\./, ""),
            httpStatus: response.status,
            pageTitle: null,
            description: null,
            redirectChain,
            errorCode: "BROKEN_REDIRECT",
            reasons: [`Server trả mã chuyển hướng ${response.status} nhưng thiếu header Location.`],
            checkedAt,
          };
        }
        const nextUrl = new URL(loc, finalUrl).toString();
        redirectChain.push(nextUrl);
        currentUrl = nextUrl;
        if (hop === maxRedirects) {
          return {
            status: "LINK_NOT_VERIFIED",
            contentMode: "EXTERNAL_REFERENCE",
            originalUrl: trimmedUrl,
            finalUrl: nextUrl,
            canonicalUrl: null,
            domain: safety.parsed.hostname.replace(/^www\./, ""),
            httpStatus: response.status,
            pageTitle: null,
            description: null,
            redirectChain,
            errorCode: "TOO_MANY_REDIRECTS",
            reasons: ["URL chuyển hướng quá số lần cho phép."],
            checkedAt,
          };
        }
        continue;
      }

      break;
    }
  } catch (err: any) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: null,
      domain: initialParsedDomain,
      httpStatus: null,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: err?.name === "TimeoutError" ? "REQUEST_TIMEOUT" : "NETWORK_FETCH_FAILED",
      reasons: [
        err?.name === "TimeoutError"
          ? `Quá thời gian chờ (${timeoutMs}ms) khi kiểm tra liên kết.`
          : `Không thể kết nối tới liên kết: ${err?.message || "network error"}`,
      ],
      checkedAt,
    };
  }

  if (!response) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: null,
      domain: initialParsedDomain,
      httpStatus: null,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: "NO_RESPONSE",
      reasons: ["Không nhận được phản hồi từ máy chủ đích."],
      checkedAt,
    };
  }

  const finalParsed = new URL(finalUrl);
  const finalDomain = finalParsed.hostname.replace(/^www\./, "");

  if (response.status >= 400) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: null,
      domain: finalDomain,
      httpStatus: response.status,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: `HTTP_${response.status}`,
      reasons: [`Trang đích trả về lỗi HTTP ${response.status}.`],
      checkedAt,
    };
  }

  const finalStructure = isHomepageOrSearchOrHubUrl(
    finalParsed,
    Boolean(context.lessonTitle || context.subject)
  );
  if (finalStructure.rejected) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: null,
      domain: finalDomain,
      httpStatus: response.status,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: finalStructure.errorCode || "INVALID_TARGET_PAGE",
      reasons: [finalStructure.reason || "Trang đích chuyển hướng về trang chủ hoặc danh mục."],
      checkedAt,
    };
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text")) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: null,
      domain: finalDomain,
      httpStatus: response.status,
      pageTitle: null,
      description: null,
      redirectChain,
      errorCode: "NON_HTML_TARGET",
      reasons: [`Content-Type "${contentType}" không phải trang HTML bài học chuẩn.`],
      checkedAt,
    };
  }

  const html = await readResponseTextBounded(response, maxBytes);
  const meta = extractHtmlMetadata(html, finalUrl);

  const relevance = checkRelevance(context, meta.pageTitle, meta.description, finalUrl);
  if (!relevance.relevant) {
    return {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl,
      canonicalUrl: meta.canonicalUrl,
      domain: finalDomain,
      httpStatus: response.status,
      pageTitle: meta.pageTitle,
      description: meta.description,
      redirectChain,
      errorCode: relevance.errorCode,
      reasons: relevance.reasons,
      checkedAt,
    };
  }

  return {
    status: "LINK_VERIFIED",
    contentMode: "EXTERNAL_REFERENCE",
    originalUrl: trimmedUrl,
    finalUrl,
    canonicalUrl: meta.canonicalUrl || finalUrl,
    domain: finalDomain,
    httpStatus: response.status,
    pageTitle: meta.pageTitle,
    description: meta.description,
    redirectChain,
    errorCode: null,
    reasons: [],
    checkedAt,
  };
}
