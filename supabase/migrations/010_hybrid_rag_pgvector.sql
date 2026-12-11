-- =============================================================================
-- StudyHub 2.0 - Sprint 3: Hybrid RAG & pgvector Database Schema
-- Migration: 010_hybrid_rag_pgvector.sql
-- =============================================================================

-- 1. Enable pgvector extension (idempotent)
create extension if not exists vector schema extensions;

-- 2. Create document_chunks table for hybrid RAG retrieval
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  chunk_index integer not null default 0,
  content text not null check (char_length(btrim(content)) > 0),
  metadata jsonb not null default '{}'::jsonb,
  embedding extensions.vector(768),
  embedding_model text not null default 'text-embedding-004',
  embedding_status text not null default 'pending' check (
    embedding_status in ('pending', 'processing', 'completed', 'failed')
  ),
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint uq_document_chunk_idx unique (document_id, chunk_index)
);

create index if not exists idx_document_chunks_doc
  on public.document_chunks (document_id);

create index if not exists idx_document_chunks_status
  on public.document_chunks (embedding_status);

-- 3. Create Vector HNSW index for fast similarity search using cosine distance
create index if not exists idx_document_chunks_embedding_hnsw
  on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- 4. Create Full-Text Search GIN index for keyword matching
create index if not exists idx_document_chunks_fts
  on public.document_chunks
  using gin (to_tsvector('simple', content));

drop trigger if exists trg_document_chunks_updated_at on public.document_chunks;
create trigger trg_document_chunks_updated_at
  before update on public.document_chunks
  for each row execute function public.set_diagnosis_updated_at();

-- 5. Row Level Security (RLS) for document_chunks
alter table public.document_chunks enable row level security;

drop policy if exists "Reviewers and admins can manage document chunks" on public.document_chunks;
create policy "Reviewers and admins can manage document chunks"
  on public.document_chunks
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Users can view chunks of approved active documents" on public.document_chunks;
create policy "Users can view chunks of approved active documents"
  on public.document_chunks
  for select
  to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_id
      and d.permission_status = 'approved'
      and d.processing_status in ('ready', 'completed')
    )
  );

-- 6. RPC function for Vector Similarity Search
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
  where dc.embedding_status = 'completed'
    and dc.embedding is not null
    and d.permission_status = 'approved'
    and d.processing_status in ('ready', 'completed')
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
