-- =============================================================================
-- StudyHub 2.0 - Sprint 8: Interactive Learning Experience
-- Migration: 015_interactive_learning_sprint8.sql
--
-- Non-destructive additive migration extending migrations 001-014.
-- Reuses existing tables:
--   - public.profiles
--   - public.curricula
--   - public.knowledge_nodes
--   - public.knowledge_prerequisites
--   - public.knowledge_concepts
--   - public.learning_objectives
--   - public.lesson_progress (extended non-destructively from 014)
--   - public.study_sessions & public.learning_activity_events (from 014)
--   - public.ai_conversations (extended non-destructively from 012)
-- =============================================================================

-- =============================================================================
-- 1. LESSONS (Structured Lesson Metadata + Editorial Publishing Lifecycle)
-- =============================================================================
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  chapter_node_id uuid references public.knowledge_nodes(id) on delete set null,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  slug text not null check (char_length(btrim(slug)) > 0 and char_length(slug) <= 160),
  title text not null check (char_length(btrim(title)) > 0 and char_length(title) <= 240),
  summary text,
  learning_objectives jsonb not null default '[]'::jsonb,
  estimated_minutes integer not null default 20 check (estimated_minutes >= 1 and estimated_minutes <= 300),
  difficulty_level smallint not null default 2 check (difficulty_level between 1 and 5),
  status text not null default 'draft' check (
    status in ('draft', 'in_review', 'approved', 'published', 'archived')
  ),
  current_version integer not null default 1 check (current_version >= 1),
  published_version integer check (published_version is null or published_version >= 1),
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lessons_unique_knowledge_node unique (knowledge_node_id),
  constraint lessons_unique_curriculum_slug unique (curriculum_id, slug)
);

create index if not exists idx_lessons_curriculum_status
  on public.lessons (curriculum_id, status, updated_at desc);

create index if not exists idx_lessons_chapter_node
  on public.lessons (chapter_node_id, status);

drop trigger if exists trg_lessons_updated_at on public.lessons;
create trigger trg_lessons_updated_at
  before update on public.lessons
  for each row execute function public.set_diagnosis_updated_at();

alter table public.lessons enable row level security;

drop policy if exists "Students can view published lessons only" on public.lessons;
create policy "Students can view published lessons only"
  on public.lessons
  for select
  to authenticated
  using (status = 'published');

drop policy if exists "Content staff can view all lessons" on public.lessons;
create policy "Content staff can view all lessons"
  on public.lessons
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

drop policy if exists "Authors can create and edit draft lessons" on public.lessons;
create policy "Authors can create and edit draft lessons"
  on public.lessons
  for insert
  to authenticated
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'teacher']
    )
    and status in ('draft', 'in_review')
  );

drop policy if exists "Authors and reviewers can update lessons" on public.lessons;
create policy "Authors and reviewers can update lessons"
  on public.lessons
  for update
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  )
  with check (
    (
      public.has_diagnosis_role(auth.uid(), array['super_admin', 'admin', 'reviewer', 'content_reviewer'])
    )
    or (
      public.has_diagnosis_role(auth.uid(), array['content_manager', 'teacher'])
      and status in ('draft', 'in_review')
    )
  );

drop policy if exists "Admins can delete lessons" on public.lessons;
create policy "Admins can delete lessons"
  on public.lessons
  for delete
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['super_admin', 'admin']));

-- =============================================================================
-- 2. LESSON SECTIONS (8 Structured Section Types)
-- =============================================================================
create table if not exists public.lesson_sections (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  section_key text not null check (char_length(btrim(section_key)) > 0 and char_length(section_key) <= 100),
  title text not null check (char_length(btrim(title)) > 0 and char_length(title) <= 240),
  section_type text not null check (
    section_type in ('TEXT', 'FORMULA', 'IMAGE', 'VIDEO', 'EXAMPLE', 'CALLOUT', 'INTERACTIVE', 'SUMMARY')
  ),
  sort_order integer not null default 0 check (sort_order >= 0),
  content_json jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  estimated_seconds integer not null default 120 check (estimated_seconds >= 0 and estimated_seconds <= 7200),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lesson_sections_unique_key unique (lesson_id, section_key)
);

create index if not exists idx_lesson_sections_lesson_order
  on public.lesson_sections (lesson_id, sort_order asc);

drop trigger if exists trg_lesson_sections_updated_at on public.lesson_sections;
create trigger trg_lesson_sections_updated_at
  before update on public.lesson_sections
  for each row execute function public.set_diagnosis_updated_at();

alter table public.lesson_sections enable row level security;

drop policy if exists "Students can view published sections of published lessons" on public.lesson_sections;
create policy "Students can view published sections of published lessons"
  on public.lesson_sections
  for select
  to authenticated
  using (
    is_published = true
    and status = 'published'
    and exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and l.status = 'published'
    )
  );

drop policy if exists "Content staff can view all lesson sections" on public.lesson_sections;
create policy "Content staff can view all lesson sections"
  on public.lesson_sections
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

drop policy if exists "Authors and admins can manage lesson sections" on public.lesson_sections;
create policy "Authors and admins can manage lesson sections"
  on public.lesson_sections
  for all
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'teacher']
    )
  )
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'teacher']
    )
  );

