import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Response } from "express";
import {
  ensureUserProfileExists,
  extractBearerToken,
  requireRole,
  requireSupabaseAuth,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { createRateLimiter } from "../../middleware/rateLimit";
import {
  getAuthSessionController,
  upsertStudentProfileController,
} from "../controller";
import { validateStudentProfileUpsert } from "../validators";
import { validateGeminiPayload } from "../../../server";
import {
  applyVerifiedProfileReward,
  resetRewardTrackersForTest,
  validateProfileRewardInput,
} from "../../student/profileRewardService";
import { recordProfileRewardController } from "../../dashboard/controller";
import {
  getAssessmentDetail,
  getAssessmentResult,
  submitAssessmentAttempt,
} from "../assessmentService";
import { performHybridRetrieval } from "../../ai/hybridRetrieval";

function createMockResponse() {
  const state: {
    statusCode: number;
    body: any;
    headers: Record<string, string>;
  } = {
    statusCode: 200,
    body: null,
    headers: {},
  };

  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
    setHeader(name: string, value: string) {
      state.headers[name] = value;
      return this;
    },
  } as unknown as Response;

  return { res, state };
}

function assertBalancedSql(sql: string, fileName: string): void {
  let parenDepth = 0;
  let inSingleQuote = false;
  let inLineComment = false;
  let inDollarBlock = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1] ?? "";

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }

    if (!inSingleQuote && ch === "-" && next === "-") {
      inLineComment = true;
      i++;
      continue;
    }

    if (!inSingleQuote && ch === "$" && next === "$") {
      inDollarBlock = !inDollarBlock;
      i++;
      continue;
    }

    if (ch === "'" && !inDollarBlock) {
      if (inSingleQuote && next === "'") {
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      continue;
    }

    if (!inSingleQuote && !inDollarBlock) {
      if (ch === "(") parenDepth++;
      if (ch === ")") parenDepth--;
      assert.ok(parenDepth >= 0, `${fileName}: unmatched closing parenthesis at index ${i}`);
    }
  }

  assert.equal(inSingleQuote, false, `${fileName}: unclosed single quote`);
  assert.equal(inDollarBlock, false, `${fileName}: unclosed $$ dollar block`);
  assert.equal(parenDepth, 0, `${fileName}: unbalanced parentheses (${parenDepth})`);
}

