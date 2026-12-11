-- =============================================================================
-- StudyHub 2.0 - Phase 2: Database Integrity, Strict RLS & Auth Hardening
-- Migration: 003_phase2_db_integrity_and_security.sql
--
-- Builds non-destructively on:
--   - supabase_schema.sql (existing StudyHub core tables)
--   - 001_knowledge_diagnosis.sql (11 StudyHub 2.0 diagnosis tables)
--   - 002_studyhub2_profile_and_alignment.sql (student_learning_profiles & user_roles)
--
-- Guarantees:
--   1. Complete created_at / updated_at coverage on all 11 diagnosis tables.
--   2. Cross-table integrity checks (answer keys & student answers match question options).
--   3. Strict RLS for students, admins, and answer-key isolation.
--   4. Hardened existing core `profiles` and `whiteboard_states` RLS without breaking features.
--   5. Preserves existing user profiles and backfills any pre-existing auth.users rows safely.
-- =============================================================================

-- =============================================================================
-- 1. TIMESTAMP COMPLETENESS (assessment_questions)
-- =============================================================================
alter table public.assessment_questions
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

drop trigger if exists trg_assessment_questions_updated_at on public.assessment_questions;
create trigger trg_assessment_questions_updated_at
  before update on public.assessment_questions
  for each row execute function public.set_diagnosis_updated_at();

-- =============================================================================
-- 2. DATA INTEGRITY CHECK CONSTRAINTS & COMPOSITE INDEXES
-- =============================================================================

-- Curricula non-blank text checks
alter table public.curricula
  drop constraint if exists curricula_non_blank_title,
  drop constraint if exists curricula_non_blank_subject;
alter table public.curricula
  add constraint curricula_non_blank_title check (char_length(btrim(title)) > 0),
  add constraint curricula_non_blank_subject check (char_length(btrim(subject)) > 0);

-- Assessments non-blank title check
alter table public.assessments
  drop constraint if exists assessments_non_blank_title;
alter table public.assessments
  add constraint assessments_non_blank_title check (char_length(btrim(title)) > 0);

-- Assessment attempts logical temporal & score integrity
alter table public.assessment_attempts
  drop constraint if exists assessment_attempts_submitted_after_started,
  drop constraint if exists assessment_attempts_score_within_max,
  drop constraint if exists assessment_attempts_submitted_timestamp_required;
alter table public.assessment_attempts
  add constraint assessment_attempts_submitted_after_started check (
    submitted_at is null or submitted_at >= started_at
  ),
  add constraint assessment_attempts_score_within_max check (
    score is null or max_score is null or score <= max_score
  ),
  add constraint assessment_attempts_submitted_timestamp_required check (
    status in ('in_progress', 'abandoned') or submitted_at is not null
  );

-- Knowledge mastery correct count cannot exceed attempts count
alter table public.knowledge_mastery
  drop constraint if exists knowledge_mastery_correct_lte_attempts;
alter table public.knowledge_mastery
  add constraint knowledge_mastery_correct_lte_attempts check (
    correct_count <= attempts_count
  );

-- Helpful query indexes
create index if not exists idx_student_answers_user_attempt
  on public.student_answers (user_id, attempt_id);

create index if not exists idx_assessment_attempts_user_status
  on public.assessment_attempts (user_id, status);

create index if not exists idx_questions_review_published
  on public.questions (review_status, is_published);

-- =============================================================================
-- 3. CROSS-TABLE REFERENTIAL INTEGRITY TRIGGERS
-- =============================================================================

-- Ensure official answer keys only reference options belonging to the same question
create or replace function public.validate_question_answer_key_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  opt_id uuid;
  matching_count integer;
begin
  if new.correct_option_id is not null then
    if not exists (
      select 1
      from public.question_options qo
      where qo.id = new.correct_option_id
        and qo.question_id = new.question_id
    ) then
      raise exception 'correct_option_id % does not belong to question_id %',
        new.correct_option_id, new.question_id
        using errcode = '23514';
    end if;
  end if;

  if new.correct_option_ids is not null and cardinality(new.correct_option_ids) > 0 then
    foreach opt_id in array new.correct_option_ids loop
      if not exists (
        select 1
        from public.question_options qo
        where qo.id = opt_id
          and qo.question_id = new.question_id
      ) then
        raise exception 'Option % in correct_option_ids does not belong to question_id %',
          opt_id, new.question_id
          using errcode = '23514';
      end if;
    end loop;

    select count(distinct qo.id) into matching_count
    from public.question_options qo
    where qo.question_id = new.question_id
      and qo.id = any(new.correct_option_ids);

    if matching_count <> cardinality(new.correct_option_ids) then
      raise exception 'correct_option_ids contains duplicate or invalid option IDs for question_id %',
        new.question_id
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_question_answer_key_integrity on public.question_answer_keys;
create trigger trg_validate_question_answer_key_integrity
  before insert or update on public.question_answer_keys
  for each row execute function public.validate_question_answer_key_integrity();

-- Ensure student answers belong to the attempt owner and reference valid options for that question
create or replace function public.validate_student_answer_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  attempt_owner uuid;
  opt_id uuid;
