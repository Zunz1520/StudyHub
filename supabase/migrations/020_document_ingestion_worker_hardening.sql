-- Fence worker writes by a database-issued token and keep extraction persistence atomic.
-- Lock order for persistence, transitions, and revocation: documents, document_permissions,
-- then document_ingestion_jobs. Claim and heartbeat only lock the job row.
-- Quiesce old application/worker processes before applying: legacy workers have no fencing token.

alter table public.document_ingestion_jobs
  add column if not exists claim_token text;

update public.document_ingestion_jobs
   set status = 'pending',
       next_retry_at = pg_catalog.clock_timestamp(),
       locked_by = null,
       locked_until = null,
       heartbeat_at = null,
       completed_at = null,
       error_message = 'Requeued during worker fencing upgrade.'
 where status = 'running'
   and job_type = 'document_extraction'
   and claim_token is null;

update public.document_ingestion_jobs
   set status = 'failed',
       completed_at = pg_catalog.clock_timestamp(),
       error_message = coalesce(error_message, 'Interrupted during worker fencing upgrade.')
 where status = 'running'
   and job_type = 'synchronous_document_extraction'
   and claim_token is null;

create unique index if not exists idx_document_ingestion_jobs_claim_token
  on public.document_ingestion_jobs (claim_token)
  where claim_token is not null;

drop policy if exists "Reviewers and admins can manage ingestion jobs"
  on public.document_ingestion_jobs;
drop policy if exists "Reviewers and admins can view ingestion jobs"
  on public.document_ingestion_jobs;
create policy "Reviewers and admins can view ingestion jobs"
  on public.document_ingestion_jobs
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );

revoke insert, update, delete, truncate, references, trigger
  on table public.document_ingestion_jobs
  from public, anon, authenticated;
revoke select on table public.document_ingestion_jobs
  from public, anon, authenticated;
grant select (
  id,
  document_id,
  job_type,
  status,
  error_message,
  attempt_count,
  max_attempts,
  next_retry_at,
  started_at,
  completed_at,
  created_at,
  updated_at,
  result_metadata
) on table public.document_ingestion_jobs to authenticated;
grant all privileges on table public.document_ingestion_jobs to service_role;

