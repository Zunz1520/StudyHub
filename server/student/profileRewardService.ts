import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureUserProfileExists } from "../middleware/auth";
import { StudentHttpError } from "./validators";

export type ProfileRewardActivityType =
  | "pomodoro_focus"
  | "pomodoro_break"
  | "todo_complete"
  | "pet_feed"
  | "daily_checkin";

export interface ProfileRewardRule {
  xp: number;
  streakIncrement: number;
  cooldownMs: number;
  maxPerDay: number;
  eventTypeForAudit: "study_session_completed" | "goal_completed";
  labelVi: string;
}

export const PROFILE_REWARD_RULES: Record<
  ProfileRewardActivityType,
  ProfileRewardRule
> = {
  pomodoro_focus: {
    xp: 25,
    streakIncrement: 0,
    cooldownMs: 10 * 60 * 1000, // 10 minutes minimum between focus rewards
    maxPerDay: 16,
    eventTypeForAudit: "study_session_completed",
    labelVi: "phiên tập trung Pomodoro",
  },
  pomodoro_break: {
    xp: 5,
    streakIncrement: 0,
    cooldownMs: 3 * 60 * 1000, // 3 minutes minimum between break rewards
    maxPerDay: 16,
    eventTypeForAudit: "study_session_completed",
    labelVi: "phiên nghỉ Pomodoro",
  },
  todo_complete: {
    xp: 10,
    streakIncrement: 0,
    cooldownMs: 5 * 1000, // 5 seconds pacing + per-todo dedup
    maxPerDay: 20,
    eventTypeForAudit: "goal_completed",
    labelVi: "hoàn thành nhiệm vụ",
  },
  pet_feed: {
    xp: 15,
    streakIncrement: 0,
    cooldownMs: 10 * 60 * 1000, // 10 minutes cooldown against button/API spam
    maxPerDay: 6,
    eventTypeForAudit: "goal_completed",
    labelVi: "chăm sóc PomoPet",
  },
  daily_checkin: {
    xp: 15,
    streakIncrement: 1,
    cooldownMs: 0,
    maxPerDay: 1,
    eventTypeForAudit: "goal_completed",
    labelVi: "điểm danh hằng ngày",
  },
};

const FORBIDDEN_CLIENT_FIELDS = [
  "xp",
  "level",
  "current_streak",
  "pet_xp",
  "pet_level",
  "account_status",
  "status_reason",
  "status_updated_at",
  "updated_by",
  "user_id",
  "userId",
  "id",
  "timestamp",
  "occurred_at",
  "created_at",
  "updated_at",
];

const SAFE_KEY_REGEX = /^[a-zA-Z0-9:_-]{1,120}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory rate/dedup guards (supplemented by persistent `learning_activity_events` dedup when available)
const claimedDedupKeys = new Set<string>();
const lastRewardTimestampByUserActivity = new Map<string, number>();
const dailyCountByUserActivityDate = new Map<string, number>();

export function resetRewardTrackersForTest(): void {
  claimedDedupKeys.clear();
  lastRewardTimestampByUserActivity.clear();
  dailyCountByUserActivityDate.clear();
}

function getVietnamDateKey(now: Date = new Date()): string {
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return vnTime.toISOString().slice(0, 10);
}

function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const obj = error as { code?: unknown; message?: unknown };
  const code = typeof obj.code === "string" ? obj.code.trim() : "";
  const msg = typeof obj.message === "string" ? obj.message.toLowerCase() : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const obj = error as { code?: unknown; message?: unknown };
  const code = typeof obj.code === "string" ? obj.code.trim() : "";
  const msg = typeof obj.message === "string" ? obj.message.toLowerCase() : "";
  return code === "23505" || msg.includes("duplicate key");
}

export interface ValidatedProfileRewardInput {
  activityType: ProfileRewardActivityType;
  activityKey?: string;
  referenceId?: string;
}

