-- =============================================================================
-- StudyHub 2.0 - Milestone 01: AI Knowledge Diagnosis Foundation
-- Migration: 001_knowledge_diagnosis.sql
--
-- Security & Integrity Guarantees:
--   1. All tables use UUID primary keys via gen_random_uuid().
--   2. Strict Row Level Security (RLS) enabled on every table.
--   3. Official answer keys are isolated in `public.question_answer_keys`
--      with NO client-side SELECT policies (never exposed to browser clients).
--   4. Student assessment attempts, answers, reports, and mastery records
--      are private to the owning authenticated user (`auth.uid() = user_id`).
--   5. Grading/scoring columns on attempts and student_answers cannot be
--      forged or overwritten via client-side INSERT/UPDATE policies.
-- =============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function to maintain `updated_at` timestamps safely.
create or replace function public.set_diagnosis_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- =============================================================================
-- 1. CURRICULA
-- =============================================================================
create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  education_level text not null check (education_level in ('middle_school', 'high_school')),
  grade smallint not null check (grade between 6 and 12),
  subject text not null,
  curriculum_framework text not null default '2018 General Education Curriculum',
  textbook_series text not null,
  academic_year text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint curricula_level_grade_consistency check (
    (education_level = 'middle_school' and grade between 6 and 9)
    or (education_level = 'high_school' and grade between 10 and 12)
  ),
  constraint curricula_unique_spec unique (
    education_level,
    grade,
    subject,
    curriculum_framework,
    textbook_series
  )
);

create index if not exists idx_curricula_lookup
  on public.curricula (education_level, grade, subject)
  where is_active = true;

drop trigger if exists trg_curricula_updated_at on public.curricula;
create trigger trg_curricula_updated_at
  before update on public.curricula
  for each row execute function public.set_diagnosis_updated_at();

alter table public.curricula enable row level security;

drop policy if exists "Authenticated users can view active curricula" on public.curricula;
create policy "Authenticated users can view active curricula"
  on public.curricula
  for select
  to authenticated
  using (is_active = true);

-- =============================================================================
-- 2. KNOWLEDGE NODES (Hierarchical Curriculum Knowledge Graph / Tree)
-- =============================================================================
create table if not exists public.knowledge_nodes (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  parent_id uuid references public.knowledge_nodes(id) on delete cascade,
  code text not null,
  title text not null,
  node_type text not null check (
    node_type in ('domain', 'chapter', 'topic', 'lesson', 'learning_outcome')
  ),
  depth smallint not null default 0 check (depth >= 0),
  sort_order integer not null default 0 check (sort_order >= 0),
  summary text,
  learning_objectives jsonb not null default '[]'::jsonb,
  prerequisite_node_ids uuid[] not null default '{}'::uuid[],
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_nodes_no_self_parent check (parent_id is null or parent_id <> id),
  constraint knowledge_nodes_unique_code_per_curriculum unique (curriculum_id, code)
);

create index if not exists idx_knowledge_nodes_curriculum
  on public.knowledge_nodes (curriculum_id, depth, sort_order)
  where is_active = true;

create index if not exists idx_knowledge_nodes_parent
  on public.knowledge_nodes (parent_id)
  where parent_id is not null;

drop trigger if exists trg_knowledge_nodes_updated_at on public.knowledge_nodes;
create trigger trg_knowledge_nodes_updated_at
  before update on public.knowledge_nodes
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_nodes enable row level security;

drop policy if exists "Authenticated users can view active knowledge nodes" on public.knowledge_nodes;
create policy "Authenticated users can view active knowledge nodes"
  on public.knowledge_nodes
  for select
  to authenticated
  using (
    is_active = true
    and exists (
      select 1
      from public.curricula c
      where c.id = curriculum_id
        and c.is_active = true
    )
  );

-- =============================================================================
-- 3. QUESTIONS (Publicly Readable Question Stem Without Answer Keys)
-- =============================================================================
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete restrict,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete restrict,
  question_type text not null check (
    question_type in ('single_choice', 'multiple_choice', 'true_false', 'short_answer')
  ),
  cognitive_level text not null check (
    cognitive_level in ('recognition', 'comprehension', 'application', 'high_application')
  ),
  difficulty numeric(3,2) not null default 0.50 check (difficulty >= 0 and difficulty <= 1),
  prompt text not null,
  prompt_media jsonb not null default '[]'::jsonb,
  estimated_seconds integer not null default 60 check (estimated_seconds > 0),
  is_published boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_questions_curriculum
  on public.questions (curriculum_id);

create index if not exists idx_questions_knowledge_node
  on public.questions (knowledge_node_id);

create index if not exists idx_questions_published_lookup
  on public.questions (curriculum_id, knowledge_node_id)
  where is_published = true;

drop trigger if exists trg_questions_updated_at on public.questions;
create trigger trg_questions_updated_at
  before update on public.questions
  for each row execute function public.set_diagnosis_updated_at();

alter table public.questions enable row level security;

drop policy if exists "Authenticated users can view published questions" on public.questions;
create policy "Authenticated users can view published questions"
  on public.questions
  for select
  to authenticated
  using (is_published = true);

