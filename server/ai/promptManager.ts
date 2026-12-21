import type { SupabaseClient } from "@supabase/supabase-js";
import { buildStudyHubSystemInstruction } from "./studyhubAi";

export async function getActiveSystemPrompt(
  supabase: SupabaseClient | null,
  options?: { subject?: string; grade?: number | null; textbookSeries?: string; tutorMode?: boolean }
): Promise<string> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("ai_prompt_versions")
        .select("system_prompt")
        .eq("is_active", true)
        .maybeSingle();

      if (!error && data && typeof data.system_prompt === "string" && data.system_prompt.trim()) {
        const selectedSubject = options?.subject?.trim();
        return [
          data.system_prompt.trim(),
          "",
          "## Active learner context",
          `- Subject: ${selectedSubject || "Not selected; infer it from the learner's question. Do not assume a default subject."}`,
          `- Grade: ${options?.grade ?? "Not selected"}`,
          `- Textbook series: ${options?.textbookSeries?.trim() || "Not selected"}`,
          "- This learner context overrides any conflicting default subject or grade in the base prompt. Keep selected subject, grade, and lesson authoritative; if subject is not selected, identify it from the question or ask when ambiguous. If grade is not selected, never infer it from the question, lesson, or retrieved content; adapt to available information and ask only when grade is necessary.",
        ].join("\n");
      }
    } catch (err) {
      console.warn("[PromptManager] Could not fetch active prompt from database, using code fallback:", err);
    }
  }

  // Fallback to centralized V1 system prompt builder
  return buildStudyHubSystemInstruction({
    tutorMode: options?.tutorMode ?? false,
    context: {
      subject: options?.subject || "Chưa xác định — hãy nhận diện môn học từ câu hỏi",
      grade: options?.grade,
      textbookSeries: options?.textbookSeries ?? "GDPT 2018 – Kết nối tri thức",
    },
    hasApprovedDocuments: false,
  });
}