drop function if exists public.enqueue_document_ingestion_job(uuid, text);
create function public.enqueue_document_ingestion_job(
  p_document_id uuid,
  p_idempotency_key text
)
returns jsonb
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
  else
    select *
      into v_job
      from public.document_ingestion_jobs
     where document_id = p_document_id
       and job_type = 'document_extraction'
       and (
         status = 'pending'
         or (status = 'running' and claim_token is not null)
       )
     order by created_at desc
     limit 1;

    if not found then
      insert into public.document_ingestion_jobs (
        document_id, job_type, status, idempotency_key, next_retry_at
      )
      values (
        p_document_id, 'document_extraction', 'pending', v_idempotency_key,
        pg_catalog.clock_timestamp()
      )
      returning * into v_job;
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_job.id,
    'document_id', v_job.document_id,
    'job_type', v_job.job_type,
    'status', v_job.status,
    'attempt_count', v_job.attempt_count,
    'max_attempts', v_job.max_attempts
  );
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
         claim_token = null,
         locked_until = null,
         heartbeat_at = null
   where job_type = 'document_extraction'
     and attempt_count >= max_attempts
     and (
       status = 'pending'
       or (
         status = 'running'
         and claim_token is not null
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
           and claim_token is not null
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
         claim_token = pg_catalog.gen_random_uuid()::text,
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

drop function if exists public.heartbeat_document_ingestion_job(uuid, text, integer);
create function public.heartbeat_document_ingestion_job(
  p_job_id uuid,
  p_claim_token text,
  p_lease_seconds integer default 120
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.document_ingestion_jobs%rowtype;
  v_now timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Not authorized to renew worker leases.'
      using errcode = '42501';
  end if;
  if p_job_id is null or p_claim_token is null
     or p_lease_seconds is null or p_lease_seconds not between 5 and 900 then
    raise exception 'Invalid worker heartbeat request.'
      using errcode = '22023';
  end if;

  select *
    into v_job
    from public.document_ingestion_jobs
   where id = p_job_id
   for update;
  if not found then
    return false;
  end if;

  v_now := pg_catalog.clock_timestamp();
  if v_job.status <> 'running'
     or v_job.claim_token is distinct from p_claim_token
     or v_job.locked_until is null
     or v_job.locked_until <= v_now then
    return false;
  end if;

  update public.document_ingestion_jobs
     set locked_until = v_now + pg_catalog.make_interval(secs => p_lease_seconds),
         heartbeat_at = v_now
   where id = p_job_id;
  return true;
end;
$$;

create or replace function public.begin_document_ingestion_job(
  p_document_id uuid
)
returns public.document_ingestion_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents%rowtype;
  v_storage_permission boolean;
  v_previous_processing_status text;
  v_existing_job_id uuid;
  v_job public.document_ingestion_jobs%rowtype;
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
    raise exception 'Not authorized to start document extraction.'
      using errcode = '42501';
  end if;
  if p_document_id is null then
    raise exception 'Document ID is required.'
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

  select storage_permission
    into v_storage_permission
    from public.document_permissions
   where document_id = p_document_id
   for update;

  select id
    into v_existing_job_id
    from public.document_ingestion_jobs
   where document_id = p_document_id
     and job_type = 'synchronous_document_extraction'
     and status = 'running'
   order by created_at desc
   limit 1
   for update;
  if found then
    raise exception 'Document extraction is already running.'
      using errcode = '55000';
  end if;

  if v_document.permission_status in ('rejected', 'revoked')
     or v_document.content_mode = 'EXTERNAL_REFERENCE'
     or v_storage_permission is false then
    raise exception 'Document is not available for extraction.'
      using errcode = '42501';
  end if;

  v_previous_processing_status := v_document.processing_status;
  update public.documents
     set processing_status = 'processing'
   where id = p_document_id;

  insert into public.document_ingestion_jobs (
    document_id, job_type, status, started_at, result_metadata
  )
  values (
    p_document_id, 'synchronous_document_extraction', 'running',
    pg_catalog.clock_timestamp(),
    pg_catalog.jsonb_build_object(
      'previousProcessingStatus', v_previous_processing_status
    )
  )
  returning * into v_job;

  return v_job;
end;
$$;

create or replace function public.transition_document_ingestion_job(
  p_job_id uuid,
  p_claim_token text,
  p_next_status text,
  p_error_message text default null,
  p_next_retry_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
  v_job public.document_ingestion_jobs%rowtype;
  v_now timestamptz;
  v_is_service_role boolean := auth.role() = 'service_role';
begin
  if p_next_status not in ('pending', 'failed', 'stopped') then
    raise exception 'Invalid ingestion job transition.'
      using errcode = '22023';
  end if;
  if p_next_status = 'pending' and p_next_retry_at is null then
    raise exception 'Retry time is required.'
      using errcode = '22023';
  end if;
  if p_next_status = 'pending' and p_claim_token is null then
    raise exception 'Synchronous extraction jobs cannot be retried by the worker queue.'
      using errcode = '22023';
  end if;

  select document_id
    into v_document_id
    from public.document_ingestion_jobs
   where id = p_job_id;
  if not found then
    return false;
  end if;

  perform 1 from public.documents where id = v_document_id for update;
  perform 1 from public.document_permissions
   where document_id = v_document_id
   for update;

  select *
    into v_job
    from public.document_ingestion_jobs
   where id = p_job_id
   for update;
  if not found or v_job.document_id <> v_document_id or v_job.status <> 'running' then
    return false;
  end if;

  if p_claim_token is not null then
    if not v_is_service_role then
      raise exception 'Not authorized to transition worker jobs.'
        using errcode = '42501';
    end if;
    v_now := pg_catalog.clock_timestamp();
    if v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now
       or v_job.job_type <> 'document_extraction' then
      return false;
    end if;
  elsif v_job.job_type <> 'synchronous_document_extraction'
     or (
       not v_is_service_role
       and (
         auth.uid() is null
         or not coalesce(
           public.has_diagnosis_role(
             auth.uid(),
             array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
           ),
           false
         )
       )
     ) then
    raise exception 'Not authorized to transition this ingestion job.'
      using errcode = '42501';
  end if;

  update public.document_ingestion_jobs
     set status = p_next_status,
         next_retry_at = case
           when p_next_status = 'pending' then p_next_retry_at
           else next_retry_at
         end,
         completed_at = case
           when p_next_status = 'pending' then null
           else pg_catalog.clock_timestamp()
         end,
         error_message = p_error_message,
         locked_by = null,
         claim_token = null,
         locked_until = null,
         heartbeat_at = null
   where id = p_job_id;

  if p_next_status in ('failed', 'stopped')
     and not exists (
       select 1
         from public.documents
        where id = v_document_id
          and permission_status in ('rejected', 'revoked')
     ) then
    if exists (
      select 1
        from public.document_extractions
       where document_id = v_document_id
         and status = 'completed'
         and char_length(btrim(coalesce(normalized_text, extracted_text, ''))) > 0
    ) then
      if v_job.job_type = 'synchronous_document_extraction' then
        update public.documents
           set processing_status = coalesce(
             nullif(v_job.result_metadata ->> 'previousProcessingStatus', ''),
             'ready'
           )
         where id = v_document_id;
      end if;
    elsif p_next_status = 'failed' then
      update public.documents
         set processing_status = 'failed',
             pipeline_status = 'FAILED',
             quality_passed = false,
             rejection_reason = p_error_message
       where id = v_document_id;
    else
      update public.documents
         set processing_status = 'stopped'
       where id = v_document_id;
    end if;
  end if;

  return true;
end;
$$;

create or replace function public.persist_document_extraction_result(
  p_job_id uuid,
  p_claim_token text,
  p_extraction jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
  v_document public.documents%rowtype;
  v_job public.document_ingestion_jobs%rowtype;
  v_storage_permission boolean;
  v_ai_processing_permission boolean;
  v_verification_status text;
  v_has_permissions boolean := false;
  v_now timestamptz;
  v_is_service_role boolean := auth.role() = 'service_role';
  v_extracted_text text;
  v_normalized_text text;
  v_pipeline_status text;
  v_quality_passed boolean;
begin
  if p_job_id is null or jsonb_typeof(p_extraction) <> 'object' then
    raise exception 'Invalid extraction persistence request.'
      using errcode = '22023';
  end if;

  select document_id
    into v_document_id
    from public.document_ingestion_jobs
   where id = p_job_id;
  if not found then
    return false;
  end if;

  select *
    into v_document
    from public.documents
   where id = v_document_id
   for update;
  if not found then
    return false;
  end if;

  select storage_permission, ai_processing_permission, verification_status
    into v_storage_permission, v_ai_processing_permission, v_verification_status
    from public.document_permissions
   where document_id = v_document_id
   for update;
  v_has_permissions := found;

  select *
    into v_job
    from public.document_ingestion_jobs
   where id = p_job_id
   for update;
  if not found or v_job.document_id <> v_document_id or v_job.status <> 'running' then
    return false;
  end if;

  if p_claim_token is not null then
    if not v_is_service_role then
      raise exception 'Not authorized to persist worker extraction.'
        using errcode = '42501';
    end if;
    v_now := pg_catalog.clock_timestamp();
    if v_job.job_type <> 'document_extraction'
       or v_job.claim_token is distinct from p_claim_token
       or v_job.locked_until is null
       or v_job.locked_until <= v_now then
      return false;
    end if;
    if v_document.permission_status <> 'approved'
       or v_document.content_mode <> 'AUTHORIZED_CONTENT'
       or not v_has_permissions
       or v_storage_permission is distinct from true
       or v_ai_processing_permission is distinct from true
       or v_verification_status <> 'approved' then
      raise exception 'Document processing permissions changed.'
        using errcode = '42501';
    end if;
  elsif v_job.job_type <> 'synchronous_document_extraction'
     or (
       not v_is_service_role
       and (
         auth.uid() is null
         or not coalesce(
           public.has_diagnosis_role(
             auth.uid(),
             array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
           ),
           false
         )
       )
     )
     or v_document.permission_status in ('rejected', 'revoked')
     or v_document.content_mode = 'EXTERNAL_REFERENCE'
     or (v_has_permissions and v_storage_permission is false) then
    raise exception 'Document is not available for extraction.'
      using errcode = '42501';
  end if;

  v_extracted_text := coalesce(p_extraction ->> 'extracted_text', p_extraction ->> 'normalized_text');
  v_normalized_text := coalesce(p_extraction ->> 'normalized_text', v_extracted_text);
  v_pipeline_status := coalesce(p_extraction ->> 'pipeline_status', 'REVIEW_REQUIRED');
  v_quality_passed := coalesce((p_extraction ->> 'quality_passed')::boolean, false);

  if nullif(btrim(v_extracted_text), '') is null
     or nullif(btrim(v_normalized_text), '') is null
     or v_pipeline_status not in (
       'DISCOVERED', 'LINK_VERIFIED', 'METADATA_ONLY', 'EXTRACTION_PENDING',
       'EXTRACTED', 'REVIEW_REQUIRED', 'APPROVED', 'INDEXED', 'FAILED', 'REVOKED'
     )
     or (
       p_extraction ? 'normalized_sections'
       and jsonb_typeof(p_extraction -> 'normalized_sections') <> 'array'
     )
     or (
       p_extraction ? 'quality_report'
       and jsonb_typeof(p_extraction -> 'quality_report') <> 'object'
     )
     or (
       p_extraction ? 'result_metadata'
       and jsonb_typeof(p_extraction -> 'result_metadata') <> 'object'
     ) then
    raise exception 'Invalid extraction result.'
      using errcode = '22023';
  end if;

  insert into public.document_extractions (
    document_id,
    extracted_text,
    normalized_text,
    character_count,
    normalized_sections,
    quality_report,
    extraction_method,
    extraction_version,
    page_count,
    status,
    extracted_at,
    error_message
  )
  values (
    v_document_id,
    v_extracted_text,
    v_normalized_text,
    coalesce((p_extraction ->> 'character_count')::integer, char_length(v_normalized_text)),
    coalesce(p_extraction -> 'normalized_sections', '[]'::jsonb),
    coalesce(p_extraction -> 'quality_report', '{}'::jsonb),
    coalesce(p_extraction ->> 'extraction_method', 'auto'),
    coalesce(p_extraction ->> 'extraction_version', '2.0'),
    nullif(p_extraction ->> 'page_count', '')::integer,
    'completed',
    pg_catalog.clock_timestamp(),
    null
  )
  on conflict (document_id) do update
    set extracted_text = excluded.extracted_text,
        normalized_text = excluded.normalized_text,
        character_count = excluded.character_count,
        normalized_sections = excluded.normalized_sections,
        quality_report = excluded.quality_report,
        extraction_method = excluded.extraction_method,
        extraction_version = excluded.extraction_version,
        page_count = excluded.page_count,
        edited_by = null,
        edited_at = null,
        status = 'completed',
        extracted_at = excluded.extracted_at,
        error_message = null;

  update public.documents
     set processing_status = 'ready',
         pipeline_status = v_pipeline_status,
         quality_passed = v_quality_passed,
         content_hash = p_extraction ->> 'content_hash',
         rejection_reason = p_extraction ->> 'rejection_reason'
   where id = v_document_id;

  update public.document_ingestion_jobs
     set status = 'success',
         completed_at = pg_catalog.clock_timestamp(),
         error_message = null,
         locked_by = null,
         claim_token = null,
         locked_until = null,
         heartbeat_at = null,
         result_metadata = coalesce(p_extraction -> 'result_metadata', '{}'::jsonb)
   where id = p_job_id;

  return true;
end;
$$;

create or replace function public.stop_document_ingestion_jobs_for_revoked_document(
  p_document_id uuid,
  p_error_message text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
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
    raise exception 'Not authorized to stop document jobs.'
      using errcode = '42501';
  end if;

  perform 1 from public.documents where id = p_document_id for update;
  if not found then
    raise exception 'Document not found.'
      using errcode = 'P0002';
  end if;
  perform 1 from public.document_permissions
   where document_id = p_document_id
   for update;

  update public.document_ingestion_jobs
     set status = 'stopped',
         error_message = coalesce(p_error_message, 'Document processing permission revoked.'),
         completed_at = pg_catalog.clock_timestamp(),
         locked_by = null,
         claim_token = null,
         locked_until = null,
         heartbeat_at = null
   where document_id = p_document_id
     and status in ('pending', 'running');
  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.heartbeat_document_ingestion_job(uuid, text, integer)
  from public, anon, authenticated;
revoke all on function public.claim_document_ingestion_job(text, integer)
  from public, anon, authenticated;
revoke all on function public.enqueue_document_ingestion_job(uuid, text)
  from public, anon;
revoke all on function public.begin_document_ingestion_job(uuid)
  from public, anon;
revoke all on function public.transition_document_ingestion_job(uuid, text, text, text, timestamptz)
  from public, anon;
revoke all on function public.persist_document_extraction_result(uuid, text, jsonb)
  from public, anon;
revoke all on function public.stop_document_ingestion_jobs_for_revoked_document(uuid, text)
  from public, anon;

grant execute on function public.heartbeat_document_ingestion_job(uuid, text, integer)
  to service_role;
grant execute on function public.claim_document_ingestion_job(text, integer)
  to service_role;
grant execute on function public.enqueue_document_ingestion_job(uuid, text)
  to authenticated;
grant execute on function public.begin_document_ingestion_job(uuid)
  to authenticated, service_role;
grant execute on function public.transition_document_ingestion_job(uuid, text, text, text, timestamptz)
  to authenticated, service_role;
grant execute on function public.persist_document_extraction_result(uuid, text, jsonb)
  to authenticated, service_role;
grant execute on function public.stop_document_ingestion_jobs_for_revoked_document(uuid, text)
  to authenticated, service_role;

notify pgrst, 'reload schema';
