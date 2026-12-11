import type { DemoDatabase } from "./DemoDatabase";
import type {
  DemoAchievementStateEntity,
  DemoDailyQuest,
  DemoFamilySubProfile,
} from "./demoTypes";

export type GamificationEventType =
  | "lesson_completed"
  | "study_session"
  | "quiz_submitted"
  | "todo_completed"
  | "note_created"
  | "daily_goal_completed"
  | "quest_claimed";

export interface GamificationAwardResult {
  xpAdded: number;
  petXpAdded: number;
  totalXp: number;
  level: number;
  petXp: number;
  petLevel: number;
  currentStreak: number;
  newlyUnlockedAchievements: Array<{
    code: string;
    title: string;
    unlockedAt: string;
  }>;
  updatedQuests: DemoDailyQuest[];
}

export function calculateLevelFromXp(xp: number): number {
  if (xp <= 0) return 1;
  return Math.max(1, Math.floor(xp / 180) + 1);
}

export function calculatePetLevelFromXp(petXp: number): number {
  if (petXp <= 0) return 1;
  return Math.max(1, Math.floor(petXp / 75) + 1);
}

export function xpForNextLevel(level: number): number {
  return level * 180;
}

const EVENT_XP_REWARDS: Record<GamificationEventType, { xp: number; petXp: number }> = {
  lesson_completed: { xp: 45, petXp: 15 },
  study_session: { xp: 25, petXp: 12 },
  quiz_submitted: { xp: 50, petXp: 18 },
  todo_completed: { xp: 15, petXp: 6 },
  note_created: { xp: 10, petXp: 4 },
  daily_goal_completed: { xp: 30, petXp: 10 },
  quest_claimed: { xp: 0, petXp: 15 },
};

const QUEST_MAP: Partial<Record<GamificationEventType, DemoDailyQuest["questKey"]>> = {
  lesson_completed: "complete_lesson",
  study_session: "finish_pomodoro",
  quiz_submitted: "take_quiz",
  note_created: "add_note",
};

export function createDefaultDailyQuests(
  profileId: string,
  questDate: string
): DemoDailyQuest[] {
  return [
    {
      id: `quest:${profileId}:${questDate}:complete_lesson`,
      profileId,
      questDate,
      questKey: "complete_lesson",
      title: "Hoàn thành 1 bài học",
      description: "Đọc hết các mục và đánh dấu hoàn thành 1 bài học hôm nay.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 40,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:finish_pomodoro`,
      profileId,
      questDate,
      questKey: "finish_pomodoro",
      title: "Hoàn thành 1 phiên tập trung",
      description: "Ghi nhận ít nhất 1 phiên Pomodoro hoặc phiên tự học hợp lệ.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:take_quiz`,
      profileId,
      questDate,
      questKey: "take_quiz",
      title: "Làm 1 bài kiểm tra / chẩn đoán",
      description: "Hoàn thành 1 bài kiểm tra để AI cập nhật bản đồ kiến thức.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 50,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:add_note`,
      profileId,
      questDate,
      questKey: "add_note",
      title: "Tạo 1 ghi chú học tập",
      description: "Tổng hợp kiến thức trọng tâm vào sổ tay cá nhân.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 25,
      completed: false,
      claimed: false,
    },
  ];
}

export class DemoGamificationService {
  constructor(private readonly db: DemoDatabase) {}

  async ensureDailyQuests(profileId: string): Promise<DemoDailyQuest[]> {
    const today = new Date().toISOString().slice(0, 10);
    const all = await this.db.getAll<DemoDailyQuest>("dailyQuests");
    const todayQuests = all.filter(
      (q) => q.profileId === profileId && q.questDate === today
    );
    if (todayQuests.length >= 4) {
      return todayQuests;
    }
    const defaults = createDefaultDailyQuests(profileId, today);
    const existingKeys = new Set(todayQuests.map((q) => q.questKey));
    const missing = defaults.filter((q) => !existingKeys.has(q.questKey));
    if (missing.length > 0) {
      await this.db.putMany("dailyQuests", missing);
    }
    return [...todayQuests, ...missing];
  }

