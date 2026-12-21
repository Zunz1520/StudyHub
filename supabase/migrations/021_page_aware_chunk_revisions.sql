-- Immutable page-aware chunk revisions.
-- Lock order for revision operations: documents -> document_permissions ->
-- document_ingestion_jobs (when supplied) -> document_chunk_revisions.

create table if not exists public.document_chunk_revisions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete restrict,
  revision_number integer not null check (revision_number > 0),
  source_content_hash text not null,
  embedding_model text not null,
  embedding_version text not null,
  status text not null check (status in ('building', 'active', 'retired', 'failed')),
  expected_chunk_count integer not null check (expected_chunk_count > 0),
  expected_embedding_count integer not null check (expected_embedding_count >= 0),
  build_token uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  activated_at timestamptz,
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint uq_document_chunk_revision_number unique (document_id, revision_number),
  constraint document_chunk_revision_build_lease_check check (
    (status = 'building' and build_token is not null and lease_expires_at is not null)
    or (status <> 'building' and build_token is null and lease_expires_at is null)
  )
);

create unique index if not exists uq_document_chunk_revision_active
  on public.document_chunk_revisions (document_id)
  where status = 'active';
create unique index if not exists uq_document_chunk_revision_building
  on public.document_chunk_revisions (document_id)
  where status = 'building';
create index if not exists idx_document_chunk_revisions_document_status
  on public.document_chunk_revisions (document_id, status, revision_number desc);

alter table public.document_chunks
  add column if not exists revision_id uuid,
  add column if not exists revision_build_token uuid;

-- Backfill existing rows without changing any document_chunks.id values.
insert into public.document_chunk_revisions (
  document_id,
  revision_number,
  source_content_hash,
  embedding_model,
  embedding_version,
  status,
  expected_chunk_count,
  expected_embedding_count,
  activated_at
)
select
  d.id,
  1,
  coalesce(d.content_hash, 'legacy:' || d.id::text),
  coalesce(max(dc.embedding_model), 'legacy'),
  'legacy-backfill',
  'active',
  count(*)::integer,
  count(*) filter (
    where dc.embedding_status = 'completed' and dc.embedding is not null
  )::integer,
  pg_catalog.clock_timestamp()
from public.documents d
join public.document_chunks dc on dc.document_id = d.id
group by d.id, d.content_hash
on conflict (document_id, revision_number) do nothing;

update public.document_chunks dc
   set revision_id = r.id
  from public.document_chunk_revisions r
 where r.document_id = dc.document_id
   and r.revision_number = 1
   and dc.revision_id is null;

alter table public.document_chunks
  alter column revision_id set not null,
  add constraint document_chunks_revision_id_fkey
    foreign key (revision_id)
    references public.document_chunk_revisions(id)
    on delete restrict;

alter table public.document_chunks
  drop constraint if exists uq_document_chunk_idx;
alter table public.document_chunks
  add constraint uq_document_chunk_revision_idx unique (revision_id, chunk_index);

alter table public.document_chunk_revisions enable row level security;
drop policy if exists "Staff can view document chunk revisions"
  on public.document_chunk_revisions;
create policy "Staff can view document chunk revisions"
  on public.document_chunk_revisions
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
    or (
      status = 'active'
      and exists (
        select 1
          from public.documents d
          join public.document_permissions dp on dp.document_id = d.id
         where d.id = document_id
           and d.permission_status = 'approved'
           and d.content_mode = 'AUTHORIZED_CONTENT'
           and d.processing_status in ('ready', 'completed')
           and dp.storage_permission = true
           and dp.ai_processing_permission = true
           and dp.verification_status = 'approved'
           and (d.content_hash is null or d.content_hash = source_content_hash)
      )
    )
  );
revoke insert, update, delete, truncate, references, trigger
  on table public.document_chunk_revisions
  from public, anon, authenticated;
revoke all on table public.document_chunk_revisions from public, anon;
grant select on table public.document_chunk_revisions to authenticated;
grant all privileges on table public.document_chunk_revisions to service_role;