-- =============================================================================
-- 3. IMMUTABLE LESSON VERSION SNAPSHOTS & CONTENT REVIEWS
-- =============================================================================
create table if not exists public.lesson_versions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  title text not null,
  summary text,
  learning_objectives jsonb not null default '[]'::jsonb,
  sections_snapshot jsonb not null default '[]'::jsonb,
  status_at_snapshot text not null check (
    status_at_snapshot in ('draft', 'in_review', 'approved', 'published', 'archived')
  ),
  change_summary text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint lesson_versions_unique_version unique (lesson_id, version_number)
);

create index if not exists idx_lesson_versions_lesson
  on public.lesson_versions (lesson_id, version_number desc);

alter table public.lesson_versions enable row level security;
revoke update, delete on table public.lesson_versions from anon, authenticated;

drop policy if exists "Staff can view lesson versions" on public.lesson_versions;
create policy "Staff can view lesson versions"
  on public.lesson_versions
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

drop policy if exists "Staff can insert lesson versions" on public.lesson_versions;
create policy "Staff can insert lesson versions"
  on public.lesson_versions
  for insert
  to authenticated
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

create table if not exists public.lesson_content_reviews (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  reviewer_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null check (
    action in ('submit_review', 'approve', 'request_changes', 'publish', 'revoke', 'archive')
  ),
  comment text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_lesson_content_reviews_lesson
  on public.lesson_content_reviews (lesson_id, created_at desc);

alter table public.lesson_content_reviews enable row level security;
revoke update, delete on table public.lesson_content_reviews from anon, authenticated;

drop policy if exists "Staff can view lesson review logs" on public.lesson_content_reviews;
create policy "Staff can view lesson review logs"
  on public.lesson_content_reviews
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

drop policy if exists "Staff can insert lesson review logs" on public.lesson_content_reviews;
create policy "Staff can insert lesson review logs"
  on public.lesson_content_reviews
  for insert
  to authenticated
  with check (
    auth.uid() = reviewer_id
    and public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer', 'teacher']
    )
  );

-- =============================================================================
-- 4. EXTEND `public.lesson_progress` (FROM 014) + SECTION PROGRESS
-- =============================================================================
alter table public.lesson_progress
  add column if not exists lesson_id uuid references public.lessons(id) on delete set null,
  add column if not exists last_section_id uuid references public.lesson_sections(id) on delete set null,
  add column if not exists revisit_count integer not null default 0 check (revisit_count >= 0),
  add column if not exists last_opened_at timestamptz;

create table if not exists public.lesson_section_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  section_id uuid not null references public.lesson_sections(id) on delete cascade,
  is_viewed boolean not null default false,
  viewed_at timestamptz,
  valid_study_seconds integer not null default 0 check (valid_study_seconds >= 0 and valid_study_seconds <= 28800),
  interaction_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lesson_section_progress_unique_user_section unique (user_id, section_id)
);

create index if not exists idx_lesson_section_progress_user_lesson
  on public.lesson_section_progress (user_id, lesson_id);

drop trigger if exists trg_lesson_section_progress_updated_at on public.lesson_section_progress;
create trigger trg_lesson_section_progress_updated_at
  before update on public.lesson_section_progress
  for each row execute function public.set_diagnosis_updated_at();

alter table public.lesson_section_progress enable row level security;

drop policy if exists "Students manage their own lesson section progress" on public.lesson_section_progress;
create policy "Students manage their own lesson section progress"
  on public.lesson_section_progress
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 5. PERSONAL LESSON NOTES & BOOKMARKS (Strict User Ownership)
-- =============================================================================
create table if not exists public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  knowledge_node_id uuid references public.knowledge_nodes(id) on delete cascade,
  section_id uuid references public.lesson_sections(id) on delete set null,
  title text check (title is null or char_length(title) <= 180),
  content text not null check (char_length(btrim(content)) > 0 and char_length(content) <= 8000),
  tags text[] not null default '{}'::text[],
  is_important boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lesson_notes_target_check check (lesson_id is not null or knowledge_node_id is not null)
);

create index if not exists idx_lesson_notes_user_lesson
  on public.lesson_notes (user_id, knowledge_node_id, updated_at desc);

drop trigger if exists trg_lesson_notes_updated_at on public.lesson_notes;
create trigger trg_lesson_notes_updated_at
  before update on public.lesson_notes
  for each row execute function public.set_diagnosis_updated_at();

alter table public.lesson_notes enable row level security;

drop policy if exists "Students can manage only their own lesson notes" on public.lesson_notes;
create policy "Students can manage only their own lesson notes"
  on public.lesson_notes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.lesson_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  section_id uuid references public.lesson_sections(id) on delete set null,
  label text check (label is null or char_length(label) <= 200),
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_lesson_bookmarks_unique_user_target
  on public.lesson_bookmarks (
    user_id,
    knowledge_node_id,
    coalesce(section_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create index if not exists idx_lesson_bookmarks_user
  on public.lesson_bookmarks (user_id, created_at desc);

alter table public.lesson_bookmarks enable row level security;

drop policy if exists "Students can manage only their own bookmarks" on public.lesson_bookmarks;
create policy "Students can manage only their own bookmarks"
  on public.lesson_bookmarks
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 6. EXTEND `public.ai_conversations` FOR LESSON PLAYER CONTEXT
-- =============================================================================
alter table public.ai_conversations
  add column if not exists curriculum_id uuid references public.curricula(id) on delete set null,
  add column if not exists chapter_id uuid references public.knowledge_nodes(id) on delete set null,
  add column if not exists lesson_content_id uuid references public.lessons(id) on delete set null,
  add column if not exists current_section_id uuid references public.lesson_sections(id) on delete set null,
  add column if not exists learning_mode text;
