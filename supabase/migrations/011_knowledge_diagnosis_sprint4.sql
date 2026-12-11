-- =============================================================================
-- StudyHub 2.0 - Sprint 4: Knowledge Diagnosis Engine Enhancements
-- Migration: 011_knowledge_diagnosis_sprint4.sql
-- =============================================================================

-- 1. Create learning_recommendations table for personalized study paths & gap remediation
create table if not exists public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid references public.knowledge_nodes(id) on delete set null,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  reason text not null check (char_length(btrim(reason)) > 0),
  status text not null default 'active' check (status in ('active', 'completed', 'dismissed')),
  recommended_action text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_learning_recommendations_user
  on public.learning_recommendations (user_id, status, priority);

drop trigger if exists trg_learning_recommendations_updated_at on public.learning_recommendations;
create trigger trg_learning_recommendations_updated_at
  before update on public.learning_recommendations
  for each row execute function public.set_diagnosis_updated_at();

alter table public.learning_recommendations enable row level security;

drop policy if exists "Users can view their own learning recommendations" on public.learning_recommendations;
create policy "Users can view their own learning recommendations"
  on public.learning_recommendations
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can update their own learning recommendations status" on public.learning_recommendations;
create policy "Users can update their own learning recommendations status"
  on public.learning_recommendations
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Security definer RPC function for backend server grading against question_answer_keys
create or replace function public.get_question_answer_keys(q_ids uuid[])
returns table (
  question_id uuid,
  correct_option_id uuid,
  correct_option_ids uuid[],
  accepted_text_answers jsonb,
  explanation text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  select
    kak.question_id,
    kak.correct_option_id,
    kak.correct_option_ids,
    kak.accepted_text_answers,
    kak.explanation
  from public.question_answer_keys kak
  where kak.question_id = any(q_ids);
end;
$$;

revoke all on function public.get_question_answer_keys(uuid[]) from public, anon, authenticated;
grant execute on function public.get_question_answer_keys(uuid[]) to service_role;
