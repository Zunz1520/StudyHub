import { loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { APP_MODE } from "../config/appMode";
import type { StudyHubDataProvider } from "./DataProvider";
import { localDataProvider } from "./LocalDataProvider";
import { supabaseDataProvider } from "./SupabaseDataProvider";

export function isDemoDataModeActive(): boolean {
  if (APP_MODE === "demo") return true;
  const demoSession = loadStoredDemoAuthSession();
  return Boolean(demoSession?.isDemo && demoSession.mode === "demo");
}

export class DataMigrationAdapter {
  getProvider(modeOverride?: "demo" | "supabase"): StudyHubDataProvider {
    if (modeOverride === "demo") return localDataProvider;
    if (modeOverride === "supabase") return supabaseDataProvider;
    return isDemoDataModeActive() ? localDataProvider : supabaseDataProvider;
  }
}

export const dataMigrationAdapter = new DataMigrationAdapter();

export function getActiveDataProvider(): StudyHubDataProvider {
  return dataMigrationAdapter.getProvider();
}