begin
  select aa.user_id into attempt_owner
  from public.assessment_attempts aa
  where aa.id = new.attempt_id;

  if attempt_owner is null or attempt_owner <> new.user_id then
    raise exception 'student_answers.user_id % must match assessment_attempts.user_id',
      new.user_id
      using errcode = '42501';
  end if;

  if new.selected_option_id is not null then
    if not exists (
      select 1
      from public.question_options qo
      where qo.id = new.selected_option_id
        and qo.question_id = new.question_id
    ) then
      raise exception 'selected_option_id % does not belong to question_id %',
        new.selected_option_id, new.question_id
        using errcode = '23514';
    end if;
  end if;

  if new.selected_option_ids is not null and cardinality(new.selected_option_ids) > 0 then
    foreach opt_id in array new.selected_option_ids loop
      if not exists (
        select 1
        from public.question_options qo
        where qo.id = opt_id
          and qo.question_id = new.question_id
      ) then
        raise exception 'Option % in selected_option_ids does not belong to question_id %',
          opt_id, new.question_id
          using errcode = '23514';
      end if;
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_student_answer_integrity on public.student_answers;
create trigger trg_validate_student_answer_integrity
  before insert or update on public.student_answers
  for each row execute function public.validate_student_answer_integrity();

-- =============================================================================
-- 4. STRICT RLS: PUBLISHED ACADEMIC CONTENT, ADMIN GOVERNANCE & KEY ISOLATION
-- =============================================================================

-- Prevent authenticated users from probing other users' roles via direct RPC calls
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
  select
    (auth.uid() is null or auth.uid() = target_user_id)
    and exists (
      select 1
      from public.user_roles ur
      where ur.user_id = target_user_id
        and ur.role = any(allowed_roles)
    );
$$;

-- Guarantee official answer keys remain strictly server-only (never exposed to clients)
alter table public.question_answer_keys enable row level security;
revoke all on table public.question_answer_keys from anon;
revoke all on table public.question_answer_keys from authenticated;

-- Tighten question_options SELECT to require approved + published parent question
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
        and q.review_status = 'approved'
    )
  );

-- Tighten assessment_questions SELECT to require published assessment and approved+published question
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
    and exists (
      select 1
      from public.questions q
      where q.id = question_id
        and q.is_published = true
        and q.review_status = 'approved'
    )
  );

-- Admin full management policies for academic & question bank tables
drop policy if exists "Admins can manage curricula" on public.curricula;
create policy "Admins can manage curricula"
  on public.curricula
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Admins can manage knowledge nodes" on public.knowledge_nodes;
create policy "Admins can manage knowledge nodes"
  on public.knowledge_nodes
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Admins can manage questions" on public.questions;
create policy "Admins can manage questions"
  on public.questions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Admins can manage question options" on public.question_options;
create policy "Admins can manage question options"
  on public.question_options
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Admins can manage assessments" on public.assessments;
create policy "Admins can manage assessments"
  on public.assessments
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Admins can manage assessment questions" on public.assessment_questions;
create policy "Admins can manage assessment questions"
  on public.assessment_questions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- Content reviewers can inspect non-published academic content for verification
drop policy if exists "Reviewers can view all curricula" on public.curricula;
create policy "Reviewers can view all curricula"
  on public.curricula
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Reviewers can view all knowledge nodes" on public.knowledge_nodes;
create policy "Reviewers can view all knowledge nodes"
  on public.knowledge_nodes
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Reviewers can view all questions" on public.questions;
create policy "Reviewers can view all questions"
  on public.questions
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Reviewers can view all question options" on public.question_options;
create policy "Reviewers can view all question options"
  on public.question_options
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

-- Admins can inspect user role assignments (mutations stay restricted to service_role / SQL)
drop policy if exists "Admins can view all user roles" on public.user_roles;
create policy "Admins can view all user roles"
  on public.user_roles
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 5. CORE STUDYHUB RLS HARDENING & EXISTING USER PROFILE PRESERVATION
-- =============================================================================

-- Protect user email PII in `public.profiles`: restrict SELECT to profile owner or admin
drop policy if exists "Public profiles are viewable by everyone." on public.profiles;
drop policy if exists "Users can view their own profile." on public.profiles;
create policy "Users can view their own profile."
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Admins can view all profiles." on public.profiles;
create policy "Admins can view all profiles."
  on public.profiles
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']));

drop policy if exists "Users can update their own profile." on public.profiles;
create policy "Users can update their own profile."
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Scope `public.whiteboard_states` to owning user or study room creator
drop policy if exists "Whiteboards can be read by room participants." on public.whiteboard_states;
drop policy if exists "Authenticated users can update whiteboards." on public.whiteboard_states;

drop policy if exists "Users can view authorized whiteboard states." on public.whiteboard_states;
create policy "Users can view authorized whiteboard states."
  on public.whiteboard_states
  for select
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.study_rooms sr
      where sr.id = room_id
        and (sr.creator_id = auth.uid() or sr.is_active = true)
    )
  );

drop policy if exists "Owners and room hosts can manage whiteboard states." on public.whiteboard_states;
create policy "Owners and room hosts can manage whiteboard states."
  on public.whiteboard_states
  for all
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.study_rooms sr
      where sr.id = room_id
        and sr.creator_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    or exists (
      select 1
      from public.study_rooms sr
      where sr.id = room_id
        and sr.creator_id = auth.uid()
    )
  );

-- Harden handle_new_user() trigger so signups never fail on conflict or unsafe search_path
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    xp,
    level,
    current_streak,
    pet_name,
    pet_xp,
    pet_level
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Học viên mới'),
    coalesce(new.raw_user_meta_data->>'avatar_url', ''),
    0,
    1,
    0,
    'Pomo',
    0,
    1
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Safely backfill any existing auth.users missing a profiles row without overwriting existing profiles
insert into public.profiles (
  id,
  email,
  full_name,
  avatar_url,
  xp,
  level,
  current_streak,
  pet_name,
  pet_xp,
  pet_level
)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', 'Học viên mới'),
  coalesce(u.raw_user_meta_data->>'avatar_url', ''),
  0,
  1,
  0,
  'Pomo',
  0,
  1
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (id) do nothing;
