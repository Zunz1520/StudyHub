import React, { useState, useEffect } from "react";
import {
  UserCog,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BookMarked,
  Target,
} from "lucide-react";
import { apiFetch } from "../../../lib/apiClient";
import { isDemoDataModeActive } from "../../../data/DataMigrationAdapter";
import { localDataProvider } from "../../../data/LocalDataProvider";
import type {
  Curriculum,
  EducationLevel,
  StudentLearningProfile,
  StudentLearningProfileInput,
  StudentLearningProfilePayload,
} from "../../../types/diagnosis";
import { getGradeScopeBadge } from "../../../config/curriculumScope";

interface StudentProfileCardProps {
  isAuthenticated: boolean;
  curricula: Curriculum[];
  selectedCurriculumId: string | null;
  onProfileLoaded: (profile: StudentLearningProfile) => void;
}

const CORE_SUBJECTS = [
  "Toán",
  "Vật lý",
  "Hóa học",
  "Tiếng Anh",
  "Sinh học",
  "Tin học",
];

export default function StudentProfileCard({
  isAuthenticated,
  curricula,
  selectedCurriculumId,
  onProfileLoaded,
}: StudentProfileCardProps) {
  const [educationLevel, setEducationLevel] =
    useState<EducationLevel>("high_school");
  const [currentGrade, setCurrentGrade] = useState<number>(10);
  const [preferredCurriculumId, setPreferredCurriculumId] = useState<
    string | null
  >(null);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    "Vật lý",
  ]);
  const [learningGoals, setLearningGoals] = useState<string>("");

  const [savedProfile, setSavedProfile] =
    useState<StudentLearningProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const effectiveAuth = isAuthenticated || isDemoDataModeActive();

  useEffect(() => {
    if (!effectiveAuth) {
      setSavedProfile(null);
      setError(null);
      setSaveMessage(null);
      return;
    }

    const controller = new AbortController();

    async function loadProfile() {
      setIsLoading(true);
      setError(null);
      try {
        if (isDemoDataModeActive()) {
          const profile = await localDataProvider.getStudentLearningProfile();
          if (controller.signal.aborted) return;
          setSavedProfile(profile);
          setEducationLevel(profile.education_level);
          setCurrentGrade(profile.current_grade);
          setPreferredCurriculumId(profile.preferred_curriculum_id);
          setSelectedSubjects(
            profile.selected_subjects.length > 0
              ? profile.selected_subjects
              : ["Vật lý"]
          );
          setLearningGoals(profile.learning_goals || "");
          onProfileLoaded(profile);
          return;
        }

        const data = await apiFetch<StudentLearningProfilePayload>(
          "/api/diagnosis/profile",
          {
            method: "GET",
            signal: controller.signal,
            defaultErrorMessage: "Không thể tải hồ sơ học tập.",
          }
        );

        const existing = data?.profile;
        if (existing) {
          setSavedProfile(existing);
          setEducationLevel(existing.education_level);
          setCurrentGrade(existing.current_grade);
          setPreferredCurriculumId(existing.preferred_curriculum_id);
          setSelectedSubjects(
            existing.selected_subjects.length > 0
              ? existing.selected_subjects
              : ["Vật lý"]
          );
          setLearningGoals(existing.learning_goals || "");
          onProfileLoaded(existing);
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Lỗi tải hồ sơ học tập."
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    loadProfile();
    return () => controller.abort();
  }, [effectiveAuth, onProfileLoaded]);

  const gradeOptions =
    educationLevel === "middle_school" ? [6, 7, 8, 9] : [10, 11, 12];

  const handleLevelChange = (level: EducationLevel) => {
    setEducationLevel(level);
    if (level === "middle_school" && (currentGrade < 6 || currentGrade > 9)) {
      setCurrentGrade(9);
    } else if (
      level === "high_school" &&
      (currentGrade < 10 || currentGrade > 12)
    ) {
      setCurrentGrade(10);
    }
  };

  const toggleSubject = (subject: string) => {
    setSaveMessage(null);
    setSelectedSubjects((prev) => {
      if (prev.includes(subject)) {
        return prev.length > 1 ? prev.filter((s) => s !== subject) : prev;
      }
      return [...prev, subject];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAuth) return;

    setIsSaving(true);
    setError(null);
    setSaveMessage(null);

    const payloadBody: StudentLearningProfileInput = {
      education_level: educationLevel,
      current_grade: currentGrade,
      preferred_curriculum_id:
        preferredCurriculumId || selectedCurriculumId || null,
      selected_subjects: selectedSubjects,
      learning_goals: learningGoals.trim(),
    };

    try {
      if (isDemoDataModeActive()) {
        const profile = await localDataProvider.saveStudentLearningProfile(payloadBody);
        setSavedProfile(profile);
        onProfileLoaded(profile);
        setSaveMessage("Đã lưu hồ sơ học tập vào bộ nhớ cục bộ Demo.");
        return;
      }

      const data = await apiFetch<StudentLearningProfilePayload>(
        "/api/diagnosis/profile",
        {
          method: "PUT",
          body: JSON.stringify(payloadBody),
          defaultErrorMessage: "Không thể lưu hồ sơ học tập.",
        }
      );

      if (!data?.profile) {
        throw new Error("Không thể lưu hồ sơ học tập.");
      }

      setSavedProfile(data.profile);
      onProfileLoaded(data.profile);
      setSaveMessage("Đã lưu hồ sơ học tập vào cơ sở dữ liệu.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu hồ sơ."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-5 shadow-[0_1px_2px_rgba(36,75,59,0.04)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/15 text-[#087D60] dark:text-[#55C7A6]">
            <UserCog className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Hồ sơ học tập cá nhân
            </h2>
            <p className="text-xs text-[#858579]">
              {isLoading
                ? "Đang đồng bộ hồ sơ..."
                : savedProfile
                  ? `${savedProfile.education_level === "middle_school" ? "THCS" : "THPT"} · Lớp ${savedProfile.current_grade} · ${savedProfile.selected_subjects.join(", ")}`
                  : isAuthenticated
                    ? "Chưa thiết lập hồ sơ học tập cá nhân."
                    : "Đăng nhập tài khoản Supabase để lưu hồ sơ học tập."}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isAuthenticated}
          onClick={() => setIsExpanded((prev) => !prev)}
          className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
            isAuthenticated
              ? "bg-[#F5F3E8] dark:bg-[#141A16] hover:bg-[#E4EEE9] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
              : "bg-[#F3F1E6] dark:bg-[#18201B] border-[#E7E5DB] dark:border-[#2B3730] text-[#858579] cursor-not-allowed"
          }`}
        >
          {isExpanded ? "Thu gọn hồ sơ" : savedProfile ? "Cập nhật hồ sơ" : "Thiết lập hồ sơ"}
        </button>
      </div>

      {isExpanded && isAuthenticated && (
        <form
          onSubmit={handleSave}
          className="pt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-4"
        >
          {error && (
            <div className="p-3 rounded-xl bg-[#F9E8E6] border border-[#E8C5C0] text-xs text-[#9E382E] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {saveMessage && (
            <div className="p-3 rounded-xl bg-[#E4EEE9] border border-[#087D60]/25 text-xs text-[#244B3B] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
              <span>{saveMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#858579]">
                Cấp học
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleLevelChange("middle_school")}
                  className={`py-2 px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    educationLevel === "middle_school"
                      ? "bg-[#E4EEE9] border-[#087D60] text-[#244B3B]"
                      : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                  }`}
                >
                  THCS
                </button>
                <button
                  type="button"
                  onClick={() => handleLevelChange("high_school")}
                  className={`py-2 px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    educationLevel === "high_school"
                      ? "bg-[#E4EEE9] border-[#087D60] text-[#244B3B]"
                      : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                  }`}
                >
                  THPT
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#858579]">
                Khối lớp hiện tại
              </label>
              <select
                value={currentGrade}
                onChange={(e) => setCurrentGrade(Number(e.target.value))}
                className="w-full py-2 px-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>
                    Lớp {g} ({getGradeScopeBadge(g)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1">
                <BookMarked className="w-3.5 h-3.5" />
                <span>Chương trình ưu tiên</span>
              </label>
              <select
                value={preferredCurriculumId ?? ""}
                onChange={(e) => setPreferredCurriculumId(e.target.value || null)}
                className="w-full py-2 px-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
              >
                <option value="">Tự động theo bộ lọc môn học</option>
                {curricula.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.textbook_series})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#858579]">
              Môn học quan tâm (chọn ít nhất 1)
            </label>
            <div className="flex flex-wrap gap-2">
              {CORE_SUBJECTS.map((subj) => {
                const active = selectedSubjects.includes(subj);
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => toggleSubject(subj)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[#087D60] text-white border-[#087D60]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6]"
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#858579] flex items-center gap-1">
              <Target className="w-3.5 h-3.5" />
              <span>Mục tiêu học tập (tối đa 500 ký tự)</span>
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={learningGoals}
              onChange={(e) => setLearningGoals(e.target.value)}
              placeholder="Ví dụ: Củng cố kiến thức Động học & Động lực học Vật lý 10 trước kỳ kiểm tra giữa kỳ..."
              className="w-full p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60] resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] disabled:opacity-60 text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? "Đang lưu..." : "Lưu hồ sơ học tập"}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