  async recordActivity(
    profileId: string,
    eventType: GamificationEventType,
    options?: { bonusXp?: number }
  ): Promise<GamificationAwardResult> {
    const profile = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    const baseReward = EVENT_XP_REWARDS[eventType];
    const xpGain = baseReward.xp + Math.max(0, options?.bonusXp ?? 0);
    const petGain = baseReward.petXp;

    let nextXp = (profile?.xp ?? 0) + xpGain;
    let nextPetXp = (profile?.petXp ?? 0) + petGain;
    let nextStreak = profile?.currentStreak ?? 1;

    if (profile) {
      if (eventType === "study_session" || eventType === "lesson_completed" || eventType === "quiz_submitted") {
        nextStreak = Math.max(1, profile.currentStreak);
      }
      const updatedProfile: DemoFamilySubProfile = {
        ...profile,
        xp: nextXp,
        level: calculateLevelFromXp(nextXp),
        petXp: nextPetXp,
        petLevel: calculatePetLevelFromXp(nextPetXp),
        currentStreak: nextStreak,
      };
      await this.db.put("profiles", updatedProfile);
    }

    // Update Daily Quests
    const quests = await this.ensureDailyQuests(profileId);
    const mappedQuestKey = QUEST_MAP[eventType];
    const updatedQuests: DemoDailyQuest[] = [];
    for (const q of quests) {
      if (mappedQuestKey && q.questKey === mappedQuestKey && !q.completed) {
        const nextCount = Math.min(q.targetCount, q.currentCount + 1);
        const completed = nextCount >= q.targetCount;
        const nextQuest: DemoDailyQuest = {
          ...q,
          currentCount: nextCount,
          completed,
        };
        await this.db.put("dailyQuests", nextQuest);
        updatedQuests.push(nextQuest);
      } else {
        updatedQuests.push(q);
      }
    }

    const newlyUnlockedAchievements = await this.syncAchievements(profileId);

    return {
      xpAdded: xpGain,
      petXpAdded: petGain,
      totalXp: nextXp,
      level: calculateLevelFromXp(nextXp),
      petXp: nextPetXp,
      petLevel: calculatePetLevelFromXp(nextPetXp),
      currentStreak: nextStreak,
      newlyUnlockedAchievements,
      updatedQuests,
    };
  }

  async claimQuestReward(
    profileId: string,
    questId: string
  ): Promise<{ quest: DemoDailyQuest; xpAwarded: number }> {
    const quest = await this.db.get<DemoDailyQuest>("dailyQuests", questId);
    if (!quest || quest.profileId !== profileId) {
      throw new Error("Không tìm thấy nhiệm vụ ngày.");
    }
    if (!quest.completed) {
      throw new Error("Nhiệm vụ chưa hoàn thành để nhận thưởng.");
    }
    if (quest.claimed) {
      return { quest, xpAwarded: 0 };
    }

    const updatedQuest: DemoDailyQuest = { ...quest, claimed: true };
    await this.db.put("dailyQuests", updatedQuest);
    await this.recordActivity(profileId, "quest_claimed", {
      bonusXp: quest.xpReward,
    });
    return { quest: updatedQuest, xpAwarded: quest.xpReward };
  }

  async syncAchievements(
    profileId: string
  ): Promise<Array<{ code: string; title: string; unlockedAt: string }>> {
    const [
      achievements,
      progressRows,
      sessions,
      attempts,
      profile,
    ] = await Promise.all([
      this.db.getAll<DemoAchievementStateEntity>("achievements"),
      this.db.getAll<any>("lessonProgress"),
      this.db.getAll<any>("studySessions"),
      this.db.getAll<any>("assessmentAttempts"),
      this.db.get<DemoFamilySubProfile>("profiles", profileId),
    ]);

    const userAchievements = achievements.filter((a) => a.profileId === profileId);
    const completedLessonsCount = progressRows.filter(
      (p) => p.profileId === profileId && p.status === "COMPLETED"
    ).length;
    const totalStudyMinutes = Math.round(
      sessions
        .filter((s) => s.profileId === profileId)
        .reduce((sum, s) => sum + Number(s.durationSeconds || 0), 0) / 60
    );
    const completedAssessments = attempts.filter(
      (a) => a.profileId === profileId
    ).length;
    const streakDays = profile?.currentStreak ?? 0;

    const now = new Date().toISOString();
    const newlyUnlocked: Array<{ code: string; title: string; unlockedAt: string }> = [];

    for (const ach of userAchievements) {
      let currentValue = ach.currentValue;
      if (ach.conditionType === "lessons_completed") {
        currentValue = completedLessonsCount;
      } else if (ach.conditionType === "study_minutes") {
        currentValue = totalStudyMinutes;
      } else if (ach.conditionType === "assessments_completed") {
        currentValue = completedAssessments;
      } else if (ach.conditionType === "streak_days") {
        currentValue = streakDays;
      } else if (ach.conditionType === "xp_earned") {
        currentValue = profile?.xp ?? 0;
      }

      const progressPercent = Math.min(
        100,
        Math.round((currentValue / Math.max(1, ach.conditionThreshold)) * 100)
      );
      const shouldUnlock = currentValue >= ach.conditionThreshold;
      const wasUnlocked = ach.isUnlocked;

      if (
        currentValue !== ach.currentValue ||
        progressPercent !== ach.progressPercent ||
        shouldUnlock !== wasUnlocked
      ) {
        const unlockedAt = wasUnlocked
          ? ach.unlockedAt
          : shouldUnlock
            ? now
            : null;
        await this.db.put("achievements", {
          ...ach,
          currentValue,
          progressPercent,
          isUnlocked: shouldUnlock,
          unlockedAt,
        });
        if (!wasUnlocked && shouldUnlock && unlockedAt) {
          newlyUnlocked.push({
            code: ach.code,
            title: ach.title,
            unlockedAt,
          });
        }
      }
    }

    return newlyUnlocked;
  }
}
