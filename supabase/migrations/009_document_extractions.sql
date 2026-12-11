-- =============================================================================
-- StudyHub 2.0 - Sprint 2 / Step 2: Document Extraction Schema
-- Migration: 009_document_extractions.sql
-- =============================================================================

-- 1. Update documents processing_status constraint to support 'ready' status
alter table public.documents drop constraint if exists documents_processing_status_check;
alter table public.documents add constraint documents_processing_status_check
  check (processing_status in ('pending', 'processing', 'ready', 'completed', 'failed', 'stopped'));

-- 2. Create document_extractions table
create table if not exists public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique references public.documents(id) on delete cascade,
  extracted_text text not null,
  extraction_method text not null default 'auto',
  extraction_version text not null default '1.0',
  page_count integer,
  extracted_at timestamptz not null default timezone('utc', now()),
  status text not null default 'completed' check (status in ('completed', 'failed')),
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_extractions_doc
  on public.document_extractions (document_id);

drop trigger if exists trg_document_extractions_updated_at on public.document_extractions;
create trigger trg_document_extractions_updated_at
  before update on public.document_extractions
  for each row execute function public.set_diagnosis_updated_at();

-- 3. Enable RLS on document_extractions
alter table public.document_extractions enable row level security;

drop policy if exists "Reviewers and admins can manage document extractions" on public.document_extractions;
create policy "Reviewers and admins can manage document extractions"
  on public.document_extractions
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Users can view extractions of approved documents or their own" on public.document_extractions;
create policy "Users can view extractions of approved documents or their own"
  on public.document_extractions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id
      and (
        d.uploaded_by = auth.uid()
        or (d.permission_status = 'approved' and d.processing_status in ('ready', 'completed'))
      )
    )
  );
