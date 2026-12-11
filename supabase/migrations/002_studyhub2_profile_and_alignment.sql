-- =============================================================================
-- StudyHub 2.0 - Phase 1 Alignment & Module A Migration
-- Migration: 002_studyhub2_profile_and_alignment.sql
--
-- Purpose (Non-Destructive Additive Migration):
--   1. Add Module A `public.student_learning_profiles` with strict owner RLS.
--   2. Add `public.user_roles` & helper `public.has_diagnosis_role` for
--      curriculum/question-bank governance in Phases 2-3.
--   3. Safely align `knowledge_nodes`, `questions`, `question_answer_keys`,
--      `assessment_attempts`, `diagnosis_reports`, and `knowledge_mastery`
--      with StudyHub 2.0 specifications without altering or losing existing data.
--   4. Ensure `public.profiles` allows owner INSERT for pre-trigger users.
-- =============================================================================

-- =============================================================================
-- 1. PROFILES SELF-INSERT RESILIENCE (Preserves existing update/select rules)
-- =============================================================================
drop policy if exists "Users can insert their own profile." on public.profiles;
create policy "Users can insert their own profile."
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

-- =============================================================================
-- 2. USER ROLES (Governance Foundation for Modules B & C)
-- =============================================================================
create table if not exists public.user_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null default 'student' check (
    role in ('student', 'content_reviewer', 'admin')
  ),
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_user_roles_updated_at on public.user_roles;
create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_diagnosis_updated_at();

alter table public.user_roles enable row level security;

drop policy if exists "Users can view their own role" on public.user_roles;
create policy "Users can view their own role"
  on public.user_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Prevent authenticated users from escalating their own privileges directly.
revoke insert, update, delete on table public.user_roles from anon, authenticated;

create or replace function public.has_diagnosis_role(
  target_user_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = target_user_id
      and ur.role = any(allowed_roles)
  );
$$;

-- =============================================================================
-- 3. MODULE A: STUDENT LEARNING PROFILES
-- =============================================================================
create table if not exists public.student_learning_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  education_level text not null check (
    education_level in ('middle_school', 'high_school')
  ),
  current_grade smallint not null check (current_grade between 6 and 12),
  preferred_curriculum_id uuid references public.curricula(id) on delete set null,
  selected_subjects text[] not null default '{}'::text[],
  learning_goals text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_learning_profiles_level_grade_consistency check (
    (education_level = 'middle_school' and current_grade between 6 and 9)
    or (education_level = 'high_school' and current_grade between 10 and 12)
  ),
  constraint student_learning_profiles_goals_length check (
    char_length(learning_goals) <= 500
  )
);

create index if not exists idx_student_learning_profiles_curriculum
  on public.student_learning_profiles (preferred_curriculum_id)
  where preferred_curriculum_id is not null;

drop trigger if exists trg_student_learning_profiles_updated_at on public.student_learning_profiles;
create trigger trg_student_learning_profiles_updated_at
  before update on public.student_learning_profiles
  for each row execute function public.set_diagnosis_updated_at();

alter table public.student_learning_profiles enable row level security;

drop policy if exists "Users can view their own learning profile" on public.student_learning_profiles;
create policy "Users can view their own learning profile"
  on public.student_learning_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own learning profile" on public.student_learning_profiles;
create policy "Users can create their own learning profile"
  on public.student_learning_profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own learning profile" on public.student_learning_profiles;
create policy "Users can update their own learning profile"
  on public.student_learning_profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 4. ADDITIVE SCHEMA ALIGNMENT FOR MODULES B, C, E, F, I
-- =============================================================================

-- 4A. Knowledge Nodes: add 'skill' type, verification_status, and source_reference
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_nodes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%node_type%'
  loop
    execute format('alter table public.knowledge_nodes drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_nodes
  add constraint knowledge_nodes_node_type_check check (
    node_type in ('domain', 'chapter', 'lesson', 'topic', 'learning_outcome', 'skill')
  );

alter table public.knowledge_nodes
  add column if not exists verification_status text not null default 'needs_manual_verification',
  add column if not exists source_reference text;

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_nodes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%verification_status%'
  loop
    execute format('alter table public.knowledge_nodes drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_nodes
  add constraint knowledge_nodes_verification_status_check check (
    verification_status in ('verified', 'needs_manual_verification', 'draft')
  );

-- 4B. Questions: support 'numeric', difficulty_level (1-5), review workflow, source_reference, misconception_tags
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%question_type%'
  loop
    execute format('alter table public.questions drop constraint %I', c_name);
  end loop;
end $$;

alter table public.questions
  add constraint questions_question_type_check check (
    question_type in ('single_choice', 'multiple_choice', 'numeric', 'true_false', 'short_answer')
  );

alter table public.questions
  add column if not exists difficulty_level smallint,
  add column if not exists source_reference text,
  add column if not exists review_status text not null default 'draft',
  add column if not exists misconception_tags jsonb not null default '[]'::jsonb,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) like '%difficulty_level%'
        or pg_get_constraintdef(oid) like '%review_status%'
      )
  loop
    execute format('alter table public.questions drop constraint %I', c_name);
  end loop;
end $$;

alter table public.questions
  add constraint questions_difficulty_level_check check (
    difficulty_level is null or (difficulty_level between 1 and 5)
  ),
  add constraint questions_review_status_check check (
    review_status in ('draft', 'in_review', 'approved', 'rejected')
  );

-- Tighten published questions visibility so unapproved questions cannot leak to students
drop policy if exists "Authenticated users can view published questions" on public.questions;
create policy "Authenticated users can view published questions"
  on public.questions
  for select
  to authenticated
  using (is_published = true and review_status = 'approved');

-- 4C. Question Answer Keys: support numeric calculation answers + units
alter table public.question_answer_keys
  add column if not exists numeric_answer double precision,
  add column if not exists numeric_tolerance double precision,
  add column if not exists answer_unit text;

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.question_answer_keys'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%numeric_tolerance%'
  loop
    execute format('alter table public.question_answer_keys drop constraint %I', c_name);
  end loop;
end $$;

alter table public.question_answer_keys
  add constraint question_answer_keys_tolerance_check check (
    numeric_tolerance is null or numeric_tolerance >= 0
  );

-- 4D. Assessment Attempts, Diagnosis Reports, Knowledge Mastery: scoring versioning, confidence, error patterns
alter table public.assessment_attempts
  add column if not exists scoring_algorithm_version text;

alter table public.diagnosis_reports
  add column if not exists scoring_algorithm_version text,
  add column if not exists confidence_level text,
  add column if not exists error_patterns jsonb not null default '[]'::jsonb;

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.diagnosis_reports'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%confidence_level%'
  loop
    execute format('alter table public.diagnosis_reports drop constraint %I', c_name);
  end loop;
end $$;

alter table public.diagnosis_reports
  add constraint diagnosis_reports_confidence_level_check check (
    confidence_level is null or confidence_level in ('low', 'medium', 'high')
  );

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_mastery'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%status%'
  loop
    execute format('alter table public.knowledge_mastery drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_mastery
  add column if not exists confidence_level text not null default 'low',
  add column if not exists scoring_algorithm_version text;

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_mastery'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%confidence_level%'
  loop
    execute format('alter table public.knowledge_mastery drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_mastery
  add constraint knowledge_mastery_status_check check (
    status in ('not_assessed', 'insufficient_evidence', 'needs_review', 'developing', 'mastered')
  ),
  add constraint knowledge_mastery_confidence_level_check check (
    confidence_level in ('low', 'medium', 'high')
  );
