import assert from "node:assert/strict";
import {
  classifySupabaseKeyType,
  createUserScopedSupabaseClient,
  isDemoModeEnvironmentAllowed,
  requireRole,
  requireSupabaseAuth,
  requireSupabaseAuthIfConfigured,
  validateSupabaseServerEnv,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import {
  classifyClientSupabaseKey,
  getScopedLocalStorageKey,
  isDemoAuthAllowed,
  validateSupabaseClientEnv,
} from "../../../src/lib/supabase";

function buildTestJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.test-signature`;
}

function createMockResponse() {
  const res: {
    statusCode: number;
    body: any;
    status: (code: number) => typeof res;
    json: (payload: any) => typeof res;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function runTests() {
  const validAnonJwt = buildTestJwt({ role: "anon", ref: "demo-proj" });
  const otherAnonJwtSameRef = buildTestJwt({ role: "anon", ref: "demo-proj", iat: 1700000001 });
  const wrongProjectAnonJwt = buildTestJwt({ role: "anon", ref: "other-proj" });
  const validServiceJwt = buildTestJwt({ role: "service_role", ref: "demo-proj" });
  const validPublishable = "sb_publishable_studyhub_test_public_key_12345";
  const validPublishableAlt = "sb_publishable_studyhub_test_public_key_67890";
  const validSecret = "sb_secret_studyhub_test_server_key_67890";

  // 1. Server env validation — completely empty or placeholders -> unconfigured cleanly
  {
    const res = validateSupabaseServerEnv({});
    assert.equal(res.configured, false);
    assert.equal(res.partialOrMalformed, false);
    assert.equal(res.configurationError, null);
    assert.equal(res.serverAnonKeyType, "missing");
    assert.equal(res.viteAnonKeyType, "missing");

    const placeholderRes = validateSupabaseServerEnv({
      SUPABASE_URL: "https://your-supabase-project.supabase.co",
      SUPABASE_ANON_KEY: "your-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "your-service-role-key",
    });
    assert.equal(placeholderRes.configured, false);
    assert.equal(placeholderRes.partialOrMalformed, false);
  }

  // 2. Server env validation — legacy JWT anon + service_role
  {
    const res = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validAnonJwt,
      VITE_SUPABASE_ANON_KEY: validAnonJwt,
      SUPABASE_SERVICE_ROLE_KEY: validServiceJwt,
    });
    assert.equal(res.configured, true);
    assert.equal(res.partialOrMalformed, false);
    assert.equal(res.hasValidUrl, true);
    assert.equal(res.hasValidAnonKey, true);
    assert.equal(res.hasValidServiceKey, true);
    assert.equal(res.serverAnonKeyType, "jwt_anon");
    assert.equal(res.viteAnonKeyType, "jwt_anon");
    assert.equal(res.serviceKeyType, "jwt_service_role");
    assert.equal(res.urlsMatch, true);
    assert.equal(res.supportedByBackendClient, true);
    assert.equal(res.configurationError, null);
  }

  // 3. Server env validation — modern sb_publishable_ + sb_secret_
  {
    assert.equal(classifySupabaseKeyType(validPublishable), "publishable");
    assert.equal(classifySupabaseKeyType(validSecret), "secret");
    assert.equal(classifySupabaseKeyType(validAnonJwt), "jwt_anon");
    assert.equal(classifySupabaseKeyType(validServiceJwt), "jwt_service_role");
    assert.equal(classifySupabaseKeyType("sb_publishable_"), "unknown");
    assert.equal(classifySupabaseKeyType("sb_secret_"), "unknown");

    const res = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validPublishable,
      VITE_SUPABASE_ANON_KEY: validPublishable,
      SUPABASE_SERVICE_ROLE_KEY: validSecret,
    });
    assert.equal(res.configured, true);
    assert.equal(res.partialOrMalformed, false);
    assert.equal(res.hasValidAnonKey, true);
    assert.equal(res.hasValidServiceKey, true);
    assert.equal(res.supportedByBackendClient, true);
  }

  // 3b. Mixed public key formats for the SAME project (sb_publishable_ + legacy anon JWT) MUST succeed
  {
    const mixedClientPubServerJwt = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validAnonJwt,
      VITE_SUPABASE_ANON_KEY: validPublishable,
      SUPABASE_SERVICE_ROLE_KEY: validServiceJwt,
    });
    assert.equal(mixedClientPubServerJwt.configured, true);
    assert.equal(mixedClientPubServerJwt.partialOrMalformed, false);
    assert.equal(mixedClientPubServerJwt.serverAnonKeyType, "jwt_anon");
    assert.equal(mixedClientPubServerJwt.viteAnonKeyType, "publishable");
    assert.equal(mixedClientPubServerJwt.supportedByBackendClient, true);
    assert.equal(mixedClientPubServerJwt.configurationError, null);

    const mixedClientJwtServerPub = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validPublishable,
      VITE_SUPABASE_ANON_KEY: validAnonJwt,
      SUPABASE_SERVICE_ROLE_KEY: validSecret,
    });
    assert.equal(mixedClientJwtServerPub.configured, true);
    assert.equal(mixedClientJwtServerPub.partialOrMalformed, false);
    assert.equal(mixedClientJwtServerPub.serverAnonKeyType, "publishable");
    assert.equal(mixedClientJwtServerPub.viteAnonKeyType, "jwt_anon");
    assert.equal(mixedClientJwtServerPub.serviceKeyType, "secret");

    const twoPublishableKeys = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validPublishable,
      VITE_SUPABASE_ANON_KEY: validPublishableAlt,
      SUPABASE_SERVICE_ROLE_KEY: validSecret,
    });
    assert.equal(twoPublishableKeys.configured, true);
    assert.equal(twoPublishableKeys.partialOrMalformed, false);
  }

  // 3c. Legacy anon JWT mismatch (when BOTH are jwt_anon) and JWT project ref mismatch MUST fail
  {
    const legacyMismatch = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validAnonJwt,
      VITE_SUPABASE_ANON_KEY: otherAnonJwtSameRef,
    });
    assert.equal(legacyMismatch.configured, false);
    assert.equal(legacyMismatch.partialOrMalformed, true);
    assert.ok(legacyMismatch.configurationError?.includes("legacy anon JWT"));

    const wrongRef = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: wrongProjectAnonJwt,
      VITE_SUPABASE_ANON_KEY: validPublishable,
    });
    assert.equal(wrongRef.configured, false);
    assert.equal(wrongRef.partialOrMalformed, true);
    assert.ok(wrongRef.configurationError?.includes("project"));
  }

  // 4. Reject secret/service_role key inside *_ANON_KEY
  {
    const res = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validSecret,
      VITE_SUPABASE_ANON_KEY: validSecret,
      SUPABASE_SERVICE_ROLE_KEY: validSecret,
    });
    assert.equal(res.configured, false);
    assert.equal(res.partialOrMalformed, true);
    assert.ok(res.configurationError && res.configurationError.length > 0);
  }

  // 5. Reject public key inside SUPABASE_SERVICE_ROLE_KEY
  {
    const res = validateSupabaseServerEnv({
      SUPABASE_URL: "https://demo-proj.supabase.co",
      VITE_SUPABASE_URL: "https://demo-proj.supabase.co",
      SUPABASE_ANON_KEY: validPublishable,
      VITE_SUPABASE_ANON_KEY: validPublishable,
      SUPABASE_SERVICE_ROLE_KEY: validPublishable,
    });
    assert.equal(res.configured, false);
    assert.equal(res.partialOrMalformed, true);
    assert.ok(res.configurationError?.includes("SUPABASE_SERVICE_ROLE_KEY"));
  }

  // 6. Reject partial / mismatched client & server env
  {
    const mismatchUrl = validateSupabaseServerEnv({
      SUPABASE_URL: "https://proj-a.supabase.co",
      VITE_SUPABASE_URL: "https://proj-b.supabase.co",
      SUPABASE_ANON_KEY: validPublishable,
      VITE_SUPABASE_ANON_KEY: validPublishable,
    });
    assert.equal(mismatchUrl.configured, false);
    assert.equal(mismatchUrl.partialOrMalformed, true);
    assert.equal(mismatchUrl.urlsMatch, false);

    const onlyService = validateSupabaseServerEnv({
      SUPABASE_URL: "https://proj-a.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: validSecret,
    });
    assert.equal(onlyService.configured, false);
    assert.equal(onlyService.partialOrMalformed, true);
  }

  // 7. Client env validation
  {
    assert.equal(classifyClientSupabaseKey(validPublishable), "publishable");
    assert.equal(classifyClientSupabaseKey(validAnonJwt), "jwt_anon");
    assert.equal(classifyClientSupabaseKey("sb_publishable_"), "unknown");

    const emptyClient = validateSupabaseClientEnv("", "");
    assert.equal(emptyClient.configured, false);
    assert.equal(emptyClient.partialOrInvalid, false);
    assert.equal(emptyClient.keyType, "missing");

    const validClient = validateSupabaseClientEnv(
      "https://demo-proj.supabase.co",
      validPublishable
    );
    assert.equal(validClient.configured, true);
    assert.equal(validClient.partialOrInvalid, false);
    assert.equal(validClient.keyType, "publishable");

    const wrongRefClient = validateSupabaseClientEnv(
      "https://demo-proj.supabase.co",
      wrongProjectAnonJwt
    );
    assert.equal(wrongRefClient.configured, false);
    assert.equal(wrongRefClient.partialOrInvalid, true);

    const leakedSecretClient = validateSupabaseClientEnv(
      "https://demo-proj.supabase.co",
      validServiceJwt
    );
    assert.equal(leakedSecretClient.configured, false);
    assert.equal(leakedSecretClient.partialOrInvalid, true);
    assert.ok(leakedSecretClient.configurationError?.includes("VITE_SUPABASE_ANON_KEY"));

    const invalidUrlClient = validateSupabaseClientEnv("not-a-url", validAnonJwt);
    assert.equal(invalidUrlClient.configured, false);
    assert.equal(invalidUrlClient.partialOrInvalid, true);
  }

  // 8. Scoped localStorage keys isolate user records
  {
    const k1 = getScopedLocalStorageKey("ai_study_notes", "user-alpha");
    const k2 = getScopedLocalStorageKey("ai_study_notes", "user-beta");
    const kGuest = getScopedLocalStorageKey("ai_study_notes", null);
    assert.notEqual(k1, k2);
    assert.notEqual(k1, kGuest);
    assert.equal(k1, "ai_study_notes__user-alpha");
    assert.equal(kGuest, "ai_study_notes__guest");
  }

  // 9. Middleware fail-closed behavior with env snapshots
  const prevEnv = { ...process.env };
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.VITE_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    // Unconfigured: requireSupabaseAuth returns 401 when no token, 503 when token provided
    {
      const req = { headers: {}, method: "GET", originalUrl: "/api/auth/me" } as AuthenticatedRequest;
      const res = createMockResponse();
      let calledNext = false;
      await requireSupabaseAuth(req, res as any, () => {
        calledNext = true;
      });
      assert.equal(calledNext, false);
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.error.code, "UNAUTHORIZED");
    }
    {
      const req = {
        headers: { authorization: "Bearer some-token" },
        method: "GET",
        originalUrl: "/api/auth/me",
      } as AuthenticatedRequest;
      const res = createMockResponse();
      let calledNext = false;
      await requireSupabaseAuth(req, res as any, () => {
        calledNext = true;
      });
      assert.equal(calledNext, false);
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.error.code, "SUPABASE_NOT_CONFIGURED");
    }

    // Unconfigured: requireSupabaseAuthIfConfigured passes through ONLY when cleanly unconfigured
    {
      const req = { headers: {}, method: "GET", originalUrl: "/api/diagnosis/overview" } as AuthenticatedRequest;
      const res = createMockResponse();
      let calledNext = false;
      await requireSupabaseAuthIfConfigured(req, res as any, () => {
        calledNext = true;
      });
      assert.equal(calledNext, true);
    }

    // Partial / malformed env (e.g. only SERVICE_ROLE_KEY, no ANON_KEY):
    // createUserScopedSupabaseClient MUST throw and requireSupabaseAuthIfConfigured MUST fail closed with 503
    process.env.SUPABASE_URL = "https://demo-proj.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = validSecret;
    assert.throws(() => createUserScopedSupabaseClient("dummy-token"));
    assert.equal(isDemoModeEnvironmentAllowed(), false);

    {
      const req = { headers: {}, method: "GET", originalUrl: "/api/diagnosis/overview" } as AuthenticatedRequest;
      const res = createMockResponse();
      let calledNext = false;
      await requireSupabaseAuthIfConfigured(req, res as any, () => {
        calledNext = true;
      });
      assert.equal(calledNext, false);
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.error.code, "SUPABASE_NOT_CONFIGURED");
    }

    // Configured env: requireSupabaseAuthIfConfigured enforces 401 UNAUTHORIZED without token
    process.env.VITE_SUPABASE_URL = "https://demo-proj.supabase.co";
    process.env.SUPABASE_ANON_KEY = validPublishable;
    process.env.VITE_SUPABASE_ANON_KEY = validPublishable;
    assert.equal(isDemoModeEnvironmentAllowed(), false);
    assert.equal(typeof isDemoAuthAllowed(), "boolean");

    {
      const req = { headers: {}, method: "GET", originalUrl: "/api/diagnosis/overview" } as AuthenticatedRequest;
      const res = createMockResponse();
      let calledNext = false;
      await requireSupabaseAuthIfConfigured(req, res as any, () => {
        calledNext = true;
      });
      assert.equal(calledNext, false);
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.error.code, "UNAUTHORIZED");
    }

    // Role guard: student rejected on admin route, super_admin allowed
    {
      const guard = requireRole("admin");
      const studentReq = {
        authUser: {
          id: "u1",
          email: "s@example.com",
          role: "authenticated",
          appRole: "student",
          userMetadata: {},
          accessToken: "tok",
        },
      } as AuthenticatedRequest;
      const resStudent = createMockResponse();
      let nextStudent = false;
      guard(studentReq, resStudent as any, () => {
        nextStudent = true;
      });
      assert.equal(nextStudent, false);
      assert.equal(resStudent.statusCode, 403);

      const superReq = {
        authUser: {
          id: "u2",
          email: "a@example.com",
          role: "authenticated",
          appRole: "super_admin",
          userMetadata: {},
          accessToken: "tok",
        },
      } as AuthenticatedRequest;
      const resSuper = createMockResponse();
      let nextSuper = false;
      guard(superReq, resSuper as any, () => {
        nextSuper = true;
      });
      assert.equal(nextSuper, true);
    }
  } finally {
    process.env = prevEnv;
  }

  console.log("ALL global-auth-integration TESTS PASSED");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
