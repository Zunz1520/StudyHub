import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Crown,
  Edit2,
  Flame,
  Lock,
  Sparkles,
  Sprout,
  UserCheck,
} from "lucide-react";
import { dbService, Profile } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EDITORIAL_ASSETS } from "../../../lib/editorialAssets";
import { studentApi } from "../../../lib/studentApi";
import { localDataProvider } from "../../../data/LocalDataProvider";
import type { DemoDailyQuest, DemoSubscriptionState } from "../../../data/demoTypes";
import type {
  AchievementsPayload,
  AnalyticsOverviewPayload,
  DailyGoalsPayload,
  DailyGoalStatus,
  KnowledgeMapPayload,
  LearningPathItemStatus,
  LearningPathPayload,
  StudentDashboardOverviewPayload,
} from "../../../types/student";
import StudentDashboardShell, {
  type StudentDashboardSubTab,
} from "../../../components/student/StudentDashboardShell";
import StudentOverviewSection from "../../../components/student/StudentOverviewSection";
import StudentAnalyticsSection from "../../../components/student/StudentAnalyticsSection";
import StudentKnowledgeMapSection from "../../../components/student/StudentKnowledgeMapSection";
import StudentLearningPathSection from "../../../components/student/StudentLearningPathSection";
import StudentDailyGoalsSection from "../../../components/student/StudentDailyGoalsSection";
import StudentAchievementsSection from "../../../components/student/StudentAchievementsSection";

interface DashboardPageProps {
  profile: Profile | null;
  isDemoMode?: boolean;
  sessionEpoch?: number;
  onProfileUpdate: (updated: Profile) => void;
  onOpenAuth: () => void;
  onTabChange: (
    tab:
      | "learning"
      | "pomodoro"
      | "diagnosis"
      | "whiteboard"
      | "ai-assistant"
      | "study-room"
      | "todo"
      | "calendar"
      | "pricing",
    diagnosisView?: "overview" | "tree"
  ) => void;
  onOpenLesson?: (lessonOrNodeId: string) => void;
  activeSubTab?: StudentDashboardSubTab;
  onSubTabChange?: (subTab: StudentDashboardSubTab) => void;
}

