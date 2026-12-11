import type { DemoDatabase } from "./DemoDatabase";
import type {
  DemoFamilySubProfile,
  DemoSubscriptionState,
  DemoSubscriptionTransaction,
  SubscriptionFeatureKey,
  SubscriptionTierId,
} from "./demoTypes";

export interface SubscriptionPlanCatalogItem {
  id: SubscriptionTierId;
  name: string;
  priceVnd: number;
  priceLabel: string;
  tagline: string;
  badgeLabel?: string;
  maxProfiles: number;
  dailyAiLimitLabel: string;
  features: string[];
  includedFeatureKeys: SubscriptionFeatureKey[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanCatalogItem[] = [
  {
    id: "FREE",
    name: "StudyHub Free",
    priceVnd: 0,
    priceLabel: "0đ / tháng",
    tagline: "Học tập cốt lõi miễn phí cho mọi học sinh THCS & THPT",
    maxProfiles: 1,
    dailyAiLimitLabel: "15 lượt AI Tutor / ngày",
    features: [
      "Đầy đủ bài học 6 môn GDPT 2018 (Toán, Lý, Hóa, Sinh, Tin, Anh)",
      "Pomodoro, PomoPet, Todo & Ghi chú cá nhân",
      "Chẩn đoán kiến thức cơ bản & Luyện tập trắc nghiệm",
      "AI Tutor hỏi đáp theo bài học (15 lượt/ngày)",
    ],
    includedFeatureKeys: ["core_learning", "basic_ai_tutor"],
  },
  {
    id: "PLUS",
    name: "StudyHub Plus",
    priceVnd: 39_000,
    priceLabel: "39.000đ / tháng",
    tagline: "Tăng tốc ôn tập với tóm tắt tài liệu & đề luyện cá nhân hóa",
    maxProfiles: 1,
    dailyAiLimitLabel: "60 lượt AI Tutor / ngày",
    features: [
      "Mọi tính năng của gói Free",
      "AI tóm tắt tài liệu & trích xuất ý chính",
      "Tạo bộ câu hỏi trắc nghiệm từ bài học",
      "Lộ trình học thích ứng theo lỗ hổng kiến thức",
    ],
    includedFeatureKeys: [
      "core_learning",
      "basic_ai_tutor",
      "document_summarizer",
      "quiz_generator",
      "adaptive_learning_path",
    ],
  },
  {
    id: "PRO",
    name: "StudyHub Pro",
    priceVnd: 69_000,
    priceLabel: "69.000đ / tháng",
    tagline: "Phân tích chuyên sâu & AI Tutor không giới hạn cho kỳ thi",
    badgeLabel: "Phổ biến nhất",
    maxProfiles: 1,
    dailyAiLimitLabel: "Không giới hạn lượt AI Tutor",
    features: [
      "Mọi tính năng của gói Plus",
      "AI Tutor & Socratic Solver không giới hạn",
      "Phân tích năng lực chuyên sâu & dự báo xu hướng điểm",
      "Ưu tiên gợi ý lộ trình khắc phục điểm yếu",
    ],
    includedFeatureKeys: [
      "core_learning",
      "basic_ai_tutor",
      "unlimited_ai_tutor",
      "document_summarizer",
      "quiz_generator",
      "adaptive_learning_path",
      "advanced_analytics",
    ],
  },
  {
    id: "FAMILY",
    name: "StudyHub Family",
    priceVnd: 99_000,
    priceLabel: "99.000đ / tháng",
    tagline: "Đồng hành cùng tối đa 3 hồ sơ học sinh & Bảng theo dõi phụ huynh",
    maxProfiles: 3,
    dailyAiLimitLabel: "Không giới hạn cho cả 3 hồ sơ",
    features: [
      "Toàn bộ quyền lợi Pro cho tối đa 3 hồ sơ học sinh",
      "Chuyển đổi nhanh hồ sơ học sinh trong cùng tài khoản",
      "Bảng điều khiển Phụ huynh (Parent Dashboard) tổng hợp tiến độ",
      "Báo cáo thời gian học & điểm mạnh/yếu từng thành viên",
    ],
    includedFeatureKeys: [
      "core_learning",
      "basic_ai_tutor",
      "unlimited_ai_tutor",
      "document_summarizer",
      "quiz_generator",
      "adaptive_learning_path",
      "advanced_analytics",
      "family_profiles",
      "parent_dashboard",
    ],
  },
];

export const FEATURE_MIN_TIER: Record<SubscriptionFeatureKey, SubscriptionTierId> = {
  core_learning: "FREE",
  basic_ai_tutor: "FREE",
  document_summarizer: "PLUS",
  quiz_generator: "PLUS",
  adaptive_learning_path: "PLUS",
  unlimited_ai_tutor: "PRO",
  advanced_analytics: "PRO",
  family_profiles: "FAMILY",
  parent_dashboard: "FAMILY",
};

const SUBSCRIPTION_RECORD_ID = "demo-subscription-main";

export function isFeatureEnabledForTier(
  tier: SubscriptionTierId,
  feature: SubscriptionFeatureKey
): boolean {
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === tier) ?? SUBSCRIPTION_PLANS[0];
  return plan.includedFeatureKeys.includes(feature);
}

export class DemoSubscriptionService {
  constructor(private readonly db: DemoDatabase) {}

