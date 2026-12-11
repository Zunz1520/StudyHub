-- =============================================================================
-- StudyHub 2.0 - Multi-Subject Knowledge Engine, Content Ingestion & Hybrid RAG
-- Migration: 017_multi_subject_ingestion_rag.sql
--
-- Additive, idempotent migration extending migrations 001-016:
--   1. Extends `lesson_sections.section_type` with HEADING, TABLE, QUESTION.
--   2. Upgrades `learning_resources` & `document_external_links` with strict
--      `EXTERNAL_REFERENCE` separation and URL verification metadata.
--   3. Upgrades `documents`, `document_extractions`, and `document_chunks` with
--      `content_mode`, `pipeline_status`, `normalized_text`, `quality_report`,
--      `normalized_sections`, hierarchical metadata (`curriculum_id`, `chapter_id`,
--      `lesson_id`, `textbook_series`), and `gemini-embedding-2` defaults.
--   4. Upgrades `public.match_document_chunks(...)` RPC with hierarchical metadata
--      filtering, subject isolation, and permission/mode enforcement.
--   5. Seeds self-authored GDPT 2018 curricula, chapters, published lessons,
--      structured sections, and published review questions across ALL 6 core
--      subjects (Toán học, Vật lý, Hóa học, Sinh học, Tin học, Tiếng Anh)
--      covering both THCS (Grade 8) and THPT (Grade 10).
-- =============================================================================

-- 1. Extend lesson_sections section_type constraint (keep all Sprint 8 types + HEADING, TABLE, QUESTION)
alter table public.lesson_sections
  drop constraint if exists lesson_sections_section_type_check;

alter table public.lesson_sections
  add constraint lesson_sections_section_type_check check (
    section_type in (
      'TEXT',
      'HEADING',
      'FORMULA',
      'IMAGE',
      'VIDEO',
      'EXAMPLE',
      'TABLE',
      'CALLOUT',
      'QUESTION',
      'INTERACTIVE',
      'SUMMARY'
    )
  );

-- 2. Upgrade External References (`learning_resources` & `document_external_links`)
alter table public.learning_resources
  add column if not exists content_mode text not null default 'EXTERNAL_REFERENCE',
  add column if not exists pipeline_status text not null default 'LINK_NOT_VERIFIED',
  add column if not exists canonical_url text,
  add column if not exists fetched_page_title text,
  add column if not exists verified_domain text,
  add column if not exists http_status integer,
  add column if not exists redirect_chain jsonb not null default '[]'::jsonb,
  add column if not exists verification_error_code text,
  add column if not exists verification_details jsonb not null default '{}'::jsonb,
  add column if not exists last_verified_at timestamptz;

alter table public.learning_resources
  drop constraint if exists learning_resources_content_mode_check;
alter table public.learning_resources
  add constraint learning_resources_content_mode_check check (
    content_mode in ('EXTERNAL_REFERENCE')
  );

alter table public.learning_resources
  drop constraint if exists learning_resources_pipeline_status_check;
alter table public.learning_resources
  add constraint learning_resources_pipeline_status_check check (
    pipeline_status in ('DISCOVERED', 'LINK_VERIFIED', 'LINK_NOT_VERIFIED', 'REVOKED')
  );

alter table public.document_external_links
  add column if not exists content_mode text not null default 'EXTERNAL_REFERENCE',
  add column if not exists pipeline_status text not null default 'LINK_NOT_VERIFIED',
  add column if not exists canonical_url text,
  add column if not exists fetched_page_title text,
  add column if not exists verified_domain text,
  add column if not exists http_status integer,
  add column if not exists redirect_chain jsonb not null default '[]'::jsonb,
  add column if not exists verification_error_code text,
  add column if not exists verification_details jsonb not null default '{}'::jsonb,
  add column if not exists last_verified_at timestamptz;

alter table public.document_external_links
  drop constraint if exists document_external_links_content_mode_check;
alter table public.document_external_links
  add constraint document_external_links_content_mode_check check (
    content_mode in ('EXTERNAL_REFERENCE')
  );

alter table public.document_external_links
  drop constraint if exists document_external_links_pipeline_status_check;
alter table public.document_external_links
  add constraint document_external_links_pipeline_status_check check (
    pipeline_status in ('DISCOVERED', 'LINK_VERIFIED', 'LINK_NOT_VERIFIED', 'REVOKED')
  );

-- Flag previously seeded generic category/index hub URLs as unverified until verified
update public.learning_resources
set verification_status = 'needs_review',
    pipeline_status = 'LINK_NOT_VERIFIED',
    verification_error_code = 'UNVERIFIED_CATEGORY_OR_INDEX_URL',
    usage_notes = coalesce(usage_notes, '') || case
      when coalesce(usage_notes, '') like '%Chờ xác minh%' then ''
      else ' [Chờ xác minh URL bài học cụ thể]'
    end
where (
  source_url ~* '^https?://(www\.)?loigiaihay\.com/giai-bai-tap-vat-li-10-ket-noi-tri-thuc\.html/?$'
  or source_url ~* '/index\.jsp/?$'
  or source_url ~* '^https?://[^/]+/?$'
)
  and fetched_page_title is null;

update public.document_external_links
set verification_status = 'needs_review',
    pipeline_status = 'LINK_NOT_VERIFIED',
    verification_error_code = 'UNVERIFIED_CATEGORY_OR_INDEX_URL'
where (
  url ~* '^https?://(www\.)?loigiaihay\.com/giai-bai-tap-vat-li-10-ket-noi-tri-thuc\.html/?$'
  or url ~* '/index\.jsp/?$'
  or url ~* '^https?://[^/]+/?$'
)
  and fetched_page_title is null;

-- Update RLS policies on external links so all staff roles can review/manage
drop policy if exists "Reviewers and admins can view all learning resources" on public.learning_resources;
create policy "Reviewers and admins can view all learning resources"
  on public.learning_resources
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );

drop policy if exists "Admins can manage learning resources" on public.learning_resources;
create policy "Admins can manage learning resources"
  on public.learning_resources
  for all
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager']
    )
  )
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager']
    )
  );

-- 3. Upgrade documents, document_extractions, document_chunks
alter table public.documents
  add column if not exists content_mode text not null default 'AUTHORIZED_CONTENT',
  add column if not exists pipeline_status text not null default 'EXTRACTION_PENDING',
  add column if not exists textbook_series text,
  add column if not exists source_url text,
  add column if not exists quality_passed boolean not null default false,
  add column if not exists rejection_reason text,
  add column if not exists content_hash text;