async function testSqlSchemasAndRls(): Promise<void> {
  const rootDir = process.cwd();
  const baseSchema = fs.readFileSync(path.join(rootDir, "supabase_schema.sql"), "utf8");
  const mig001 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/001_knowledge_diagnosis.sql"),
    "utf8"
  );
  const mig002 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/002_studyhub2_profile_and_alignment.sql"),
    "utf8"
  );
  const mig003 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/003_phase2_db_integrity_and_security.sql"),
    "utf8"
  );
  const mig018 = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/018_ensure_public_profiles_and_schema_sync.sql"),
    "utf8"
  );

  assertBalancedSql(baseSchema, "supabase_schema.sql");
  assertBalancedSql(mig001, "001_knowledge_diagnosis.sql");
  assertBalancedSql(mig002, "002_studyhub2_profile_and_alignment.sql");
  assertBalancedSql(mig003, "003_phase2_db_integrity_and_security.sql");
  assertBalancedSql(mig018, "018_ensure_public_profiles_and_schema_sync.sql");

  const combinedMigrations = `${mig001}\n${mig002}\n${mig003}\n${mig018}`;

  const requiredTables = [
    "curricula",
    "knowledge_nodes",
    "questions",
    "question_options",
    "question_answer_keys",
    "assessments",
    "assessment_questions",
    "assessment_attempts",
    "student_answers",
    "diagnosis_reports",
    "knowledge_mastery",
    "student_learning_profiles",
    "user_roles",
  ];

  for (const table of requiredTables) {
    assert.match(
      combinedMigrations,
      new RegExp(`create table if not exists public\\.${table}\\b`, "i"),
      `Missing table definition for public.${table}`
    );
    assert.match(
      combinedMigrations,
      new RegExp(`alter table public\\.${table} enable row level security`, "i"),
      `Missing RLS enablement for public.${table}`
    );
    assert.match(
      combinedMigrations,
      new RegExp(`trg_${table}_updated_at`, "i"),
      `Missing updated_at trigger for public.${table}`
    );
  }

  // Official answer keys must remain isolated from anon and authenticated clients
  assert.match(
    mig003,
    /revoke all on table public\.question_answer_keys from anon/i
  );
  assert.match(
    mig003,
    /revoke all on table public\.question_answer_keys from authenticated/i
  );
  assert.doesNotMatch(
    combinedMigrations,
    /create\s+policy\s+"[^"]+"\s+on\s+public\.question_answer_keys\b/i,
    "question_answer_keys must not define client-facing RLS policies"
  );

  // Student private data isolation checks
  for (const privateTable of [
    "assessment_attempts",
    "student_answers",
    "diagnosis_reports",
    "knowledge_mastery",
    "student_learning_profiles",
  ]) {
    assert.match(
      combinedMigrations,
      new RegExp(`on public\\.${privateTable}[\\s\\S]*?auth\\.uid\\(\\)\\s*=\\s*user_id`, "i"),
      `${privateTable} must enforce auth.uid() = user_id`
    );
  }

  // Grading tamper protection on attempts and answers
  assert.match(mig001, /and score is null\s+and max_score is null/i);
  assert.match(mig001, /and is_correct is null\s+and points_earned is null/i);

  // Admin management policies on academic and question content
  for (const managedTable of [
    "curricula",
    "knowledge_nodes",
    "questions",
    "question_options",
    "assessments",
    "assessment_questions",
  ]) {
    assert.match(
      mig003,
      new RegExp(
        `on public\\.${managedTable}[\\s\\S]*?has_diagnosis_role\\(auth\\.uid\\(\\),\\s*array\\['admin'\\]\\)`,
        "i"
      ),
      `${managedTable} must require admin role for content management`
    );
  }

  // Profiles PII protection, privileged field trigger, signup trigger & safe backfill (003 + 018)
  assert.match(mig003, /drop policy if exists "Public profiles are viewable by everyone\." on public\.profiles/i);
  assert.match(mig003, /create policy "Users can view their own profile\."[\s\S]*?using \(auth\.uid\(\) = id\)/i);
  assert.match(mig003, /on conflict \(id\) do nothing/i);

  assert.match(mig018, /create table if not exists public\.profiles/i);
  assert.match(mig018, /references auth\.users\(id\) on delete cascade/i);
  assert.match(mig018, /add column if not exists created_at timestamptz/i);
  assert.match(mig018, /default now\(\)/i);
  assert.match(mig018, /alter table public\.profiles enable row level security/i);
  assert.match(mig018, /revoke all on table public\.profiles from anon/i);
  assert.match(mig018, /revoke delete on table public\.profiles from authenticated/i);
  assert.match(mig018, /grant all on table public\.profiles to service_role/i);
  assert.match(mig018, /create policy "Users can view their own profile\."[\s\S]*?using \(auth\.uid\(\) = id\)/i);
  assert.match(mig018, /create policy "Users can insert their own profile\."[\s\S]*?auth\.uid\(\) = id[\s\S]*?xp = 0[\s\S]*?level = 1[\s\S]*?current_streak = 0[\s\S]*?pet_xp = 0[\s\S]*?pet_level = 1[\s\S]*?account_status = 'active'/i);
  assert.match(mig018, /create policy "Users can update their own profile\."[\s\S]*?using \(auth\.uid\(\) = id\)/i);
  assert.match(mig018, /protect_profile_privileged_fields/i);
  for (const protectedCol of [
    "id",
    "created_at",
    "xp",
    "level",
    "current_streak",
    "pet_xp",
    "pet_level",
    "account_status",
    "status_reason",
    "status_updated_at",
    "updated_by",
  ]) {
    assert.match(
      mig018,
      new RegExp(`new\\.${protectedCol}\\s+is distinct from\\s+old\\.${protectedCol}`, "i"),
      `018 must protect column '${protectedCol}' in protect_profile_privileged_fields()`
    );
  }
  assert.match(mig018, /current_user in \('authenticated', 'anon'\)/i);
  assert.match(mig018, /banned_until > now\(\)/i);
  assert.match(mig018, /create trigger on_auth_user_created/i);
  assert.match(mig018, /create trigger on_auth_user_confirmed/i);
  assert.match(
    mig018,
    /handle_auth_user_confirmed[\s\S]*?new\.deleted_at is null[\s\S]*?new\.banned_until is null or new\.banned_until <= now\(\)[\s\S]*?account_status = 'pending'[\s\S]*?status_reason = 'Awaiting email or phone confirmation\.'/i
  );
  for (const notNullCol of ["xp", "level", "current_streak", "pet_xp", "pet_level"]) {
    assert.match(
      mig018,
      new RegExp(`alter column ${notNullCol} set default[\\s\\S]*?alter column ${notNullCol} set not null`, "i"),
      `018 must enforce DEFAULT + NOT NULL on '${notNullCol}'`
    );
  }
  assert.match(mig018, /where xp is null or xp < 0/i);
  assert.match(mig018, /profiles_pkey primary key \(id\)/i);
  assert.match(mig018, /profiles_id_fkey[\s\S]*?foreign key \(id\) references auth\.users\(id\) on delete cascade/i);
  assert.match(mig018, /profiles_updated_by_fkey[\s\S]*?foreign key \(updated_by\) references public\.profiles\(id\) on delete set null/i);
  assert.match(mig018, /on conflict \(id\) do nothing/i);
  assert.match(mig018, /notify pgrst,\s*'reload schema'/i);

  console.log("PASS: SQL schema structure, integrity triggers, and RLS policy checks");
}

