import type { SupabaseClient } from "@supabase/supabase-js";
import { buildStudyHubSystemInstruction } from "./studyhubAi";

export async function getActiveSystemPrompt(
  supabase: SupabaseClient | null,
  options?: { subject?: string; grade?: number; textbookSeries?: string; tutorMode?: boolean }
): Promise<string> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("ai_prompt_versions")
        .select("system_prompt")
        .eq("is_active", true)
        .maybeSingle();

      if (!error && data && typeof data.system_prompt === "string" && data.system_prompt.trim()) {
        return data.system_prompt;
      }
    } catch (err) {
      console.warn("[PromptManager] Could not fetch active prompt from database, using code fallback:", err);
    }
  }

  // Fallback to centralized V1 system prompt builder
  return buildStudyHubSystemInstruction({
    tutorMode: options?.tutorMode ?? false,
    context: {
      subject: options?.subject || "Chương trình GDPT 2018",
      grade: options?.grade ?? 10,
      textbookSeries: options?.textbookSeries ?? "GDPT 2018 – Kết nối tri thức",
    },
    hasApprovedDocuments: false,
  });
}
