-- =============================================================================
-- StudyHub 2.0 - Sprint 5: AI Tutor & Socratic Learning Engine Schema
-- Migration: 012_ai_tutor_sprint5.sql
--
-- Non-destructive extension of Sprint 1 AI Foundation tables:
--   1. Extends `public.ai_conversations` with tutor mode, source mode, lesson context,
--      and Socratic guidance state tracking.
--   2. Extends `public.ai_messages` with evidence status, verified citations JSONB,
--      and structured tutor metadata (hints, explanation blocks, practice items).
--   3. Adds `public.ai_learning_feedback` for structured student feedback
--      without inflating mastery scores.
--   4. Adds `public.ai_practice_sessions` so practice answer keys remain strictly
--      server-side until verified submission.
-- =============================================================================

-- 1. Extend ai_conversations
alter table public.ai_conversations
  add column if not exists mode text not null default 'tutor'
    check (mode in ('tutor', 'socratic', 'explain', 'practice', 'general')),
  add column if not exists source_mode text not null default 'tutor'
    check (source_mode in ('grounded', 'tutor', 'general')),
  add column if not exists lesson_id uuid references public.knowledge_nodes(id) on delete set null,
  add column if not exists topic_title text,
  add column if not exists textbook_series text not null default 'GDPT 2018 – Kết nối tri thức',
  add column if not exists socratic_state jsonb not null default '{}'::jsonb;

create index if not exists idx_ai_conversations_user_subject
  on public.ai_conversations (user_id, subject_id, updated_at desc);

-- 2. Extend ai_messages
alter table public.ai_messages
  add column if not exists mode text,
  add column if not exists evidence_status text,
  add column if not exists answer_type text,
  add column if not exists citations jsonb not null default '[]'::jsonb,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- 3. Create ai_practice_sessions (server-isolated answer keys for AI-generated practice)
create table if not exists public.ai_practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete cascade,
  topic_id uuid references public.knowledge_nodes(id) on delete set null,
  subject text not null default 'Vật lý',
  grade smallint not null default 10 check (grade between 6 and 12),
  question_type text not null check (question_type in ('multiple_choice', 'true_false', 'short_answer')),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  correct_answer text not null,
  explanation text not null,
  hint text,
  student_answer text,
  is_correct boolean,
  attempted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ai_practice_sessions_user
  on public.ai_practice_sessions (user_id, created_at desc);

drop trigger if exists trg_ai_practice_sessions_updated_at on public.ai_practice_sessions;
create trigger trg_ai_practice_sessions_updated_at
  before update on public.ai_practice_sessions
  for each row execute function public.set_diagnosis_updated_at();

alter table public.ai_practice_sessions enable row level security;

drop policy if exists "Users can manage their own ai practice sessions" on public.ai_practice_sessions;
create policy "Users can manage their own ai practice sessions"
  on public.ai_practice_sessions
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Create ai_learning_feedback
create table if not exists public.ai_learning_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete set null,
  message_id uuid references public.ai_messages(id) on delete set null,
  topic_id uuid references public.knowledge_nodes(id) on delete set null,
  feedback_type text not null check (
    feedback_type in ('helpful', 'unclear', 'too_hard', 'too_easy', 'incorrect_citation', 'note')
  ),
  rating smallint check (rating is null or (rating between 1 and 5)),
  comment text,
  citations_used jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ai_learning_feedback_user
  on public.ai_learning_feedback (user_id, created_at desc);

alter table public.ai_learning_feedback enable row level security;

drop policy if exists "Users can view their own ai learning feedback" on public.ai_learning_feedback;
create policy "Users can view their own ai learning feedback"
  on public.ai_learning_feedback
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own ai learning feedback" on public.ai_learning_feedback;
create policy "Users can insert their own ai learning feedback"
  on public.ai_learning_feedback
  for insert
  to authenticated
  with check (auth.uid() = user_id);