async function testAuthMiddlewareAndRoleGuards(): Promise<void> {
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken("Basic abc"), null);
  assert.equal(extractBearerToken("Bearer "), null);
  assert.equal(extractBearerToken("Bearer tok_123"), "tok_123");

  // Unauthenticated request rejected with 401
  {
    const req = { headers: {} } as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    let nextCalled = false;
    await requireSupabaseAuth(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(state.statusCode, 401);
    assert.equal(state.body.error.code, "UNAUTHORIZED");
  }

  // Role guard rejects student and allows admin
  {
    const guard = requireRole("admin");

    const studentReq = {
      authUser: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "student@example.com",
        role: "authenticated",
        appRole: "student",
        userMetadata: {},
        accessToken: "token",
      },
    } as AuthenticatedRequest;
    const studentRes = createMockResponse();
    let studentNext = false;
    guard(studentReq, studentRes.res, () => {
      studentNext = true;
    });
    assert.equal(studentNext, false);
    assert.equal(studentRes.state.statusCode, 403);
    assert.equal(studentRes.state.body.error.code, "FORBIDDEN");

    const adminReq = {
      authUser: {
        id: "22222222-2222-4222-8222-222222222222",
        email: "admin@example.com",
        role: "authenticated",
        appRole: "admin",
        userMetadata: {},
        accessToken: "token",
      },
    } as AuthenticatedRequest;
    const adminRes = createMockResponse();
    let adminNext = false;
    guard(adminReq, adminRes.res, () => {
      adminNext = true;
    });
    assert.equal(adminNext, true);
    assert.equal(adminRes.state.statusCode, 200);
  }

  // Client-supplied user_id / userId must be rejected by validator
  assert.throws(
    () =>
      validateStudentProfileUpsert({
        user_id: "99999999-9999-4999-8999-999999999999",
        education_level: "high_school",
        current_grade: 10,
        preferred_curriculum_id: null,
        selected_subjects: ["Vật lý"],
        learning_goals: "",
      }),
    /Invalid student learning profile payload/
  );

  // /auth/me rejects client-supplied user_id query param
  {
    const req = {
      query: { user_id: "99999999-9999-4999-8999-999999999999" },
      authUser: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "student@example.com",
        role: "authenticated",
        appRole: "student",
        userMetadata: {},
        accessToken: "tok",
      },
      supabaseUserClient: {} as any,
    } as unknown as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    await getAuthSessionController(req, res);
    assert.equal(state.statusCode, 400);
    assert.equal(state.body.error.code, "VALIDATION_ERROR");
  }

  // ensureUserProfileExists preserves existing profiles without upserting over XP/streak
  {
    let upsertCalled = false;
    const fakeExistingClient = {
      from(table: string) {
        assert.equal(table, "profiles");
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: { id: "user-1" }, error: null };
                  },
                };
              },
            };
          },
          upsert() {
            upsertCalled = true;
            return Promise.resolve({ error: null });
          },
        };
      },
    } as any;

    await ensureUserProfileExists(fakeExistingClient, {
      id: "user-1",
      email: "a@b.com",
      userMetadata: {},
    });
    assert.equal(upsertCalled, false, "Existing profile must not be overwritten");
  }

  // ensureUserProfileExists creates missing profile with ignoreDuplicates and never sets admin role
  {
    let capturedRow: Record<string, unknown> | null = null;
    let capturedOpts: Record<string, unknown> | null = null;
    const fakeMissingClient = {
      from(table: string) {
        assert.equal(table, "profiles");
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: null, error: null };
                  },
                };
              },
            };
          },
          async upsert(row: Record<string, unknown>, opts: Record<string, unknown>) {
            capturedRow = row;
            capturedOpts = opts;
            return { error: null };
          },
        };
      },
    } as any;

    await ensureUserProfileExists(fakeMissingClient, {
      id: "user-new-1",
      email: "new@example.com",
      userMetadata: { full_name: "Nguyễn Văn A" },
    });
    assert.ok(capturedRow);
    assert.equal(capturedRow.id, "user-new-1");
    assert.equal(capturedRow.account_status, "active");
    assert.equal((capturedRow as any).role, undefined);
    assert.deepEqual(capturedOpts, { onConflict: "id", ignoreDuplicates: true });
  }

  // Missing public.profiles (PGRST205 schema cache error) returns 503 SCHEMA_NOT_READY on /api/auth/me
  {
    const req = {
      query: {},
      authUser: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "student@example.com",
        role: "authenticated",
        appRole: "student",
        userMetadata: {},
        accessToken: "tok",
      },
      supabaseUserClient: {
        from() {
          return {
            select() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return {
                        data: null,
                        error: {
                          code: "PGRST205",
                          message: "Could not find the table 'public.profiles' in the schema cache",
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      } as any,
    } as unknown as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    await getAuthSessionController(req, res);
    assert.equal(state.statusCode, 503);
    assert.equal(state.body.error.code, "SCHEMA_NOT_READY");
  }

  // upsertStudentProfileController derives user_id strictly from verified req.authUser.id
  {
    let writtenUserId: string | null = null;
    const fakeSupabase = {
      from(table: string) {
        if (table === "profiles") {
          return {
            select() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return { data: { id: "verified-token-uid" }, error: null };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === "student_learning_profiles") {
          return {
            upsert(row: Record<string, unknown>) {
              writtenUserId = String(row.user_id);
              return {
                select() {
                  return {
                    async single() {
                      return { data: row, error: null };
                    },
                  };
                },
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    } as any;

    const req = {
      body: {
        education_level: "high_school",
        current_grade: 10,
        preferred_curriculum_id: null,
        selected_subjects: ["Vật lý"],
        learning_goals: "Ôn tập chương Động học",
      },
      authUser: {
        id: "verified-token-uid",
        email: "student@example.com",
        role: "authenticated",
        appRole: "student",
        userMetadata: {},
        accessToken: "tok",
      },
      supabaseUserClient: fakeSupabase,
    } as unknown as AuthenticatedRequest;

    const { res, state } = createMockResponse();
    await upsertStudentProfileController(req, res);
    assert.equal(state.statusCode, 200);
    assert.equal(writtenUserId, "verified-token-uid");
  }

  console.log("PASS: Auth middleware, role guards, token-derived identity, and profile preservation");
}

async function testRateLimiterAndGeminiValidation(): Promise<void> {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    keyPrefix: "test",
  });

  for (let i = 0; i < 2; i++) {
    const req = {
      authUser: { id: "user-rl" },
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as unknown as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    let passed = false;
    limiter(req, res, () => {
      passed = true;
    });
    assert.equal(passed, true);
    assert.equal(state.statusCode, 200);
  }

  {
    const req = {
      authUser: { id: "user-rl" },
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as unknown as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    let passed = false;
    limiter(req, res, () => {
      passed = true;
    });
    assert.equal(passed, false);
    assert.equal(state.statusCode, 429);
    assert.equal(state.body.error.code, "RATE_LIMIT_EXCEEDED");
    assert.ok(state.headers["Retry-After"]);
  }

  assert.throws(
    () =>
      validateGeminiPayload({
        prompt: "Test",
        imageBase64: "abc",
        imageMimeType: "image/svg+xml",
      }),
    /VALIDATION_ERROR/
  );

  const okGemini = validateGeminiPayload({
    prompt: "Giải thích định luật II Newton",
    history: [{ role: "user", content: "Chào" }],
  });
  assert.equal(okGemini.prompt, "Giải thích định luật II Newton");
  assert.equal(okGemini.history.length, 1);

  console.log("PASS: Rate limiter and Gemini input validation checks");
}

async function testProfileRewardSecurity(): Promise<void> {
  resetRewardTrackersForTest();

  // Reject any client-supplied XP/level/streak/timestamp/account_status fields
  for (const field of [
    "xp",
    "level",
    "current_streak",
    "pet_xp",
    "pet_level",
    "account_status",
    "user_id",
    "timestamp",
    "occurred_at",
  ]) {
    assert.throws(
      () => validateProfileRewardInput({ activityType: "pet_feed", [field]: 9999 }),
      /Không được gửi trực tiếp trường/
    );
  }

  assert.throws(
    () => validateProfileRewardInput({ activityType: "hack_xp" }),
    /không hợp lệ/
  );

  assert.deepEqual(
    validateProfileRewardInput({
      activityType: "pomodoro_focus",
      activityKey: "pomodoro-session-1",
    }),
    {
      activityType: "pomodoro_focus",
      activityKey: "pomodoro-session-1",
      referenceId: undefined,
    }
  );

  // Server computes XP/level/pet_xp/pet_level/streak authoritatively
  let storedRow: Record<string, any> = {
    id: "student-reward-1",
    email: "student@example.com",
    full_name: "Nguyễn An",
    avatar_url: "",
    xp: 90,
    level: 1,
    current_streak: 2,
    pet_name: "Pomo",
    pet_xp: 90,
    pet_level: 1,
    account_status: "active",
  };

  const mockTodos: Record<string, { id: string; user_id: string; is_completed: boolean }> = {
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa": {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      user_id: "student-reward-1",
      is_completed: true,
    },
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb": {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      user_id: "other-student-999",
      is_completed: true,
    },
  };

  const persistedDedupKeys = new Set<string>();

  const mockServiceClient = {
    from(table: string) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: { id: storedRow.id }, error: null };
                  },
                  async single() {
                    return { data: { ...storedRow }, error: null };
                  },
                };
              },
            };
          },
          update(patch: Record<string, any>) {
            return {
              eq() {
                return {
                  select() {
                    return {
                      async single() {
                        storedRow = { ...storedRow, ...patch };
                        return { data: { ...storedRow }, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "todos") {
        return {
          select() {
            return {
              eq(_col: string, todoId: string) {
                return {
                  async maybeSingle() {
                    return { data: mockTodos[todoId] ?? null, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "learning_activity_events") {
        return {
          select() {
            const filters: Record<string, string> = {};
            const chain: any = {
              eq(col: string, val: string) {
                filters[col] = val;
                return chain;
              },
              async maybeSingle() {
                const key = `${filters.user_id}:${filters.dedup_key}`;
                return {
                  data: persistedDedupKeys.has(key) ? { id: key } : null,
                  error: null,
                };
              },
            };
            return chain;
          },
          async insert(row: Record<string, any>) {
            const key = `${row.user_id}:${row.dedup_key}`;
            if (row.dedup_key && persistedDedupKeys.has(key)) {
              return { error: { code: "23505", message: "duplicate key value violates unique constraint" } };
            }
            if (row.dedup_key) {
              persistedDedupKeys.add(key);
            }
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  } as any;

  const baseNow = Date.parse("2026-12-10T03:00:00.000Z");

  const reward1 = await applyVerifiedProfileReward(
    mockServiceClient,
    { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
    "daily_checkin",
    baseNow
  );
  assert.equal(reward1.xpGained, 15);
  assert.equal(reward1.alreadyCheckedInToday, false);
  assert.equal(reward1.petLevelUp, true);
  assert.equal(reward1.updatedProfile.xp, 105);
  assert.equal(reward1.updatedProfile.level, 2);
  assert.equal(reward1.updatedProfile.pet_xp, 5);
  assert.equal(reward1.updatedProfile.pet_level, 2);
  assert.equal(reward1.updatedProfile.current_streak, 3);
  assert.equal((reward1.updatedProfile as any).account_status, undefined);

  // Repeat daily_checkin on the same day is idempotent (no duplicate streak/XP)
  const reward2 = await applyVerifiedProfileReward(
    mockServiceClient,
    { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
    "daily_checkin",
    baseNow + 60_000
  );
  assert.equal(reward2.alreadyCheckedInToday, true);
  assert.equal(reward2.alreadyRewarded, true);
  assert.equal(reward2.xpGained, 0);
  assert.equal(reward2.updatedProfile.current_streak, 3);

  // todo_complete grants +10 XP once per referenceId, and ignores duplicate claims (even across memory reset)
  const todoReward1 = await applyVerifiedProfileReward(
    mockServiceClient,
    { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
    {
      activityType: "todo_complete",
      referenceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      activityKey: "todo-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
    baseNow + 120_000
  );
  assert.equal(todoReward1.xpGained, 10);
  assert.equal(todoReward1.alreadyRewarded, false);
  assert.equal(todoReward1.updatedProfile.xp, 115);

  const todoRewardDup = await applyVerifiedProfileReward(
    mockServiceClient,
    { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
    {
      activityType: "todo_complete",
      referenceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      activityKey: "todo-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
    baseNow + 130_000
  );
  assert.equal(todoRewardDup.xpGained, 0);
  assert.equal(todoRewardDup.alreadyRewarded, true);
  assert.equal(todoRewardDup.updatedProfile.xp, 115);

  // Cross-user todo reward attempt is blocked with 403 FORBIDDEN
  await assert.rejects(
    () =>
      applyVerifiedProfileReward(
        mockServiceClient,
        { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
        {
          activityType: "todo_complete",
          referenceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        },
        baseNow + 140_000
      ),
    (err: any) => err?.statusCode === 403 && err?.code === "FORBIDDEN"
  );

  // pet_feed enforces 10-minute cooldown against continuous XP farming
  const pet1 = await applyVerifiedProfileReward(
    mockServiceClient,
    { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
    "pet_feed",
    baseNow + 200_000
  );
  assert.equal(pet1.xpGained, 15);
  assert.equal(pet1.updatedProfile.xp, 130);

  await assert.rejects(
    () =>
      applyVerifiedProfileReward(
        mockServiceClient,
        { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
        "pet_feed",
        baseNow + 230_000
      ),
    (err: any) => err?.statusCode === 429 && err?.code === "REWARD_RATE_LIMITED"
  );

  // Suspended accounts are rejected from claiming rewards
  storedRow.account_status = "suspended";
  await assert.rejects(
    () =>
      applyVerifiedProfileReward(
        mockServiceClient,
        { id: "student-reward-1", email: "student@example.com", userMetadata: {} },
        "pomodoro_focus",
        baseNow + 900_000
      ),
    (err: any) => err?.statusCode === 403 && err?.code === "ACCOUNT_DISABLED"
  );
  storedRow.account_status = "active";

  // Without SUPABASE_SERVICE_ROLE_KEY, controller rejects cleanly (503) without bypassing RLS
  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const req = {
      body: { activityType: "pet_feed" },
      authUser: {
        id: "student-reward-1",
        email: "student@example.com",
        role: "authenticated",
        appRole: "student",
        userMetadata: {},
        accessToken: "tok",
      },
      supabaseUserClient: {} as any,
    } as unknown as AuthenticatedRequest;
    const { res, state } = createMockResponse();
    await recordProfileRewardController(req, res);
    assert.equal(state.statusCode, 503);
    assert.equal(state.body.error.code, "SERVICE_ROLE_REQUIRED");
  } finally {
    if (prevServiceKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
    }
  }

  console.log("PASS: Server-authoritative profile reward validation and anti-farming checks");
}

async function testPreDeploymentMigrationHardeningAndGrading(): Promise<void> {
  const rootDir = process.cwd();
  const migrationsDir = path.join(rootDir, "supabase/migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  assert.ok(migrationFiles.length >= 18, "Expected migrations 001 through 018");
  assert.equal(
    migrationFiles[migrationFiles.length - 1],
    "018_ensure_public_profiles_and_schema_sync.sql",
    "Migration 018 must remain the final migration after 001-017"
  );

  const migContents = new Map<string, string>();
  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    assertBalancedSql(sql, file);
    migContents.set(file, sql);
  }

  // 1. Migration 005: v_l24 lookup & IF NOT FOUND guards for FK variables
  const mig005 = migContents.get("005_seed_physics10_kntt.sql")!;
  assert.match(
    mig005,
    /select id into v_l24 from public\.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B24';\s*if not found then raise exception/i
  );
  assert.match(mig005, /\(v_l24,\s*v_c_power,\s*'primary'\)/i);
  for (const code of [
    "VL10-CH1",
    "VL10-CH4",
    "VL10-B23",
    "VL10-B24",
    "VL10-B31",
    "VL10-B03-T1",
    "VL10-B32-T1",
    "CON-VL10-POWER",
    "SKL-VL10-CONS",
  ]) {
    assert.match(
      mig005,
      new RegExp(`code = '${code}';\\s*if not found then raise exception`, "i"),
      `Migration 005 must assert IF NOT FOUND for ${code}`
    );
  }

  // 2. Migration 011: get_question_answer_keys locked to service_role with search_path = ''
  const mig011 = migContents.get("011_knowledge_diagnosis_sprint4.sql")!;
  assert.match(
    mig011,
    /create or replace function public\.get_question_answer_keys[\s\S]*?security definer\s+set search_path = ''/i
  );
  assert.match(mig011, /from public\.question_answer_keys kak/i);
  assert.match(
    mig011,
    /revoke all on function public\.get_question_answer_keys\(uuid\[\]\) from public, anon, authenticated;/i
  );
  assert.match(
    mig011,
    /grant execute on function public\.get_question_answer_keys\(uuid\[\]\) to service_role;/i
  );

  // 3. Migrations 010, 013, 017: SECURITY DEFINER hardening, extensions.<=>, storage_permission, approved MC seed
  const mig010 = migContents.get("010_hybrid_rag_pgvector.sql")!;
  const mig013 = migContents.get("013_admin_rbac_audit_sprint6.sql")!;
  const mig017 = migContents.get("017_multi_subject_ingestion_rag.sql")!;

  for (const [label, sql] of [
    ["010", mig010],
    ["013", mig013],
    ["017", mig017],
  ] as const) {
    assert.match(
      sql,
      /create or replace function public\.match_document_chunks[\s\S]*?security definer\s+set search_path = ''/i,
      `${label} match_document_chunks must set search_path = ''`
    );
    assert.match(
      sql,
      /operator\(extensions\.<=>\)/i,
      `${label} match_document_chunks must schema-qualify pgvector <=> operator`
    );
    assert.doesNotMatch(
      sql.slice(sql.indexOf("create or replace function public.match_document_chunks")),
      /dc\.embedding\s*<=>\s*query_embedding/i,
      `${label} match_document_chunks must not use unqualified <=>`
    );
    assert.match(
      sql,
      /revoke all on function public\.match_document_chunks\([\s\S]*?\) from public, anon;/i,
      `${label} match_document_chunks must revoke PUBLIC and anon`
    );
    assert.match(
      sql,
      /grant execute on function public\.match_document_chunks\([\s\S]*?\) to authenticated, service_role;/i,
      `${label} match_document_chunks must grant execute to authenticated, service_role`
    );
  }

  assert.match(mig017, /and dp\.verification_status = 'approved'/i);
  assert.match(mig017, /and dp\.storage_permission = true/i);
  assert.match(mig017, /and dp\.ai_processing_permission = true/i);
  assert.match(mig017, /and dc\.content_mode = 'AUTHORIZED_CONTENT'/i);
  assert.match(mig017, /and d\.content_mode = 'AUTHORIZED_CONTENT'/i);
  assert.match(
    mig017,
    /create or replace function public\.seed_studyhub_mc_question[\s\S]*?set search_path = ''[\s\S]*?is_published, review_status[\s\S]*?true, 'approved'/i
  );
  assert.match(
    mig017,
    /revoke all on function public\.seed_studyhub_mc_question\([\s\S]*?\) from public, anon, authenticated;/i
  );

  // 4. assessmentService uses service_role client for grading & NEVER calls answer-key RPC on student client
  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    let userRpcCalled = false;
    const mockUserClient = {
      async rpc() {
        userRpcCalled = true;
        return { data: [], error: null };
      },
      from(table: string) {
        if (table === "assessment_attempts") {
          return {
            select() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return {
                        data: {
                          id: "att-1",
                          assessment_id: "ass-1",
                          user_id: "student-1",
                          status: "in_progress",
                          started_at: new Date(Date.now() - 30_000).toISOString(),
                        },
                        error: null,
                      };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === "assessments") {
          return {
            select() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return { data: { id: "ass-1", curriculum_id: "curr-1" }, error: null };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === "assessment_questions") {
          return {
            select() {
              return {
                eq: async () => ({
                  data: [{ question_id: "q-1", points: 2 }],
                  error: null,
                }),
              };
            },
          };
        }
        if (table === "questions") {
          return {
            select() {
              return {
                in: async () => ({
                  data: [{ id: "q-1", knowledge_node_id: "node-1" }],
                  error: null,
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected user table access: ${table}`);
      },
    } as any;

    await assert.rejects(
      () =>
        submitAssessmentAttempt(mockUserClient, "att-1", "student-1", [
          { questionId: "q-1", selectedOptionId: "opt-a" },
        ]),
      (err: any) => err?.statusCode === 503 && err?.code === "SERVICE_ROLE_REQUIRED"
    );
    assert.equal(userRpcCalled, false, "Must NEVER invoke get_question_answer_keys with user client");

    const serviceRpcCalls: string[] = [];
    const writtenTables: string[] = [];
    const mockServiceClient = {
      async rpc(fnName: string) {
        serviceRpcCalls.push(fnName);
        return {
          data: [{ question_id: "q-1", correct_option_id: "opt-a", explanation: "OK" }],
          error: null,
        };
      },
      from(table: string) {
        writtenTables.push(table);
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle: async () => ({ data: null, error: null }),
          upsert: async () => ({ error: null }),
          insert: async () => ({ error: null }),
          update() {
            return { eq: async () => ({ error: null }) };
          },
        };
      },
    } as any;

    const graded = await submitAssessmentAttempt(
      mockUserClient,
      "att-1",
      "student-1",
      [{ questionId: "q-1", selectedOptionId: "opt-a" }],
      mockServiceClient
    );
    assert.equal(userRpcCalled, false);
    assert.deepEqual(serviceRpcCalls, ["get_question_answer_keys"]);
    assert.equal(graded.score, 2);
    assert.equal(graded.maxScore, 2);
    assert.equal((graded as any).correct_option_id, undefined);
    assert.equal((graded as any).answerKeys, undefined);
    assert.ok(writtenTables.includes("student_answers"));
    assert.ok(writtenTables.includes("assessment_attempts"));
    assert.ok(writtenTables.includes("knowledge_mastery"));
    assert.ok(writtenTables.includes("diagnosis_reports"));

    // Also verify getAssessmentDetail and getAssessmentResult never touch answer keys
    const readTables: string[] = [];
    const mockDetailClient = {
      from(table: string) {
        readTables.push(table);
        if (table === "assessments") {
          return {
            select() {
              return {
                eq() {
                  return this;
                },
                maybeSingle: async () => ({ data: { id: "ass-1", title: "Test" }, error: null }),
              };
            },
          };
        }
        if (table === "assessment_attempts") {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: { id: "att-1", user_id: "student-1", score: 2 },
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        }
        return {
          select() {
            return {
              eq() {
                return {
                  order: async () => ({ data: [], error: null }),
                  maybeSingle: async () => ({ data: null, error: null }),
                  then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
                };
              },
            };
          },
        };
      },
    } as any;

    await getAssessmentDetail(mockDetailClient, "ass-1");
    await getAssessmentResult(mockDetailClient, "att-1", "student-1");
    assert.ok(!readTables.includes("question_answer_keys"));
  } finally {
    if (prevServiceKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
    }
  }

  // 5. Hybrid RAG FTS fallback must block documents lacking storage_permission === true
  const mockMissingStorageClient = {
    async rpc() {
      return { data: [], error: null };
    },
    from(table: string) {
      const chain: any = {
        select() {
          return chain;
        },
        eq() {
          return chain;
        },
        in() {
          return chain;
        },
        textSearch() {
          return chain;
        },
        limit: async () => {
          if (table === "document_chunks") {
            return {
              data: [
                {
                  id: "chunk-1",
                  document_id: "doc-no-storage",
                  content: "Nội dung chưa được cấp quyền lưu trữ.",
                  content_mode: "AUTHORIZED_CONTENT",
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        then(resolve: any) {
          if (table === "documents") {
            return Promise.resolve({
              data: [
                {
                  id: "doc-no-storage",
                  title: "No Storage Doc",
                  subject: "Vật lý",
                  grade: 10,
                  content_mode: "AUTHORIZED_CONTENT",
                  permission_status: "approved",
                  processing_status: "ready",
                  permissions: {
                    ai_processing_permission: true,
                    storage_permission: false,
                    verification_status: "approved",
                  },
                },
              ],
              error: null,
            }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return chain;
    },
  } as any;

  const retrievedWithoutStoragePerm = await performHybridRetrieval(mockMissingStorageClient, {
    queryText: "Vật lý",
    context: { subject: "Vật lý", grade: 10 },
  });
  assert.equal(retrievedWithoutStoragePerm.length, 0);

  console.log("PASS: Pre-deployment SQL hardening, 005 v_l24 seed check, answer-key isolation & RAG storage_permission checks");
}

async function main(): Promise<void> {
  await testSqlSchemasAndRls();
  await testAuthMiddlewareAndRoleGuards();
  await testRateLimiterAndGeminiValidation();
  await testProfileRewardSecurity();
  await testPreDeploymentMigrationHardeningAndGrading();
  console.log("ALL PHASE 2 VERIFICATION TESTS PASSED");
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
