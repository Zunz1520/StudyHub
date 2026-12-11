-- =============================================================================
-- StudyHub 2.0 - Phase 3: Curriculum Management & Knowledge Tree Schema
-- Migration: 004_phase3_curriculum_and_knowledge_tree.sql
--
-- Non-destructive additive migration extending 001, 002, and 003:
--   1. Extends `curricula` with version, verification_status, source_reference.
--   2. Extends `knowledge_nodes` with name, slug, description, key_concepts,
--      required_skills, difficulty_level, cognitive_levels, 'concept' node_type,
--      and standardized verification_status ('verified', 'needs_review', 'draft').
--   3. Adds relational tables:
--        - public.curriculum_sources
--        - public.learning_objectives
--        - public.knowledge_concepts
--        - public.knowledge_node_concepts
--        - public.knowledge_skills
--        - public.knowledge_node_skills
--        - public.knowledge_prerequisites
--        - public.curriculum_import_batches
--   4. Enforces DB-level parent-child & prerequisite cycle prevention triggers.
--   5. Enforces strict RLS: students read published/active content; only admins
--      can create/modify/delete curriculum data; reviewers can inspect drafts.
-- =============================================================================

-- =============================================================================
-- 1. EXTEND `public.curricula` FOR VERSIONING & VERIFICATION
-- =============================================================================
alter table public.curricula
  add column if not exists version integer not null default 1 check (version >= 1),
  add column if not exists verification_status text not null default 'needs_review',
  add column if not exists source_reference text;

alter table public.curricula
  drop constraint if exists curricula_verification_status_check;
alter table public.curricula
  add constraint curricula_verification_status_check check (
    verification_status in ('verified', 'needs_review', 'draft')
  );

-- =============================================================================
-- 2. EXTEND `public.knowledge_nodes` FOR PHASE 3 DATA MODEL
-- =============================================================================

-- Normalize any legacy 'needs_manual_verification' values to 'needs_review'
update public.knowledge_nodes
set verification_status = 'needs_review'
where verification_status = 'needs_manual_verification';

