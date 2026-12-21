export type CanonicalSubjectName =
  | "Toán học"
  | "Vật lý"
  | "Hóa học"
  | "Sinh học"
  | "Tin học"
  | "Tiếng Anh";

export interface SubjectTaxonomyInfo {
  id: string;
  name: CanonicalSubjectName;
  aliases: string[];
  queryVariants: string[];
  description: string;
  thumbnailUrl: string;
  pedagogyRules: string;
}

export const CANONICAL_SUBJECTS: readonly CanonicalSubjectName[] = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Tin học",
  "Tiếng Anh",
] as const;

export const SUBJECT_TAXONOMY: Record<CanonicalSubjectName, SubjectTaxonomyInfo> = {
  "Toán học": {
    id: "toan-hoc",
    name: "Toán học",
    aliases: ["toan", "toan hoc", "math", "mathematics", "dai so", "hinh hoc"],
    queryVariants: ["Toán học", "Toán"],
    description:
      "Đại số, giải tích, hình học, lượng giác, tổ hợp - xác suất và thống kê theo chương trình GDPT 2018 (THCS & THPT).",
    thumbnailUrl: "/assets/subjects/math.jpg",
    pedagogyRules:
      "TOÁN HỌC: Kiểm tra điều kiện xác định (mẫu khác 0, biểu thức trong căn không âm, cơ số logarit > 0 và != 1), biến đổi tương đương chặt chẽ, nêu rõ từng bước chứng minh/tính toán và kiểm tra lại nghiệm.",
  },
  "Vật lý": {
    id: "vat-ly",
    name: "Vật lý",
    aliases: ["vat ly", "vat li", "ly", "li", "physics", "khoa hoc tu nhien vat li"],
    queryVariants: ["Vật lý", "Vật lí"],
    description:
      "Cơ học, nhiệt học, điện từ học, dao động - sóng, quang học và vật lí hiện đại theo GDPT 2018.",
    thumbnailUrl: "/assets/subjects/physics.jpg",
    pedagogyRules:
      "VẬT LÝ: Ghi rõ công thức gốc, ý nghĩa từng đại lượng, quy đổi đơn vị chuẩn SI trước khi thay số (m, kg, s, m/s, m/s², N, J, W), xét chiều dương và dấu vectơ khi giải bài toán động học/động lực học.",
  },
  "Hóa học": {
    id: "hoa-hoc",
    name: "Hóa học",
    aliases: ["hoa hoc", "hoa", "chemistry"],
    queryVariants: ["Hóa học", "Hóa"],
    description:
      "Cấu tạo nguyên tử, bảng tuần hoàn, liên kết hóa học, phản ứng oxi hóa - khử, nhiệt động học và hóa học hữu cơ.",
    thumbnailUrl: "/assets/subjects/chemistry.jpg",
    pedagogyRules:
      "HÓA HỌC: Cân bằng đúng phương trình hóa học (kèm điều kiện nhiệt độ, xúc tác nếu có), bảo toàn khối lượng, bảo toàn nguyên tố và bảo toàn electron/điện tích; đơn vị mol, M (g/mol), CM (mol/L).",
  },
  "Sinh học": {
    id: "sinh-hoc",
    name: "Sinh học",
    aliases: ["sinh hoc", "sinh", "biology"],
    queryVariants: ["Sinh học", "Sinh"],
    description:
      "Sinh học tế bào, chuyển hóa vật chất - năng lượng, sinh học cơ thể, di truyền học và tiến hóa - sinh thái.",
    thumbnailUrl: "/assets/subjects/biology.jpg",
    pedagogyRules:
      "SINH HỌC: Dùng chuẩn thuật ngữ sinh học GDPT 2018 (ADN/DNA, ARN/RNA, NST, ribosome, ti thể, lục lạp), giải thích đúng mối liên hệ giữa cấu tạo và chức năng, bản chất cơ chế di truyền hoặc trao đổi chất.",
  },
  "Tin học": {
    id: "tin-hoc",
    name: "Tin học",
    aliases: ["tin hoc", "tin", "informatics", "computer science", "cs", "python"],
    queryVariants: ["Tin học", "Tin"],
    description:
      "Thông tin và biểu diễn nhị phân, mạng máy tính, đạo đức số, cơ sở dữ liệu, thuật toán và lập trình Python.",
    thumbnailUrl: "/assets/subjects/informatics.jpg",
    pedagogyRules:
      "TIN HỌC: Phân tích rõ Input/Output, các cấu trúc điều khiển (tuần tự, rẽ nhánh, lặp), độ phức tạp/tính đúng đắn của thuật toán, quy đổi bit/Byte chuẩn 1 Byte = 8 bit (1 KB = 1024 B) và cú pháp Python/SQL chuẩn xác.",
  },
  "Tiếng Anh": {
    id: "tieng-anh",
    name: "Tiếng Anh",
    aliases: ["tieng anh", "anh", "anh van", "english", "global success"],
    queryVariants: ["Tiếng Anh", "Anh"],
    description:
      "Ngữ âm, từ vựng theo chủ điểm GDPT 2018, ngữ pháp học thuật và kỹ năng Đọc - Viết tiếng Anh THCS & THPT.",
    thumbnailUrl: "/assets/subjects/english.jpg",
    pedagogyRules:
      "TIẾNG ANH: Giải thích rõ cấu trúc ngữ pháp (tense, aspect, clause, collocation), dấu hiệu nhận biết trong ngữ cảnh, phân tích nghĩa/loại từ (N/V/Adj/Adv) và cung cấp ví dụ song ngữ dễ hiểu.",
  },
};

