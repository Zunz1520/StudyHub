import type { Profile } from "../lib/supabase";
import type { UserRole } from "../types/diagnosis";

export type AuthAdapterMode = "demo" | "supabase";

export interface AuthenticatedAuthUser {
  id: string;
  email: string | null;
  username?: string;
  fullName?: string;
}

export interface AuthAdapterSession {
  mode: AuthAdapterMode;
  user: AuthenticatedAuthUser;
  profile: Profile;
  appRole: UserRole;
  isDemo: boolean;
  accessToken: string | null;
  expiresAt: number;
}

export interface DemoLoginCredentials {
  username: string;
  password: string;
  displayName?: string;
}

export interface AuthAdapter {
  readonly mode: AuthAdapterMode;
  getCurrentSession(): Promise<AuthAdapterSession | null>;
  signInDemo?(credentials: DemoLoginCredentials): Promise<{
    session?: AuthAdapterSession;
    error?: string;
  }>;
  signOut(): Promise<void>;
}
