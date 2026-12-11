-- =============================================================================
-- StudyHub 2.0 - Sprint 6: Admin Dashboard, Extended RBAC, Audit Log & Governance
-- Migration: 013_admin_rbac_audit_sprint6.sql
--
-- Non-destructive additive migration extending Sprints 1–5:
--   1. Extends `public.user_roles` to support 6-tier RBAC:
--      super_admin, admin, content_manager, reviewer (alias: content_reviewer),
--      teacher, student.
--   2. Updates `public.has_diagnosis_role` so `super_admin` satisfies all privileged checks
--      and `reviewer`/`content_manager` map cleanly across content policies.
--   3. Adds account lifecycle fields to `public.profiles` (active/suspended/locked/pending).
--   4. Creates append-only `public.audit_logs` with immutability trigger.
--   5. Creates `public.document_status_history` and tightens `match_document_chunks`
--      to verify `document_permissions.ai_processing_permission = true`.
--   6. Extends `public.questions` with `version`, `origin_type`, `ai_source_metadata`
--      and adds `public.question_revisions` for version history.
--   7. Extends `public.ai_prompt_versions` and adds `public.ai_system_settings`
--      (non-secret AI feature & model configuration).
-- =============================================================================

-- =============================================================================
-- 1. EXTEND RBAC ROLES & HELPER FUNCTION
-- =============================================================================
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.user_roles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%role%'
  loop
    execute format('alter table public.user_roles drop constraint %I', c_name);
  end loop;
end $$;

alter table public.user_roles
  add constraint user_roles_role_check check (
    role in (
      'student',
      'teacher',
      'content_reviewer',
      'reviewer',
      'content_manager',
      'admin',
      'super_admin'
    )
  );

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
        and (
          ur.role = 'super_admin'
          or ur.role = any(allowed_roles)
          or ('content_reviewer' = any(allowed_roles) and ur.role in ('reviewer', 'content_manager'))
          or ('admin' = any(allowed_roles) and ur.role = 'super_admin')
        )
    );
$$;

revoke all on function public.has_diagnosis_role(uuid, text[]) from public, anon;
grant execute on function public.has_diagnosis_role(uuid, text[]) to authenticated, service_role;

-- Allow super_admin to view all user_roles (already covered via super_admin -> admin above)
-- Also allow content_manager to manage curricula, knowledge_nodes, questions, and options
drop policy if exists "Content managers can manage curricula" on public.curricula;
create policy "Content managers can manage curricula"
  on public.curricula
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']));

drop policy if exists "Content managers can manage knowledge nodes" on public.knowledge_nodes;
create policy "Content managers can manage knowledge nodes"
  on public.knowledge_nodes
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']));

drop policy if exists "Content managers can manage questions" on public.questions;
create policy "Content managers can manage questions"
  on public.questions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager', 'reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager', 'reviewer']));

drop policy if exists "Content managers can manage question options" on public.question_options;
create policy "Content managers can manage question options"
  on public.question_options
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager']));

-- =============================================================================
-- 2. USER ACCOUNT LIFECYCLE FIELDS ON `public.profiles`
-- =============================================================================
alter table public.profiles
  add column if not exists account_status text not null default 'active',
  add column if not exists status_reason text,
  add column if not exists status_updated_at timestamptz,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

alter table public.profiles
  drop constraint if exists profiles_account_status_check;
alter table public.profiles
  add constraint profiles_account_status_check check (
    account_status in ('active', 'suspended', 'locked', 'pending')
  );

-- =============================================================================
-- 3. APPEND-ONLY AUDIT LOGS
-- =============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null check (char_length(btrim(action)) > 0),
  resource_type text not null check (char_length(btrim(resource_type)) > 0),
  resource_id text,
  result text not null default 'success' check (result in ('success', 'denied', 'failure')),
  metadata jsonb not null default '{}'::jsonb,
  correlation_id text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

create index if not exists idx_audit_logs_actor
  on public.audit_logs (actor_id, created_at desc);

create index if not exists idx_audit_logs_resource
  on public.audit_logs (resource_type, resource_id, created_at desc);

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only and cannot be modified or deleted.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_prevent_audit_log_mutation on public.audit_logs;
create trigger trg_prevent_audit_log_mutation
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

alter table public.audit_logs enable row level security;

revoke update, delete on table public.audit_logs from anon, authenticated;

drop policy if exists "Admins can view audit logs" on public.audit_logs;
create policy "Admins can view audit logs"
  on public.audit_logs
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']));

drop policy if exists "Privileged actors can append their own audit logs" on public.audit_logs;
create policy "Privileged actors can append their own audit logs"
  on public.audit_logs
  for insert
  to authenticated
  with check (
    auth.uid() = actor_id
    and public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'content_reviewer', 'reviewer', 'teacher']
    )
  );