drop policy if exists "Reviewers and admins can manage document chunks"
  on public.document_chunks;
drop policy if exists "Users can view chunks of approved active documents"
  on public.document_chunks;
drop policy if exists "Staff can read all document chunks"
  on public.document_chunks;
drop policy if exists "Users can read active document chunks"
  on public.document_chunks;
drop policy if exists "Staff can insert building document chunks"
  on public.document_chunks;
create policy "Staff can read all document chunks"
  on public.document_chunks
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );
create policy "Users can read active document chunks"
  on public.document_chunks
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.documents d
        join public.document_permissions dp on dp.document_id = d.id
        join public.document_chunk_revisions r on r.id = revision_id
       where d.id = document_id
         and d.permission_status = 'approved'
         and d.content_mode = 'AUTHORIZED_CONTENT'
         and d.processing_status in ('ready', 'completed')
         and dp.storage_permission = true
         and dp.ai_processing_permission = true
         and dp.verification_status = 'approved'
         and r.status = 'active'
         and (d.content_hash is null or d.content_hash = r.source_content_hash)
    )
  );
create policy "Staff can insert building document chunks"
  on public.document_chunks
  for insert
  to authenticated
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
    and exists (
      select 1
        from public.document_chunk_revisions r
       where r.id = revision_id
         and r.document_id = document_id
         and r.status = 'building'
          and r.build_token = revision_build_token
          and r.lease_expires_at > pg_catalog.clock_timestamp()
    )
  );
revoke update, delete on table public.document_chunks from public, anon, authenticated;
grant select, insert on table public.document_chunks to authenticated;
grant all privileges on table public.document_chunks to service_role;