export function validateProfileRewardInput(
  rawBody: unknown
): ValidatedProfileRewardInput {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new StudentHttpError(
      400,
      "VALIDATION_ERROR",
      "Payload hoạt động học tập phải là một đối tượng JSON hợp lệ."
    );
  }

  const body = rawBody as Record<string, unknown>;

  for (const forbidden of FORBIDDEN_CLIENT_FIELDS) {
    if (forbidden in body) {
      throw new StudentHttpError(
        400,
        "VALIDATION_ERROR",
        `Không được gửi trực tiếp trường '${forbidden}' từ trình duyệt; hệ thống tự xác minh trên máy chủ.`
      );
    }
  }

  const activityType =
    typeof body.activityType === "string" ? body.activityType.trim() : "";

  if (!(activityType in PROFILE_REWARD_RULES)) {
    throw new StudentHttpError(
      400,
      "VALIDATION_ERROR",
      "Loại hoạt động thưởng XP không hợp lệ."
    );
  }

  let activityKey: string | undefined;
  if (body.activityKey !== undefined && body.activityKey !== null) {
    if (
      typeof body.activityKey !== "string" ||
      !SAFE_KEY_REGEX.test(body.activityKey.trim())
    ) {
      throw new StudentHttpError(
        400,
        "VALIDATION_ERROR",
        "activityKey phải là chuỗi hợp lệ tối đa 120 ký tự."
      );
    }
    activityKey = body.activityKey.trim();
  }

  let referenceId: string | undefined;
  if (body.referenceId !== undefined && body.referenceId !== null) {
    if (
      typeof body.referenceId !== "string" ||
      !SAFE_KEY_REGEX.test(body.referenceId.trim())
    ) {
      throw new StudentHttpError(
        400,
        "VALIDATION_ERROR",
        "referenceId không hợp lệ."
      );
    }
    referenceId = body.referenceId.trim();
  }

  return {
    activityType: activityType as ProfileRewardActivityType,
    activityKey,
    referenceId,
  };
}

async function verifyTodoOwnershipAndCompletion(
  serviceClient: SupabaseClient,
  userId: string,
  referenceId: string
): Promise<void> {
  if (!UUID_REGEX.test(referenceId)) {
    return;
  }

  try {
    const { data, error } = await serviceClient
      .from("todos")
      .select("id, user_id, is_completed")
      .eq("id", referenceId)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error)) return;
      throw new StudentHttpError(
        500,
        "TODO_VERIFICATION_FAILED",
        "Không thể xác minh trạng thái nhiệm vụ trên máy chủ."
      );
    }

    if (!data) {
      // Client todo IDs might not yet be persisted in Supabase; ignore only if absent
      return;
    }

    if (data.user_id !== userId) {
      throw new StudentHttpError(
        403,
        "FORBIDDEN",
        "Bạn không có quyền nhận thưởng cho nhiệm vụ của người dùng khác."
      );
    }

    if (!data.is_completed) {
      throw new StudentHttpError(
        400,
        "VALIDATION_ERROR",
        "Nhiệm vụ chưa được đánh dấu hoàn thành."
      );
    }
  } catch (err) {
    if (err instanceof StudentHttpError) throw err;
    // Non-blocking when optional mock client doesn't implement `todos`
  }
}

async function checkPersistentDuplicateReward(
  serviceClient: SupabaseClient,
  userId: string,
  dedupKey: string
): Promise<boolean> {
  try {
    const { data, error } = await serviceClient
      .from("learning_activity_events")
      .select("id")
      .eq("user_id", userId)
      .eq("dedup_key", dedupKey)
      .maybeSingle();

    if (error) {
      return false;
    }
    return Boolean(data);
  } catch {
    return false;
  }
}

async function recordPersistentRewardEvent(
  serviceClient: SupabaseClient,
  params: {
    userId: string;
    activityType: ProfileRewardActivityType;
    dedupKey: string | null;
    referenceId?: string;
    xpGained: number;
  }
): Promise<"ok" | "duplicate"> {
  const rule = PROFILE_REWARD_RULES[params.activityType];
  try {
    const { error } = await serviceClient
      .from("learning_activity_events")
      .insert({
        user_id: params.userId,
        event_type: rule.eventTypeForAudit,
        reference_id: params.referenceId ?? null,
        duration_seconds: 0,
        dedup_key: params.dedupKey,
        occurred_at: new Date().toISOString(),
        metadata: {
          rewardActivityType: params.activityType,
          xpGained: params.xpGained,
        },
      });

    if (error) {
      if (isUniqueViolationError(error)) {
        return "duplicate";
      }
      // Missing relation or optional mock table: fall through safely
      return "ok";
    }
    return "ok";
  } catch {
    return "ok";
  }
}