-- =============================================================================
-- 4. QUESTION OPTIONS (Display Options Only - No Correctness Columns)
-- =============================================================================
create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  option_label text not null,
  option_text text not null,
  option_media jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint question_options_unique_label unique (question_id, option_label),
  constraint question_options_unique_order unique (question_id, sort_order)
);

create index if not exists idx_question_options_question
  on public.question_options (question_id, sort_order);

drop trigger if exists trg_question_options_updated_at on public.question_options;
create trigger trg_question_options_updated_at
  before update on public.question_options
  for each row execute function public.set_diagnosis_updated_at();

alter table public.question_options enable row level security;

drop policy if exists "Authenticated users can view options of published questions" on public.question_options;
create policy "Authenticated users can view options of published questions"
  on public.question_options
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.questions q
      where q.id = question_id
        and q.is_published = true
    )
  );

-- =============================================================================
-- 5. QUESTION ANSWER KEYS (Isolated Server-Only Official Answer Keys)
-- =============================================================================
create table if not exists public.question_answer_keys (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null unique references public.questions(id) on delete cascade,
  correct_option_id uuid references public.question_options(id) on delete set null,
  correct_option_ids uuid[] not null default '{}'::uuid[],
  accepted_text_answers jsonb not null default '[]'::jsonb,
  explanation text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_question_answer_keys_question
  on public.question_answer_keys (question_id);

drop trigger if exists trg_question_answer_keys_updated_at on public.question_answer_keys;
create trigger trg_question_answer_keys_updated_at
  before update on public.question_answer_keys
  for each row execute function public.set_diagnosis_updated_at();

alter table public.question_answer_keys enable row level security;

-- Explicitly revoke direct client access so browser clients can never read keys.
revoke all on table public.question_answer_keys from anon;
revoke all on table public.question_answer_keys from authenticated;

-- =============================================================================
-- 6. ASSESSMENTS
-- =============================================================================
create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete restrict,
  code text not null unique,
  title text not null,
  description text,
  assessment_type text not null check (
    assessment_type in ('diagnostic', 'topic_check', 'remedial')
  ),
  time_limit_minutes integer check (time_limit_minutes is null or time_limit_minutes > 0),
  question_count integer not null default 0 check (question_count >= 0),
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_assessments_curriculum
  on public.assessments (curriculum_id)
  where is_published = true;

drop trigger if exists trg_assessments_updated_at on public.assessments;
create trigger trg_assessments_updated_at
  before update on public.assessments
  for each row execute function public.set_diagnosis_updated_at();

alter table public.assessments enable row level security;

drop policy if exists "Authenticated users can view published assessments" on public.assessments;
create policy "Authenticated users can view published assessments"
  on public.assessments
  for select
  to authenticated
  using (is_published = true);

-- =============================================================================
-- 7. ASSESSMENT QUESTIONS
-- =============================================================================
create table if not exists public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete restrict,
  position integer not null check (position >= 1),
  points numeric(5,2) not null default 1.00 check (points > 0),
  created_at timestamptz not null default timezone('utc', now()),
  constraint assessment_questions_unique_question unique (assessment_id, question_id),
  constraint assessment_questions_unique_position unique (assessment_id, position)
);

create index if not exists idx_assessment_questions_assessment
  on public.assessment_questions (assessment_id, position);

create index if not exists idx_assessment_questions_question
  on public.assessment_questions (question_id);

alter table public.assessment_questions enable row level security;

drop policy if exists "Authenticated users can view published assessment questions" on public.assessment_questions;
create policy "Authenticated users can view published assessment questions"
  on public.assessment_questions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.assessments a
      where a.id = assessment_id
        and a.is_published = true
    )
  );

-- =============================================================================
-- 8. ASSESSMENT ATTEMPTS (Private to Owning Student)
-- =============================================================================
create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'in_progress' check (
    status in ('in_progress', 'submitted', 'graded', 'abandoned')
  ),
  started_at timestamptz not null default timezone('utc', now()),
  submitted_at timestamptz,
  score numeric(6,2) check (score is null or score >= 0),
  max_score numeric(6,2) check (max_score is null or max_score >= 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_assessment_attempts_user
  on public.assessment_attempts (user_id, created_at desc);

create index if not exists idx_assessment_attempts_assessment
  on public.assessment_attempts (assessment_id);

drop trigger if exists trg_assessment_attempts_updated_at on public.assessment_attempts;
create trigger trg_assessment_attempts_updated_at
  before update on public.assessment_attempts
  for each row execute function public.set_diagnosis_updated_at();

alter table public.assessment_attempts enable row level security;

drop policy if exists "Users can view their own assessment attempts" on public.assessment_attempts;
create policy "Users can view their own assessment attempts"
  on public.assessment_attempts
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can start their own ungraded assessment attempts" on public.assessment_attempts;
create policy "Users can start their own ungraded assessment attempts"
  on public.assessment_attempts
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and status = 'in_progress'
    and score is null
    and max_score is null
    and submitted_at is null
    and exists (
      select 1
      from public.assessments a
      where a.id = assessment_id
        and a.is_published = true
    )
  );

