-- Extend the existing ingestion log into a lease-based extraction queue.
alter table public.document_ingestion_jobs
  add column if not exists job_type text not null default 'document_extraction',
  add column if not exists attempt_count integer not null default 0,
  add column if not exists max_attempts integer not null default 3,
  add column if not exists next_retry_at timestamptz not null default timezone('utc', now()),
  add column if not exists locked_by text,
  add column if not exists locked_until timestamptz,
  add column if not exists heartbeat_at timestamptz,
  add column if not exists idempotency_key text,
  add column if not exists result_metadata jsonb not null default '{}'::jsonb;

update public.document_ingestion_jobs
   set job_type = 'synchronous_document_extraction'
 where status = 'running'
   and locked_by is null;

alter table public.document_ingestion_jobs
  drop constraint if exists document_ingestion_jobs_job_type_check,
  add constraint document_ingestion_jobs_job_type_check
    check (char_length(btrim(job_type)) between 1 and 80),
  drop constraint if exists document_ingestion_jobs_attempt_count_check,
  add constraint document_ingestion_jobs_attempt_count_check
    check (attempt_count >= 0),
  drop constraint if exists document_ingestion_jobs_max_attempts_check,
  add constraint document_ingestion_jobs_max_attempts_check
    check (max_attempts between 1 and 20),
  drop constraint if exists document_ingestion_jobs_result_metadata_check,
  add constraint document_ingestion_jobs_result_metadata_check
    check (jsonb_typeof(result_metadata) = 'object');

create unique index if not exists idx_document_ingestion_jobs_idempotency
  on public.document_ingestion_jobs (idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_document_ingestion_jobs_claim
  on public.document_ingestion_jobs (job_type, next_retry_at, created_at)
  where status = 'pending';

create index if not exists idx_document_ingestion_jobs_expired_lease
  on public.document_ingestion_jobs (locked_until)
  where status = 'running' and locked_by is not null;

create or replace function public.enqueue_document_ingestion_job(
  p_document_id uuid,
  p_idempotency_key text
)
returns public.document_ingestion_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
  v_job public.document_ingestion_jobs%rowtype;
  v_idempotency_key text := nullif(btrim(p_idempotency_key), '');
begin
  if auth.uid() is null
     or not coalesce(
       public.has_diagnosis_role(
         auth.uid(),
         array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
       ),
       false
     ) then
    raise exception 'Not authorized to enqueue document processing.'
      using errcode = '42501';
  end if;

  if p_document_id is null or v_idempotency_key is null
     or char_length(v_idempotency_key) > 128 then
    raise exception 'Invalid document job request.'
      using errcode = '22023';
  end if;

  select d.id
    into v_document_id
    from public.documents d
    join public.document_permissions dp on dp.document_id = d.id
   where d.id = p_document_id
     and d.permission_status = 'approved'
     and d.content_mode = 'AUTHORIZED_CONTENT'
     and dp.storage_permission = true
     and dp.ai_processing_permission = true
     and dp.verification_status = 'approved'
   for update of d, dp;

  if v_document_id is null then
    raise exception 'Document is not approved for processing.'
      using errcode = '42501';
  end if;

  select *
    into v_job
    from public.document_ingestion_jobs
   where idempotency_key = v_idempotency_key;

  if found then
    if v_job.document_id <> p_document_id then
      raise exception 'Idempotency key is already associated with another job.'
        using errcode = '22023';
    end if;
    return v_job;
  end if;

  select *
    into v_job
    from public.document_ingestion_jobs
   where document_id = p_document_id
     and job_type = 'document_extraction'
     and (
       status = 'pending'
       or (status = 'running' and locked_by is not null)
     )
   order by created_at desc
   limit 1;

  if found then
    return v_job;
  end if;

  insert into public.document_ingestion_jobs (
    document_id,
    job_type,
    status,
    idempotency_key,
    next_retry_at
  )
  values (
    p_document_id,
    'document_extraction',
    'pending',
    v_idempotency_key,
    pg_catalog.clock_timestamp()
  )
  returning * into v_job;

  return v_job;
end;
$$;

create or replace function public.claim_document_ingestion_job(
  p_worker_id text,
  p_lease_seconds integer default 120
)
returns setof public.document_ingestion_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.document_ingestion_jobs%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_worker_id is null or char_length(btrim(p_worker_id)) not between 1 and 200
     or p_lease_seconds is null or p_lease_seconds not between 5 and 900 then
    raise exception 'Invalid worker lease request.'
      using errcode = '22023';
  end if;

  update public.document_ingestion_jobs
     set status = 'failed',
         completed_at = v_now,
         error_message = 'Worker lease expired after maximum attempts.',
         locked_by = null,
         locked_until = null,
         heartbeat_at = null
   where job_type = 'document_extraction'
     and attempt_count >= max_attempts
     and (
       status = 'pending'
       or (
         status = 'running'
         and locked_by is not null
         and locked_until <= v_now
       )
     );

  with candidate as (
    select id
      from public.document_ingestion_jobs
     where job_type = 'document_extraction'
       and attempt_count < max_attempts
       and (
         (status = 'pending' and next_retry_at <= v_now)
         or (
           status = 'running'
           and locked_by is not null
           and locked_until <= v_now
         )
       )
     order by next_retry_at asc, created_at asc
     limit 1
     for update skip locked
  )
  update public.document_ingestion_jobs j
     set status = 'running',
         attempt_count = j.attempt_count + 1,
         started_at = coalesce(j.started_at, v_now),
         completed_at = null,
         error_message = null,
         locked_by = p_worker_id,
         locked_until = v_now + pg_catalog.make_interval(secs => p_lease_seconds),
         heartbeat_at = v_now
    from candidate
   where j.id = candidate.id
  returning j.* into v_job;

  if found then
    return next v_job;
  end if;
  return;
end;
$$;

create or replace function public.heartbeat_document_ingestion_job(
  p_job_id uuid,
  p_worker_id text,
  p_lease_seconds integer default 120
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated boolean;
begin
  if p_job_id is null
     or p_worker_id is null
     or char_length(btrim(p_worker_id)) not between 1 and 200
     or p_lease_seconds is null or p_lease_seconds not between 5 and 900 then
    raise exception 'Invalid worker heartbeat request.'
      using errcode = '22023';
  end if;

  update public.document_ingestion_jobs
     set locked_until = pg_catalog.clock_timestamp()
       + pg_catalog.make_interval(secs => p_lease_seconds),
         heartbeat_at = pg_catalog.clock_timestamp()
   where id = p_job_id
     and status = 'running'
     and locked_by = p_worker_id
     and locked_until > pg_catalog.clock_timestamp();

  v_updated := found;
  return v_updated;
end;
$$;

revoke all on function public.enqueue_document_ingestion_job(uuid, text) from public, anon;
revoke all on function public.claim_document_ingestion_job(text, integer) from public, anon, authenticated;
revoke all on function public.heartbeat_document_ingestion_job(uuid, text, integer) from public, anon, authenticated;

grant execute on function public.enqueue_document_ingestion_job(uuid, text) to authenticated;
grant execute on function public.claim_document_ingestion_job(text, integer) to service_role;
grant execute on function public.heartbeat_document_ingestion_job(uuid, text, integer) to service_role;
