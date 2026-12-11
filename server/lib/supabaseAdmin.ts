import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getSupabaseServerConfig,
  validateSupabaseServerEnv,
} from "../middleware/auth";

/**
 * Returns a server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Must NEVER be imported or exposed in frontend code.
 * Intended strictly for privileged server workflows (grading, answer keys, report generation).
 */
export function isSupabaseAdminConfigured(): boolean {
  const validation = validateSupabaseServerEnv();
  return validation.hasValidUrl && validation.hasValidServiceKey && !validation.partialOrMalformed;
}

export function createSupabaseAdminClient(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseServerConfig();
  if (!isSupabaseAdminConfigured()) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured or invalid on the server."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
