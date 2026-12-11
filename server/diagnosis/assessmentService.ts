import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminServiceClient } from "../middleware/auth";
import { DiagnosisHttpError } from "./validators";

export async function listAssessments(supabase: SupabaseClient, curriculumId?: string) {
  let query = supabase
    .from("assessments")
    .select("id, curriculum_id, code, title, description, assessment_type, time_limit_minutes, question_count, created_at")
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (curriculumId) {
    query = query.eq("curriculum_id", curriculumId);
  }

  const { data, error } = await query;
  if (error) {
    throw new DiagnosisHttpError(500, "ASSESSMENTS_QUERY_FAILED", `Failed to list assessments: ${error.message}`);
  }

  return data ?? [];
}

export async function getAssessmentDetail(supabase: SupabaseClient, assessmentId: string) {
  const { data: assessment, error: assErr } = await supabase
    .from("assessments")
    .select("id, curriculum_id, code, title, description, assessment_type, time_limit_minutes, question_count")
    .eq("id", assessmentId)
    .eq("is_published", true)
    .maybeSingle();

  if (assErr || !assessment) {
    throw new DiagnosisHttpError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found or not published.");
  }

  // Fetch questions and options (NEVER fetching question_answer_keys)
  const { data: assessmentQuestions, error: qErr } = await supabase
    .from("assessment_questions")
    .select(`
      position,
      points,
      question:questions(
        id,
        curriculum_id,
        knowledge_node_id,
        question_type,
        cognitive_level,
        difficulty,
        prompt,
        prompt_media,
        estimated_seconds,
        options:question_options(id, option_label, option_text, option_media, sort_order)
      )
    `)
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: true });

  if (qErr) {
    throw new DiagnosisHttpError(500, "ASSESSMENT_QUESTIONS_FAILED", `Failed to load assessment questions: ${qErr.message}`);
  }

  return {
    assessment,
    questions: (assessmentQuestions ?? []).map((aq: any) => ({
      position: aq.position,
      points: aq.points,
      ...aq.question,
    })),
  };
}

export async function startAssessmentAttempt(supabase: SupabaseClient, assessmentId: string, userId: string) {
  // 1. Verify assessment exists and is published
  const { data: assessment, error: assErr } = await supabase
    .from("assessments")
    .select("id, curriculum_id, question_count")
    .eq("id", assessmentId)
    .eq("is_published", true)
    .maybeSingle();

  if (assErr || !assessment) {
    throw new DiagnosisHttpError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.");
  }

  // 2. Check if there is already an in_progress attempt for this assessment by this user
  const { data: existingAttempt } = await supabase
    .from("assessment_attempts")
    .select("id, status, started_at")
    .eq("assessment_id", assessmentId)
    .eq("user_id", userId)
    .eq("status", "in_progress")
    .maybeSingle();

  if (existingAttempt) {
    return {
      attemptId: existingAttempt.id,
      resumed: true,
      startedAt: existingAttempt.started_at,
    };
  }

  // 3. Create new attempt
  const { data: newAttempt, error: createErr } = await supabase
    .from("assessment_attempts")
    .insert({
      assessment_id: assessmentId,
      user_id: userId,
      status: "in_progress",
    })
    .select("id, started_at")
    .single();

  if (createErr || !newAttempt) {
    throw new DiagnosisHttpError(500, "ATTEMPT_CREATE_FAILED", `Failed to start assessment attempt: ${createErr?.message}`);
  }

  return {
    attemptId: newAttempt.id,
    resumed: false,
    startedAt: newAttempt.started_at,
  };
}