  async getSubscriptionState(): Promise<DemoSubscriptionState> {
    const existing = await this.db.get<DemoSubscriptionState & { id: string }>(
      "subscription",
      SUBSCRIPTION_RECORD_ID
    );
    if (existing) {
      return existing;
    }
    const defaultState: DemoSubscriptionState & { id: string } = {
      id: SUBSCRIPTION_RECORD_ID,
      profileOwnerId: "demo-profile-main",
      activeTier: "FREE",
      activatedAt: null,
      billingCycleLabel: "Miễn phí trọn đời (Demo)",
      transactions: [],
    };
    await this.db.put("subscription", defaultState);
    return defaultState;
  }

  async simulateCheckout(payload: {
    targetTier: SubscriptionTierId;
    outcome: "payment_success" | "payment_cancelled";
    paymentMethodLabel?: string;
  }): Promise<{
    state: DemoSubscriptionState;
    transaction: DemoSubscriptionTransaction;
    activated: boolean;
  }> {
    const plan =
      SUBSCRIPTION_PLANS.find((p) => p.id === payload.targetTier) ??
      SUBSCRIPTION_PLANS[0];
    const current = await this.getSubscriptionState();
    const now = new Date().toISOString();

    const transaction: DemoSubscriptionTransaction = {
      id: `sim-tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tier: plan.id,
      amountVnd: plan.priceVnd,
      outcome: payload.outcome,
      paymentMethodLabel:
        payload.paymentMethodLabel?.trim() || "Mô phỏng thanh toán Demo (Không thu phí)",
      simulated: true,
      createdAt: now,
    };

    const nextState: DemoSubscriptionState & { id: string } = {
      ...current,
      id: SUBSCRIPTION_RECORD_ID,
      activeTier: payload.outcome === "payment_success" ? plan.id : current.activeTier,
      activatedAt:
        payload.outcome === "payment_success" ? now : current.activatedAt,
      billingCycleLabel:
        payload.outcome === "payment_success"
          ? plan.id === "FREE"
            ? "Miễn phí trọn đời (Demo)"
            : `Chu kỳ 30 ngày · ${plan.priceLabel} (Mô phỏng)`
          : current.billingCycleLabel,
      transactions: [transaction, ...current.transactions].slice(0, 20),
    };

    await this.db.put("subscription", nextState);

    if (payload.outcome === "payment_success" && plan.id === "FAMILY") {
      await this.ensureFamilyProfilesAvailable();
    }

    return {
      state: nextState,
      transaction,
      activated: payload.outcome === "payment_success",
    };
  }

  async ensureFamilyProfilesAvailable(): Promise<DemoFamilySubProfile[]> {
    const existing = await this.db.getAll<DemoFamilySubProfile>("profiles");
    if (existing.length >= 2) return existing;

    const now = new Date().toISOString();
    const extraProfiles: DemoFamilySubProfile[] = [
      {
        id: "demo-profile-sibling-1",
        fullName: "Nguyễn Gia Huy (Lớp 8)",
        grade: 8,
        educationLevel: "middle_school",
        preferredSubject: "Toán học",
        xp: 120,
        level: 1,
        currentStreak: 2,
        petXp: 45,
        petLevel: 1,
        targetMinutesPerDay: 45,
        origin: "seed",
        createdAt: now,
      },
      {
        id: "demo-profile-sibling-2",
        fullName: "Nguyễn Bảo Ngọc (Lớp 12)",
        grade: 12,
        educationLevel: "high_school",
        preferredSubject: "Tiếng Anh",
        xp: 390,
        level: 3,
        currentStreak: 6,
        petXp: 155,
        petLevel: 3,
        targetMinutesPerDay: 90,
        origin: "seed",
        createdAt: now,
      },
    ];

    const missing = extraProfiles.filter(
      (p) => !existing.some((e) => e.id === p.id)
    );
    if (missing.length > 0) {
      await this.db.putMany("profiles", missing);
    }
    return [...existing, ...missing].slice(0, 3);
  }

  async listFamilyProfiles(): Promise<DemoFamilySubProfile[]> {
    const sub = await this.getSubscriptionState();
    const profiles = await this.db.getAll<DemoFamilySubProfile>("profiles");
    if (sub.activeTier === "FAMILY") {
      if (profiles.length < 2) {
        return this.ensureFamilyProfilesAvailable();
      }
      return profiles.slice(0, 3);
    }
    const primary = profiles.find((p) => p.id === "demo-profile-main") ?? profiles[0];
    return primary ? [primary] : [];
  }

  async addFamilyProfile(input: {
    fullName: string;
    grade: number;
    preferredSubject: string;
  }): Promise<DemoFamilySubProfile> {
    const sub = await this.getSubscriptionState();
    if (sub.activeTier !== "FAMILY") {
      throw new Error("Tính năng thêm hồ sơ yêu cầu gói StudyHub Family.");
    }
    const existing = await this.db.getAll<DemoFamilySubProfile>("profiles");
    if (existing.length >= 3) {
      throw new Error("Gói Family hỗ trợ tối đa 3 hồ sơ học sinh.");
    }
    const cleanName = input.fullName.trim();
    if (!cleanName) {
      throw new Error("Vui lòng nhập tên hồ sơ học sinh.");
    }
    const grade = Math.min(12, Math.max(6, Math.round(input.grade)));
    const profile: DemoFamilySubProfile = {
      id: `demo-profile-${Date.now()}`,
      fullName: cleanName,
      grade,
      educationLevel: grade <= 9 ? "middle_school" : "high_school",
      preferredSubject: input.preferredSubject || "Toán học",
      xp: 0,
      level: 1,
      currentStreak: 0,
      petXp: 0,
      petLevel: 1,
      targetMinutesPerDay: 60,
      origin: "user",
      createdAt: new Date().toISOString(),
    };
    await this.db.put("profiles", profile);
    return profile;
  }

  async getFamilyParentReport(): Promise<{
    totalProfiles: number;
    totalStudyMinutes: number;
    averageMasteryPercent: number | null;
    members: Array<{
      profile: DemoFamilySubProfile;
      studyMinutes: number;
      completedLessonsCount: number;
      completedAssessmentsCount: number;
      averageScorePercent: number | null;
      strongestSubject: string | null;
      needsAttentionNote: string;
    }>;
  }> {
    const profiles = await this.listFamilyProfiles();
    const [sessions, progress, attempts] = await Promise.all([
      this.db.getAll<any>("studySessions"),
      this.db.getAll<any>("lessonProgress"),
      this.db.getAll<any>("assessmentAttempts"),
    ]);

    let totalMinutes = 0;
    const allScores: number[] = [];

    const members = profiles.map((p) => {
      const pSessions = sessions.filter((s) => s.profileId === p.id);
      const studyMinutes = Math.round(
        pSessions.reduce((sum, s) => sum + Number(s.durationSeconds || 0), 0) / 60
      );
      totalMinutes += studyMinutes;

      const completedLessonsCount = progress.filter(
        (pr) => pr.profileId === p.id && pr.status === "COMPLETED"
      ).length;
      const pAttempts = attempts.filter((a) => a.profileId === p.id);
      const avgScore =
        pAttempts.length > 0
          ? Math.round(
              pAttempts.reduce((sum, a) => sum + Number(a.scorePercent || 0), 0) /
                pAttempts.length
            )
          : null;
      if (avgScore !== null) allScores.push(avgScore);

      const needsAttentionNote =
        pAttempts.length === 0
          ? `Chưa có bài chẩn đoán gần đây — nên làm bài kiểm tra ${p.preferredSubject}.`
          : avgScore !== null && avgScore < 65
            ? `Cần củng cố nền tảng ${p.preferredSubject} (${avgScore}%).`
            : `Tiến độ ổn định ở ${p.preferredSubject} (${completedLessonsCount} bài xong).`;

      return {
        profile: p,
        studyMinutes,
        completedLessonsCount,
        completedAssessmentsCount: pAttempts.length,
        averageScorePercent: avgScore,
        strongestSubject: p.preferredSubject,
        needsAttentionNote,
      };
    });

    const averageMasteryPercent =
      allScores.length > 0
        ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length)
        : null;

    return {
      totalProfiles: members.length,
      totalStudyMinutes: totalMinutes,
      averageMasteryPercent,
      members,
    };
  }
}
