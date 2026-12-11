export type AppMode = "demo" | "production";

function readEnvFlag(name: string): string | undefined {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    if (metaEnv && typeof metaEnv[name] === "string") {
      return metaEnv[name];
    }
  } catch {
    // Non-Vite Node/tsx runtime
  }

  try {
    if (typeof process !== "undefined" && process.env && typeof process.env[name] === "string") {
      return process.env[name];
    }
  } catch {
    // Ignore restricted process.env access
  }

  return undefined;
}

export function resolveAppMode(rawValue?: string | null): AppMode {
  const normalized = (
    rawValue ??
    readEnvFlag("VITE_APP_MODE") ??
    readEnvFlag("APP_MODE") ??
    "demo"
  )
    .trim()
    .toLowerCase();

  return normalized === "production" ? "production" : "demo";
}

/**
 * Single Source of Truth for application execution mode.
 * Default is "demo" so StudyHub 2.0 runs independently without Supabase or database migrations.
 * Set VITE_APP_MODE=production (and APP_MODE=production on server) to re-enable Supabase Auth/DB.
 */
export const APP_MODE: AppMode = resolveAppMode();

export function isDemoAppMode(): boolean {
  return APP_MODE === "demo";
}

export function isProductionAppMode(): boolean {
  return APP_MODE === "production";
}
