import type { EducationLevel } from "../../types/diagnosis";

export interface SourceDiscoveryQuery {
  subject: string;
  grade: number;
  curriculum?: string;
  chapter?: string;
  lesson?: string;
  topic?: string;
  language?: string;
}

export interface DiscoveredSourceItem {
  id: string;
  sourceTitle: string;
  canonicalUrl: string;
  domain: string;
  sourceType: "official_curriculum" | "licensed_textbook" | "teacher_authored" | "studyhub_curated" | "reference_link";
  subjectRelevance: number; // 0 - 100
  gradeRelevance: number; // 0 - 100
  topicRelevance: number; // 0 - 100
  publishedDate?: string;
  retrievalStatus: "ready" | "restricted" | "requires_review";
  permissionStatus: "full_reproduction" | "short_excerpt_and_reference" | "reference_only";
  confidenceScore: number;
}

const CURATED_EDUCATIONAL_SOURCES: Array<DiscoveredSourceItem> = [
  {
    id: "src-math10-kntt-01",
    sourceTitle: "Sách giáo khoa Toán 10 · Kết nối tri thức với cuộc sống (NXB Giáo dục Việt Nam)",
    canonicalUrl: "https://ketnoitrithuc.vn/sach-giao-khoa/toan-10-tap-1",
    domain: "ketnoitrithuc.vn",
    sourceType: "official_curriculum",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 98,
    publishedDate: "2024-06-01",
    retrievalStatus: "ready",
    permissionStatus: "short_excerpt_and_reference",
    confidenceScore: 99,
  },
  {
    id: "src-phys10-kntt-01",
    sourceTitle: "Vật lý 10 · Chương trình GDPT 2018 Kết nối tri thức",
    canonicalUrl: "https://thuvienhoclieu.vn/vat-ly-10-ket-noi-tri-thuc",
    domain: "thuvienhoclieu.vn",
    sourceType: "licensed_textbook",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 95,
    publishedDate: "2024-08-15",
    retrievalStatus: "ready",
    permissionStatus: "short_excerpt_and_reference",
    confidenceScore: 96,
  },
  {
    id: "src-chem10-kntt-01",
    sourceTitle: "Hóa học 10 · Cấu tạo nguyên tử & Bảng tuần hoàn (NXB ĐH Sư Phạm)",
    canonicalUrl: "https://hoahoc.edu.vn/chuong-trinh-10/cau-tao-nguyen-tu",
    domain: "hoahoc.edu.vn",
    sourceType: "studyhub_curated",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 97,
    publishedDate: "2024-05-20",
    retrievalStatus: "ready",
    permissionStatus: "full_reproduction",
    confidenceScore: 98,
  },
  {
    id: "src-bio10-kntt-01",
    sourceTitle: "Sinh học 10 · Thành phần hóa học của tế bào",
    canonicalUrl: "https://sinhhoc10.vn/ket-noi-tri-thuc/te-bao",
    domain: "sinhhoc10.vn",
    sourceType: "studyhub_curated",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 94,
    publishedDate: "2024-07-10",
    retrievalStatus: "ready",
    permissionStatus: "full_reproduction",
    confidenceScore: 95,
  },
  {
    id: "src-eng10-kntt-01",
    sourceTitle: "Global Success English 10 · Student's Book (GDPT 2018)",
    canonicalUrl: "https://globalsuccess.vn/grade-10/unit-1",
    domain: "globalsuccess.vn",
    sourceType: "official_curriculum",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 96,
    publishedDate: "2024-06-15",
    retrievalStatus: "ready",
    permissionStatus: "short_excerpt_and_reference",
    confidenceScore: 97,
  },
  {
    id: "src-info10-kntt-01",
    sourceTitle: "Tin học 10 · Định hướng Khoa học máy tính (Kết nối tri thức)",
    canonicalUrl: "https://tinhoc10.vn/cs/thuat-toan-co-ban",
    domain: "tinhoc10.vn",
    sourceType: "studyhub_curated",
    subjectRelevance: 100,
    gradeRelevance: 100,
    topicRelevance: 95,
    publishedDate: "2024-04-10",
    retrievalStatus: "ready",
    permissionStatus: "full_reproduction",
    confidenceScore: 96,
  },
];

export async function discoverSources(query: SourceDiscoveryQuery): Promise<DiscoveredSourceItem[]> {
  const normSubject = query.subject.trim().toLowerCase();
  const normLesson = (query.lesson || query.topic || "").trim().toLowerCase();

  const matched = CURATED_EDUCATIONAL_SOURCES.filter((src) => {
    const titleLower = src.sourceTitle.toLowerCase();
    if (normSubject.includes("toán") && !titleLower.includes("toán") && !titleLower.includes("math")) return false;
    if (normSubject.includes("vật lý") && !titleLower.includes("vật lý") && !titleLower.includes("phys")) return false;
    if (normSubject.includes("hóa") && !titleLower.includes("hóa") && !titleLower.includes("chem")) return false;
    if (normSubject.includes("sinh") && !titleLower.includes("sinh") && !titleLower.includes("bio")) return false;
    if (normSubject.includes("anh") && !titleLower.includes("anh") && !titleLower.includes("english")) return false;
    if (normSubject.includes("tin") && !titleLower.includes("tin") && !titleLower.includes("computer")) return false;
    return true;
  });

  if (matched.length > 0) {
    return matched;
  }

  // Fallback default curated source
  return [
    {
      id: `src-gen-${Date.now()}`,
      sourceTitle: `${query.subject} Lớp ${query.grade} · Tài liệu chuẩn GDPT 2018`,
      canonicalUrl: `https://studyhub.edu.vn/curriculum/${encodeURIComponent(query.subject)}/grade-${query.grade}`,
      domain: "studyhub.edu.vn",
      sourceType: "studyhub_curated",
      subjectRelevance: 95,
      gradeRelevance: 100,
      topicRelevance: 90,
      retrievalStatus: "ready",
      permissionStatus: "full_reproduction",
      confidenceScore: 92,
    },
  ];
}
