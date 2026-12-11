-- =============================================================================
-- StudyHub 2.0 - External Learning Resources Module (Phase 1)
-- Migration: 006_learning_resources.sql
--
-- Adds `public.learning_resources` for managing external reference links
-- (e.g., Loigiaihay, Hoc247, VietJack) tied to curriculum lessons (knowledge_nodes).
-- Enforces strict RLS: students read verified resources; admins can manage.
-- =============================================================================

create table if not exists public.learning_resources (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  source_name text not null check (char_length(btrim(source_name)) > 0),
  source_url text not null check (char_length(btrim(source_url)) > 0),
  resource_type text not null default 'textbook_solution' check (
    resource_type in ('textbook_solution', 'video_lecture', 'practice_quiz', 'reference_article')
  ),
  verification_status text not null default 'verified' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  usage_notes text,
  last_checked_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_learning_resources_lesson
  on public.learning_resources (lesson_id);

create index if not exists idx_learning_resources_source
  on public.learning_resources (source_name);

drop trigger if exists trg_learning_resources_updated_at on public.learning_resources;
create trigger trg_learning_resources_updated_at
  before update on public.learning_resources
  for each row execute function public.set_diagnosis_updated_at();

alter table public.learning_resources enable row level security;

-- Policies
drop policy if exists "Authenticated users can view verified active learning resources" on public.learning_resources;
create policy "Authenticated users can view verified active learning resources"
  on public.learning_resources
  for select
  to authenticated
  using (
    verification_status = 'verified'
    and exists (
      select 1 from public.knowledge_nodes kn
      join public.curricula c on c.id = kn.curriculum_id
      where kn.id = lesson_id and kn.is_active = true and c.is_active = true
    )
  );

drop policy if exists "Reviewers and admins can view all learning resources" on public.learning_resources;
create policy "Reviewers and admins can view all learning resources"
  on public.learning_resources
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Admins can manage learning resources" on public.learning_resources;
create policy "Admins can manage learning resources"
  on public.learning_resources
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));