drop policy if exists "Users can update their own in-progress attempts" on public.assessment_attempts;
create policy "Users can update their own in-progress attempts"
  on public.assessment_attempts
  for update
  to authenticated
  using (
    auth.uid() = user_id
    and status = 'in_progress'
  )
  with check (
    auth.uid() = user_id
    and status in ('in_progress', 'submitted', 'abandoned')
    and score is null
    and max_score is null
  );

-- =============================================================================
-- 9. STUDENT ANSWERS (Private to Owning Student)
-- =============================================================================
create table if not exists public.student_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.assessment_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selected_option_id uuid references public.question_options(id) on delete set null,
  selected_option_ids uuid[] not null default '{}'::uuid[],
  text_answer text,
  is_correct boolean,
  points_earned numeric(5,2) check (points_earned is null or points_earned >= 0),
  time_spent_seconds integer check (time_spent_seconds is null or time_spent_seconds >= 0),
  answered_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_answers_unique_per_question unique (attempt_id, question_id)
);

create index if not exists idx_student_answers_attempt
  on public.student_answers (attempt_id);

create index if not exists idx_student_answers_user
  on public.student_answers (user_id);

create index if not exists idx_student_answers_question
  on public.student_answers (question_id);

drop trigger if exists trg_student_answers_updated_at on public.student_answers;
create trigger trg_student_answers_updated_at
  before update on public.student_answers
  for each row execute function public.set_diagnosis_updated_at();

alter table public.student_answers enable row level security;

drop policy if exists "Users can view their own student answers" on public.student_answers;
create policy "Users can view their own student answers"
  on public.student_answers
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can save answers on their own in-progress attempts" on public.student_answers;
create policy "Users can save answers on their own in-progress attempts"
  on public.student_answers
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and is_correct is null
    and points_earned is null
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = auth.uid()
        and a.status = 'in_progress'
    )
  );

drop policy if exists "Users can update answers on their own in-progress attempts" on public.student_answers;
create policy "Users can update answers on their own in-progress attempts"
  on public.student_answers
  for update
  to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = auth.uid()
        and a.status = 'in_progress'
    )
  )
  with check (
    auth.uid() = user_id
    and is_correct is null
    and points_earned is null
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = auth.uid()
        and a.status = 'in_progress'
    )
  );

-- =============================================================================
-- 10. DIAGNOSIS REPORTS (Private to Owning Student; Server-Generated)
-- =============================================================================
create table if not exists public.diagnosis_reports (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null unique references public.assessment_attempts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid not null references public.curricula(id) on delete restrict,
  overall_mastery numeric(5,2) not null check (overall_mastery >= 0 and overall_mastery <= 100),
  mastered_node_ids uuid[] not null default '{}'::uuid[],
  gap_node_ids uuid[] not null default '{}'::uuid[],
  weak_nodes jsonb not null default '[]'::jsonb,
  recommended_next_steps jsonb not null default '[]'::jsonb,
  summary text not null,
  generated_by_model text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_diagnosis_reports_user
  on public.diagnosis_reports (user_id, created_at desc);

create index if not exists idx_diagnosis_reports_curriculum
  on public.diagnosis_reports (curriculum_id);

drop trigger if exists trg_diagnosis_reports_updated_at on public.diagnosis_reports;
create trigger trg_diagnosis_reports_updated_at
  before update on public.diagnosis_reports
  for each row execute function public.set_diagnosis_updated_at();

alter table public.diagnosis_reports enable row level security;

drop policy if exists "Users can view their own diagnosis reports" on public.diagnosis_reports;
create policy "Users can view their own diagnosis reports"
  on public.diagnosis_reports
  for select
  to authenticated
  using (auth.uid() = user_id);

-- =============================================================================
-- 11. KNOWLEDGE MASTERY (Private to Owning Student; Server-Maintained)
-- =============================================================================
create table if not exists public.knowledge_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  mastery_score numeric(5,2) not null default 0 check (mastery_score >= 0 and mastery_score <= 100),
  confidence numeric(4,3) not null default 0 check (confidence >= 0 and confidence <= 1),
  status text not null default 'not_assessed' check (
    status in ('not_assessed', 'needs_review', 'developing', 'mastered')
  ),
  attempts_count integer not null default 0 check (attempts_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  last_assessed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_mastery_unique_user_node unique (user_id, knowledge_node_id)
);

create index if not exists idx_knowledge_mastery_user_curriculum
  on public.knowledge_mastery (user_id, curriculum_id);

create index if not exists idx_knowledge_mastery_node
  on public.knowledge_mastery (knowledge_node_id);

drop trigger if exists trg_knowledge_mastery_updated_at on public.knowledge_mastery;
create trigger trg_knowledge_mastery_updated_at
  before update on public.knowledge_mastery
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_mastery enable row level security;

drop policy if exists "Users can view their own knowledge mastery" on public.knowledge_mastery;
create policy "Users can view their own knowledge mastery"
  on public.knowledge_mastery
  for select
  to authenticated
  using (auth.uid() = user_id);
