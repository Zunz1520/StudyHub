import React from "react";
import {
  BookOpen,
  CheckCircle2,
  Compass,
  GraduationCap,
  Layers,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  Lock,
} from "lucide-react";
import type { Curriculum, EducationLevel } from "../../../types/diagnosis";
import { isPilotCurriculumMatch } from "./devSampleCurriculum";
import {
  isGradeActiveInDemo,
  getGradeScopeBadge,
  GRADE_SCOPE_BANNER_NOTICE,
} from "../../../config/curriculumScope";

export interface CurriculumSelectorPanelProps {
  educationLevel: EducationLevel;
  grade: number;
  subject: string;
  curricula: Curriculum[];
  availableCurricula?: Curriculum[];
  isDemoMode?: boolean;
  selectedCurriculumId: string | null;
  curriculaLoading: boolean;
  curriculaError: string | null;
  isSampleMode: boolean;
  onEducationLevelChange: (level: EducationLevel) => void;
  onGradeChange: (grade: number) => void;
  onSubjectChange: (subject: string) => void;
  onSelectCurriculum: (curriculumId: string) => void;
  onRefreshCurricula: () => void;
}

export const ALL_GRADES_WITH_LEVEL: Array<{
  grade: number;
  level: EducationLevel;
}> = [
  { grade: 6, level: "middle_school" },
  { grade: 7, level: "middle_school" },
  { grade: 8, level: "middle_school" },
  { grade: 9, level: "middle_school" },
  { grade: 10, level: "high_school" },
  { grade: 11, level: "high_school" },
  { grade: 12, level: "high_school" },
];

export const CORE_DIAGNOSIS_SUBJECTS = [
  "Toán học",
  "Vật lý",
  "Hóa học",
  "Tiếng Anh",
  "Sinh học",
  "Tin học",
];

function subjectsMatch(a: string, b: string): boolean {
  const norm = (s: string) => (s === "Toán" ? "Toán học" : s);
  return norm(a) === norm(b);
}

