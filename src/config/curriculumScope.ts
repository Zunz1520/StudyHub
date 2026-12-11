/**
 * StudyHub 2.0 Curriculum Scope & Grade Lifecycle Configuration
 * Controls active demo scope (Grade 10 - THPT) while preserving all grade architectures (6-12).
 */

import type { EducationLevel } from "../types/diagnosis";

export type GradeStatus = "active" | "planned" | "coming_soon";

export interface GradeScopeConfig {
  grade: number;
  level: EducationLevel;
  status: GradeStatus;
  badgeLabel: string;
  description: string;
}

export const DEMO_LOCKED_GRADE = 10;

export const GRADE_SCOPE_REGISTRY: Record<number, GradeScopeConfig> = {
  6: {
    grade: 6,
    level: "middle_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THCS GDPT 2018 (Toán, KHTN, Tin học, Tiếng Anh) - Kế hoạch mở rộng Phase 1.",
  },
  7: {
    grade: 7,
    level: "middle_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THCS GDPT 2018 - Kế hoạch mở rộng Phase 1.",
  },
  8: {
    grade: 8,
    level: "middle_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THCS GDPT 2018 - Kế hoạch mở rộng Phase 1.",
  },
  9: {
    grade: 9,
    level: "middle_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THCS GDPT 2018 & Ôn thi vào 10 - Kế hoạch mở rộng Phase 1.",
  },
  10: {
    grade: 10,
    level: "high_school",
    status: "active",
    badgeLabel: "Đang hỗ trợ",
    description: "Trọng tâm Demo: Đầy đủ 6 môn học THPT GDPT 2018 bộ Kết nối tri thức.",
  },
  11: {
    grade: 11,
    level: "high_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THPT GDPT 2018 Lớp 11 - Kế hoạch mở rộng Phase 2.",
  },
  12: {
    grade: 12,
    level: "high_school",
    status: "planned",
    badgeLabel: "Sắp ra mắt",
    description: "Chương trình THPT Lớp 12 & Ôn thi Tốt nghiệp THPT - Kế hoạch mở rộng Phase 2.",
  },
};

export const ALL_SUPPORTED_GRADES: number[] = [6, 7, 8, 9, 10, 11, 12];

export const GRADE_SCOPE_BANNER_NOTICE =
  "StudyHub đang tập trung hoàn thiện chương trình lớp 10. Nội dung các khối lớp khác sẽ được phát triển trong những giai đoạn tiếp theo.";

export function isGradeActiveInDemo(grade: number): boolean {
  return GRADE_SCOPE_REGISTRY[grade]?.status === "active";
}

export function getGradeScopeStatus(grade: number): GradeStatus {
  return GRADE_SCOPE_REGISTRY[grade]?.status ?? "planned";
}

export function getGradeScopeBadge(grade: number): string {
  return GRADE_SCOPE_REGISTRY[grade]?.badgeLabel ?? "Sắp ra mắt";
}

export function getGradeDescription(grade: number): string {
  return GRADE_SCOPE_REGISTRY[grade]?.description ?? "";
}