export function normalizeAsciiKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function canonicalizeSubject(input?: string | null): CanonicalSubjectName | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalized = normalizeAsciiKey(trimmed);
  for (const subject of CANONICAL_SUBJECTS) {
    const meta = SUBJECT_TAXONOMY[subject];
    if (normalizeAsciiKey(subject) === normalized) return subject;
    if (meta.id === normalized.replace(/\s+/g, "-")) return subject;
    if (meta.aliases.includes(normalized)) return subject;
  }

  // Soft substring match for titles like "Khoa học tự nhiên 8 (Phần Vật lí)"
  if (normalized.includes("toan")) return "Toán học";
  if (normalized.includes("vat li") || normalized.includes("vat ly") || normalized.includes("physics")) {
    return "Vật lý";
  }
  if (normalized.includes("hoa hoc") || normalized.includes("chemistry")) return "Hóa học";
  if (normalized.includes("sinh hoc") || normalized.includes("biology")) return "Sinh học";
  if (normalized.includes("tin hoc") || normalized.includes("informatics")) return "Tin học";
  if (normalized.includes("tieng anh") || normalized.includes("english")) return "Tiếng Anh";

  return null;
}

export function inferSubjectFromText(text?: string | null): string | null {
  const rawText = text?.toLocaleLowerCase("vi") ?? "";
  if (
    /(^|[^a-zA-ZÀ-ỹ])toán([^a-zA-ZÀ-ỹ]|$)/i.test(rawText) ||
    /(^|[^a-zA-Z0-9])toan([^a-zA-Z0-9]|$)/i.test(rawText)
  ) {
    return "Toán học";
  }

  const normalized = normalizeAsciiKey(text ?? "");
  if (!normalized) return null;

  const keywords: Record<CanonicalSubjectName, string[]> = {
    "Toán học": ["phuong trinh", "bat phuong trinh", "ham so", "dao ham", "tich phan", "xac suat"],
    "Vật lý": ["vat ly", "vat li", "chuyen dong", "van toc", "gia toc", "do dich chuyen", "quang duong", "dien ap", "dong dien"],
    "Hóa học": ["hoa hoc", "phan ung", "nguyen tu", "nguyen to", "mol", "oxit", "axit", "baz"],
    "Sinh học": ["sinh hoc", "te bao", "di truyen", "adn", "arn", "quang hop", "ho hap", "he sinh thai"],
    "Tin học": ["tin hoc", "lap trinh", "python", "thuat toan", "co so du lieu", "bien trong"],
    "Tiếng Anh": ["tieng anh", "english", "grammar", "vocabulary", "tense", "translate"],
  };
  const includesKeyword = (keyword: string): boolean => {
    const phrase = normalizeAsciiKey(keyword);
    return ` ${normalized} `.includes(` ${phrase} `);
  };

  for (const subject of CANONICAL_SUBJECTS) {
    if (keywords[subject].some(includesKeyword)) {
      return subject;
    }
  }
  const otherSubjects: Record<string, string[]> = {
    "Ngữ văn": ["ngu van", "van hoc", "tac gia", "tac pham", "phan tich bai tho"],
    "Lịch sử": ["lich su", "su kien lich su", "nha tran", "nha nguyen", "chien tranh"],
    "Địa lý": ["dia ly", "dia hinh", "khi hau", "dan so", "ban do"],
    "Giáo dục kinh tế và pháp luật": ["phap luat", "kinh te", "quyen va nghia vu", "giao duc cong dan"],
    "Công nghệ": ["cong nghe", "ky thuat", "thiet ke ky thuat"],
  };
  for (const [subject, subjectKeywords] of Object.entries(otherSubjects)) {
    if (subjectKeywords.some(includesKeyword)) {
      return subject;
    }
  }
  return null;
}

export function isSameCanonicalSubject(a?: string | null, b?: string | null): boolean {
  const ca = canonicalizeSubject(a);
  const cb = canonicalizeSubject(b);
  if (ca && cb) return ca === cb;
  if (!a || !b) return false;
  return normalizeAsciiKey(a) === normalizeAsciiKey(b);
}

export function getSubjectVariantsForQuery(subject: string): string[] {
  const canonical = canonicalizeSubject(subject);
  if (canonical) {
    return SUBJECT_TAXONOMY[canonical].queryVariants;
  }
  return [subject.trim()].filter(Boolean);
}

export function getSubjectPedagogyGuidance(subject?: string | null): string {
  const canonical = canonicalizeSubject(subject);
  if (canonical) {
    return SUBJECT_TAXONOMY[canonical].pedagogyRules;
  }
  return "Đảm bảo tính chính xác học thuật, giải thích từng bước rõ ràng theo chương trình GDPT 2018 và phù hợp cấp lớp của học sinh.";
}