alter table public.documents
  drop constraint if exists documents_content_mode_check;
alter table public.documents
  add constraint documents_content_mode_check check (
    content_mode in ('AUTHORIZED_CONTENT', 'EXTERNAL_REFERENCE')
  );

alter table public.documents
  drop constraint if exists documents_pipeline_status_check;
alter table public.documents
  add constraint documents_pipeline_status_check check (
    pipeline_status in (
      'DISCOVERED',
      'LINK_VERIFIED',
      'METADATA_ONLY',
      'EXTRACTION_PENDING',
      'EXTRACTED',
      'REVIEW_REQUIRED',
      'APPROVED',
      'INDEXED',
      'FAILED',
      'REVOKED'
    )
  );

alter table public.documents
  drop constraint if exists documents_source_type_check;
alter table public.documents
  add constraint documents_source_type_check check (
    source_type in (
      'teacher_upload',
      'textbook_pdf',
      'official_curriculum',
      'reference_doc',
      'studyhub_authored'
    )
  );

-- Ensure student-facing RLS accepts both 'ready' and 'completed' processing statuses
drop policy if exists "Authenticated users can view approved active documents" on public.documents;
create policy "Authenticated users can view approved active documents"
  on public.documents
  for select
  to authenticated
  using (
    permission_status = 'approved'
    and processing_status in ('ready', 'completed')
  );

drop policy if exists "Reviewers and admins can view all documents" on public.documents;
create policy "Reviewers and admins can view all documents"
  on public.documents
  for select
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );

alter table public.document_extractions
  add column if not exists normalized_text text,
  add column if not exists character_count integer not null default 0,
  add column if not exists normalized_sections jsonb not null default '[]'::jsonb,
  add column if not exists quality_report jsonb not null default '{}'::jsonb,
  add column if not exists edited_by uuid references public.profiles(id) on delete set null,
  add column if not exists edited_at timestamptz;

update public.document_extractions
set
  normalized_text = coalesce(normalized_text, extracted_text),
  character_count = case
    when character_count > 0 then character_count
    else char_length(coalesce(normalized_text, extracted_text, ''))
  end
where normalized_text is null or character_count = 0;

drop policy if exists "Reviewers and admins can manage document extractions" on public.document_extractions;
create policy "Reviewers and admins can manage document extractions"
  on public.document_extractions
  for all
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  )
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );

alter table public.document_chunks
  add column if not exists curriculum_id uuid references public.curricula(id) on delete set null,
  add column if not exists chapter_id uuid references public.knowledge_nodes(id) on delete set null,
  add column if not exists lesson_id uuid references public.knowledge_nodes(id) on delete set null,
  add column if not exists textbook_series text,
  add column if not exists source_type text,
  add column if not exists content_mode text not null default 'AUTHORIZED_CONTENT',
  add column if not exists token_count integer;

alter table public.document_chunks
  alter column embedding_model set default 'gemini-embedding-2';

alter table public.document_chunks
  drop constraint if exists document_chunks_embedding_status_check;
alter table public.document_chunks
  add constraint document_chunks_embedding_status_check check (
    embedding_status in ('pending', 'processing', 'completed', 'failed', 'revoked')
  );

create index if not exists idx_document_chunks_hierarchy
  on public.document_chunks (curriculum_id, chapter_id, lesson_id)
  where embedding_status = 'completed';

drop policy if exists "Reviewers and admins can manage document chunks" on public.document_chunks;
create policy "Reviewers and admins can manage document chunks"
  on public.document_chunks
  for all
  to authenticated
  using (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  )
  with check (
    public.has_diagnosis_role(
      auth.uid(),
      array['super_admin', 'admin', 'content_manager', 'reviewer', 'content_reviewer']
    )
  );

-- 4. Upgrade Vector Similarity Search RPC with hierarchical metadata & strict permission/mode enforcement
drop function if exists public.match_document_chunks(
  extensions.vector,
  double precision,
  integer,
  text,
  smallint
);

