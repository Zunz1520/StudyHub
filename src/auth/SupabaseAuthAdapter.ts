import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { AuthAdapter, AuthAdapterSession } from "./types";

export class SupabaseAuthAdapter implements AuthAdapter {
  readonly mode = "supabase" as const;

  async getCurrentSession(): Promise<AuthAdapterSession | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return null;

    return {
      mode: "supabase",
      user: {
        id: session.user.id,
        email: session.user.email ?? null,
      },
      profile: {
        id: session.user.id,
        email: session.user.email ?? "",
        full_name:
          (session.user.user_metadata?.full_name as string | undefined) ||
          "Học viên StudyHub",
        avatar_url: "",
        education_level: "high_school",
        grade: 10,
        xp: 0,
        level: 1,
        current_streak: 0,
        pet_name: "Pomo",
        pet_xp: 0,
        pet_level: 1,
        role: "student",
        updated_at: new Date().toISOString(),
      },
      appRole: "student",
      isDemo: false,
      accessToken: session.access_token ?? null,
      expiresAt: (session.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
    };
  }

  async signOut(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
  }
}

export const supabaseAuthAdapter = new SupabaseAuthAdapter();