create or replace function public.begin_document_chunk_revision(
  p_document_id uuid,
  p_source_content_hash text,
  p_embedding_model text,
  p_expected_chunk_count integer,
  p_job_id uuid default null,
  p_claim_token text default null
)
returns table (
  revision_id uuid,
  revision_number integer,
  build_token uuid,
  lease_expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents%rowtype;
  v_storage_permission boolean;
  v_ai_processing_permission boolean;
  v_verification_status text;
  v_job public.document_ingestion_jobs%rowtype;
  v_revision public.document_chunk_revisions%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if auth.role() is distinct from 'service_role'
     and (
       auth.uid() is null
       or not coalesce(
         public.has_diagnosis_role(
           auth.uid(),
           array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
         ),
         false
       )
     ) then
    raise exception 'Not authorized to index document chunks.'
      using errcode = '42501';
  end if;
  if p_document_id is null
     or nullif(btrim(p_source_content_hash), '') is null
     or nullif(btrim(p_embedding_model), '') is null
     or p_expected_chunk_count is null
     or p_expected_chunk_count not between 1 and 10000
     or ((p_job_id is null) <> (p_claim_token is null)) then
    raise exception 'Invalid document chunk revision request.'
      using errcode = '22023';
  end if;

  select *
    into v_document
    from public.documents
   where id = p_document_id
   for update;
  if not found then
    raise exception 'Document not found.'
      using errcode = 'P0002';
  end if;

  select storage_permission, ai_processing_permission, verification_status
    into v_storage_permission, v_ai_processing_permission, v_verification_status
    from public.document_permissions
   where document_id = p_document_id
   for update;
  if not found
     or v_document.permission_status <> 'approved'
     or v_document.content_mode <> 'AUTHORIZED_CONTENT'
     or v_storage_permission is distinct from true
     or v_ai_processing_permission is distinct from true
     or v_verification_status <> 'approved'
     or (
       v_document.content_hash is not null
       and v_document.content_hash <> p_source_content_hash
     ) then
    raise exception 'Document is not currently approved for indexing.'
      using errcode = '42501';
  end if;

  if p_job_id is not null then
    if auth.role() is distinct from 'service_role' then
      raise exception 'Worker claim is restricted to service role.'
        using errcode = '42501';
    end if;
    select *
      into v_job
      from public.document_ingestion_jobs
     where id = p_job_id
     for update;
    if not found
       or v_job.document_id <> p_document_id
       or v_job.job_type <> 'document_extraction'
       or v_job.status <> 'running'
       or v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now then
      return;
    end if;
  end if;

  update public.document_chunk_revisions r
     set status = 'failed',
         build_token = null,
         lease_expires_at = null,
         updated_at = v_now
   where r.document_id = p_document_id
     and r.status = 'building'
     and r.lease_expires_at <= v_now;

  if exists (
    select 1
      from public.document_chunk_revisions r
     where r.document_id = p_document_id
       and r.status = 'building'
  ) then
    raise exception 'A document chunk revision is already building.'
      using errcode = '55000';
  end if;

  select coalesce(max(r.revision_number), 0) + 1
    into v_revision.revision_number
    from public.document_chunk_revisions r
   where r.document_id = p_document_id;

  insert into public.document_chunk_revisions (
    document_id,
    revision_number,
    source_content_hash,
    embedding_model,
    embedding_version,
    status,
    expected_chunk_count,
    expected_embedding_count,
    build_token,
    lease_expires_at
  )
  values (
    p_document_id,
    v_revision.revision_number,
    p_source_content_hash,
    p_embedding_model,
    '1',
    'building',
    p_expected_chunk_count,
    p_expected_chunk_count,
    pg_catalog.gen_random_uuid(),
    v_now + pg_catalog.make_interval(mins => 15)
  )
  returning * into v_revision;

  return query
  select v_revision.id, v_revision.revision_number, v_revision.build_token,
         v_revision.lease_expires_at;
end;
$$;

create or replace function public.renew_document_chunk_revision_lease(
  p_revision_id uuid,
  p_build_token uuid,
  p_job_id uuid default null,
  p_claim_token text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.document_chunk_revisions%rowtype;
  v_document public.documents%rowtype;
  v_storage_permission boolean;
  v_ai_processing_permission boolean;
  v_verification_status text;
  v_job public.document_ingestion_jobs%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_revision_id is null
     or p_build_token is null
     or ((p_job_id is null) <> (p_claim_token is null)) then
    raise exception 'Invalid document chunk revision lease request.'
      using errcode = '22023';
  end if;
  select document_id
    into v_revision.document_id
    from public.document_chunk_revisions
   where id = p_revision_id;
  if not found then
    return false;
  end if;
  select * into v_document from public.documents
   where id = v_revision.document_id for update;
  if not found then
    return false;
  end if;
  select storage_permission, ai_processing_permission, verification_status
    into v_storage_permission, v_ai_processing_permission, v_verification_status
    from public.document_permissions
   where document_id = v_revision.document_id
   for update;
  if p_job_id is not null then
    if auth.role() is distinct from 'service_role' then
      raise exception 'Worker claim is restricted to service role.'
        using errcode = '42501';
    end if;
    select * into v_job from public.document_ingestion_jobs
     where id = p_job_id for update;
    if not found
       or v_job.document_id <> v_revision.document_id
       or v_job.status <> 'running'
       or v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now then
      return false;
    end if;
  elsif auth.role() is distinct from 'service_role'
     and (
       auth.uid() is null
       or not coalesce(
         public.has_diagnosis_role(
           auth.uid(),
           array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
         ),
         false
       )
     ) then
    raise exception 'Not authorized to renew document chunk revision.'
      using errcode = '42501';
  end if;

  select * into v_revision
    from public.document_chunk_revisions
   where id = p_revision_id
   for update;
  if not found
     or v_revision.status <> 'building'
     or v_revision.build_token is distinct from p_build_token
     or v_revision.lease_expires_at <= v_now
     or v_document.permission_status <> 'approved'
     or v_document.content_mode <> 'AUTHORIZED_CONTENT'
     or v_storage_permission is distinct from true
     or v_ai_processing_permission is distinct from true
     or v_verification_status <> 'approved'
     or (
       v_document.content_hash is not null
       and v_document.content_hash <> v_revision.source_content_hash
     ) then
    return false;
  end if;

  update public.document_chunk_revisions
     set lease_expires_at = v_now + pg_catalog.make_interval(mins => 15),
         updated_at = v_now
   where id = p_revision_id;
  return true;
end;
$$;

create or replace function public.fail_document_chunk_revision(
  p_revision_id uuid,
  p_build_token uuid,
  p_job_id uuid default null,
  p_claim_token text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
  v_job public.document_ingestion_jobs%rowtype;
  v_revision public.document_chunk_revisions%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_revision_id is null
     or p_build_token is null
     or ((p_job_id is null) <> (p_claim_token is null)) then
    raise exception 'Invalid document chunk revision failure request.'
      using errcode = '22023';
  end if;
  select document_id into v_document_id
    from public.document_chunk_revisions
   where id = p_revision_id;
  if not found then
    return false;
  end if;
  perform 1 from public.documents where id = v_document_id for update;
  perform 1 from public.document_permissions
   where document_id = v_document_id for update;
  if p_job_id is not null then
    if auth.role() is distinct from 'service_role' then
      raise exception 'Worker claim is restricted to service role.'
        using errcode = '42501';
    end if;
    select * into v_job from public.document_ingestion_jobs
     where id = p_job_id for update;
    if not found
       or v_job.document_id <> v_document_id
       or v_job.status <> 'running'
       or v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now then
      return false;
    end if;
  elsif auth.role() is distinct from 'service_role'
     and (
       auth.uid() is null
       or not coalesce(
         public.has_diagnosis_role(
           auth.uid(),
           array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
         ),
         false
       )
     ) then
    raise exception 'Not authorized to fail document chunk revision.'
      using errcode = '42501';
  end if;
  select * into v_revision from public.document_chunk_revisions
   where id = p_revision_id for update;
  if not found
     or v_revision.document_id <> v_document_id
     or v_revision.status <> 'building'
     or v_revision.build_token is distinct from p_build_token
     or v_revision.lease_expires_at <= v_now then
    return false;
  end if;

  update public.document_chunk_revisions
     set status = 'failed',
         build_token = null,
         lease_expires_at = null,
         updated_at = v_now
   where id = p_revision_id;
  return true;
end;
$$;

create or replace function public.activate_document_chunk_revision(
  p_revision_id uuid,
  p_build_token uuid,
  p_job_id uuid default null,
  p_claim_token text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
  v_document public.documents%rowtype;
  v_storage_permission boolean;
  v_ai_processing_permission boolean;
  v_verification_status text;
  v_job public.document_ingestion_jobs%rowtype;
  v_revision public.document_chunk_revisions%rowtype;
  v_chunk_count integer;
  v_embedding_count integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_revision_id is null
     or p_build_token is null
     or ((p_job_id is null) <> (p_claim_token is null)) then
    raise exception 'Invalid document chunk revision activation request.'
      using errcode = '22023';
  end if;
  select document_id into v_document_id
    from public.document_chunk_revisions
   where id = p_revision_id;
  if not found then
    return false;
  end if;
  select * into v_document from public.documents
   where id = v_document_id for update;
  if not found then
    return false;
  end if;
  select storage_permission, ai_processing_permission, verification_status
    into v_storage_permission, v_ai_processing_permission, v_verification_status
    from public.document_permissions
   where document_id = v_document_id for update;
  if p_job_id is not null then
    if auth.role() is distinct from 'service_role' then
      raise exception 'Worker claim is restricted to service role.'
        using errcode = '42501';
    end if;
    select * into v_job from public.document_ingestion_jobs
     where id = p_job_id for update;
    if not found
       or v_job.document_id <> v_document_id
       or v_job.job_type <> 'document_extraction'
       or v_job.status <> 'running'
       or v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now then
      return false;
    end if;
  elsif auth.role() is distinct from 'service_role'
     and (
       auth.uid() is null
       or not coalesce(
         public.has_diagnosis_role(
           auth.uid(),
           array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
         ),
         false
       )
     ) then
    raise exception 'Not authorized to activate document chunk revision.'
      using errcode = '42501';
  end if;

  select * into v_revision from public.document_chunk_revisions
   where id = p_revision_id for update;
  if not found
     or v_revision.document_id <> v_document_id
     or v_revision.status <> 'building'
     or v_revision.build_token is distinct from p_build_token
     or v_revision.lease_expires_at <= v_now
     or v_document.permission_status <> 'approved'
     or v_document.content_mode <> 'AUTHORIZED_CONTENT'
     or v_storage_permission is distinct from true
     or v_ai_processing_permission is distinct from true
     or v_verification_status <> 'approved'
     or (
       v_document.content_hash is not null
       and v_document.content_hash <> v_revision.source_content_hash
     ) then
    return false;
  end if;

  select count(*)::integer,
         count(*) filter (
           where embedding_status = 'completed'
             and embedding is not null
             and embedding_model = v_revision.embedding_model
         )::integer
    into v_chunk_count, v_embedding_count
    from public.document_chunks
   where revision_id = p_revision_id
      and document_id = v_document_id
      and revision_build_token = v_revision.build_token;
  if v_chunk_count <> v_revision.expected_chunk_count
     or v_embedding_count <> v_revision.expected_embedding_count
     or v_embedding_count <> v_revision.expected_chunk_count then
    return false;
  end if;

  update public.document_chunk_revisions
     set status = 'retired',
         build_token = null,
         lease_expires_at = null,
         updated_at = v_now
   where document_id = v_document_id
     and status = 'active';

  update public.document_chunk_revisions
     set status = 'active',
         build_token = null,
         lease_expires_at = null,
         activated_at = v_now,
         updated_at = v_now
   where id = p_revision_id;

  update public.documents
     set processing_status = 'ready',
         pipeline_status = 'INDEXED',
         quality_passed = true,
         content_hash = coalesce(content_hash, v_revision.source_content_hash)
   where id = v_document_id;

  return true;
end;
$$;

create or replace function public.search_document_chunks_fts(
  p_query text,
  p_match_count integer default 16
)
returns table (
  chunk_id uuid,
  document_id uuid,
  content text,
  metadata jsonb,
  document_title text,
  subject text,
  grade smallint,
  curriculum_id uuid,
  chapter_id uuid,
  lesson_id uuid,
  textbook_series text,
  source_type text
)
language sql
security definer
set search_path = ''
as $$
  select dc.id,
         dc.document_id,
         dc.content,
         dc.metadata,
         d.title,
         d.subject,
         d.grade,
         coalesce(dc.curriculum_id, d.curriculum_id),
         coalesce(dc.chapter_id, d.chapter_id),
         coalesce(dc.lesson_id, d.lesson_id),
         coalesce(dc.textbook_series, d.textbook_series),
         coalesce(dc.source_type, d.source_type)
    from public.document_chunks dc
    join public.document_chunk_revisions r on r.id = dc.revision_id
    join public.documents d on d.id = dc.document_id
    join public.document_permissions dp on dp.document_id = d.id
   where (auth.uid() is not null or auth.role() = 'service_role')
     and p_query is not null
     and char_length(btrim(p_query)) > 0
     and dc.embedding_status = 'completed'
     and dc.embedding is not null
     and r.status = 'active'
     and (d.content_hash is null or d.content_hash = r.source_content_hash)
     and d.permission_status = 'approved'
     and d.processing_status in ('ready', 'completed')
     and d.content_mode = 'AUTHORIZED_CONTENT'
     and dp.storage_permission = true
     and dp.ai_processing_permission = true
     and dp.verification_status = 'approved'
     and pg_catalog.to_tsvector('pg_catalog.simple'::pg_catalog.regconfig, dc.content)
         @@ pg_catalog.plainto_tsquery('pg_catalog.simple'::pg_catalog.regconfig, p_query)
   order by pg_catalog.ts_rank(
     pg_catalog.to_tsvector('pg_catalog.simple'::pg_catalog.regconfig, dc.content),
     pg_catalog.plainto_tsquery('pg_catalog.simple'::pg_catalog.regconfig, p_query)
   ) desc
   limit greatest(1, least(coalesce(p_match_count, 16), 100));
$$;

create or replace function public.resolve_document_chunk_citation(
  p_chunk_id uuid,
  p_document_id uuid
)
returns table (
  chunk_id uuid,
  document_id uuid,
  revision_id uuid,
  content text,
  metadata jsonb,
  document_title text,
  source_content_hash text
)
language sql
security definer
set search_path = ''
as $$
  select dc.id,
         dc.document_id,
         dc.revision_id,
         dc.content,
         dc.metadata,
         d.title,
         r.source_content_hash
    from public.document_chunks dc
    join public.document_chunk_revisions r on r.id = dc.revision_id
    join public.documents d on d.id = dc.document_id
    join public.document_permissions dp on dp.document_id = d.id
   where (auth.uid() is not null or auth.role() = 'service_role')
     and dc.id = p_chunk_id
     and dc.document_id = p_document_id
     and d.permission_status = 'approved'
     and d.content_mode = 'AUTHORIZED_CONTENT'
     and d.processing_status in ('ready', 'completed')
     and dp.storage_permission = true
     and dp.ai_processing_permission = true
     and dp.verification_status = 'approved';
$$;

drop function if exists public.match_document_chunks(
  extensions.vector, double precision, integer, text, smallint,
  uuid, uuid, uuid, text
);
create function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_threshold double precision default 0.3,
  match_count integer default 8,
  filter_subject text default null,
  filter_grade smallint default null,
  filter_curriculum_id uuid default null,
  filter_chapter_id uuid default null,
  filter_lesson_id uuid default null,
  filter_textbook_series text default null
)
returns table (
  chunk_id uuid,
  document_id uuid,
  content text,
  metadata jsonb,
  similarity double precision,
  document_title text,
  subject text,
  grade smallint,
  curriculum_id uuid,
  chapter_id uuid,
  lesson_id uuid,
  textbook_series text,
  source_type text,
  exact_lesson_match boolean,
  exact_chapter_match boolean,
  exact_curriculum_match boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm_subject text;
begin
  v_norm_subject := case
    when filter_subject is null then null
    when lower(btrim(filter_subject)) in ('toan', 'toán', 'toán học', 'math') then 'Toán học'
    when lower(btrim(filter_subject)) in ('vat ly', 'vật lý', 'vật lí', 'ly', 'lý', 'physics') then 'Vật lý'
    when lower(btrim(filter_subject)) in ('hoa', 'hóa', 'hóa học', 'chemistry') then 'Hóa học'
    when lower(btrim(filter_subject)) in ('sinh', 'sinh học', 'biology') then 'Sinh học'
    when lower(btrim(filter_subject)) in ('tin', 'tin học', 'informatics', 'cs') then 'Tin học'
    when lower(btrim(filter_subject)) in ('anh', 'tiếng anh', 'english') then 'Tiếng Anh'
    else btrim(filter_subject)
  end;

  return query
  select
    dc.id,
    dc.document_id,
    dc.content,
    dc.metadata,
    (1 - (dc.embedding operator(extensions.<=>) query_embedding)),
    d.title,
    d.subject,
    d.grade,
    coalesce(dc.curriculum_id, d.curriculum_id),
    coalesce(dc.chapter_id, d.chapter_id),
    coalesce(dc.lesson_id, d.lesson_id),
    coalesce(dc.textbook_series, d.textbook_series),
    coalesce(dc.source_type, d.source_type),
    (filter_lesson_id is not null and coalesce(dc.lesson_id, d.lesson_id) = filter_lesson_id),
    (filter_chapter_id is not null and coalesce(dc.chapter_id, d.chapter_id) = filter_chapter_id),
    (filter_curriculum_id is not null and coalesce(dc.curriculum_id, d.curriculum_id) = filter_curriculum_id)
  from public.document_chunks dc
  join public.document_chunk_revisions r on r.id = dc.revision_id
  join public.documents d on d.id = dc.document_id
  join public.document_permissions dp on dp.document_id = d.id
  where (auth.uid() is not null or auth.role() = 'service_role')
    and dc.embedding_status = 'completed'
    and dc.embedding is not null
    and r.status = 'active'
    and (d.content_hash is null or d.content_hash = r.source_content_hash)
    and dc.content_mode = 'AUTHORIZED_CONTENT'
    and d.content_mode = 'AUTHORIZED_CONTENT'
    and d.permission_status = 'approved'
    and d.processing_status in ('ready', 'completed')
    and dp.verification_status = 'approved'
    and dp.storage_permission = true
    and dp.ai_processing_permission = true
    and (
      v_norm_subject is null
      or lower(d.subject) = lower(v_norm_subject)
      or (v_norm_subject = 'Vật lý' and lower(d.subject) in ('vật lí', 'vật lý', 'vat ly', 'physics'))
      or (v_norm_subject = 'Toán học' and lower(d.subject) in ('toán', 'toán học', 'math'))
      or (v_norm_subject = 'Hóa học' and lower(d.subject) in ('hóa', 'hóa học', 'chemistry'))
      or (v_norm_subject = 'Sinh học' and lower(d.subject) in ('sinh', 'sinh học', 'biology'))
      or (v_norm_subject = 'Tin học' and lower(d.subject) in ('tin', 'tin học', 'informatics'))
      or (v_norm_subject = 'Tiếng Anh' and lower(d.subject) in ('tiếng anh', 'anh', 'english'))
    )
    and (filter_grade is null or d.grade = filter_grade)
    and (
      filter_textbook_series is null
      or coalesce(dc.textbook_series, d.textbook_series, '') = ''
      or coalesce(dc.textbook_series, d.textbook_series) ilike '%' || filter_textbook_series || '%'
    )
    and (1 - (dc.embedding operator(extensions.<=>) query_embedding)) >= match_threshold
  order by
    (case when filter_lesson_id is not null and coalesce(dc.lesson_id, d.lesson_id) = filter_lesson_id then 0 else 1 end),
    (case when filter_chapter_id is not null and coalesce(dc.chapter_id, d.chapter_id) = filter_chapter_id then 0 else 1 end),
    (case when filter_curriculum_id is not null and coalesce(dc.curriculum_id, d.curriculum_id) = filter_curriculum_id then 0 else 1 end),
    dc.embedding operator(extensions.<=>) query_embedding
  limit greatest(1, least(coalesce(match_count, 8), 100));
end;
$$;

revoke all on function public.begin_document_chunk_revision(uuid, text, text, integer, uuid, text)
  from public, anon;
revoke all on function public.renew_document_chunk_revision_lease(uuid, uuid, uuid, text)
  from public, anon;
revoke all on function public.fail_document_chunk_revision(uuid, uuid, uuid, text)
  from public, anon;
revoke all on function public.activate_document_chunk_revision(uuid, uuid, uuid, text)
  from public, anon;
revoke all on function public.search_document_chunks_fts(text, integer)
  from public, anon;
revoke all on function public.resolve_document_chunk_citation(uuid, uuid)
  from public, anon;
revoke all on function public.match_document_chunks(
  extensions.vector, double precision, integer, text, smallint,
  uuid, uuid, uuid, text
) from public, anon;

grant execute on function public.begin_document_chunk_revision(uuid, text, text, integer, uuid, text)
  to authenticated, service_role;
grant execute on function public.renew_document_chunk_revision_lease(uuid, uuid, uuid, text)
  to authenticated, service_role;
grant execute on function public.fail_document_chunk_revision(uuid, uuid, uuid, text)
  to authenticated, service_role;
grant execute on function public.activate_document_chunk_revision(uuid, uuid, uuid, text)
  to authenticated, service_role;
grant execute on function public.search_document_chunks_fts(text, integer)
  to authenticated, service_role;
grant execute on function public.resolve_document_chunk_citation(uuid, uuid)
  to authenticated, service_role;
grant execute on function public.match_document_chunks(
  extensions.vector, double precision, integer, text, smallint,
  uuid, uuid, uuid, text
) to authenticated, service_role;

notify pgrst, 'reload schema';