create or replace function public.match_document_chunks(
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
    dc.id as chunk_id,
    dc.document_id,
    dc.content,
    dc.metadata,
    (1 - (dc.embedding operator(extensions.<=>) query_embedding)) as similarity,
    d.title as document_title,
    d.subject,
    d.grade,
    coalesce(dc.curriculum_id, d.curriculum_id) as curriculum_id,
    coalesce(dc.chapter_id, d.chapter_id) as chapter_id,
    coalesce(dc.lesson_id, d.lesson_id) as lesson_id,
    coalesce(dc.textbook_series, d.textbook_series) as textbook_series,
    coalesce(dc.source_type, d.source_type) as source_type,
    (filter_lesson_id is not null and coalesce(dc.lesson_id, d.lesson_id) = filter_lesson_id) as exact_lesson_match,
    (filter_chapter_id is not null and coalesce(dc.chapter_id, d.chapter_id) = filter_chapter_id) as exact_chapter_match,
    (filter_curriculum_id is not null and coalesce(dc.curriculum_id, d.curriculum_id) = filter_curriculum_id) as exact_curriculum_match
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  join public.document_permissions dp on dp.document_id = d.id
  where dc.embedding_status = 'completed'
    and dc.embedding is not null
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
    (case when filter_lesson_id is not null and coalesce(dc.lesson_id, d.lesson_id) = filter_lesson_id then 0 else 1 end) asc,
    (case when filter_chapter_id is not null and coalesce(dc.chapter_id, d.chapter_id) = filter_chapter_id then 0 else 1 end) asc,
    (case when filter_curriculum_id is not null and coalesce(dc.curriculum_id, d.curriculum_id) = filter_curriculum_id then 0 else 1 end) asc,
    dc.embedding operator(extensions.<=>) query_embedding asc
  limit match_count;
end;
$$;

revoke all on function public.match_document_chunks(
  extensions.vector,
  double precision,
  integer,
  text,
  smallint,
  uuid,
  uuid,
  uuid,
  text
) from public, anon;
grant execute on function public.match_document_chunks(
  extensions.vector,
  double precision,
  integer,
  text,
  smallint,
  uuid,
  uuid,
  uuid,
  text
) to authenticated, service_role;

-- Helper function to seed an idempotent published multiple-choice question with answer key
create or replace function public.seed_studyhub_mc_question(
  p_curriculum_id uuid,
  p_knowledge_node_id uuid,
  p_cognitive_level text,
  p_difficulty numeric,
  p_prompt text,
  p_opt_a text,
  p_opt_b text,
  p_opt_c text,
  p_opt_d text,
  p_correct_label text,
  p_explanation text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_q_id uuid;
  v_opt_id uuid;
begin
  select id into v_q_id
  from public.questions
  where curriculum_id = p_curriculum_id
    and knowledge_node_id = p_knowledge_node_id
    and prompt = p_prompt
  limit 1;

  if v_q_id is not null then
    return v_q_id;
  end if;

  insert into public.questions (
    curriculum_id, knowledge_node_id, question_type, cognitive_level,
    difficulty, prompt, prompt_media, estimated_seconds, is_published, review_status
  )
  values (
    p_curriculum_id, p_knowledge_node_id, 'single_choice', p_cognitive_level,
    p_difficulty, p_prompt, '[]'::jsonb, 60, true, 'approved'
  )
  returning id into v_q_id;

  insert into public.question_options (question_id, option_label, option_text, sort_order)
  values
    (v_q_id, 'A', p_opt_a, 1),
    (v_q_id, 'B', p_opt_b, 2),
    (v_q_id, 'C', p_opt_c, 3),
    (v_q_id, 'D', p_opt_d, 4);

  select id into v_opt_id
  from public.question_options
  where question_id = v_q_id and option_label = upper(p_correct_label)
  limit 1;

  insert into public.question_answer_keys (question_id, correct_option_id, explanation)
  values (v_q_id, v_opt_id, p_explanation)
  on conflict (question_id) do update
    set correct_option_id = excluded.correct_option_id,
        explanation = excluded.explanation;

  return v_q_id;
end;
$$;

revoke all on function public.seed_studyhub_mc_question(
  uuid, uuid, text, numeric, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.seed_studyhub_mc_question(
  uuid, uuid, text, numeric, text, text, text, text, text, text, text
) to service_role;

-- 5. Seed Complete Self-Authored Multi-Subject Curricula, Structured Lessons & Questions (THCS + THPT)
do $$
declare
  v_curr_id uuid;
  v_ch_id uuid;
  v_kn_id uuid;
  v_les_id uuid;
begin
  -- =========================================================================
  -- A. TOÁN HỌC (Enrich THPT Grade 10 + Add THCS Grade 8)
  -- =========================================================================
  select id into v_curr_id
  from public.curricula
  where code = 'GDPT2018-THPT-L10-TOAN-KNTT'
  limit 1;

  if v_curr_id is not null then
    select id into v_ch_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'TOAN10-CH1' limit 1;
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'TOAN10-B01' limit 1;
    if v_kn_id is not null then
      select id into v_les_id from public.lessons where knowledge_node_id = v_kn_id limit 1;
      if v_les_id is not null then
        insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
        values
          (v_les_id, 'math10-b1-table', 'Bảng chân trị mệnh đề kéo theo và phủ định', 'TABLE', 4,
           '{"title":"Bảng chân trị các phép toán mệnh đề cơ bản","headers":["P","Q","Phủ định ¬P","Kéo theo P ⇒ Q","Tương đương P ⇔ Q"],"rows":[["Đúng","Đúng","Sai","Đúng","Đúng"],["Đúng","Sai","Sai","Sai","Sai"],["Sai","Đúng","Đúng","Đúng","Sai"],["Sai","Sai","Đúng","Đúng","Đúng"]],"caption":"Mệnh đề kéo theo P ⇒ Q chỉ sai trong trường hợp duy nhất là P đúng và Q sai."}'::jsonb,
           true, 'published', 120),
          (v_les_id, 'math10-b1-question', 'Câu hỏi củng cố mệnh đề kéo theo', 'QUESTION', 5,
           '{"questionType":"single_choice","prompt":"Cho mệnh đề: Nếu n là số chẵn thì n² chia hết cho 4. Mệnh đề phủ định của mệnh đề trên hoặc giá trị đúng sai của nó là gì?","options":[{"id":"A","label":"A","text":"Mệnh đề đúng, vì n = 2k ⇒ n² = 4k² chia hết cho 4"},{"id":"B","label":"B","text":"Mệnh đề sai khi n = 2"},{"id":"C","label":"C","text":"Không phải là mệnh đề"},{"id":"D","label":"D","text":"Mệnh đề đảo luôn sai"}],"correctAnswer":"A","explanation":"Với mọi số nguyên n chẵn có dạng n = 2k, bình phương n² = 4k² luôn chia hết cho 4."}'::jsonb,
           true, 'published', 90)
        on conflict (lesson_id, section_key) do nothing;
      end if;

      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'comprehension', 0.35,
        'Trong các phát biểu sau, phát biểu nào là mệnh đề toán học?',
        'Hãy học bài thật chăm chỉ!',
        'Số 15 có chia hết cho 3 không?',
        '2 là số nguyên tố chẵn duy nhất.',
        'Trời hôm nay đẹp quá!',
        'C',
        'Mệnh đề phải là câu khẳng định có tính đúng hoặc sai xác định; câu cảm thán và câu hỏi không phải mệnh đề.'
      );
    end if;

    -- Publish Bài 2 Toán 10: Tập hợp
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'TOAN10-B02' limit 1;
    if v_ch_id is not null and v_kn_id is not null then
      insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
      values (v_curr_id, v_ch_id, v_kn_id, 'bai-2-tap-hop', 'Bài 2. Tập hợp và các phép toán trên tập hợp', 'Khái niệm tập hợp, tập con, giao, hợp, hiệu và phần bù trên tập số thực.', '["Biểu diễn được tập hợp bằng liệt kê phần tử hoặc tính chất đặc trưng", "Thực hiện đúng phép giao, hợp, hiệu trên khoảng, đoạn số thực"]'::jsonb, 25, 2, 'published', 1, 1, timezone('utc', now()))
      on conflict (knowledge_node_id) do update set status = 'published'
      returning id into v_les_id;

      insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
      values
        (v_les_id, 'math10-b2-heading', 'Tập hợp số và các phép toán cơ bản', 'HEADING', 1,
         '{"level":2,"text":"1. Giao, hợp và hiệu của hai tập hợp","subtitle":"Nền tảng xử lý miền nghiệm bất phương trình"}'::jsonb, true, 'published', 40),
        (v_les_id, 'math10-b2-text', 'Định nghĩa phép giao, hợp, hiệu', 'TEXT', 2,
         '{"heading":"Cách xác định các phép toán tập hợp","paragraphs":["Giao của hai tập hợp A và B (kí hiệu A ∩ B) gồm các phần tử thuộc cả A và B.","Hợp của A và B (kí hiệu A ∪ B) gồm các phần tử thuộc ít nhất một trong hai tập hợp.","Hiệu A \\ B gồm các phần tử thuộc A nhưng không thuộc B."]}'::jsonb, true, 'published', 140),
        (v_les_id, 'math10-b2-example', 'Ví dụ tìm giao và hợp trên trục số', 'EXAMPLE', 3,
         '{"problemTitle":"Phép toán trên các khoảng số thực","problemStatement":"Cho hai tập hợp A = [-2; 5) và B = (1; 7]. Tìm A ∩ B và A ∪ B.","givenData":["A = {x ∈ R | -2 ≤ x < 5}","B = {x ∈ R | 1 < x ≤ 7}"],"steps":[{"stepNumber":1,"title":"Tìm giao A ∩ B","expression":"A \\cap B = (1; 5)","explanation":"Lấy phần chung từ cận dưới lớn hơn (1) tới cận trên nhỏ hơn (5)."},{"stepNumber":2,"title":"Tìm hợp A ∪ B","expression":"A \\cup B = [-2; 7]","explanation":"Gộp toàn bộ phần tử từ -2 đến 7."}],"finalAnswer":"A ∩ B = (1; 5); A ∪ B = [-2; 7]."}'::jsonb, true, 'published', 150),
        (v_les_id, 'math10-b2-sum', 'Tổng kết Bài 2 Toán 10', 'SUMMARY', 4,
         '{"heading":"Ghi nhớ","keyTakeaways":["Luôn vẽ trục số và kiểm tra ngoặc tròn ( ) hay ngoặc vuông [ ] tại hai đầu mút.","Phần bù C_U(A) chỉ xác định khi A là tập con của U."]}'::jsonb, true, 'published', 80)
      on conflict (lesson_id, section_key) do nothing;
    end if;
  end if;

  -- THCS Toán học 8
  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-TOAN-KNTT', 'Toán học 8 - Kết nối tri thức với cuộc sống',
    'middle_school', 8, 'Toán học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Đa thức nhiều biến, hằng đẳng thức đáng nhớ, tứ giác, định lí Thalès và dữ liệu thống kê THCS.',
    '/assets/subjects/math.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'TOAN8-CH1', 'Chương I. Đa thức', 'Chương I. Đa thức', 'toan8-chuong-1-da-thuc', 'chapter', 0, 1, 'Đơn thức, đa thức nhiều biến và các phép tính cộng, trừ, nhân, chia đa thức.', 'Đơn thức, đa thức nhiều biến và các phép tính cộng, trừ, nhân, chia đa thức.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'TOAN8-B01', 'Bài 1. Đơn thức nhiều biến', 'Bài 1. Đơn thức nhiều biến', 'toan8-bai-1-don-thuc', 'lesson', 1, 1, 'Nhận biết đơn thức thu gọn, bậc của đơn thức và hai đơn thức đồng dạng.', 'Nhận biết đơn thức thu gọn, bậc của đơn thức và hai đơn thức đồng dạng.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'toan8-bai-1-don-thuc', 'Bài 1. Đơn thức nhiều biến', 'Khái niệm đơn thức, thu gọn đơn thức, xác định bậc và cộng trừ đơn thức đồng dạng.', '["Nhận biết được đơn thức và hệ số, phần biến", "Thu gọn đơn thức và xác định đúng bậc của đơn thức"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'math8-b1-text', 'Đơn thức là gì?', 'TEXT', 1,
     '{"heading":"Khái niệm và dạng thu gọn của đơn thức","paragraphs":["Đơn thức là biểu thức đại số chỉ gồm một số, hoặc một biến, hoặc một tích giữa các số và các biến.","Đơn thức thu gọn gồm phần hệ số khác 0 nhân với tích các biến mà mỗi biến chỉ viết một lần dưới dạng lũy thừa với số mũ nguyên dương."]}'::jsonb, true, 'published', 120),
    (v_les_id, 'math8-b1-formula', 'Bậc của đơn thức thu gọn', 'FORMULA', 2,
         '{"title":"Quy tắc tính bậc của đơn thức","latex":"B(A x^m y^n z^p) = m + n + p","description":"Bậc của đơn thức có hệ số khác 0 bằng tổng số mũ của tất cả các biến có mặt trong đơn thức thu gọn.","variables":[{"symbol":"A","name":"Hệ số khác 0","unit":"Số thực"},{"symbol":"m, n, p","name":"Số mũ nguyên dương của từng biến","unit":"Số tự nhiên"}]}'::jsonb, true, 'published', 110),
    (v_les_id, 'math8-b1-sum', 'Tổng kết Bài 1 Toán 8', 'SUMMARY', 3,
     '{"heading":"Ghi nhớ nhanh","keyTakeaways":["Biểu thức có phép cộng hoặc phép trừ giữa các biến không phải là đơn thức.","Hai đơn thức đồng dạng có hệ số khác 0 và cùng phần biến."]}'::jsonb, true, 'published', 70)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'recognition', 0.30,
    'Bậc của đơn thức thu gọn -3x²y³z là bao nhiêu?',
    '3', '5', '6', '7',
    'C',
    'Tổng số mũ của các biến x, y, z là 2 + 3 + 1 = 6.'
  );

  -- =========================================================================
  -- B. VẬT LÝ (THCS Grade 8 + Ensure THPT Grade 10 Questions Published)
  -- =========================================================================
  select id into v_curr_id from public.curricula where code = 'GDPT2018-THPT-L10-VATLY-KNTT' limit 1;
  if v_curr_id is not null then
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'VL10-B04' limit 1;
    if v_kn_id is not null then
      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'comprehension', 0.40,
        'Khi một vật chuyển động thẳng và đổi chiều, phát biểu nào sau đây đúng về quãng đường s và độ lớn độ dịch chuyển d?',
        's luôn nhỏ hơn d',
        's luôn lớn hơn d',
        's = d trong mọi trường hợp',
        'd luôn âm còn s luôn dương',
        'B',
        'Khi vật đổi chiều chuyển động, tổng độ dài quỹ đạo s luôn lớn hơn khoảng cách thẳng nối từ điểm đầu tới điểm cuối.'
      );
    end if;
  end if;

  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-VATLY-KNTT', 'Khoa học tự nhiên 8 (Phần Vật lí) - Kết nối tri thức',
    'middle_school', 8, 'Vật lý', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Khối lượng riêng, áp suất chất lỏng - chất khí, tác dụng làm quay của lực và mạch điện cơ bản THCS.',
    '/assets/subjects/physics.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'VL8-CH1', 'Chương III. Khối lượng riêng và Áp suất', 'Chương III. Khối lượng riêng và Áp suất', 'vl8-khoi-luong-rieng-ap-suat', 'chapter', 0, 1, 'Khối lượng riêng, áp suất trên một bề mặt và áp suất chất lỏng.', 'Khối lượng riêng, áp suất trên một bề mặt và áp suất chất lỏng.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'VL8-B01', 'Bài 13. Khối lượng riêng', 'Bài 13. Khối lượng riêng', 'vl8-bai-13-khoi-luong-rieng', 'lesson', 1, 1, 'Định nghĩa, đơn vị đo và cách xác định khối lượng riêng của một chất.', 'Định nghĩa, đơn vị đo và cách xác định khối lượng riêng của một chất.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'vl8-bai-13-khoi-luong-rieng', 'Bài 13. Khối lượng riêng', 'Hiểu bản chất khối lượng riêng, công thức D = m/V và cách đo khối lượng riêng trong phòng thí nghiệm.', '["Nêu được định nghĩa và đơn vị đo khối lượng riêng", "Tính được khối lượng riêng từ khối lượng và thể tích"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'phys8-b1-text', 'Khái niệm khối lượng riêng', 'TEXT', 1,
     '{"heading":"Vì sao cùng thể tích nhưng sắt nặng hơn nhôm?","paragraphs":["Khối lượng riêng của một chất được xác định bằng khối lượng của một đơn vị thể tích chất đó.","Biết khối lượng riêng giúp nhận biết vật liệu và tính toán tải trọng kĩ thuật chính xác."]}'::jsonb, true, 'published', 110),
    (v_les_id, 'phys8-b1-formula', 'Công thức tính khối lượng riêng', 'FORMULA', 2,
     '{"title":"Công thức khối lượng riêng","latex":"D = \\frac{m}{V}","description":"Khối lượng riêng D bằng thương số giữa khối lượng m và thể tích V.","siUnit":"kg/m³","variables":[{"symbol":"D","name":"Khối lượng riêng","unit":"kg/m³"},{"symbol":"m","name":"Khối lượng","unit":"kg"},{"symbol":"V","name":"Thể tích","unit":"m³"}]}'::jsonb, true, 'published', 110)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'application', 0.40,
    'Một khối nhôm có thể tích 2 dm³ và khối lượng 5,4 kg. Khối lượng riêng của nhôm là bao nhiêu kg/m³?',
    '270 kg/m³', '2700 kg/m³', '1080 kg/m³', '5400 kg/m³',
    'B',
    'Đổi V = 2 dm³ = 0,002 m³. Khi đó D = m / V = 5,4 / 0,002 = 2700 kg/m³.'
  );

  -- =========================================================================
  -- C. HÓA HỌC (Enrich THPT Grade 10 + Add THCS Grade 8)
  -- =========================================================================
  select id into v_curr_id from public.curricula where code = 'GDPT2018-THPT-L10-HOAHOC-KNTT' limit 1;
  if v_curr_id is not null then
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'HOA10-B01' limit 1;
    if v_kn_id is not null then
      select id into v_les_id from public.lessons where knowledge_node_id = v_kn_id limit 1;
      if v_les_id is not null then
        insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
        values
          (v_les_id, 'chem10-b1-table', 'So sánh điện tích và khối lượng p, n, e', 'TABLE', 3,
           '{"title":"Bảng đặc trưng các hạt cơ bản của nguyên tử","headers":["Loại hạt","Kí hiệu","Điện tích tương đối","Khối lượng (amu)"],"rows":[["Proton","p","+1","≈ 1"],["Neutron","n","0","≈ 1"],["Electron","e","-1","≈ 0,00055"]],"caption":"Khối lượng nguyên tử tập trung chủ yếu ở hạt nhân vì khối lượng electron rất nhỏ."}'::jsonb, true, 'published', 120),
          (v_les_id, 'chem10-b1-example', 'Ví dụ xác định số hạt trong nguyên tử', 'EXAMPLE', 4,
           '{"problemTitle":"Tìm số proton, neutron và electron của nguyên tử Na","problemStatement":"Nguyên tử Natri có kí hiệu ²³₁₁Na. Xác định số hạt proton, neutron và electron.","givenData":["Số hiệu nguyên tử Z = 11","Số khối A = 23"],"steps":[{"stepNumber":1,"title":"Xác định p và e","expression":"p = e = Z = 11","explanation":"Nguyên tử trung hòa điện nên số electron bằng số proton."},{"stepNumber":2,"title":"Tính số neutron","expression":"N = A - Z = 23 - 11 = 12","explanation":"Số khối bằng tổng số p và n."}],"finalAnswer":"Nguyên tử Na có 11 p, 11 e và 12 n."}'::jsonb, true, 'published', 130),
          (v_les_id, 'chem10-b1-summary', 'Tổng kết Bài 1 Hóa học 10', 'SUMMARY', 5,
           '{"heading":"Trọng tâm","keyTakeaways":["Hạt nhân mang điện dương gồm proton và neutron.","Số proton Z quyết định loại nguyên tố hóa học."]}'::jsonb, true, 'published', 70)
        on conflict (lesson_id, section_key) do nothing;
      end if;

      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'recognition', 0.35,
        'Nguyên tử của nguyên tố X có 17 proton và 18 neutron. Số khối A của nguyên tử X là:',
        '17', '18', '35', '36',
        'C',
        'Số khối A = Z + N = 17 + 18 = 35.'
      );
    end if;
  end if;

  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-HOAHOC-KNTT', 'Khoa học tự nhiên 8 (Phần Hóa học) - Kết nối tri thức',
    'middle_school', 8, 'Hóa học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Biến đổi vật lí và biến đổi hóa học, định luật bảo toàn khối lượng, mol và nồng độ dung dịch.',
    '/assets/subjects/chemistry.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'HOA8-CH1', 'Chương I. Phản ứng hóa học', 'Chương I. Phản ứng hóa học', 'hoa8-phan-ung-hoa-hoc', 'chapter', 0, 1, 'Biến đổi hóa học, bảo toàn khối lượng và phương trình hóa học.', 'Biến đổi hóa học, bảo toàn khối lượng và phương trình hóa học.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'HOA8-B01', 'Bài 2. Phản ứng hóa học và bảo toàn khối lượng', 'Bài 2. Phản ứng hóa học và bảo toàn khối lượng', 'hoa8-bai-2-bao-toan-khoi-luong', 'lesson', 1, 1, 'Phân biệt biến đổi vật lí với biến đổi hóa học và áp dụng định luật bảo toàn khối lượng.', 'Phân biệt biến đổi vật lí với biến đổi hóa học và áp dụng định luật bảo toàn khối lượng.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'hoa8-bai-2-bao-toan-khoi-luong', 'Bài 2. Phản ứng hóa học và bảo toàn khối lượng', 'Phân biệt quá trình tạo chất mới và tính khối lượng chất theo định luật bảo toàn khối lượng.', '["Phân biệt hiện tượng vật lí và phản ứng hóa học", "Viết biểu thức định luật bảo toàn khối lượng"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'chem8-b1-text', 'Dấu hiệu nhận biết phản ứng hóa học', 'TEXT', 1,
     '{"heading":"Chất ban đầu biến đổi thành chất mới","paragraphs":["Trong phản ứng hóa học, liên kết giữa các nguyên tử thay đổi làm phân tử này biến đổi thành phân tử khác, nhưng số lượng nguyên tử mỗi nguyên tố vẫn giữ nguyên.","Vì tổng số nguyên tử trước và sau phản ứng không đổi nên tổng khối lượng các chất tham gia bằng tổng khối lượng các chất sản phẩm."]}'::jsonb, true, 'published', 120),
    (v_les_id, 'chem8-b1-formula', 'Định luật bảo toàn khối lượng', 'FORMULA', 2,
     '{"title":"Công thức bảo toàn khối lượng (A + B → C + D)","latex":"m_A + m_B = m_C + m_D","description":"Tổng khối lượng các chất tham gia bằng tổng khối lượng các sản phẩm.","variables":[{"symbol":"m_A, m_B","name":"Khối lượng chất phản ứng","unit":"g"},{"symbol":"m_C, m_D","name":"Khối lượng sản phẩm","unit":"g"}]}'::jsonb, true, 'published', 100)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'comprehension', 0.35,
    'Quá trình nào sau đây là biến đổi hóa học (có sinh ra chất mới)?',
    'Nước đá tan thành nước lỏng ở nhiệt độ phòng',
    'Đun nóng đường kính tạo thành chất màu đen và có mùi khét',
    'Hòa tan muối ăn vào nước cất',
    'Uốn cong một thanh dây đồng',
    'B',
    'Đun nóng đường làm đường bị phân hủy thành cacbon (màu đen) và hơi nước — có tạo thành chất mới.'
  );

  -- =========================================================================
  -- D. SINH HỌC (Enrich THPT Grade 10 + Add THCS Grade 8)
  -- =========================================================================
  select id into v_curr_id from public.curricula where code = 'GDPT2018-THPT-L10-SINHHOC-KNTT' limit 1;
  if v_curr_id is not null then
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'SINH10-B01' limit 1;
    if v_kn_id is not null then
      select id into v_les_id from public.lessons where knowledge_node_id = v_kn_id limit 1;
      if v_les_id is not null then
        insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
        values
          (v_les_id, 'bio10-b1-table', 'So sánh tế bào nhân sơ và tế bào nhân thực', 'TABLE', 3,
           '{"title":"Đặc điểm cấu tạo hai nhóm tế bào","headers":["Tiêu chí","Tế bào nhân sơ","Tế bào nhân thực"],"rows":[["Màng nhân","Chưa có màng nhân (vùng nhân)","Có màng nhân hoàn chỉnh"],["Bào quan có màng","Không có (chỉ có ribosome)","Có đầy đủ ti thể, lưới nội chất, bộ máy Golgi"],["Đại diện","Vi khuẩn","Động vật, thực vật, nấm"]],"caption":"Cả hai loại tế bào đều có màng sinh chất, tế bào chất và vật chất di truyền ADN."}'::jsonb, true, 'published', 120),
          (v_les_id, 'bio10-b1-callout', 'Ba luận điểm cốt lõi của Học thuyết tế bào', 'CALLOUT', 4,
           '{"variant":"key_point","title":"Nội dung Học thuyết tế bào hiện đại","body":"Học thuyết tế bào đặt nền móng cho toàn bộ sinh học hiện đại.","bullets":["Mọi cơ thể sống đều cấu tạo từ một hoặc nhiều tế bào.","Tế bào là đơn vị cơ bản của sự sống.","Tế bào mới được hình thành từ sự phân chia của tế bào có trước."]}'::jsonb, true, 'published', 100)
        on conflict (lesson_id, section_key) do nothing;
      end if;

      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'comprehension', 0.35,
        'Thành phần nào sau đây có mặt ở cả tế bào nhân sơ và tế bào nhân thực?',
        'Màng nhân hoàn chỉnh',
        'Ti thể và lục lạp',
        'Màng sinh chất, tế bào chất và ribosome',
        'Bộ máy Golgi',
        'C',
        'Tế bào nhân sơ chưa có màng nhân và các bào quan có màng, nhưng vẫn có màng sinh chất, tế bào chất và ribosome.'
      );
    end if;
  end if;

  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-SINHHOC-KNTT', 'Khoa học tự nhiên 8 (Phần Sinh học) - Kết nối tri thức',
    'middle_school', 8, 'Sinh học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Cơ thể người: hệ vận động, hệ tiêu hóa, tuần hoàn máu, hô hấp và cân bằng nội môi.',
    '/assets/subjects/biology.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'SINH8-CH1', 'Chương VII. Sinh học cơ thể người', 'Chương VII. Sinh học cơ thể người', 'sinh8-co-the-nguoi', 'chapter', 0, 1, 'Khái quát các hệ cơ quan trong cơ thể người và sự phối hợp chức năng.', 'Khái quát các hệ cơ quan trong cơ thể người và sự phối hợp chức năng.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'SINH8-B01', 'Bài 30. Khái quát về cơ thể người', 'Bài 30. Khái quát về cơ thể người', 'sinh8-bai-30-co-the-nguoi', 'lesson', 1, 1, 'Cấu tạo chung và vai trò phối hợp của các hệ cơ quan trong cơ thể người.', 'Cấu tạo chung và vai trò phối hợp của các hệ cơ quan trong cơ thể người.', 1, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'sinh8-bai-30-co-the-nguoi', 'Bài 30. Khái quát về cơ thể người', 'Tìm hiểu các hệ cơ quan (vận động, tiêu hóa, tuần hoàn, hô hấp, thần kinh) và cơ chế phối hợp.', '["Kể tên được các hệ cơ quan chính ở người", "Giải thích sự thống nhất hoạt động giữa các hệ cơ quan"]'::jsonb, 18, 1, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'bio8-b1-text', 'Các hệ cơ quan trong cơ thể người', 'TEXT', 1,
     '{"heading":"Cơ thể người là một khối thống nhất","paragraphs":["Cơ thể người gồm nhiều hệ cơ quan phối hợp nhịp nhàng như hệ vận động, hệ tiêu hóa, hệ tuần hoàn, hệ hô hấp, hệ bài tiết và hệ thần kinh.","Mọi hoạt động của các hệ cơ quan đều chịu sự điều khiển của hệ thần kinh và hệ nội tiết."]}'::jsonb, true, 'published', 110)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'comprehension', 0.30,
    'Hệ cơ quan nào có chức năng vận chuyển khí oxi và chất dinh dưỡng đi nuôi các tế bào trong cơ thể?',
    'Hệ bài tiết', 'Hệ tuần hoàn', 'Hệ vận động', 'Hệ tiêu hóa',
    'B',
    'Hệ tuần hoàn (tim và mạch máu) vận chuyển máu mang oxi và chất dinh dưỡng đến từng tế bào.'
  );

  -- =========================================================================
  -- E. TIN HỌC (Enrich THPT Grade 10 + Add THCS Grade 8)
  -- =========================================================================
  select id into v_curr_id from public.curricula where code = 'GDPT2018-THPT-L10-TINHOC-KNTT' limit 1;
  if v_curr_id is not null then
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'TIN10-B01' limit 1;
    if v_kn_id is not null then
      select id into v_les_id from public.lessons where knowledge_node_id = v_kn_id limit 1;
      if v_les_id is not null then
        insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
        values
          (v_les_id, 'inf10-b1-table', 'Bảng quy đổi các đơn vị lưu trữ dữ liệu', 'TABLE', 3,
           '{"title":"Các đơn vị đo dung lượng thông tin chuẩn","headers":["Đơn vị","Kí hiệu","Quy đổi chính xác"],"rows":[["Bit","bit","Đơn vị nhỏ nhất (0 hoặc 1)"],["Byte","B","1 B = 8 bit"],["Kilobyte","KB","1 KB = 1024 Byte = 2¹⁰ B"],["Megabyte","MB","1 MB = 1024 KB"],["Gigabyte","GB","1 GB = 1024 MB"]],"caption":"Máy tính sử dụng hệ nhị phân nên các bội số truyền thống tăng theo lũy thừa 2¹⁰ = 1024."}'::jsonb, true, 'published', 120),
          (v_les_id, 'inf10-b1-question', 'Câu hỏi quy đổi dung lượng bộ nhớ', 'QUESTION', 4,
           '{"questionType":"single_choice","prompt":"Một thẻ nhớ dung lượng 2 GB chứa được tối đa khoảng bao nhiêu MB dữ liệu (lấy 1 GB = 1024 MB)?","options":[{"id":"A","label":"A","text":"1024 MB"},{"id":"B","label":"B","text":"2048 MB"},{"id":"C","label":"C","text":"4096 MB"},{"id":"D","label":"D","text":"512 MB"}],"correctAnswer":"B","explanation":"2 GB × 1024 MB/GB = 2048 MB."}'::jsonb, true, 'published', 90)
        on conflict (lesson_id, section_key) do nothing;
      end if;

      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'comprehension', 0.35,
        'Trong tin học, một Byte bằng bao nhiêu bit?',
        '2 bit', '4 bit', '8 bit', '16 bit',
        'C',
        'Theo chuẩn biểu diễn dữ liệu máy tính, 1 Byte = 8 bit.'
      );
    end if;
  end if;

  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-TINHOC-KNTT', 'Tin học 8 - Kết nối tri thức với cuộc sống',
    'middle_school', 8, 'Tin học', '2018 General Education Curriculum', 'Kết nối tri thức với cuộc sống', '2024-2025',
    'Lịch sử máy tính, đạo đức sử dụng thông tin số, bảng tính nâng cao và lập trình trực quan với cấu trúc điều khiển.',
    '/assets/subjects/informatics.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'TIN8-CH1', 'Chủ đề 5. Giải quyết vấn đề với sự trợ giúp của máy tính', 'Chủ đề 5. Giải quyết vấn đề với sự trợ giúp của máy tính', 'tin8-thuat-toan-lap-trinh', 'chapter', 0, 1, 'Biểu diễn thuật toán với cấu trúc tuần tự, rẽ nhánh và lặp.', 'Biểu diễn thuật toán với cấu trúc tuần tự, rẽ nhánh và lặp.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'TIN8-B01', 'Bài 12. Từ thuật toán đến chương trình', 'Bài 12. Từ thuật toán đến chương trình', 'tin8-bai-12-tu-thuat-toan-den-chuong-trinh', 'lesson', 1, 1, 'Chuyển đổi mô tả thuật toán (liệt kê các bước, sơ đồ khối) sang chương trình chạy trên máy tính.', 'Chuyển đổi mô tả thuật toán (liệt kê các bước, sơ đồ khối) sang chương trình chạy trên máy tính.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'tin8-bai-12-tu-thuat-toan-den-chuong-trinh', 'Bài 12. Từ thuật toán đến chương trình', 'Tìm hiểu các cấu trúc điều khiển tuần tự, rẽ nhánh, lặp khi thiết kế thuật toán.', '["Xác định đầu vào (Input) và đầu ra (Output) của bài toán", "Sử dụng cấu trúc rẽ nhánh và lặp hợp lí"]'::jsonb, 20, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'inf8-b1-text', 'Ba cấu trúc điều khiển cơ bản', 'TEXT', 1,
     '{"heading":"Tuần tự, Rẽ nhánh và Lặp","paragraphs":["Mọi thuật toán đều có thể biểu diễn từ ba cấu trúc cơ bản: thực hiện tuần tự từ trên xuống dưới, rẽ nhánh kiểm tra điều kiện (Nếu... thì...) và lặp lại một khối thao tác nhiều lần.","Mỗi thuật toán phải dừng lại sau hữu hạn bước và cho kết quả đúng với mọi bộ dữ liệu hợp lệ."]}'::jsonb, true, 'published', 120)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'comprehension', 0.35,
    'Khi cần thực hiện một hành động chỉ khi điều kiện đúng, ta sử dụng cấu trúc điều khiển nào?',
    'Cấu trúc tuần tự', 'Cấu trúc rẽ nhánh', 'Cấu trúc vòng lặp vô hạn', 'Cấu trúc lưu trữ tệp',
    'B',
    'Cấu trúc rẽ nhánh (If - Then) kiểm tra điều kiện logic để quyết định nhánh lệnh được thực thi.'
  );

  -- =========================================================================
  -- F. TIẾNG ANH (Enrich THPT Grade 10 + Add THCS Grade 8)
  -- =========================================================================
  select id into v_curr_id from public.curricula where code = 'GDPT2018-THPT-L10-TIENGANH-GLOBAL' limit 1;
  if v_curr_id is not null then
    select id into v_kn_id from public.knowledge_nodes where curriculum_id = v_curr_id and code = 'ENG10-U1-L1' limit 1;
    if v_kn_id is not null then
      select id into v_les_id from public.lessons where knowledge_node_id = v_kn_id limit 1;
      if v_les_id is not null then
        insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
        values
          (v_les_id, 'eng10-u1-table', 'Comparison: Present Simple vs. Present Continuous', 'TABLE', 3,
           '{"title":"Tense Comparison Reference","headers":["Feature","Present Simple","Present Continuous"],"rows":[["Form (Affirmative)","S + V(s/es)","S + am/is/are + V-ing"],["Core Use","Daily routines, habits, general truths","Actions happening now, temporary situations"],["Time Markers","always, usually, often, every day","now, at the moment, right now, Look!"]],"caption":"Remember not to use continuous form with stative verbs like know, believe, belong, want."}'::jsonb, true, 'published', 130),
          (v_les_id, 'eng10-u1-question', 'Quick Grammar Check: Unit 1', 'QUESTION', 4,
           '{"questionType":"single_choice","prompt":"Choose the correct verb form: Look! Nam _____ the heavy rubbish bags to the bin right now.","options":[{"id":"A","label":"A","text":"takes"},{"id":"B","label":"B","text":"is taking"},{"id":"C","label":"C","text":"took"},{"id":"D","label":"D","text":"has taken"}],"correctAnswer":"B","explanation":"\"Look!\" and \"right now\" indicate an action happening at the moment of speaking -> Present Continuous (is taking)."}'::jsonb, true, 'published', 90)
        on conflict (lesson_id, section_key) do nothing;
      end if;

      perform public.seed_studyhub_mc_question(
        v_curr_id, v_kn_id, 'application', 0.40,
        'My mother usually _____ the cooking, but today my father _____ dinner because she is busy.',
        'does / cooks',
        'is doing / cooks',
        'does / is cooking',
        'did / is cooking',
        'C',
        '"Usually" takes Present Simple (does), while "today" as a temporary exception takes Present Continuous (is cooking).'
      );
    end if;
  end if;

  insert into public.curricula (
    code, title, education_level, grade, subject, curriculum_framework, textbook_series, academic_year, description, thumbnail_url, version, verification_status, is_active
  ) values (
    'GDPT2018-THCS-L8-TIENGANH-GLOBAL', 'Tiếng Anh 8 - Global Success',
    'middle_school', 8, 'Tiếng Anh', '2018 General Education Curriculum', 'Global Success (Kết nối tri thức)', '2024-2025',
    'Leisure activities, life in the countryside, teenagers, ethnic groups, comparative adverbs and complex sentences.',
    '/assets/subjects/english.jpg', 1, 'needs_review', true
  )
  on conflict (code) do update set is_active = true, thumbnail_url = excluded.thumbnail_url
  returning id into v_curr_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, null, 'ENG8-U1', 'Unit 1. Leisure Time', 'Unit 1. Leisure Time', 'eng8-unit-1-leisure-time', 'chapter', 0, 1, 'Verbs of liking/disliking + gerunds or to-infinitives.', 'Verbs of liking/disliking + gerunds or to-infinitives.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_ch_id;

  insert into public.knowledge_nodes (curriculum_id, parent_id, code, name, title, slug, node_type, depth, sort_order, summary, description, difficulty_level, verification_status, is_active)
  values (v_curr_id, v_ch_id, 'ENG8-U1-L1', 'Lesson 1. Verbs of Liking and Disliking', 'Lesson 1. Verbs of Liking and Disliking', 'eng8-u1-verbs-of-liking', 'lesson', 1, 1, 'Using love, like, enjoy, fancy, detest with V-ing and to-V.', 'Using love, like, enjoy, fancy, detest with V-ing and to-V.', 2, 'needs_review', true)
  on conflict (curriculum_id, code) do update set title = excluded.title
  returning id into v_kn_id;

  insert into public.lessons (curriculum_id, chapter_node_id, knowledge_node_id, slug, title, summary, learning_objectives, estimated_minutes, difficulty_level, status, current_version, published_version, published_at)
  values (v_curr_id, v_ch_id, v_kn_id, 'eng8-u1-verbs-of-liking', 'Lesson 1. Verbs of Liking and Disliking', 'Nắm vững cấu trúc theo sau động từ chỉ sở thích trong giao tiếp và viết câu tiếng Anh 8.', '["Phân biệt nhóm động từ chỉ đi với V-ing (enjoy, fancy, detest) và nhóm đi với cả V-ing / to-V (like, love, hate)"]'::jsonb, 18, 2, 'published', 1, 1, timezone('utc', now()))
  on conflict (knowledge_node_id) do update set status = 'published'
  returning id into v_les_id;

  insert into public.lesson_sections (lesson_id, section_key, title, section_type, sort_order, content_json, is_published, status, estimated_seconds)
  values
    (v_les_id, 'eng8-u1-text', 'Patterns after verbs of liking & disliking', 'TEXT', 1,
     '{"heading":"V-ing vs. to-V after preference verbs","paragraphs":["Verbs such as enjoy, fancy, adore, mind, and detest are followed ONLY by a gerund (V-ing).","Verbs like love, like, prefer, and hate can be followed by either V-ing or to-infinitive with very little change in general meaning."]}'::jsonb, true, 'published', 120)
  on conflict (lesson_id, section_key) do nothing;

  perform public.seed_studyhub_mc_question(
    v_curr_id, v_kn_id, 'comprehension', 0.35,
    'Lan really enjoys _____ origami with her younger sister at weekends.',
    'make', 'to make', 'making', 'made',
    'C',
    'The verb "enjoy" must be followed by a gerund (V-ing): enjoying making origami.'
  );
end $$;