export async function submitAssessmentAttempt(
  supabase: SupabaseClient,
  attemptId: string,
  userId: string,
  answers: Array<{
    questionId: string;
    selectedOptionId?: string;
    selectedOptionIds?: string[];
    textAnswer?: string;
    timeSpentSeconds?: number;
  }>,
  serviceClientOverride?: SupabaseClient | null
) {
  // 1. Fetch attempt and verify ownership & status
  const { data: attempt, error: attErr } = await supabase
    .from("assessment_attempts")
    .select("id, assessment_id, user_id, status, started_at")
    .eq("id", attemptId)
    .maybeSingle();

  if (attErr || !attempt) {
    throw new DiagnosisHttpError(404, "ATTEMPT_NOT_FOUND", "Assessment attempt not found.");
  }
  if (attempt.user_id !== userId) {
    throw new DiagnosisHttpError(403, "FORBIDDEN", "You do not own this attempt.");
  }
  if (attempt.status !== "in_progress") {
    throw new DiagnosisHttpError(400, "ATTEMPT_ALREADY_SUBMITTED", "This assessment attempt has already been submitted.");
  }

  // Resolve service_role client before grading (answer keys & grading writes are service_role-only)
  const serviceClient = serviceClientOverride ?? createAdminServiceClient();
  if (!serviceClient) {
    throw new DiagnosisHttpError(
      503,
      "SERVICE_ROLE_REQUIRED",
      "Chức năng chấm điểm bài đánh giá yêu cầu SUPABASE_SERVICE_ROLE_KEY hợp lệ trên máy chủ."
    );
  }

  const { data: assessmentMeta } = await supabase
    .from("assessments")
    .select("id, curriculum_id")
    .eq("id", attempt.assessment_id)
    .maybeSingle();

  // 2. Fetch assessment questions and max points
  const { data: assessmentQuestions } = await supabase
    .from("assessment_questions")
    .select("question_id, points")
    .eq("assessment_id", attempt.assessment_id);

  const questionPointsMap = new Map<string, number>();
  const questionIds: string[] = [];
  for (const aq of assessmentQuestions ?? []) {
    questionPointsMap.set(aq.question_id, Number(aq.points ?? 1));
    questionIds.push(aq.question_id);
  }

  // 3. Fetch official answer keys strictly via service_role RPC (never callable by authenticated/anon clients)
  let answerKeysData: any[] = [];
  if (questionIds.length > 0) {
    const { data, error: akErr } = await serviceClient.rpc("get_question_answer_keys", {
      q_ids: questionIds,
    });
    if (akErr) {
      throw new DiagnosisHttpError(
        500,
        "ANSWER_KEY_LOOKUP_FAILED",
        `Không thể truy xuất đáp án chuẩn để chấm bài: ${akErr.message}`
      );
    }
    if (Array.isArray(data)) {
      answerKeysData = data;
    }
  }

  const answerKeysMap = new Map<string, any>();
  for (const ak of answerKeysData) {
    answerKeysMap.set(ak.question_id, ak);
  }

  let totalScore = 0;
  let maxScore = 0;
  for (const qId of questionIds) {
    maxScore += questionPointsMap.get(qId) || 1;
  }

  const studentAnswersInserts: any[] = [];
  const nodeResultsMap = new Map<string, { correct: number; total: number }>();

  // To map question_id to knowledge_node_id
  const { data: questionsMeta } = await supabase
    .from("questions")
    .select("id, knowledge_node_id")
    .in("id", questionIds);

  const nodeByQuestion = new Map<string, string>();
  for (const q of questionsMeta ?? []) {
    nodeByQuestion.set(q.id, q.knowledge_node_id);
  }

  for (const ans of answers) {
    const qId = ans.questionId;
    const pts = questionPointsMap.get(qId) || 1;
    const ak = answerKeysMap.get(qId);

    let isCorrect = false;
    if (ak) {
      if (ak.correct_option_id && ans.selectedOptionId === ak.correct_option_id) {
        isCorrect = true;
      } else if (Array.isArray(ak.correct_option_ids) && ak.correct_option_ids.length > 0) {
        const userOpts = (ans.selectedOptionIds || []).sort();
        const correctOpts = [...ak.correct_option_ids].sort();
        if (JSON.stringify(userOpts) === JSON.stringify(correctOpts)) {
          isCorrect = true;
        }
      } else if (Array.isArray(ak.accepted_text_answers) && ak.accepted_text_answers.length > 0) {
        const userText = (ans.textAnswer || "").trim().toLowerCase();
        isCorrect = ak.accepted_text_answers.some((t: string) => t.trim().toLowerCase() === userText);
      }
    }

    const pointsEarned = isCorrect ? pts : 0;
    if (isCorrect) {
      totalScore += pts;
    }

    const nodeId = nodeByQuestion.get(qId);
    if (nodeId) {
      const stats = nodeResultsMap.get(nodeId) || { correct: 0, total: 0 };
      stats.total += 1;
      if (isCorrect) stats.correct += 1;
      nodeResultsMap.set(nodeId, stats);
    }

    studentAnswersInserts.push({
      attempt_id: attemptId,
      question_id: qId,
      user_id: userId,
      selected_option_id: ans.selectedOptionId || null,
      selected_option_ids: ans.selectedOptionIds || [],
      text_answer: ans.textAnswer || null,
      is_correct: isCorrect,
      points_earned: pointsEarned,
      time_spent_seconds: ans.timeSpentSeconds || 0,
    });
  }

  // 4. Save graded student answers via service_role (student RLS enforces is_correct/points_earned IS NULL)
  if (studentAnswersInserts.length > 0) {
    await serviceClient.from("student_answers").upsert(studentAnswersInserts, {
      onConflict: "attempt_id,question_id",
    });
  }

  // 5. Update attempt status to graded via service_role
  const durationSecs = Math.round((Date.now() - new Date(attempt.started_at).getTime()) / 1000);
  await serviceClient
    .from("assessment_attempts")
    .update({
      status: "graded",
      submitted_at: new Date().toISOString(),
      score: totalScore,
      max_score: maxScore,
      duration_seconds: durationSecs,
    })
    .eq("id", attemptId);

  // 6. Update Knowledge Mastery records via service_role
  const curriculumId = assessmentMeta?.curriculum_id ?? null;
  for (const [nodeId, stats] of nodeResultsMap.entries()) {
    const { data: existingMastery } = await serviceClient
      .from("knowledge_mastery")
      .select("*")
      .eq("user_id", userId)
      .eq("knowledge_node_id", nodeId)
      .maybeSingle();

    const prevAttempts = existingMastery?.attempts_count || 0;
    const prevCorrect = existingMastery?.correct_count || 0;
    const newAttempts = prevAttempts + stats.total;
    const newCorrect = prevCorrect + stats.correct;
    const masteryScore = Math.round((newCorrect / Math.max(newAttempts, 1)) * 100 * 100) / 100;

    let status = "developing";
    if (masteryScore >= 80) status = "mastered";
    else if (masteryScore >= 50) status = "developing";
    else status = "needs_review";

    if (curriculumId) {
      await serviceClient.from("knowledge_mastery").upsert(
        {
          user_id: userId,
          curriculum_id: curriculumId,
          knowledge_node_id: nodeId,
          mastery_score: masteryScore,
          confidence: Math.min(1, newAttempts * 0.25),
          status,
          attempts_count: newAttempts,
          correct_count: newCorrect,
          last_assessed_at: new Date().toISOString(),
        },
        { onConflict: "user_id,knowledge_node_id" }
      );
    }
  }

  // 7. Generate Diagnosis Report & Recommendations via service_role
  const overallMastery = maxScore > 0 ? Math.round((totalScore / maxScore) * 100 * 100) / 100 : 0;
  const masteredNodes = Array.from(nodeResultsMap.entries()).filter(([_, s]) => s.correct / s.total >= 0.8).map(([id]) => id);
  const gapNodes = Array.from(nodeResultsMap.entries()).filter(([_, s]) => s.correct / s.total < 0.5).map(([id]) => id);

  if (curriculumId) {
    await serviceClient.from("diagnosis_reports").insert({
      attempt_id: attemptId,
      user_id: userId,
      curriculum_id: curriculumId,
      overall_mastery: overallMastery,
      mastered_node_ids: masteredNodes,
      gap_node_ids: gapNodes,
      weak_nodes: gapNodes.map((id) => ({ nodeId: id })),
      recommended_next_steps: gapNodes.map((id) => ({ action: "Review concept", nodeId: id })),
      summary: `Đã hoàn thành bài đánh giá với tổng điểm ${totalScore}/${maxScore} (${overallMastery}%).`,
    });
  }

  return {
    attemptId,
    score: totalScore,
    maxScore,
    overallMastery,
    correctCount: studentAnswersInserts.filter((a) => a.is_correct).length,
    totalQuestions: questionIds.length,
  };
}

export async function getAssessmentResult(supabase: SupabaseClient, attemptId: string, userId: string) {
  const { data: attempt, error: attErr } = await supabase
    .from("assessment_attempts")
    .select("*, assessment:assessments(id, title, assessment_type)")
    .eq("id", attemptId)
    .maybeSingle();

  if (attErr || !attempt) {
    throw new DiagnosisHttpError(404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
  }
  if (attempt.user_id !== userId) {
    throw new DiagnosisHttpError(403, "FORBIDDEN", "Access denied.");
  }

  const { data: answers } = await supabase
    .from("student_answers")
    .select("*, question:questions(id, prompt, prompt_media, options:question_options(id, option_label, option_text))")
    .eq("attempt_id", attemptId);

  const { data: report } = await supabase
    .from("diagnosis_reports")
    .select("*")
    .eq("attempt_id", attemptId)
    .maybeSingle();

  return {
    attempt,
    answers: answers ?? [],
    report: report ?? null,
  };
}