export async function applyVerifiedProfileReward(
  serviceClient: SupabaseClient,
  authUser: {
    id: string;
    email: string | null;
    userMetadata: Record<string, unknown>;
  },
  inputOrType: ProfileRewardActivityType | ValidatedProfileRewardInput,
  nowMs: number = Date.now()
) {
  const input: ValidatedProfileRewardInput =
    typeof inputOrType === "string"
      ? { activityType: inputOrType }
      : inputOrType;

  const { activityType, activityKey, referenceId } = input;
  const rule = PROFILE_REWARD_RULES[activityType];

  await ensureUserProfileExists(serviceClient, authUser);

  const { data: current, error: readErr } = await serviceClient
    .from("profiles")
    .select(
      "id, email, full_name, avatar_url, xp, level, current_streak, pet_name, pet_xp, pet_level, account_status"
    )
    .eq("id", authUser.id)
    .single();

  if (readErr || !current) {
    throw (
      readErr ||
      new StudentHttpError(
        404,
        "PROFILE_NOT_FOUND",
        "Không tìm thấy hồ sơ học viên để cập nhật tiến độ."
      )
    );
  }

  if (
    current.account_status === "suspended" ||
    current.account_status === "locked"
  ) {
    throw new StudentHttpError(
      403,
      "ACCOUNT_DISABLED",
      "Tài khoản đang bị tạm khóa hoặc vô hiệu hóa nên không thể nhận thưởng."
    );
  }

  if (activityType === "todo_complete" && referenceId) {
    await verifyTodoOwnershipAndCompletion(serviceClient, authUser.id, referenceId);
  }

  const todayKey = getVietnamDateKey(new Date(nowMs));
  const effectiveDedupId =
    activityType === "daily_checkin"
      ? todayKey
      : activityType === "todo_complete" && referenceId
        ? referenceId
        : activityKey || null;

  const persistentDedupKey = effectiveDedupId
    ? `reward:${activityType}:${effectiveDedupId}`
    : null;
  const memoryDedupKey = persistentDedupKey
    ? `${authUser.id}:${persistentDedupKey}`
    : null;

  const stripInternalFields = (row: Record<string, any>) => {
    const { account_status: _ignored, ...publicProfile } = row;
    return publicProfile;
  };

  // 1. Duplicate-claim guard (same day check-in, same todo item, or same activityKey)
  if (memoryDedupKey && claimedDedupKeys.has(memoryDedupKey)) {
    return {
      levelUp: false,
      petLevelUp: false,
      xpGained: 0,
      alreadyRewarded: true,
      alreadyCheckedInToday: activityType === "daily_checkin",
      updatedProfile: stripInternalFields(current),
    };
  }

  if (persistentDedupKey) {
    const alreadyInDb = await checkPersistentDuplicateReward(
      serviceClient,
      authUser.id,
      persistentDedupKey
    );
    if (alreadyInDb) {
      if (memoryDedupKey) claimedDedupKeys.add(memoryDedupKey);
      return {
        levelUp: false,
        petLevelUp: false,
        xpGained: 0,
        alreadyRewarded: true,
        alreadyCheckedInToday: activityType === "daily_checkin",
        updatedProfile: stripInternalFields(current),
      };
    }
  }

  // 2. Daily cap guard (prevents continuous farming across a day)
  const dailyBucketKey = `${authUser.id}:${activityType}:${todayKey}`;
  const currentDailyCount = dailyCountByUserActivityDate.get(dailyBucketKey) ?? 0;
  if (currentDailyCount >= rule.maxPerDay) {
    if (activityType === "daily_checkin") {
      return {
        levelUp: false,
        petLevelUp: false,
        xpGained: 0,
        alreadyRewarded: true,
        alreadyCheckedInToday: true,
        updatedProfile: stripInternalFields(current),
      };
    }
    throw new StudentHttpError(
      429,
      "REWARD_RATE_LIMITED",
      `Bạn đã đạt giới hạn nhận thưởng trong ngày (${rule.maxPerDay} lần) cho hoạt động ${rule.labelVi}.`
    );
  }

  // 3. Per-activity cooldown guard (prevents rapid repeat API calls)
  const cooldownBucketKey = `${authUser.id}:${activityType}`;
  const lastAt = lastRewardTimestampByUserActivity.get(cooldownBucketKey);
  if (
    rule.cooldownMs > 0 &&
    typeof lastAt === "number" &&
    nowMs - lastAt < rule.cooldownMs
  ) {
    const waitSeconds = Math.max(
      1,
      Math.ceil((rule.cooldownMs - (nowMs - lastAt)) / 1000)
    );
    throw new StudentHttpError(
      429,
      "REWARD_RATE_LIMITED",
      `Vui lòng chờ ${waitSeconds} giây trước khi nhận thưởng tiếp cho hoạt động ${rule.labelVi}.`
    );
  }

  // 4. Persistent atomic dedup claim before updating XP (prevents race condition double-claims)
  if (persistentDedupKey) {
    const insertOutcome = await recordPersistentRewardEvent(serviceClient, {
      userId: authUser.id,
      activityType,
      dedupKey: persistentDedupKey,
      referenceId: referenceId ?? effectiveDedupId ?? undefined,
      xpGained: rule.xp,
    });
    if (insertOutcome === "duplicate") {
      if (memoryDedupKey) claimedDedupKeys.add(memoryDedupKey);
      return {
        levelUp: false,
        petLevelUp: false,
        xpGained: 0,
        alreadyRewarded: true,
        alreadyCheckedInToday: activityType === "daily_checkin",
        updatedProfile: stripInternalFields(current),
      };
    }
  }

  const gainedXp = rule.xp;
  const oldLevel = Number(current.level ?? 1);
  const nextXp = Math.max(0, Number(current.xp ?? 0) + gainedXp);
  const nextLevel = Math.floor(0.1 * Math.sqrt(nextXp)) + 1;
  const levelUp = nextLevel > oldLevel;

  let nextPetXp = Math.max(0, Number(current.pet_xp ?? 0) + gainedXp);
  let nextPetLevel = Math.max(1, Number(current.pet_level ?? 1));
  let petLevelUp = false;
  while (nextPetXp >= 100) {
    nextPetXp -= 100;
    nextPetLevel += 1;
    petLevelUp = true;
  }

  const nextStreak =
    Math.max(0, Number(current.current_streak ?? 0)) + rule.streakIncrement;

  const { data: updated, error: updateErr } = await serviceClient
    .from("profiles")
    .update({
      xp: nextXp,
      level: nextLevel,
      current_streak: nextStreak,
      pet_xp: nextPetXp,
      pet_level: nextPetLevel,
      updated_at: new Date(nowMs).toISOString(),
    })
    .eq("id", authUser.id)
    .select(
      "id, email, full_name, avatar_url, xp, level, current_streak, pet_name, pet_xp, pet_level"
    )
    .single();

  if (updateErr || !updated) {
    throw (
      updateErr ||
      new StudentHttpError(
        500,
        "PROFILE_UPDATE_FAILED",
        "Không thể cập nhật tiến độ học tập lên hồ sơ."
      )
    );
  }

  if (memoryDedupKey) {
    claimedDedupKeys.add(memoryDedupKey);
  }
  lastRewardTimestampByUserActivity.set(cooldownBucketKey, nowMs);
  dailyCountByUserActivityDate.set(dailyBucketKey, currentDailyCount + 1);

  return {
    levelUp,
    petLevelUp,
    xpGained: gainedXp,
    alreadyRewarded: false,
    alreadyCheckedInToday: false,
    updatedProfile: stripInternalFields(updated),
  };
}