-- Update node_type constraint to support full hierarchy including 'concept'
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_nodes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%node_type%'
  loop
    execute format('alter table public.knowledge_nodes drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_nodes
  add constraint knowledge_nodes_node_type_check check (
    node_type in ('domain', 'chapter', 'lesson', 'topic', 'concept', 'learning_outcome', 'skill')
  );

-- Standardize verification_status constraint to ('verified', 'needs_review', 'draft')
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.knowledge_nodes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%verification_status%'
  loop
    execute format('alter table public.knowledge_nodes drop constraint %I', c_name);
  end loop;
end $$;

alter table public.knowledge_nodes
  alter column verification_status set default 'needs_review';

alter table public.knowledge_nodes
  add constraint knowledge_nodes_verification_status_check check (
    verification_status in ('verified', 'needs_review', 'draft')
  );

-- Add Phase 3 columns non-destructively
alter table public.knowledge_nodes
  add column if not exists name text,
  add column if not exists slug text,
  add column if not exists description text,
  add column if not exists key_concepts jsonb not null default '[]'::jsonb,
  add column if not exists required_skills jsonb not null default '[]'::jsonb,
  add column if not exists difficulty_level smallint not null default 2,
  add column if not exists cognitive_levels text[] not null default '{}'::text[];

-- Backfill name/slug/description from existing title/code/summary where null
update public.knowledge_nodes
set
  name = coalesce(name, title),
  description = coalesce(description, summary),
  slug = coalesce(
    slug,
    lower(regexp_replace(code, '[^a-zA-Z0-9]+', '-', 'g'))
  )
where name is null or slug is null or (description is null and summary is not null);

alter table public.knowledge_nodes
  drop constraint if exists knowledge_nodes_difficulty_level_check;
alter table public.knowledge_nodes
  add constraint knowledge_nodes_difficulty_level_check check (
    difficulty_level between 1 and 5
  );

alter table public.knowledge_nodes
  drop constraint if exists knowledge_nodes_cognitive_levels_check;
alter table public.knowledge_nodes
  add constraint knowledge_nodes_cognitive_levels_check check (
    cognitive_levels <@ array['recognition', 'comprehension', 'application', 'high_application']::text[]
  );

create unique index if not exists idx_knowledge_nodes_unique_slug_per_curriculum
  on public.knowledge_nodes (curriculum_id, slug)
  where slug is not null;

-- Prevent circular parent_id chains in knowledge_nodes
create or replace function public.prevent_knowledge_node_parent_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  has_cycle boolean;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Knowledge node % cannot be its own parent', new.id
      using errcode = '23514';
  end if;

  -- Ensure parent belongs to the same curriculum
  if not exists (
    select 1
    from public.knowledge_nodes p
    where p.id = new.parent_id
      and p.curriculum_id = new.curriculum_id
  ) then
    raise exception 'Parent node % must exist in curriculum %', new.parent_id, new.curriculum_id
      using errcode = '23503';
  end if;

  with recursive ancestors as (
    select id, parent_id
    from public.knowledge_nodes
    where id = new.parent_id
    union all
    select kn.id, kn.parent_id
    from public.knowledge_nodes kn
    inner join ancestors a on kn.id = a.parent_id
  )
  select exists (select 1 from ancestors where id = new.id) into has_cycle;

  if has_cycle then
    raise exception 'Circular parent-child relationship detected for knowledge_node %', new.id
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_knowledge_node_parent_cycle on public.knowledge_nodes;
create trigger trg_prevent_knowledge_node_parent_cycle
  before insert or update of parent_id, curriculum_id on public.knowledge_nodes
  for each row execute function public.prevent_knowledge_node_parent_cycle();

-- =============================================================================
-- 3. CURRICULUM SOURCES
-- =============================================================================
create table if not exists public.curriculum_sources (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  title text not null check (char_length(btrim(title)) > 0),
  source_type text not null check (
    source_type in ('official_curriculum', 'textbook', 'teacher_guide', 'reference_doc')
  ),
  publisher text,
  publication_year smallint check (publication_year is null or publication_year between 2018 and 2100),
  isbn_or_code text,
  url text,
  notes text,
  verification_status text not null default 'needs_review' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_curriculum_sources_curriculum
  on public.curriculum_sources (curriculum_id);

drop trigger if exists trg_curriculum_sources_updated_at on public.curriculum_sources;
create trigger trg_curriculum_sources_updated_at
  before update on public.curriculum_sources
  for each row execute function public.set_diagnosis_updated_at();

alter table public.curriculum_sources enable row level security;

drop policy if exists "Authenticated users can view active curriculum sources" on public.curriculum_sources;
create policy "Authenticated users can view active curriculum sources"
  on public.curriculum_sources
  for select
  to authenticated
  using (
    exists (
      select 1 from public.curricula c
      where c.id = curriculum_id and c.is_active = true
    )
  );

drop policy if exists "Admins can manage curriculum sources" on public.curriculum_sources;
create policy "Admins can manage curriculum sources"
  on public.curriculum_sources
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 4. LEARNING OBJECTIVES (Observable Student Outcomes)
-- =============================================================================
create table if not exists public.learning_objectives (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  code text not null,
  description text not null check (char_length(btrim(description)) > 0),
  action_verb text not null check (char_length(btrim(action_verb)) > 0),
  cognitive_level text not null check (
    cognitive_level in ('recognition', 'comprehension', 'application', 'high_application')
  ),
  assessment_criteria jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0 check (sort_order >= 0),
  verification_status text not null default 'needs_review' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  source_reference text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint learning_objectives_unique_code_per_curriculum unique (curriculum_id, code)
);

create index if not exists idx_learning_objectives_node
  on public.learning_objectives (knowledge_node_id, sort_order);

create index if not exists idx_learning_objectives_curriculum
  on public.learning_objectives (curriculum_id, cognitive_level);

drop trigger if exists trg_learning_objectives_updated_at on public.learning_objectives;
create trigger trg_learning_objectives_updated_at
  before update on public.learning_objectives
  for each row execute function public.set_diagnosis_updated_at();

alter table public.learning_objectives enable row level security;

drop policy if exists "Authenticated users can view active learning objectives" on public.learning_objectives;
create policy "Authenticated users can view active learning objectives"
  on public.learning_objectives
  for select
  to authenticated
  using (
    verification_status <> 'draft'
    and exists (
      select 1
      from public.knowledge_nodes kn
      join public.curricula c on c.id = kn.curriculum_id
      where kn.id = knowledge_node_id
        and kn.is_active = true
        and c.is_active = true
    )
  );

drop policy if exists "Reviewers can view all learning objectives" on public.learning_objectives;
create policy "Reviewers can view all learning objectives"
  on public.learning_objectives
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Admins can manage learning objectives" on public.learning_objectives;
create policy "Admins can manage learning objectives"
  on public.learning_objectives
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 5. KNOWLEDGE CONCEPTS & NODE MAPPING
-- =============================================================================
create table if not exists public.knowledge_concepts (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  code text not null,
  name text not null check (char_length(btrim(name)) > 0),
  concept_category text not null check (
    concept_category in (
      'physical_quantity',
      'definition',
      'law_principle',
      'mathematical_relationship',
      'phenomenon',
      'experimental_method'
    )
  ),
  summary text,
  formula_latex text,
  units text,
  verification_status text not null default 'needs_review' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  source_reference text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_concepts_unique_code_per_curriculum unique (curriculum_id, code)
);

create index if not exists idx_knowledge_concepts_curriculum
  on public.knowledge_concepts (curriculum_id, concept_category);

drop trigger if exists trg_knowledge_concepts_updated_at on public.knowledge_concepts;
create trigger trg_knowledge_concepts_updated_at
  before update on public.knowledge_concepts
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_concepts enable row level security;

drop policy if exists "Authenticated users can view active knowledge concepts" on public.knowledge_concepts;
create policy "Authenticated users can view active knowledge concepts"
  on public.knowledge_concepts
  for select
  to authenticated
  using (
    verification_status <> 'draft'
    and exists (
      select 1 from public.curricula c
      where c.id = curriculum_id and c.is_active = true
    )
  );

drop policy if exists "Reviewers can view all knowledge concepts" on public.knowledge_concepts;
create policy "Reviewers can view all knowledge concepts"
  on public.knowledge_concepts
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Admins can manage knowledge concepts" on public.knowledge_concepts;
create policy "Admins can manage knowledge concepts"
  on public.knowledge_concepts
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

create table if not exists public.knowledge_node_concepts (
  id uuid primary key default gen_random_uuid(),
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  concept_id uuid not null references public.knowledge_concepts(id) on delete cascade,
  relation_role text not null default 'primary' check (relation_role in ('primary', 'supporting')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_node_concepts_unique unique (knowledge_node_id, concept_id)
);

create index if not exists idx_knowledge_node_concepts_node
  on public.knowledge_node_concepts (knowledge_node_id);

create index if not exists idx_knowledge_node_concepts_concept
  on public.knowledge_node_concepts (concept_id);

drop trigger if exists trg_knowledge_node_concepts_updated_at on public.knowledge_node_concepts;
create trigger trg_knowledge_node_concepts_updated_at
  before update on public.knowledge_node_concepts
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_node_concepts enable row level security;

drop policy if exists "Authenticated users can view node concept links" on public.knowledge_node_concepts;
create policy "Authenticated users can view node concept links"
  on public.knowledge_node_concepts
  for select
  to authenticated
  using (
    exists (
      select 1 from public.knowledge_nodes kn
      where kn.id = knowledge_node_id and kn.is_active = true
    )
  );

drop policy if exists "Admins can manage node concept links" on public.knowledge_node_concepts;
create policy "Admins can manage node concept links"
  on public.knowledge_node_concepts
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 6. KNOWLEDGE SKILLS & NODE MAPPING
-- =============================================================================
create table if not exists public.knowledge_skills (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  code text not null,
  name text not null check (char_length(btrim(name)) > 0),
  skill_category text not null check (
    skill_category in (
      'formula_application',
      'unit_conversion',
      'graph_interpretation',
      'experimental_reasoning',
      'problem_solving',
      'conceptual_analysis'
    )
  ),
  description text,
  assessment_criteria jsonb not null default '[]'::jsonb,
  verification_status text not null default 'needs_review' check (
    verification_status in ('verified', 'needs_review', 'draft')
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_skills_unique_code_per_curriculum unique (curriculum_id, code)
);

create index if not exists idx_knowledge_skills_curriculum
  on public.knowledge_skills (curriculum_id, skill_category);

drop trigger if exists trg_knowledge_skills_updated_at on public.knowledge_skills;
create trigger trg_knowledge_skills_updated_at
  before update on public.knowledge_skills
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_skills enable row level security;

drop policy if exists "Authenticated users can view active knowledge skills" on public.knowledge_skills;
create policy "Authenticated users can view active knowledge skills"
  on public.knowledge_skills
  for select
  to authenticated
  using (
    verification_status <> 'draft'
    and exists (
      select 1 from public.curricula c
      where c.id = curriculum_id and c.is_active = true
    )
  );

drop policy if exists "Reviewers can view all knowledge skills" on public.knowledge_skills;
create policy "Reviewers can view all knowledge skills"
  on public.knowledge_skills
  for select
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin', 'content_reviewer']));

drop policy if exists "Admins can manage knowledge skills" on public.knowledge_skills;
create policy "Admins can manage knowledge skills"
  on public.knowledge_skills
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

create table if not exists public.knowledge_node_skills (
  id uuid primary key default gen_random_uuid(),
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  skill_id uuid not null references public.knowledge_skills(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_node_skills_unique unique (knowledge_node_id, skill_id)
);

create index if not exists idx_knowledge_node_skills_node
  on public.knowledge_node_skills (knowledge_node_id);

create index if not exists idx_knowledge_node_skills_skill
  on public.knowledge_node_skills (skill_id);

drop trigger if exists trg_knowledge_node_skills_updated_at on public.knowledge_node_skills;
create trigger trg_knowledge_node_skills_updated_at
  before update on public.knowledge_node_skills
  for each row execute function public.set_diagnosis_updated_at();

alter table public.knowledge_node_skills enable row level security;

drop policy if exists "Authenticated users can view node skill links" on public.knowledge_node_skills;
create policy "Authenticated users can view node skill links"
  on public.knowledge_node_skills
  for select
  to authenticated
  using (
    exists (
      select 1 from public.knowledge_nodes kn
      where kn.id = knowledge_node_id and kn.is_active = true
    )
  );

drop policy if exists "Admins can manage node skill links" on public.knowledge_node_skills;
create policy "Admins can manage node skill links"
  on public.knowledge_node_skills
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 7. KNOWLEDGE PREREQUISITES (DAG WITH CYCLE PREVENTION)
-- =============================================================================
create table if not exists public.knowledge_prerequisites (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  prerequisite_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  dependency_type text not null default 'required' check (
    dependency_type in ('required', 'recommended')
  ),
  rationale text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint knowledge_prerequisites_no_self check (knowledge_node_id <> prerequisite_node_id),
  constraint knowledge_prerequisites_unique_edge unique (knowledge_node_id, prerequisite_node_id)
);

create index if not exists idx_knowledge_prerequisites_target
  on public.knowledge_prerequisites (knowledge_node_id);

create index if not exists idx_knowledge_prerequisites_prereq
  on public.knowledge_prerequisites (prerequisite_node_id);

create index if not exists idx_knowledge_prerequisites_curriculum
  on public.knowledge_prerequisites (curriculum_id);

drop trigger if exists trg_knowledge_prerequisites_updated_at on public.knowledge_prerequisites;
create trigger trg_knowledge_prerequisites_updated_at
  before update on public.knowledge_prerequisites
  for each row execute function public.set_diagnosis_updated_at();

create or replace function public.prevent_knowledge_prerequisite_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  has_cycle boolean;
begin
  if new.knowledge_node_id = new.prerequisite_node_id then
    raise exception 'A knowledge node cannot depend on itself (%).', new.knowledge_node_id
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.knowledge_nodes kn
    where kn.id = new.knowledge_node_id and kn.curriculum_id = new.curriculum_id
  ) then
    raise exception 'knowledge_node_id % does not belong to curriculum %',
      new.knowledge_node_id, new.curriculum_id
      using errcode = '23503';
  end if;

  if not exists (
    select 1 from public.knowledge_nodes kn
    where kn.id = new.prerequisite_node_id and kn.curriculum_id = new.curriculum_id
  ) then
    raise exception 'prerequisite_node_id % does not belong to curriculum %',
      new.prerequisite_node_id, new.curriculum_id
      using errcode = '23503';
  end if;

  -- Check if adding edge (prerequisite_node_id -> knowledge_node_id) creates a cycle:
  -- walk backwards from prerequisite_node_id through existing prerequisites to see if we reach knowledge_node_id.
  with recursive prereq_chain as (
    select kp.prerequisite_node_id as node_id
    from public.knowledge_prerequisites kp
    where kp.knowledge_node_id = new.prerequisite_node_id
      and kp.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    union
    select kp.prerequisite_node_id
    from public.knowledge_prerequisites kp
    inner join prereq_chain pc on kp.knowledge_node_id = pc.node_id
    where kp.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  select exists (
    select 1 from prereq_chain where node_id = new.knowledge_node_id
  ) into has_cycle;

  if has_cycle then
    raise exception 'Circular prerequisite dependency detected between % and %',
      new.knowledge_node_id, new.prerequisite_node_id
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_knowledge_prerequisite_cycle on public.knowledge_prerequisites;
create trigger trg_prevent_knowledge_prerequisite_cycle
  before insert or update on public.knowledge_prerequisites
  for each row execute function public.prevent_knowledge_prerequisite_cycle();

alter table public.knowledge_prerequisites enable row level security;

drop policy if exists "Authenticated users can view active prerequisites" on public.knowledge_prerequisites;
create policy "Authenticated users can view active prerequisites"
  on public.knowledge_prerequisites
  for select
  to authenticated
  using (
    exists (
      select 1 from public.curricula c
      where c.id = curriculum_id and c.is_active = true
    )
  );

drop policy if exists "Admins can manage knowledge prerequisites" on public.knowledge_prerequisites;
create policy "Admins can manage knowledge prerequisites"
  on public.knowledge_prerequisites
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));

-- =============================================================================
-- 8. CURRICULUM IMPORT BATCH AUDIT LOG
-- =============================================================================
create table if not exists public.curriculum_import_batches (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  source_format text not null check (source_format in ('json', 'csv', 'xlsx')),
  status text not null default 'previewed' check (status in ('previewed', 'imported', 'rejected')),
  summary jsonb not null default '{}'::jsonb,
  imported_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_curriculum_import_batches_curriculum
  on public.curriculum_import_batches (curriculum_id, created_at desc);

drop trigger if exists trg_curriculum_import_batches_updated_at on public.curriculum_import_batches;
create trigger trg_curriculum_import_batches_updated_at
  before update on public.curriculum_import_batches
  for each row execute function public.set_diagnosis_updated_at();

alter table public.curriculum_import_batches enable row level security;

drop policy if exists "Admins can manage curriculum import batches" on public.curriculum_import_batches;
create policy "Admins can manage curriculum import batches"
  on public.curriculum_import_batches
  for all
  to authenticated
  using (public.has_diagnosis_role(auth.uid(), array['admin']))
  with check (public.has_diagnosis_role(auth.uid(), array['admin']));