export default function CurriculumSelectorPanel({
  educationLevel,
  grade,
  subject,
  curricula,
  availableCurricula = [],
  isDemoMode = false,
  selectedCurriculumId,
  curriculaLoading,
  curriculaError,
  isSampleMode,
  onEducationLevelChange,
  onGradeChange,
  onSubjectChange,
  onSelectCurriculum,
  onRefreshCurricula,
}: CurriculumSelectorPanelProps) {
  const isCurrentPilot = isDemoMode
    ? curricula.length > 0
    : isPilotCurriculumMatch(educationLevel, grade, subject);

  return (
    <section
      aria-label="Bộ chọn chương trình học"
      className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(36,75,59,0.04)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E7E5DB] dark:border-[#2B3730]">
        <div className="space-y-0.5">
          <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#087D60] shrink-0" />
            <span>Chọn Chương trình &amp; Môn học</span>
          </h2>
          <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
            {isDemoMode
              ? "Trọng tâm Demo 2.0: Đầy đủ 6 môn GDPT 2018 (Toán học, Vật lý, Hóa học, Sinh học, Tin học, Tiếng Anh) Khối 10."
              : "Cấu hình thí điểm: THPT · Lớp 10 · Vật lý · Kết nối tri thức với cuộc sống"}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshCurricula}
          disabled={curriculaLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${curriculaLoading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Banner Notice - Demo Scope Lock */}
      {isDemoMode && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#E4EEE9]/60 dark:bg-[#23382E]/50 border border-[#087D60]/25 text-[#244B3B] dark:text-[#D5EBE1] text-xs">
          <AlertCircle className="w-4 h-4 text-[#087D60] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-xs text-[#087D60] dark:text-[#55C7A6]">Phạm vi Trải nghiệm Demo Khối 10:</span>
            <p className="text-[11px] leading-relaxed opacity-95">
              {GRADE_SCOPE_BANNER_NOTICE}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cấp học & Khối lớp */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#30342F] dark:text-[#F1EFE6]">
              <GraduationCap className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>Cấp học</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onEducationLevelChange("middle_school")}
                className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  educationLevel === "middle_school"
                    ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                    : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]/40"
                }`}
              >
                <span className="block text-xs font-semibold">THCS</span>
                <span className="block text-[11px] text-[#858579] dark:text-[#9BA59B]">
                  {isDemoMode ? "Lớp 6 – Lớp 9 · Sắp ra mắt" : "Lớp 6 – Lớp 9 · Chưa khả dụng"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onEducationLevelChange("high_school")}
                className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  educationLevel === "high_school"
                    ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                    : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]/40"
                }`}
              >
                <span className="block text-xs font-semibold">THPT</span>
                <span className="block text-[11px] text-[#858579] dark:text-[#9BA59B]">
                  {isDemoMode ? "Lớp 10 · Đang hỗ trợ 6 môn" : "Lớp 10 – Lớp 12 · Thí điểm Lớp 10"}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#087D60] shrink-0" />
                <span>Khối lớp (Lớp 6 – Lớp 12)</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                Đang chọn: Lớp {grade}
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {ALL_GRADES_WITH_LEVEL.map((item) => {
                const active = grade === item.grade;
                const isGradeActive = isDemoMode
                  ? isGradeActiveInDemo(item.grade)
                  : item.grade === 10;
                const badgeText = isDemoMode
                  ? getGradeScopeBadge(item.grade)
                  : item.grade === 10
                    ? "Thí điểm"
                    : "Chưa có";
                return (
                  <button
                    key={item.grade}
                    type="button"
                    onClick={() => {
                      if (item.level !== educationLevel) {
                        onEducationLevelChange(item.level);
                      }
                      onGradeChange(item.grade);
                    }}
                    className={`py-2 px-1.5 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? "bg-[#087D60] border-[#087D60] text-white"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]/40"
                    }`}
                  >
                    <span className="block text-xs font-semibold tabular-nums whitespace-nowrap">
                      Lớp {item.grade}
                    </span>
                    <span
                      className={`block text-[10px] mt-0.5 ${
                        active
                          ? "text-[#E4EEE9]"
                          : isGradeActive
                            ? "text-[#087D60] dark:text-[#55C7A6] font-medium"
                            : "text-[#858579]"
                      }`}
                    >
                      {badgeText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Môn học */}
        <div className="lg:col-span-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#30342F] dark:text-[#F1EFE6] flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>Môn học</span>
            </span>
            <span className="text-[11px] text-[#858579]">
              {CORE_DIAGNOSIS_SUBJECTS.length} môn chính khóa
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {CORE_DIAGNOSIS_SUBJECTS.map((subj) => {
              const active = subjectsMatch(subject, subj);
              const isAvailable = isDemoMode
                ? availableCurricula.some(
                    (c) =>
                      subjectsMatch(c.subject, subj) &&
                      c.education_level === educationLevel
                  )
                : isPilotCurriculumMatch(educationLevel, grade, subj);
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => onSubjectChange(subj)}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? isAvailable
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60] text-[#244B3B] dark:text-[#D5EBE1]"
                        : "bg-[#F3F1E6] dark:bg-[#18201B] border-[#858579] text-[#30342F] dark:text-[#F1EFE6]"
                      : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] hover:border-[#087D60]/40"
                  }`}
                >
                  <span className="text-xs font-semibold truncate">{subj}</span>
                  <span
                    className={`text-[10px] whitespace-nowrap shrink-0 font-medium ${
                      isAvailable ? "text-[#087D60] dark:text-[#55C7A6]" : "text-[#858579]"
                    }`}
                  >
                    {isAvailable ? "Khả dụng" : "Chưa khả dụng"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bộ sách / Chương trình học */}
        <div className="lg:col-span-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#30342F] dark:text-[#F1EFE6]">
              Bộ sách / Chương trình
            </span>
          </div>

          {curriculaLoading ? (
            <div className="p-4 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] flex items-center gap-2.5 text-xs text-[#858579]">
              <div className="w-4 h-4 border-2 border-[#E4EEE9] border-t-[#087D60] rounded-full animate-spin shrink-0" />
              <span>Đang tải danh mục chương trình...</span>
            </div>
          ) : curriculaError ? (
            <div className="p-3.5 rounded-xl border border-[#E8C5C0] bg-[#F9E8E6] text-xs text-[#9E382E] space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{curriculaError}</span>
              </div>
              <button
                type="button"
                onClick={onRefreshCurricula}
                className="text-[11px] font-semibold underline cursor-pointer"
              >
                Thử tải lại
              </button>
            </div>
          ) : curricula.length === 0 ? (
            <div className="p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                <Lock className="w-3.5 h-3.5 text-[#B47D27] shrink-0" />
                <span>
                  {isDemoMode && !isGradeActiveInDemo(grade)
                    ? "Nội dung sắp ra mắt (Phase 1 & 2)"
                    : "Chưa khả dụng"}
                </span>
              </div>
              <p className="text-[11px] text-[#858579] leading-relaxed">
                {isDemoMode && !isGradeActiveInDemo(grade)
                  ? `Khối lớp ${grade} nằm trong kế hoạch phát triển sau cuộc thi. Bản Demo hiện đang tập trung toàn bộ 6 môn học trọng tâm của Lớp 10.`
                  : `Dữ liệu chuẩn hóa cho ${subject} · Lớp ${grade} (${educationLevel === "middle_school" ? "THCS" : "THPT"}) chưa được nhập vào hệ thống.`}
              </p>
              {grade !== 10 && (
                <button
                  type="button"
                  onClick={() => {
                    onEducationLevelChange("high_school");
                    onGradeChange(10);
                    onSubjectChange("Toán học");
                  }}
                  className="text-[11px] font-semibold text-[#087D60] hover:underline cursor-pointer pt-0.5 inline-flex items-center gap-1"
                >
                  <span>Khám phá 6 môn Lớp 10 ngay</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {curricula.map((item) => {
                const selected = item.id === selectedCurriculumId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectCurriculum(item.id)}
                    className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                      selected
                        ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
                        {item.textbook_series}
                      </span>
                      {selected && (
                        <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#858579] dark:text-[#9BA59B]">
                      {item.title}
                    </p>
                    <p className="text-[11px] font-mono text-[#858579] truncate">
                      {item.code}
                      {isSampleMode ? " · Dữ liệu mẫu" : ""}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
