const DANGEROUS_TEXT_PATTERNS: RegExp[] = [
  /<\s*script\b/i,
  /<\/\s*script\s*>/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /\bon(?:load|error|click|mouseover|focus|blur|submit)\s*=/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
];

export function isSafeTextContent(text: unknown): text is string {
  if (typeof text !== "string") return false;
  return !DANGEROUS_TEXT_PATTERNS.some((p) => p.test(text));
}

export function sanitizeDisplayText(text: unknown, fallback = ""): string {
  if (typeof text !== "string") return fallback;
  if (!isSafeTextContent(text)) return fallback;
  return text;
}

export function resolveSafeMediaUrl(rawUrl: unknown, kind: "image" | "video"): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (trimmed.includes("..")) return null;
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (kind === "video") {
      const host = parsed.hostname.toLowerCase();
      const isYoutube =
        host === "youtube.com" ||
        host === "www.youtube.com" ||
        host === "youtu.be" ||
        host === "m.youtube.com";
      const isVimeo = host === "vimeo.com" || host === "player.vimeo.com";
      const isDirectVideo = /\.(mp4|webm|ogg)(\?.*)?$/i.test(parsed.pathname);
      if (!isYoutube && !isVimeo && !isDirectVideo) return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractVideoEmbed(rawUrl: string):
  | { type: "youtube"; embedUrl: string }
  | { type: "vimeo"; embedUrl: string }
  | { type: "video"; srcUrl: string }
  | null {
  const safeUrl = resolveSafeMediaUrl(rawUrl, "video");
  if (!safeUrl) return null;

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtube.com") || host === "youtu.be") {
      let id = "";
      if (host === "youtu.be") {
        id = parsed.pathname.replace(/^\//, "").split("/")[0] ?? "";
      } else if (parsed.pathname.startsWith("/embed/")) {
        id = parsed.pathname.split("/")[2] ?? "";
      } else {
        id = parsed.searchParams.get("v") ?? "";
      }
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          type: "youtube",
          embedUrl: `https://www.youtube.com/embed/${id}?rel=0`,
        };
      }
      return null;
    }

    if (host.includes("vimeo.com")) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      const id = parts[parts.length - 1] ?? "";
      if (/^\d{5,15}$/.test(id)) {
        return {
          type: "vimeo",
          embedUrl: `https://player.vimeo.com/video/${id}`,
        };
      }
      return null;
    }

    return { type: "video", srcUrl: safeUrl };
  } catch {
    return null;
  }
}
