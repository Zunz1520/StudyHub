-- Persist generated PDF lessons in the existing lesson model during the
-- token-fenced extraction transaction. No new queue or content tables.

create or replace function public.persist_document_extraction_stage(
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
  v_job public.document_ingestion_jobs%rowtype;
  v_document public.documents%rowtype;
  v_permissions public.document_permissions%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_extracted_text text;
  v_normalized_text text;
begin
  if auth.role() IS DISTINCT FROM 'service_role'
     or p_job_id is null
     or nullif(p_claim_token, '') is null
     or jsonb_typeof(p_extraction) is distinct from 'object' then
    raise exception 'Not authorized to persist worker extraction.' using errcode = '42501';
  end if;

  select * into v_job
    from public.document_ingestion_jobs
   where id = p_job_id
   for update;
  if not found or v_job.status <> 'running'
     or v_job.job_type <> 'document_extraction'
     or v_job.claim_token is distinct from p_claim_token
     or v_job.locked_until is null or v_job.locked_until <= v_now then
    return false;
  end if;

  select * into v_document
    from public.documents
   where id = v_job.document_id
   for update;
  if not found or v_document.permission_status <> 'approved'
     or v_document.content_mode <> 'AUTHORIZED_CONTENT' then
    raise exception 'Document processing permissions changed.' using errcode = '42501';
  end if;
  select * into v_permissions
    from public.document_permissions
   where document_id = v_document.id
   for update;
  if not found or v_permissions.storage_permission is distinct from true
     or v_permissions.ai_processing_permission is distinct from true
     or v_permissions.verification_status <> 'approved' then
    raise exception 'Document processing permissions changed.' using errcode = '42501';
  end if;

  v_extracted_text := coalesce(p_extraction ->> 'extracted_text', p_extraction ->> 'normalized_text');
  v_normalized_text := coalesce(p_extraction ->> 'normalized_text', v_extracted_text);
  if nullif(btrim(v_normalized_text), '') is null
     or jsonb_typeof(p_extraction -> 'normalized_sections') is distinct from 'array'
     or jsonb_typeof(p_extraction -> 'quality_report') is distinct from 'object' then
    raise exception 'Invalid extraction stage payload.' using errcode = '22023';
  end if;

  insert into public.document_extractions (
    document_id, extracted_text, normalized_text, character_count,
    normalized_sections, quality_report, extraction_method, extraction_version,
    page_count, status, extracted_at, error_message, edited_by, edited_at
  )
  values (
    v_document.id, v_extracted_text, v_normalized_text,
    coalesce((p_extraction ->> 'character_count')::integer, char_length(v_normalized_text)),
    p_extraction -> 'normalized_sections', p_extraction -> 'quality_report',
    coalesce(p_extraction ->> 'extraction_method', 'auto'),
    coalesce(p_extraction ->> 'extraction_version', '2.0'),
    nullif(p_extraction ->> 'page_count', '')::integer,
    'completed', v_now, null, null, null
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
        status = 'completed',
        extracted_at = excluded.extracted_at,
        error_message = null,
        edited_by = null,
        edited_at = null;

  update public.documents
     set processing_status = 'ready',
         pipeline_status = coalesce(p_extraction ->> 'pipeline_status', 'REVIEW_REQUIRED'),
         quality_passed = coalesce((p_extraction ->> 'quality_passed')::boolean, false),
         content_hash = p_extraction ->> 'content_hash',
         rejection_reason = p_extraction ->> 'rejection_reason'
   where id = v_document.id;
  return true;
end;
$$;

create or replace function public.persist_generated_pdf_lesson(
  p_document_id uuid,
  p_analysis jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents%rowtype;
  v_extraction public.document_extractions%rowtype;
  v_node public.knowledge_nodes%rowtype;
  v_curriculum public.curricula%rowtype;
  v_lesson_id uuid;
  v_existing_lesson_id uuid;
  v_title text;
  v_slug text;
  v_summary text;
  v_objectives jsonb;
  v_section jsonb;
  v_pages jsonb;
  v_sections_snapshot jsonb;
  v_order integer := 0;
  v_theory_index integer := 0;
  v_key text;
  v_meta jsonb;
  v_content jsonb;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if jsonb_typeof(p_analysis) is distinct from 'object'
     or jsonb_typeof(p_analysis -> 'learning_objectives') is distinct from 'array'
     or jsonb_typeof(p_analysis -> 'theory_sections') is distinct from 'array'
     or jsonb_typeof(p_analysis -> 'summary') is distinct from 'object'
     or jsonb_typeof(p_analysis -> 'ai_supplement') is distinct from 'object' then
    raise exception 'Invalid generated PDF lesson schema.' using errcode = '22023';
  end if;

  select * into v_document
    from public.documents
   where id = p_document_id
   for update;
  if not found
     or v_document.permission_status <> 'approved'
     or v_document.content_mode <> 'AUTHORIZED_CONTENT'
     or v_document.lesson_id is null
     or v_document.curriculum_id is null then
    raise exception 'PDF lesson has no authorized curriculum target.' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from public.document_permissions dp
     where dp.document_id = p_document_id
       and dp.storage_permission is true
       and dp.ai_processing_permission is true
       and dp.verification_status = 'approved'
  ) then
    raise exception 'Document processing permissions changed.' using errcode = '42501';
  end if;

  select * into v_extraction
    from public.document_extractions
   where document_id = p_document_id
     and status = 'completed'
   for update;
  if not found
     or v_extraction.page_count is null
     or v_extraction.page_count < 1
     or char_length(btrim(coalesce(v_extraction.normalized_text, v_extraction.extracted_text, ''))) < 180
     or coalesce((v_extraction.quality_report ->> 'qualityPassed')::boolean, false) is not true then
    raise exception 'PDF extraction did not pass the lesson quality gate.' using errcode = '22023';
  end if;

  select * into v_node
    from public.knowledge_nodes
   where id = v_document.lesson_id
     and curriculum_id = v_document.curriculum_id
     and node_type = 'lesson'
     and is_active = true;
  select * into v_curriculum
    from public.curricula
   where id = v_document.curriculum_id
     and is_active = true;
  if not found or v_node.id is null or v_curriculum.id is null
     or v_curriculum.grade <> v_document.grade
     or v_curriculum.subject <> v_document.subject then
    raise exception 'PDF curriculum lesson target does not match document metadata.' using errcode = '22023';
  end if;

  v_title := nullif(btrim(p_analysis ->> 'title'), '');
  v_objectives := p_analysis -> 'learning_objectives';
  if v_title is null or char_length(v_title) > 240
     or jsonb_typeof(p_analysis #> '{summary,key_takeaways}') is distinct from 'array'
     or jsonb_typeof(p_analysis #> '{summary,key_concepts}') is distinct from 'array'
     or jsonb_typeof(p_analysis #> '{summary,important_formulas}') is distinct from 'array'
     or jsonb_typeof(p_analysis #> '{summary,source_section_indices}') is distinct from 'array'
     or jsonb_typeof(p_analysis #> '{ai_supplement,explanation}') is distinct from 'string'
     or jsonb_typeof(p_analysis #> '{ai_supplement,examples}') is distinct from 'array'
     or jsonb_typeof(p_analysis #> '{ai_supplement,extensions}') is distinct from 'array'
     or char_length(btrim(p_analysis #>> '{ai_supplement,explanation}')) < 20 then
    raise exception 'Generated lesson does not meet minimum content requirements.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_objectives) < 1
     or jsonb_array_length(v_objectives) > 12
     or jsonb_array_length(p_analysis -> 'theory_sections') < 1
     or jsonb_array_length(p_analysis #> '{summary,key_takeaways}') < 1
     or jsonb_array_length(p_analysis #> '{summary,key_concepts}') < 1 then
    raise exception 'Generated lesson does not meet minimum content requirements.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(v_objectives) item
     where jsonb_typeof(item) is distinct from 'string' or char_length(btrim(item #>> '{}')) = 0
  ) then
    raise exception 'Generated lesson objectives are invalid.' using errcode = '22023';
  end if;

  select id into v_existing_lesson_id
    from public.lessons
   where knowledge_node_id = v_node.id;
  if v_existing_lesson_id is not null then
    if exists (
      select 1
        from public.lesson_sections s
       where s.lesson_id = v_existing_lesson_id
         and s.metadata ->> 'source_document_id' = p_document_id::text
    ) then
      return v_existing_lesson_id;
    end if;
    raise exception 'A lesson already exists for the selected curriculum topic.' using errcode = '23505';
  end if;

  v_slug := 'pdf-' || left(regexp_replace(lower(v_node.code), '[^a-z0-9-]+', '-', 'g'), 80)
            || '-' || left(replace(v_node.id::text, '-', ''), 8);
  select string_agg(value #>> '{}', ' · ' order by ordinality)
    into v_summary
    from jsonb_array_elements(p_analysis #> '{summary,key_takeaways}')
      with ordinality as takeaways(value, ordinality);

  insert into public.lessons (
    curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary,
    learning_objectives, estimated_minutes, difficulty_level, status,
    current_version, published_version, published_at
  )
  values (
    v_curriculum.id, v_node.parent_id, v_node.id, v_slug, v_title,
    left(coalesce(v_summary, ''), 2000), v_objectives, 20, 2, 'published',
    1, 1, v_now
  )
  returning id into v_lesson_id;

  for v_section in
    select value from jsonb_array_elements(p_analysis -> 'theory_sections')
  loop
    v_theory_index := v_theory_index + 1;
    if jsonb_typeof(v_section -> 'source_section_indices') is distinct from 'array'
       or nullif(btrim(v_section ->> 'title'), '') is null then
      raise exception 'Generated theory section is incomplete.' using errcode = '22023';
    end if;
    if jsonb_array_length(v_section -> 'source_section_indices') = 0
       or jsonb_typeof(v_section -> 'paragraphs') is distinct from 'array' then
      raise exception 'Generated theory section is incomplete.' using errcode = '22023';
    end if;
    if jsonb_array_length(v_section -> 'paragraphs') = 0 then
      raise exception 'Generated theory section is incomplete.' using errcode = '22023';
    end if;
    if exists (
      select 1
        from jsonb_array_elements(v_section -> 'paragraphs') paragraph
       where jsonb_typeof(paragraph) is distinct from 'string'
          or char_length(btrim(paragraph #>> '{}')) = 0
    ) then
      raise exception 'Generated theory section contains invalid paragraphs.' using errcode = '22023';
    end if;
    if exists (
      select 1
        from jsonb_array_elements(v_section -> 'source_section_indices') source_index
       where jsonb_typeof(source_index) is distinct from 'number'
          or not exists (
            select 1
              from jsonb_array_elements(v_extraction.normalized_sections) extracted
             where extracted ->> 'index' = source_index #>> '{}'
               and jsonb_typeof(extracted #> '{page_provenance,pages}') = 'array'
               and jsonb_array_length(extracted #> '{page_provenance,pages}') > 0
          )
    ) then
      raise exception 'Generated theory section cites an unverifiable PDF source.' using errcode = '22023';
    end if;
    select jsonb_agg(distinct jsonb_build_object(
             'section_index', (extracted ->> 'index')::integer,
             'pdf_page', (page ->> 'pdf_page')::integer,
             'printed_page', page -> 'printed_page'
           ))
      into v_pages
      from jsonb_array_elements(v_extraction.normalized_sections) extracted
      cross join jsonb_array_elements(extracted #> '{page_provenance,pages}') page
     where extracted ->> 'index' in (
       select source_index #>> '{}'
         from jsonb_array_elements(v_section -> 'source_section_indices') source_index
     );
    if v_pages is null or jsonb_array_length(v_pages) = 0
       or exists (
         select 1 from jsonb_array_elements(v_pages) page
          where (page ->> 'pdf_page')::integer < 1
             or (page ->> 'pdf_page')::integer > v_extraction.page_count
       ) then
      raise exception 'Generated theory section has invalid PDF page provenance.' using errcode = '22023';
    end if;

    v_order := v_order + 1;
    v_key := 'theory-' || lpad(v_theory_index::text, 2, '0');
    v_content := jsonb_build_object(
      'heading', left(v_section ->> 'title', 240),
      'paragraphs', v_section -> 'paragraphs'
    );
    v_meta := jsonb_build_object(
      'content_origin', 'textbook_derived',
      'source_document_id', p_document_id,
      'source_document_title', v_document.title,
      'source_pages', v_pages
    );
    insert into public.lesson_sections (
      lesson_id, section_key, title, section_type, sort_order,
      content_json, metadata, is_published, status, estimated_seconds
    )
    values (
      v_lesson_id, v_key, left(v_section ->> 'title', 240), 'TEXT', v_order,
      v_content, v_meta, true, 'published', 240
    );
  end loop;

  if jsonb_typeof(p_analysis #> '{summary,source_section_indices}') is distinct from 'array'
     then
    raise exception 'Generated summary cites an unverifiable PDF source.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_analysis #> '{summary,source_section_indices}') = 0
     or exists (
       select 1
         from jsonb_array_elements(p_analysis #> '{summary,source_section_indices}') source_index
        where jsonb_typeof(source_index) is distinct from 'number'
           or not exists (
             select 1 from jsonb_array_elements(v_extraction.normalized_sections) extracted
              where extracted ->> 'index' = source_index #>> '{}'
                and jsonb_typeof(extracted #> '{page_provenance,pages}') = 'array'
                and jsonb_array_length(extracted #> '{page_provenance,pages}') > 0
           )
     ) then
    raise exception 'Generated summary cites an unverifiable PDF source.' using errcode = '22023';
  end if;
  select jsonb_agg(distinct jsonb_build_object(
           'section_index', (extracted ->> 'index')::integer,
           'pdf_page', (page ->> 'pdf_page')::integer,
           'printed_page', page -> 'printed_page'
         ))
    into v_pages
    from jsonb_array_elements(v_extraction.normalized_sections) extracted
    cross join jsonb_array_elements(extracted #> '{page_provenance,pages}') page
   where extracted ->> 'index' in (
     select source_index #>> '{}'
       from jsonb_array_elements(p_analysis #> '{summary,source_section_indices}') source_index
   );
  if v_pages is null or jsonb_array_length(v_pages) = 0
     or exists (
       select 1 from jsonb_array_elements(v_pages) page
        where (page ->> 'pdf_page')::integer < 1
           or (page ->> 'pdf_page')::integer > v_extraction.page_count
     ) then
    raise exception 'Generated summary has invalid PDF page provenance.' using errcode = '22023';
  end if;
  v_order := v_order + 1;
  v_meta := jsonb_build_object(
    'content_origin', 'textbook_derived',
    'source_document_id', p_document_id,
    'source_document_title', v_document.title,
    'source_pages', v_pages
  );
  insert into public.lesson_sections (
    lesson_id, section_key, title, section_type, sort_order,
    content_json, metadata, is_published, status, estimated_seconds
  )
  values (
    v_lesson_id, 'summary', 'Tóm tắt và ghi nhớ', 'SUMMARY', v_order,
    jsonb_build_object(
      'heading', 'Ý chính cần ghi nhớ',
      'keyTakeaways', p_analysis #> '{summary,key_takeaways}',
      'keyConcepts', p_analysis #> '{summary,key_concepts}',
      'importantFormulas', coalesce(p_analysis #> '{summary,important_formulas}', '[]'::jsonb)
    ),
    v_meta, true, 'published', 120
  );

  v_order := v_order + 1;
  v_content := jsonb_build_object(
    'heading', 'AI bổ sung — giải thích không trích từ PDF',
    'paragraphs', jsonb_build_array(p_analysis #>> '{ai_supplement,explanation}')
      || coalesce(p_analysis #> '{ai_supplement,examples}', '[]'::jsonb)
      || coalesce(p_analysis #> '{ai_supplement,extensions}', '[]'::jsonb)
  );
  insert into public.lesson_sections (
    lesson_id, section_key, title, section_type, sort_order,
    content_json, metadata, is_published, status, estimated_seconds
  )
  values (
    v_lesson_id, 'ai-supplement', 'AI bổ sung (không trích từ PDF)', 'TEXT', v_order,
    v_content,
    jsonb_build_object(
      'content_origin', 'ai_supplement',
      'source_document_id', p_document_id,
      'source_document_title', v_document.title,
      'source_pages', '[]'::jsonb
    ),
    true, 'published', 180
  );

  select coalesce(jsonb_agg(jsonb_build_object(
           'section_key', section_key,
           'title', title,
           'section_type', section_type,
           'sort_order', sort_order,
           'content_json', content_json,
           'metadata', metadata
         ) order by sort_order), '[]'::jsonb)
    into v_sections_snapshot
    from public.lesson_sections
   where lesson_id = v_lesson_id;
  insert into public.lesson_versions (
    lesson_id, version_number, title, summary, learning_objectives,
    sections_snapshot, status_at_snapshot, change_summary
  )
  values (
    v_lesson_id, 1, v_title, left(coalesce(v_summary, ''), 2000), v_objectives,
    v_sections_snapshot, 'published', 'Gemini PDF analysis passed the source and quality gates.'
  );
  insert into public.lesson_content_reviews (
    lesson_id, version_number, reviewer_id, actor_role, action, comment
  )
  values
    (v_lesson_id, 1, null, 'system', 'approve', 'Automatic approval after PDF lesson quality and provenance checks.'),
    (v_lesson_id, 1, null, 'system', 'publish', 'Published from authorized PDF analysis.');

  return v_lesson_id;
end;
$$;

create or replace function public.persist_generated_pdf_lesson_on_job_success()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lesson_id uuid;
  v_failure jsonb;
  v_retry_at timestamptz;
begin
  if auth.role() IS DISTINCT FROM 'service_role' then
    raise exception 'Only the token-fenced worker may publish PDF analysis.' using errcode = '42501';
  end if;
  if old.status = 'running'
     and new.status = 'success'
     and new.result_metadata ? 'pdfLessonAnalysisFailure' then
    v_failure := new.result_metadata -> 'pdfLessonAnalysisFailure';
    if jsonb_typeof(v_failure) is distinct from 'object'
       or jsonb_typeof(v_failure -> 'retryable') is distinct from 'boolean'
       or nullif(btrim(v_failure ->> 'message'), '') is null then
      raise exception 'Invalid PDF analysis failure metadata.' using errcode = '22023';
    end if;
    if (v_failure ->> 'retryable')::boolean
       and new.attempt_count < new.max_attempts
       and nullif(v_failure ->> 'retryAt', '') is not null then
      v_retry_at := (v_failure ->> 'retryAt')::timestamptz;
      if v_retry_at <= pg_catalog.clock_timestamp() then
        v_retry_at := pg_catalog.clock_timestamp();
      end if;
      new.status := 'pending';
      new.next_retry_at := v_retry_at;
      new.completed_at := null;
      new.error_message := left(v_failure ->> 'message', 500);
    else
      new.status := 'failed';
      new.completed_at := pg_catalog.clock_timestamp();
      new.error_message := left(v_failure ->> 'message', 500);
    end if;
    new.result_metadata :=
      (new.result_metadata - 'pdfLessonAnalysisFailure')
      || jsonb_build_object('pdfLessonAnalysisStatus', new.status);
    update public.documents
       set processing_status = 'ready',
           pipeline_status = 'REVIEW_REQUIRED',
           rejection_reason = left(v_failure ->> 'message', 500)
     where id = new.document_id;
  elsif old.status = 'running'
     and new.status = 'success'
     and new.result_metadata ? 'pdfLessonAnalysis' then
    v_lesson_id := public.persist_generated_pdf_lesson(
      new.document_id,
      new.result_metadata -> 'pdfLessonAnalysis'
    );
    new.result_metadata :=
      (new.result_metadata - 'pdfLessonAnalysis')
      || jsonb_build_object('generatedLessonId', v_lesson_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_persist_generated_pdf_lesson on public.document_ingestion_jobs;
create trigger trg_persist_generated_pdf_lesson
  before update of status on public.document_ingestion_jobs
  for each row execute function public.persist_generated_pdf_lesson_on_job_success();

revoke all on function public.persist_generated_pdf_lesson(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.persist_generated_pdf_lesson_on_job_success() from public, anon, authenticated;
revoke all on function public.persist_document_extraction_stage(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.persist_document_extraction_stage(uuid, text, jsonb) to service_role;
grant execute on function public.persist_generated_pdf_lesson(uuid, jsonb) to service_role;