-- =============================================================================
-- 4. DOCUMENT STATUS HISTORY & HYBRID RAG REVOCATION SYNC
-- =============================================================================
create table if not exists public.document_status_history (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  previous_permission_status text,
  next_permission_status text not null,
  previous_processing_status text,
  next_processing_status text,
  changed_by uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_status_history_doc
  on public.document_status_history (document_id, created_at desc);

alter table public.document_status_history enable row level security;

drop policy if exists "Reviewers and admins can view document status history" on public.document_status_history;
create policy "Reviewers and admins can view document status history"
  on public.document_status_history
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer', 'reviewer', 'content_manager']));

drop policy if exists "Reviewers and admins can insert document status history" on public.document_status_history;
create policy "Reviewers and admins can insert document status history"
  on public.document_status_history
  for insert
  to authenticated
  with check (
    auth.uid() = changed_by
    and public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer', 'reviewer', 'content_manager'])
  );

-- Allow 'revoked' status on document_chunks so revoked chunks are explicitly invalidated
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.document_chunks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%embedding_status%'
  loop
    execute format('alter table public.document_chunks drop constraint %I', c_name);
  end loop;
end $$;

alter table public.document_chunks
  add constraint document_chunks_embedding_status_check check (
    embedding_status in ('pending', 'processing', 'completed', 'failed', 'revoked')
  );

-- Tighten match_document_chunks RPC so revoked or permission-stripped documents NEVER appear
create or replace function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_threshold double precision default 0.3,
  match_count integer default 5,
  filter_subject text default null,
  filter_grade smallint default null
)
returns table (
  chunk_id uuid,
  document_id uuid,
  content text,
  metadata jsonb,
  similarity double precision,
  document_title text,
  subject text,
  grade smallint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  select
    dc.id as chunk_id,
    dc.document_id,
    dc.content,
    dc.metadata,
    (1 - (dc.embedding operator(extensions.<=>) query_embedding)) as similarity,
    d.title as document_title,
    d.subject,
    d.grade
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  join public.document_permissions dp on dp.document_id = d.id
  where dc.embedding_status = 'completed'
    and dc.embedding is not null
    and d.permission_status = 'approved'
    and d.processing_status in ('ready', 'completed')
    and dp.verification_status = 'approved'
    and dp.storage_permission = true
    and dp.ai_processing_permission = true
    and (filter_subject is null or d.subject ilike '%' || filter_subject || '%')
    and (filter_grade is null or d.grade = filter_grade)
    and (1 - (dc.embedding operator(extensions.<=>) query_embedding)) >= match_threshold
  order by dc.embedding operator(extensions.<=>) query_embedding asc
  limit match_count;
end;
$$;

revoke all on function public.match_document_chunks(
  extensions.vector,
  double precision,
  integer,
  text,
  smallint
) from public, anon;
grant execute on function public.match_document_chunks(
  extensions.vector,
  double precision,
  integer,
  text,
  smallint
) to authenticated, service_role;

-- =============================================================================
-- 5. QUESTION BANK VERSIONING & AI ORIGIN TAGGING
-- =============================================================================
alter table public.questions
  add column if not exists version integer not null default 1 check (version >= 1),
  add column if not exists origin_type text not null default 'manual',
  add column if not exists ai_source_metadata jsonb not null default '{}'::jsonb,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

alter table public.questions
  drop constraint if exists questions_origin_type_check;
alter table public.questions
  add constraint questions_origin_type_check check (
    origin_type in ('manual', 'curriculum_import', 'ai_generated')
  );

create table if not exists public.question_revisions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  version integer not null check (version >= 1),
  prompt text not null,
  question_type text not null,
  cognitive_level text not null,
  difficulty_level smallint,
  review_status text not null,
  source_reference text,
  changed_by uuid references public.profiles(id) on delete set null,
  change_note text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_question_revisions_question
  on public.question_revisions (question_id, version desc);

alter table public.question_revisions enable row level security;

drop policy if exists "Content staff can view and log question revisions" on public.question_revisions;
create policy "Content staff can view and log question revisions"
  on public.question_revisions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager', 'reviewer', 'content_reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_manager', 'reviewer', 'content_reviewer']));

-- =============================================================================
-- 6. AI PROMPT VERSIONS EXTENSION & NON-SECRET SYSTEM SETTINGS
-- =============================================================================
alter table public.ai_prompt_versions
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists activated_by uuid references public.profiles(id) on delete set null,
  add column if not exists activated_at timestamptz;

create table if not exists public.ai_system_settings (
  id text primary key default 'default',
  active_provider text not null default 'gemini',
  chat_model text not null default 'gemini-4-hydrogen',
  embedding_model text not null default 'text-embedding-004',
  rag_enabled boolean not null default true,
  tutor_enabled boolean not null default true,
  socratic_enabled boolean not null default true,
  practice_enabled boolean not null default true,
  max_context_chunks integer not null default 6 check (max_context_chunks between 1 and 12),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_ai_system_settings_updated_at on public.ai_system_settings;
create trigger trg_ai_system_settings_updated_at
  before update on public.ai_system_settings
  for each row execute function public.set_diagnosis_updated_at();

alter table public.ai_system_settings enable row level security;

drop policy if exists "Admins can view ai system settings" on public.ai_system_settings;
create policy "Admins can view ai system settings"
  on public.ai_system_settings
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']));

drop policy if exists "Admins can update ai system settings" on public.ai_system_settings;
create policy "Admins can update ai system settings"
  on public.ai_system_settings
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']));

insert into public.ai_system_settings (
  id,
  active_provider,
  chat_model,
  embedding_model,
  rag_enabled,
  tutor_enabled,
  socratic_enabled,
  practice_enabled,
  max_context_chunks
)
values (
  'default',
  'gemini',
  'gemini-4-hydrogen',
  'text-embedding-004',
  true,
  true,
  true,
  true,
  6
)
on conflict (id) do nothing;