export default function DashboardPage({
  profile: profileProp,
  isDemoMode: isDemoModeProp,
  sessionEpoch: sessionEpochProp,
  onProfileUpdate,
  onOpenAuth,
  onTabChange,
  onOpenLesson,
  activeSubTab: controlledSubTab,
  onSubTabChange,
}: DashboardPageProps) {
  const {
    status: authStatus,
    profile: ctxProfile,
    isDemoMode: ctxIsDemoMode,
    sessionEpoch: ctxSessionEpoch,
    refreshDemoProfile,
  } = useAuth();
  const profile = profileProp ?? ctxProfile;
  const isDemoMode = isDemoModeProp ?? ctxIsDemoMode;
  const sessionEpoch = sessionEpochProp ?? ctxSessionEpoch;

  const [internalSubTab, setInternalSubTab] =
    useState<StudentDashboardSubTab>("overview");
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = (next: StudentDashboardSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };

  const [notif, setNotif] = useState<{
    text: string;
    type: "success" | "info";
  } | null>(null);

  const showNotif = useCallback(
    (text: string, type: "success" | "info" = "success") => {
      setNotif({ text, type });
      setTimeout(() => {
        setNotif((prev) => (prev?.text === text ? null : prev));
      }, 3500);
    },
    []
  );

  // Classic Check-in & PomoPet state
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [isEditingPetName, setIsEditingPetName] = useState(false);
  const [editedPetName, setEditedPetName] = useState("");

  // Sprint 7 Data States
  const [overview, setOverview] =
    useState<StudentDashboardOverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsOverviewPayload | null>(
    null
  );
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d" | "90d">(
    "30d"
  );
  const [analyticsSubject, setAnalyticsSubject] = useState<string>("all");

  const [knowledgeMap, setKnowledgeMap] = useState<KnowledgeMapPayload | null>(
    null
  );
  const [knowledgeMapLoading, setKnowledgeMapLoading] = useState(false);
  const [knowledgeMapError, setKnowledgeMapError] = useState<string | null>(
    null
  );
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<string>("");

  const [learningPath, setLearningPath] =
    useState<LearningPathPayload | null>(null);
  const [learningPathLoading, setLearningPathLoading] = useState(false);
  const [learningPathError, setLearningPathError] = useState<string | null>(
    null
  );

  const [goalsData, setGoalsData] = useState<DailyGoalsPayload | null>(null);
  const [goalsLoading, setGoalsLoading] = useState(false);
  const [goalsError, setGoalsError] = useState<string | null>(null);

  const [achievements, setAchievements] = useState<AchievementsPayload | null>(
    null
  );
  const [achievementsLoading, setAchievementsLoading] = useState(false);
  const [achievementsError, setAchievementsError] = useState<string | null>(
    null
  );

  const [dailyQuests, setDailyQuests] = useState<DemoDailyQuest[]>([]);
  const [subscriptionState, setSubscriptionState] =
    useState<DemoSubscriptionState | null>(null);
  const [claimingQuestId, setClaimingQuestId] = useState<string | null>(null);

  const isUserLoggedIn = Boolean(
    profile && profile.id !== "offline-user" && !isAuthBlockedStatus(authStatus)
  );
  const canQueryBackend = Boolean(
    authStatus === "AUTHENTICATED" && isUserLoggedIn
  );

  useEffect(() => {
    if (!isUserLoggedIn || !profile?.id) return;
    if (isDemoMode) {
      const todayKey = `studyhub_demo_checkin_${profile.id}`;
      const todayDate = new Date().toISOString().slice(0, 10);
      setIsCheckedIn(localStorage.getItem(todayKey) === todayDate);
      return;
    }
    const lastCheckIn = localStorage.getItem(
      `ai_study_last_checkin_${profile.id}`
    );
    setIsCheckedIn(lastCheckIn === new Date().toDateString());
  }, [isDemoMode, isUserLoggedIn, profile?.id]);

  const loadDemoExtras = useCallback(async () => {
    if (!isDemoMode || !canQueryBackend) {
      setDailyQuests([]);
      setSubscriptionState(null);
      return;
    }
    try {
      const [quests, sub] = await Promise.all([
        localDataProvider.listDailyQuests(),
        localDataProvider.getSubscriptionState(),
      ]);
      setDailyQuests(quests);
      setSubscriptionState(sub);
    } catch {
      // Non-fatal
    }
  }, [canQueryBackend, isDemoMode]);

  const loadOverview = useCallback(async () => {
    if (!canQueryBackend) {
      setOverviewLoading(false);
      return;
    }
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await studentApi.getDashboardOverview();
      setOverview(data);
      if (isDemoMode) {
        await loadDemoExtras();
      }
    } catch (err: any) {
      setOverviewError(err?.message || "Không thể tải tổng quan học tập.");
    } finally {
      setOverviewLoading(false);
    }
  }, [canQueryBackend, isDemoMode, loadDemoExtras]);

  const loadAnalytics = useCallback(async () => {
    if (!canQueryBackend) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const data = await studentApi.getAnalyticsOverview({
        range: analyticsRange,
        subject: analyticsSubject,
      });
      setAnalytics(data);
    } catch (err: any) {
      setAnalyticsError(err?.message || "Không thể tải dữ liệu phân tích.");
    } finally {
      setAnalyticsLoading(false);
    }
  }, [canQueryBackend, analyticsRange, analyticsSubject]);

  const loadKnowledgeMap = useCallback(async () => {
    if (!canQueryBackend) return;
    setKnowledgeMapLoading(true);
    setKnowledgeMapError(null);
    try {
      const data = await studentApi.getKnowledgeMap(
        selectedCurriculumId ? { curriculumId: selectedCurriculumId } : undefined
      );
      setKnowledgeMap(data);
      if (data.curriculum?.id && !selectedCurriculumId) {
        setSelectedCurriculumId(data.curriculum.id);
      }
    } catch (err: any) {
      setKnowledgeMapError(err?.message || "Không thể tải bản đồ kiến thức.");
    } finally {
      setKnowledgeMapLoading(false);
    }
  }, [canQueryBackend, selectedCurriculumId]);

  const loadLearningPath = useCallback(async () => {
    if (!canQueryBackend) return;
    setLearningPathLoading(true);
    setLearningPathError(null);
    try {
      const data = await studentApi.getLearningPath(
        selectedCurriculumId || undefined
      );
      setLearningPath(data);
    } catch (err: any) {
      setLearningPathError(err?.message || "Không thể tải lộ trình học tập.");
    } finally {
      setLearningPathLoading(false);
    }
  }, [canQueryBackend, selectedCurriculumId]);

  const loadGoals = useCallback(async () => {
    if (!canQueryBackend) return;
    setGoalsLoading(true);
    setGoalsError(null);
    try {
      const data = await studentApi.listDailyGoals();
      setGoalsData(data);
    } catch (err: any) {
      setGoalsError(err?.message || "Không thể tải mục tiêu hằng ngày.");
    } finally {
      setGoalsLoading(false);
    }
  }, [canQueryBackend]);

  const loadAchievements = useCallback(async () => {
    if (!canQueryBackend) return;
    setAchievementsLoading(true);
    setAchievementsError(null);
    try {
      const data = await studentApi.listAchievements();
      setAchievements(data);
    } catch (err: any) {
      setAchievementsError(err?.message || "Không thể tải thành tích.");
    } finally {
      setAchievementsLoading(false);
    }
  }, [canQueryBackend]);

  useEffect(() => {
    if (!canQueryBackend) {
      setOverview(null);
      setAnalytics(null);
      setKnowledgeMap(null);
      setLearningPath(null);
      setGoalsData(null);
      setAchievements(null);
      setOverviewLoading(false);
      return;
    }
    loadOverview();
  }, [canQueryBackend, sessionEpoch, loadOverview]);

  useEffect(() => {
    if (!canQueryBackend) return;
    if (activeSubTab === "analytics") loadAnalytics();
    else if (activeSubTab === "knowledge-map") loadKnowledgeMap();
    else if (activeSubTab === "learning-path") loadLearningPath();
    else if (activeSubTab === "goals") loadGoals();
    else if (activeSubTab === "achievements") loadAchievements();
  }, [
    activeSubTab,
    canQueryBackend,
    sessionEpoch,
    loadAnalytics,
    loadKnowledgeMap,
    loadLearningPath,
    loadGoals,
    loadAchievements,
  ]);

  const handleCheckIn = async () => {
    if (!profile || !isUserLoggedIn) return;
    const todayStr = new Date().toDateString();
    if (isCheckedIn) {
      showNotif("Bạn đã điểm danh học tập hôm nay rồi.", "info");
      return;
    }

    try {
      if (isDemoMode) {
        const res = await localDataProvider.performDemoCheckIn();
        await refreshDemoProfile();
        setIsCheckedIn(true);
        showNotif(
          res.alreadyCheckedInToday
            ? "Bạn đã điểm danh học tập hôm nay rồi."
            : "Điểm danh thành công! Bạn nhận được +15 XP."
        );
        return;
      }

      const { updatedProfile, alreadyCheckedInToday } =
        await dbService.recordProfileActivity("daily_checkin");
      if (updatedProfile) {
        onProfileUpdate(updatedProfile);
      }
      localStorage.setItem(`ai_study_last_checkin_${profile.id}`, todayStr);
      setIsCheckedIn(true);
      showNotif(
        alreadyCheckedInToday
          ? "Bạn đã điểm danh học tập hôm nay rồi."
          : "Điểm danh thành công! Bạn nhận được +15 XP."
      );
    } catch (err) {
      showNotif(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi đồng bộ điểm danh.",
        "info"
      );
    }
  };

  const handleSavePetName = async () => {
    if (!profile || !editedPetName.trim()) return;
    try {
      if (isDemoMode) {
        await localDataProvider.updateDemoPetName(editedPetName.trim());
        await refreshDemoProfile();
        setIsEditingPetName(false);
        showNotif(`Đã đổi tên bạn đồng hành thành "${editedPetName.trim()}".`);
        return;
      }

      const updatedProfile: Profile = {
        ...profile,
        pet_name: editedPetName.trim(),
      };
      await dbService.saveProfile(updatedProfile);
      onProfileUpdate(updatedProfile);
      setIsEditingPetName(false);
      showNotif(`Đã đổi tên bạn đồng hành thành "${editedPetName.trim()}".`);
    } catch {
      showNotif("Không thể đổi tên lúc này.", "info");
    }
  };

  const handleClaimQuest = async (questId: string) => {
    if (!isDemoMode || claimingQuestId) return;
    setClaimingQuestId(questId);
    try {
      const res = await localDataProvider.claimDailyQuest(questId);
      await Promise.all([loadDemoExtras(), refreshDemoProfile(), loadOverview()]);
      if (res.xpAwarded > 0) {
        showNotif(`Đã nhận thưởng nhiệm vụ ngày +${res.xpAwarded} XP!`);
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể nhận thưởng nhiệm vụ.", "info");
    } finally {
      setClaimingQuestId(null);
    }
  };

  const handleRecordQuickSession = async (minutes: number, notes: string) => {
    try {
      const key =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `quick-${crypto.randomUUID()}`
          : `quick-${Date.now()}`;
      const res = await studentApi.completeStudySession({
        clientSessionKey: key,
        curriculumId: overview?.activeCurriculum?.id ?? null,
        subject: overview?.activeCurriculum?.subject ?? "Toán học",
        sessionType: "lesson",
        durationSeconds: minutes * 60,
        notes,
      });
      await loadOverview();
      if (isDemoMode) {
        await refreshDemoProfile();
      }
      if (res.newlyUnlockedAchievements.length > 0) {
        showNotif(
          `Đã ghi nhận ${minutes} phút học! Mở khóa thành tích: ${res.newlyUnlockedAchievements
            .map((a) => a.title)
            .join(", ")}`
        );
      } else {
        showNotif(`Đã ghi nhận phiên tự học ${minutes} phút.`);
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể ghi nhận phiên học.", "info");
    }
  };

  const handleCreateGoal = async (payload: {
    goalDate?: string;
    title: string;
    subject: string;
    targetMinutes: number;
    targetExercises?: number;
  }) => {
    try {
      await studentApi.createDailyGoal(payload);
      await Promise.all([loadGoals(), loadOverview()]);
      showNotif("Đã thêm mục tiêu học tập mới.");
    } catch (err: any) {
      showNotif(err?.message || "Không thể tạo mục tiêu.", "info");
    }
  };

  const handleUpdateGoal = async (
    goalId: string,
    payload: {
      status?: DailyGoalStatus;
      completedMinutes?: number;
      completedExercises?: number;
    }
  ) => {
    try {
      await studentApi.updateDailyGoal(goalId, payload);
      await Promise.all([loadGoals(), loadOverview()]);
      if (isDemoMode) {
        await refreshDemoProfile();
      }
      if (payload.status === "COMPLETED") {
        showNotif("Đã hoàn thành mục tiêu học tập.");
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể cập nhật mục tiêu.", "info");
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    try {
      await studentApi.deleteDailyGoal(goalId);
      await Promise.all([loadGoals(), loadOverview()]);
      showNotif("Đã xóa mục tiêu.");
    } catch (err: any) {
      showNotif(err?.message || "Không thể xóa mục tiêu.", "info");
    }
  };

  const handleGeneratePath = async () => {
    try {
      const data = await studentApi.generateLearningPath(
        selectedCurriculumId ? { curriculumId: selectedCurriculumId } : undefined
      );
      setLearningPath(data);
      showNotif("Đã xây dựng lộ trình học tập theo cây kiến thức tiên quyết.");
    } catch (err: any) {
      showNotif(err?.message || "Không thể tạo lộ trình.", "info");
    }
  };

  const handleUpdatePathItemStatus = async (
    itemId: string,
    status: LearningPathItemStatus
  ) => {
    try {
      await studentApi.updateLearningPathItemStatus(itemId, status);
      await Promise.all([loadLearningPath(), loadOverview()]);
      if (status === "COMPLETED") {
        showNotif("Đã hoàn thành chặng học tập trong lộ trình.");
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể cập nhật lộ trình.", "info");
    }
  };

  const authNoticeCard = isAuthBlockedStatus(authStatus) ? (
    <AuthStateNotice
      onOpenAuth={onOpenAuth}
      title="Đăng nhập để đồng bộ Bảng điều khiển & Phân tích StudyHub 2.0"
      unauthenticatedMessage="Mọi số liệu thời gian học, bản đồ làm chủ kiến thức, lộ trình tiên quyết, mục tiêu ngày và thành tích đều gắn với tài khoản học tập xác thực — hệ thống không hiển thị số liệu giả lập."
    />
  ) : (
    <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-6 sm:p-8 shadow-[0_1px_2px_rgba(36,75,59,0.04)] grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      <div className="md:col-span-5 rounded-xl overflow-hidden border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] aspect-[4/3]">
        <img
          src={EDITORIAL_ASSETS.studyHero}
          alt="Góc học tập StudyHub"
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      <div className="md:col-span-7 space-y-4 text-left">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#087D60] dark:text-[#55C7A6]">
          <Lock className="w-3.5 h-3.5" />
          <span>Không gian phân tích học tập cá nhân</span>
        </div>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#30342F] dark:text-[#F1EFE6] leading-snug">
          {isDemoMode
            ? "Phân khu này yêu cầu tài khoản Supabase xác thực"
            : "Đăng nhập để đồng bộ Bảng điều khiển & Phân tích StudyHub 2.0"}
        </h2>
        <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B] leading-relaxed">
          {isDemoMode
            ? "Bạn đang sử dụng phiên Demo cục bộ (lưu Pomodoro, Kế hoạch và PomoPet trên trình duyệt). Số liệu phân tích học tập, bản đồ kiến thức, lộ trình và thành tích máy chủ chỉ hiển thị khi kết nối Supabase Auth — hệ thống không tạo dữ liệu giả lập."
            : "Mọi số liệu thời gian học, bản đồ làm chủ kiến thức, lộ trình tiên quyết, mục tiêu ngày và thành tích đều gắn với tài khoản học tập xác thực — hệ thống không hiển thị số liệu giả lập."}
        </p>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {!isDemoMode && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2.5 bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Đăng nhập hoặc Tạo tài khoản</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onTabChange("diagnosis", "overview")}
            className="px-4 py-2.5 bg-[#E4EEE9] hover:bg-[#d5e6dd] text-[#244B3B] text-xs font-medium rounded-xl transition-colors cursor-pointer"
          >
            Xem Chẩn đoán kiến thức
          </button>
          <button
            type="button"
            onClick={() => onTabChange("pomodoro")}
            className="px-4 py-2.5 bg-[#F3F1E6] hover:bg-[#EAE7DA] dark:bg-[#18201B] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] text-xs font-medium rounded-xl transition-colors cursor-pointer"
          >
            Mở Phòng tập trung Pomodoro
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <StudentDashboardShell
      activeSubTab={activeSubTab}
      onSubTabChange={setActiveSubTab}
      notification={notif}
    >
      {activeSubTab === "overview" && (
        <div className="space-y-6">
          {canQueryBackend ? (
            <StudentOverviewSection
              profile={profile}
              overview={overview}
              isLoading={overviewLoading}
              error={overviewError}
              onRetry={loadOverview}
              onNavigateSubTab={setActiveSubTab}
              onNavigateAppTab={onTabChange}
              onOpenLesson={onOpenLesson}
              onToggleGoalStatus={(goalId, nextStatus) =>
                handleUpdateGoal(goalId, { status: nextStatus })
              }
              onRecordQuickSession={handleRecordQuickSession}
            />
          ) : (
            authNoticeCard
          )}

          {/* Preserved XP / Check-in / PomoPet Companion Row */}
          {profile && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 flex flex-col justify-between space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#858579]">
                      Điểm kinh nghiệm & Điểm danh ngày
                    </p>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tabular-nums">
                        Cấp {profile.level}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#858579]">
                        ({profile.xp} XP)
                      </span>
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] text-[#7A5418] dark:text-[#E9C98E] text-xs font-mono tabular-nums">
                    <Flame className="w-3.5 h-3.5" />
                    <span>{profile.current_streak} ngày</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex-1 h-2 bg-[#E4EEE9] dark:bg-[#23382E] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#087D60] rounded-full"
                      style={{ width: `${profile.xp % 100}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    disabled={isCheckedIn}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      isCheckedIn
                        ? "bg-[#F3F1E6] dark:bg-[#18201B] text-[#858579] border border-[#E7E5DB] cursor-not-allowed"
                        : "bg-[#087D60] hover:bg-[#244B3B] text-white"
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>
                      {isCheckedIn ? "Đã điểm danh hôm nay" : "Điểm danh +15 XP"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] flex items-center justify-center text-2xl shrink-0">
                    🐾
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#087D60]">
                      <Sprout className="w-3.5 h-3.5" />
                      <span>Bạn học PomoPet · Cấp {profile.pet_level || 1}</span>
                    </div>
                    {isEditingPetName ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editedPetName}
                          onChange={(e) => setEditedPetName(e.target.value)}
                          className="bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs px-2.5 py-1 rounded-lg outline-none focus:border-[#087D60]"
                        />
                        <button
                          type="button"
                          onClick={handleSavePetName}
                          className="p-1.5 rounded-lg bg-[#087D60] text-white cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
                          {profile.pet_name || "Pomo"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditedPetName(profile.pet_name || "Pomo");
                            setIsEditingPetName(true);
                          }}
                          className="p-1 text-[#858579] hover:text-[#087D60] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#858579] shrink-0">
                  {profile.pet_xp || 0}/100 XP
                </span>
              </div>
            </div>
          )}

          {/* Demo Daily Quests & Active Subscription Summary Row */}
          {isDemoMode && canQueryBackend && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#087D60]" />
                    <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                      Nhiệm vụ hằng ngày (Daily Quests)
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                    {dailyQuests.filter((q) => q.completed).length}/{dailyQuests.length} hoàn thành
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {dailyQuests.map((q) => (
                    <div
                      key={q.id}
                      className="p-3.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                            {q.title}
                          </span>
                          <span className="text-[11px] font-mono font-semibold text-[#087D60]">
                            +{q.xpReward} XP
                          </span>
                        </div>
                        <p className="text-[11px] text-[#858579] leading-relaxed">
                          {q.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                          Tiến độ: {q.currentCount}/{q.targetCount}
                        </span>
                        {q.claimed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#087D60]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Đã nhận</span>
                          </span>
                        ) : q.completed ? (
                          <button
                            type="button"
                            disabled={claimingQuestId === q.id}
                            onClick={() => handleClaimQuest(q.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#087D60] hover:bg-[#244B3B] text-white text-[11px] font-medium cursor-pointer"
                          >
                            {claimingQuestId === q.id ? "Đang nhận..." : "Nhận XP"}
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#858579]">Đang thực hiện</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-4 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
                    <Crown className="w-3.5 h-3.5" />
                    <span>Gói StudyHub hiện tại</span>
                  </div>
                  <div className="font-serif text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                    StudyHub {subscriptionState?.activeTier ?? "FREE"}
                  </div>
                  <p className="text-xs text-[#858579] leading-relaxed">
                    {subscriptionState?.activeTier === "FAMILY"
                      ? "Đang kích hoạt gói Family: quản lý 3 hồ sơ học sinh và Parent Dashboard."
                      : subscriptionState?.activeTier === "PRO"
                        ? "Mở khóa AI Tutor không giới hạn, tạo đề & phân tích lộ trình."
                        : subscriptionState?.activeTier === "PLUS"
                          ? "Đã mở khóa AI tóm tắt tài liệu và tạo bộ câu hỏi luyện tập."
                          : "Gói miễn phí với đầy đủ 6 môn GDPT 2018. Nâng cấp mô phỏng để mở khóa toàn bộ công cụ AI."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onTabChange("pricing")}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#E4EEE9] hover:bg-[#d5e6dd] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>Xem &amp; Quản lý gói học</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === "analytics" &&
        (canQueryBackend ? (
          <StudentAnalyticsSection
            analytics={analytics}
            isLoading={analyticsLoading}
            error={analyticsError}
            range={analyticsRange}
            subjectFilter={analyticsSubject}
            onRangeChange={setAnalyticsRange}
            onSubjectFilterChange={setAnalyticsSubject}
            onRetry={loadAnalytics}
          />
        ) : (
          authNoticeCard
        ))}

      {activeSubTab === "knowledge-map" &&
        (canQueryBackend ? (
          <StudentKnowledgeMapSection
            knowledgeMap={knowledgeMap}
            isLoading={knowledgeMapLoading}
            error={knowledgeMapError}
            selectedCurriculumId={selectedCurriculumId}
            onSelectCurriculumId={(id) => setSelectedCurriculumId(id)}
            onRetry={loadKnowledgeMap}
            onNavigateAppTab={onTabChange}
          />
        ) : (
          authNoticeCard
        ))}

      {activeSubTab === "learning-path" &&
        (canQueryBackend ? (
          <StudentLearningPathSection
            learningPath={learningPath}
            isLoading={learningPathLoading}
            error={learningPathError}
            onGeneratePath={handleGeneratePath}
            onUpdateItemStatus={handleUpdatePathItemStatus}
            onRetry={loadLearningPath}
            onNavigateAppTab={onTabChange}
          />
        ) : (
          authNoticeCard
        ))}

      {activeSubTab === "goals" &&
        (canQueryBackend ? (
          <StudentDailyGoalsSection
            goalsData={goalsData}
            isLoading={goalsLoading}
            error={goalsError}
            onCreateGoal={handleCreateGoal}
            onUpdateGoal={handleUpdateGoal}
            onDeleteGoal={handleDeleteGoal}
            onRetry={loadGoals}
          />
        ) : (
          authNoticeCard
        ))}

      {activeSubTab === "achievements" &&
        (canQueryBackend ? (
          <StudentAchievementsSection
            achievements={achievements}
            isLoading={achievementsLoading}
            error={achievementsError}
            onRetry={loadAchievements}
          />
        ) : (
          authNoticeCard
        ))}
    </StudentDashboardShell>
  );
}
