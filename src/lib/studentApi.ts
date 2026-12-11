import { apiFetch } from "./apiClient";
import { isDemoDataModeActive } from "../data/DataMigrationAdapter";
import { localDataProvider } from "../data/LocalDataProvider";
import type {
  AchievementsPayload,
  ActivityAnalyticsPayload,
  AnalyticsOverviewPayload,
  AssessmentAnalyticsPayload,
  DailyGoalItem,
  DailyGoalsPayload,
  DailyGoalStatus,
  KnowledgeMapPayload,
  KnowledgeMapTopicDetailPayload,
  LearningPathItemStatus,
  LearningPathPayload,
  LearningPathStepItem,
  StudentDashboardOverviewPayload,
  StudentRecentActivityItem,
  StudySessionType,
  StudyTimeAnalyticsPayload,
} from "../types/student";

async function studentFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return apiFetch<T>(path, {
    ...init,
    requireAuth: true,
    defaultErrorMessage: "Không thể kết nối máy chủ học tập.",
  });
}

export const studentApi = {
  getDashboardOverview: async (params?: {
    subject?: string;
    curriculumId?: string;
  }): Promise<StudentDashboardOverviewPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getStudentDashboardOverview(params);
    }
    const qs = new URLSearchParams();
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    if (params?.curriculumId) qs.set("curriculumId", params.curriculumId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<StudentDashboardOverviewPayload>(
      `/api/student/dashboard/overview${suffix}`
    );
  },

  getRecentActivity: async (): Promise<{ items: StudentRecentActivityItem[] }> => {
    if (isDemoDataModeActive()) {
      const ov = await localDataProvider.getStudentDashboardOverview();
      return { items: ov.recentActivity };
    }
    return studentFetch<{ items: StudentRecentActivityItem[] }>(
      "/api/student/dashboard/recent-activity"
    );
  },

  startStudySession: async (payload: {
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    clientSessionKey?: string | null;
    notes?: string;
  }) => {
    if (isDemoDataModeActive()) {
      return {
        session: {
          id: `demo-started-${Date.now()}`,
          ...payload,
          startedAt: new Date().toISOString(),
        },
        deduplicated: false,
      };
    }
    return studentFetch<{ session: Record<string, unknown>; deduplicated: boolean }>(
      "/api/student/sessions/start",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  completeStudySession: async (payload: {
    sessionId?: string | null;
    clientSessionKey?: string | null;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    durationSeconds: number;
    progressPercent?: number;
    notes?: string;
  }) => {
    if (isDemoDataModeActive()) {
      return localDataProvider.completeStudySession(payload);
    }
    return studentFetch<{
      session: Record<string, unknown>;
      deduplicated: boolean;
      newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
    }>("/api/student/sessions/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getAnalyticsOverview: async (params?: {
    range?: "7d" | "30d" | "90d";
    subject?: string;
  }): Promise<AnalyticsOverviewPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getAnalyticsOverview(params);
    }
    const qs = new URLSearchParams();
    if (params?.range) qs.set("range", params.range);
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<AnalyticsOverviewPayload>(
      `/api/student/analytics/overview${suffix}`
    );
  },

  getStudyTimeAnalytics: async (params?: {
    range?: "7d" | "30d" | "90d";
    subject?: string;
  }): Promise<StudyTimeAnalyticsPayload> => {
    if (isDemoDataModeActive()) {
      const ov = await localDataProvider.getAnalyticsOverview(params);
      return ov.studyTime;
    }
    const qs = new URLSearchParams();
    if (params?.range) qs.set("range", params.range);
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<StudyTimeAnalyticsPayload>(
      `/api/student/analytics/study-time${suffix}`
    );
  },

  getAssessmentAnalytics: async (subject?: string): Promise<AssessmentAnalyticsPayload> => {
    if (isDemoDataModeActive()) {
      const ov = await localDataProvider.getAnalyticsOverview({ subject });
      return ov.assessments;
    }
    const qs = new URLSearchParams();
    if (subject && subject !== "all") qs.set("subject", subject);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<AssessmentAnalyticsPayload>(
      `/api/student/analytics/assessments${suffix}`
    );
  },

  getActivityAnalytics: async (subject?: string): Promise<ActivityAnalyticsPayload> => {
    if (isDemoDataModeActive()) {
      const ov = await localDataProvider.getAnalyticsOverview({ subject });
      return ov.activity;
    }
    const qs = new URLSearchParams();
    if (subject && subject !== "all") qs.set("subject", subject);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<ActivityAnalyticsPayload>(
      `/api/student/analytics/activity${suffix}`
    );
  },

  getKnowledgeMap: async (params?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<KnowledgeMapPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getKnowledgeMap(params);
    }
    const qs = new URLSearchParams();
    if (params?.curriculumId) qs.set("curriculumId", params.curriculumId);
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    if (params?.grade) qs.set("grade", String(params.grade));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<KnowledgeMapPayload>(`/api/student/knowledge-map${suffix}`);
  },

  getKnowledgeMapTopicDetail: async (
    topicId: string
  ): Promise<KnowledgeMapTopicDetailPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getKnowledgeMapTopicDetail(topicId);
    }
    return studentFetch<KnowledgeMapTopicDetailPayload>(
      `/api/student/knowledge-map/${encodeURIComponent(topicId)}`
    );
  },

  getLearningPath: async (curriculumId?: string): Promise<LearningPathPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getLearningPath(curriculumId);
    }
    const qs = new URLSearchParams();
    if (curriculumId) qs.set("curriculumId", curriculumId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<LearningPathPayload>(`/api/student/learning-path${suffix}`);
  },

  generateLearningPath: async (payload?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<LearningPathPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.generateLearningPath(payload);
    }
    return studentFetch<LearningPathPayload>("/api/student/learning-path/generate", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    });
  },

  regenerateLearningPath: async (payload?: {
    curriculumId?: string;
    subject?: string;
    grade?: number;
  }): Promise<LearningPathPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.generateLearningPath(payload);
    }
    return studentFetch<LearningPathPayload>("/api/student/learning-path/regenerate", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    });
  },

  updateLearningPathItemStatus: async (
    itemId: string,
    status: LearningPathItemStatus
  ): Promise<LearningPathStepItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.updateLearningPathItemStatus(itemId, status);
    }
    return studentFetch<LearningPathStepItem>(
      `/api/student/learning-path/items/${encodeURIComponent(itemId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
  },

  listDailyGoals: async (): Promise<DailyGoalsPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.listDailyGoals();
    }
    return studentFetch<DailyGoalsPayload>("/api/student/goals");
  },

  createDailyGoal: async (payload: {
    goalDate?: string;
    title: string;
    subject: string;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    targetMinutes: number;
    targetExercises?: number;
  }): Promise<DailyGoalItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.createDailyGoal(payload);
    }
    return studentFetch<DailyGoalItem>("/api/student/goals", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateDailyGoal: async (
    goalId: string,
    payload: {
      title?: string;
      subject?: string;
      targetMinutes?: number;
      completedMinutes?: number;
      targetExercises?: number;
      completedExercises?: number;
      status?: DailyGoalStatus;
    }
  ): Promise<DailyGoalItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.updateDailyGoal(goalId, payload);
    }
    return studentFetch<DailyGoalItem>(`/api/student/goals/${encodeURIComponent(goalId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteDailyGoal: async (goalId: string) => {
    if (isDemoDataModeActive()) {
      await localDataProvider.deleteDailyGoal(goalId);
      return { deletedId: goalId };
    }
    return studentFetch<{ deletedId: string }>(
      `/api/student/goals/${encodeURIComponent(goalId)}`,
      { method: "DELETE" }
    );
  },

  listAchievements: async (): Promise<AchievementsPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.listAchievements();
    }
    return studentFetch<AchievementsPayload>("/api/student/achievements");
  },

  listUnlockedAchievements: async () => {
    if (isDemoDataModeActive()) {
      const payload = await localDataProvider.listAchievements();
      return {
        unlockedCount: payload.unlockedCount,
        items: payload.items.filter((i) => i.isUnlocked),
      };
    }
    return studentFetch<{ unlockedCount: number; items: AchievementsPayload["items"] }>(
      "/api/student/achievements/unlocked"
    );
  },
};
