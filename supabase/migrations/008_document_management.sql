-- =============================================================================
-- StudyHub 2.0 - Sprint 2 / Step 1: Document Management Database Schema
-- Migration: 008_document_management.sql
--
-- Entities:
--   1. documents (uploaded files metadata & storage locations)
--   2. document_permissions (rights basis, storage, AI processing permissions)
--   3. document_ingestion_jobs (RAG processing pipeline audit log)
--   4. document_external_links (Loigiaihay & external reference metadata)
--
-- Security:
--   - UUID primary keys
--   - Strict Row Level Security (RLS) ensuring role-based and ownership isolation
-- =============================================================================

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) > 0),
  description text,
  subject text not null,
  grade smallint not null check (grade between 6 and 12),
  curriculum_id uuid references public.curricula(id) on delete set null,
  chapter_id uuid references public.knowledge_nodes(id) on delete set null,
  lesson_id uuid references public.knowledge_nodes(id) on delete set null,
  file_name text not null,
  file_size integer not null check (file_size > 0),
  file_mime_type text not null,
  storage_bucket text not null default 'studyhub-private-docs',
  storage_path text not null unique,
  source_type text not null default 'teacher_upload' check (
    source_type in ('teacher_upload', 'textbook_pdf', 'official_curriculum', 'reference_doc')
  ),
  processing_status text not null default 'pending' check (
    processing_status in ('pending', 'processing', 'completed', 'failed', 'stopped')
  ),
  permission_status text not null default 'pending_review' check (
    permission_status in ('pending_review', 'approved', 'rejected', 'revoked')
  ),
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_documents_status
  on public.documents (permission_status, processing_status);

create index if not exists idx_documents_uploader
  on public.documents (uploaded_by);

drop trigger if exists trg_documents_updated_at on public.documents;
create trigger trg_documents_updated_at
  before update on public.documents
  for each row execute function public.set_diagnosis_updated_at();


create table if not exists public.document_permissions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique references public.documents(id) on delete cascade,
  rights_basis text not null default 'educational_fair_use' check (
    rights_basis in ('public_domain', 'creative_commons', 'educational_fair_use', 'explicit_license')
  ),
  storage_permission boolean not null default true,
  ai_processing_permission boolean not null default false,
  verification_status text not null default 'pending_review' check (
    verification_status in ('pending_review', 'approved', 'rejected', 'revoked')
  ),
  reviewed_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_permissions_status
  on public.document_permissions (verification_status);

drop trigger if exists trg_document_permissions_updated_at on public.document_permissions;
create trigger trg_document_permissions_updated_at
  before update on public.document_permissions
  for each row execute function public.set_diagnosis_updated_at();


create table if not exists public.document_ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  status text not null default 'pending' check (
    status in ('pending', 'running', 'success', 'failed', 'stopped')
  ),
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_ingestion_jobs_doc
  on public.document_ingestion_jobs (document_id, status);

drop trigger if exists trg_document_ingestion_jobs_updated_at on public.document_ingestion_jobs;
create trigger trg_document_ingestion_jobs_updated_at
  before update on public.document_ingestion_jobs
  for each row execute function public.set_diagnosis_updated_at();


create table if not exists public.document_external_links (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) > 0),
  url text not null check (char_length(btrim(url)) > 0),
  source_name text not null check (char_length(btrim(source_name)) > 0),
  subject text not null,
  grade smallint not null check (grade between 6 and 12),
  curriculum_id uuid references public.curricula(id) on delete set null,
  lesson_id uuid references public.knowledge_nodes(id) on delete set null,
  description text,
  permission_notes text,
  verification_status text not null default 'verified' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_external_links_source
  on public.document_external_links (source_name);

drop trigger if exists trg_document_external_links_updated_at on public.document_external_links;
create trigger trg_document_external_links_updated_at
  before update on public.document_external_links
  for each row execute function public.set_diagnosis_updated_at();


-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

alter table public.documents enable row level security;
alter table public.document_permissions enable row level security;
alter table public.document_ingestion_jobs enable row level security;
alter table public.document_external_links enable row level security;

-- Documents Policies
drop policy if exists "Reviewers and admins can view all documents" on public.documents;
create policy "Reviewers and admins can view all documents"
  on public.documents
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Users can view their own documents" on public.documents;
create policy "Users can view their own documents"
  on public.documents
  for select
  to authenticated
  using (auth.uid() = uploaded_by);

drop policy if exists "Authenticated users can view approved active documents" on public.documents;
create policy "Authenticated users can view approved active documents"
  on public.documents
  for select
  to authenticated
  using (permission_status = 'approved' and processing_status = 'completed');

drop policy if exists "Reviewers and admins can insert documents" on public.documents;
create policy "Reviewers and admins can insert documents"
  on public.documents
  for insert
  to authenticated
  with check (
    auth.uid() = uploaded_by
    and (
      public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer'])
      or source_type = 'teacher_upload'
    )
  );

drop policy if exists "Reviewers and admins can update documents" on public.documents;
create policy "Reviewers and admins can update documents"
  on public.documents
  for update
  to authenticated
  using (
    auth.uid() = uploaded_by
    or public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer'])
  );

drop policy if exists "Admins can delete documents" on public.documents;
create policy "Admins can delete documents"
  on public.documents
  for delete
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']));


-- Document Permissions Policies
drop policy if exists "Reviewers and admins can manage document permissions" on public.document_permissions;
create policy "Reviewers and admins can manage document permissions"
  on public.document_permissions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Users can view permissions of their documents" on public.document_permissions;
create policy "Users can view permissions of their documents"
  on public.document_permissions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id and d.uploaded_by = auth.uid()
    )
  );


-- Document Ingestion Jobs Policies
drop policy if exists "Reviewers and admins can manage ingestion jobs" on public.document_ingestion_jobs;
create policy "Reviewers and admins can manage ingestion jobs"
  on public.document_ingestion_jobs
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));


-- Document External Links Policies
drop policy if exists "Authenticated users can view verified external links" on public.document_external_links;
create policy "Authenticated users can view verified external links"
  on public.document_external_links
  for select
  to authenticated
  using (verification_status = 'verified');

drop policy if exists "Admins can manage external links" on public.document_external_links;
create policy "Admins can manage external links"
  on public.document_external_links
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));
