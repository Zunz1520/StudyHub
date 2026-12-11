-- =============================================================================
-- StudyHub 2.0 - Sprint 7: Student Dashboard, Learning Analytics, Knowledge Map,
-- Personalized Learning Path, Daily Goals & Server-Verified Achievements
-- Migration: 014_student_dashboard_analytics_sprint7.sql
--
-- Non-destructive additive migration. Does NOT alter or delete migrations 001-013.
-- Reuses existing tables:
--   - public.profiles
--   - public.curricula
--   - public.knowledge_nodes
--   - public.knowledge_prerequisites
--   - public.knowledge_mastery
--   - public.learning_recommendations
--   - public.assessment_attempts
--   - public.ai_practice_sessions
--   - public.student_learning_profiles
-- =============================================================================

-- =============================================================================
-- 1. VERIFIED STUDY SESSIONS (Idempotent, Bounded, Never Page-Open Time)
-- =============================================================================
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid references public.curricula(id) on delete set null,
  knowledge_node_id uuid references public.knowledge_nodes(id) on delete set null,
  subject text,
  session_type text not null default 'lesson' check (
    session_type in ('lesson', 'pomodoro', 'practice', 'review', 'assessment')
  ),
  status text not null default 'in_progress' check (
    status in ('in_progress', 'completed', 'cancelled')
  ),
  started_at timestamptz not null default timezone('utc', now()),
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (
    duration_seconds >= 0 and duration_seconds <= 28800
  ),
  client_session_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_study_sessions_user_client_key
  on public.study_sessions (user_id, client_session_key)
  where client_session_key is not null;

create index if not exists idx_study_sessions_user_started
  on public.study_sessions (user_id, started_at desc);

create index if not exists idx_study_sessions_user_status
  on public.study_sessions (user_id, status, started_at desc);

drop trigger if exists trg_study_sessions_updated_at on public.study_sessions;
create trigger trg_study_sessions_updated_at
  before update on public.study_sessions
  for each row execute function public.set_diagnosis_updated_at();

alter table public.study_sessions enable row level security;

drop policy if exists "Students can view their own study sessions" on public.study_sessions;
create policy "Students can view their own study sessions"
  on public.study_sessions
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Students can insert their own study sessions" on public.study_sessions;
create policy "Students can insert their own study sessions"
  on public.study_sessions
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Students can update their own study sessions" on public.study_sessions;
create policy "Students can update their own study sessions"
  on public.study_sessions
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 2. DEDUPLICATED LEARNING ACTIVITY EVENTS (Consistency, Streak & Heatmap)
-- =============================================================================
create table if not exists public.learning_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'study_session_completed',
      'lesson_completed',
      'assessment_completed',
      'practice_completed',
      'goal_completed',
      'path_item_completed'
    )
  ),
  subject text,
  curriculum_id uuid references public.curricula(id) on delete set null,
  knowledge_node_id uuid references public.knowledge_nodes(id) on delete set null,
  reference_id text,
  duration_seconds integer not null default 0 check (
    duration_seconds >= 0 and duration_seconds <= 28800
  ),
  dedup_key text,
  occurred_at timestamptz not null default timezone('utc', now()),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_learning_activity_events_dedup
  on public.learning_activity_events (user_id, dedup_key)
  where dedup_key is not null;

create index if not exists idx_learning_activity_events_user_occurred
  on public.learning_activity_events (user_id, occurred_at desc);

alter table public.learning_activity_events enable row level security;

revoke update, delete on table public.learning_activity_events from anon, authenticated;

drop policy if exists "Students can view their own activity events" on public.learning_activity_events;
create policy "Students can view their own activity events"
  on public.learning_activity_events
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Students can insert their own activity events" on public.learning_activity_events;
create policy "Students can insert their own activity events"
  on public.learning_activity_events
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- =============================================================================
-- 3. LESSON PROGRESS (Continue Learning & Completed Lessons Tracking)
-- =============================================================================
create table if not exists public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid references public.curricula(id) on delete set null,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  status text not null default 'not_started' check (
    status in ('not_started', 'in_progress', 'completed')
  ),
  progress_percent numeric(5,2) not null default 0 check (
    progress_percent >= 0 and progress_percent <= 100
  ),
  total_study_seconds integer not null default 0 check (total_study_seconds >= 0),
  last_studied_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lesson_progress_unique_user_node unique (user_id, knowledge_node_id)
);

create index if not exists idx_lesson_progress_user_recent
  on public.lesson_progress (user_id, last_studied_at desc);

drop trigger if exists trg_lesson_progress_updated_at on public.lesson_progress;
create trigger trg_lesson_progress_updated_at
  before update on public.lesson_progress
  for each row execute function public.set_diagnosis_updated_at();

alter table public.lesson_progress enable row level security;

drop policy if exists "Students can manage their own lesson progress" on public.lesson_progress;
create policy "Students can manage their own lesson progress"
  on public.lesson_progress
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 4. DAILY LEARNING GOALS (Explicit Completion, Never Auto-Completed on View)
-- =============================================================================
create table if not exists public.daily_learning_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  goal_date date not null default (timezone('utc', now()))::date,
  title text not null check (char_length(btrim(title)) > 0 and char_length(title) <= 200),
  subject text not null default 'Vật lý' check (char_length(btrim(subject)) > 0),
  curriculum_id uuid references public.curricula(id) on delete set null,
  knowledge_node_id uuid references public.knowledge_nodes(id) on delete set null,
  target_minutes integer not null default 30 check (target_minutes >= 5 and target_minutes <= 600),
  completed_minutes integer not null default 0 check (completed_minutes >= 0 and completed_minutes <= 1440),
  target_exercises integer not null default 0 check (target_exercises >= 0 and target_exercises <= 200),
  completed_exercises integer not null default 0 check (completed_exercises >= 0 and completed_exercises <= 500),
  status text not null default 'PENDING' check (
    status in ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')
  ),
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_daily_learning_goals_user_date
  on public.daily_learning_goals (user_id, goal_date desc, created_at desc);

drop trigger if exists trg_daily_learning_goals_updated_at on public.daily_learning_goals;
create trigger trg_daily_learning_goals_updated_at
  before update on public.daily_learning_goals
  for each row execute function public.set_diagnosis_updated_at();

alter table public.daily_learning_goals enable row level security;

drop policy if exists "Students can manage their own daily goals" on public.daily_learning_goals;
create policy "Students can manage their own daily goals"
  on public.daily_learning_goals
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 5. PERSONALIZED LEARNING PATHS & ITEMS (Prerequisite-Respecting)
-- =============================================================================
create table if not exists public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid references public.curricula(id) on delete set null,
  subject text not null default 'Vật lý',
  grade smallint not null default 10 check (grade between 6 and 12),
  textbook_series text not null default 'GDPT 2018 – Kết nối tri thức',
  status text not null default 'active' check (status in ('active', 'archived')),
  generation_summary jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_learning_paths_user_active
  on public.learning_paths (user_id, status, generated_at desc);

drop trigger if exists trg_learning_paths_updated_at on public.learning_paths;
create trigger trg_learning_paths_updated_at
  before update on public.learning_paths
  for each row execute function public.set_diagnosis_updated_at();

alter table public.learning_paths enable row level security;

drop policy if exists "Students can manage their own learning paths" on public.learning_paths;
create policy "Students can manage their own learning paths"
  on public.learning_paths
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.learning_path_items (
  id uuid primary key default gen_random_uuid(),
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  curriculum_id uuid references public.curricula(id) on delete set null,
  knowledge_node_id uuid not null references public.knowledge_nodes(id) on delete cascade,
  task_type text not null check (
    task_type in ('LEARN', 'REVIEW', 'PRACTICE', 'ASSESS', 'PREREQUISITE')
  ),
  priority_order integer not null check (priority_order >= 1),
  reason text not null,
  prerequisite_node_ids uuid[] not null default '{}'::uuid[],
  status text not null default 'PENDING' check (
    status in ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED')
  ),
  ai_explanation text,
  source_recommendation_id uuid references public.learning_recommendations(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_learning_path_items_path_order
  on public.learning_path_items (path_id, priority_order asc);

create index if not exists idx_learning_path_items_user_status
  on public.learning_path_items (user_id, status);

drop trigger if exists trg_learning_path_items_updated_at on public.learning_path_items;
create trigger trg_learning_path_items_updated_at
  before update on public.learning_path_items
  for each row execute function public.set_diagnosis_updated_at();

alter table public.learning_path_items enable row level security;

drop policy if exists "Students can manage their own learning path items" on public.learning_path_items;
create policy "Students can manage their own learning path items"
  on public.learning_path_items
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 6. ACHIEVEMENTS CATALOG & SERVER-VERIFIED USER ACHIEVEMENTS
-- =============================================================================
create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  category text not null check (
    category in ('streak', 'knowledge', 'milestone', 'subject')
  ),
  title text not null,
  description text not null,
  badge_icon text not null default 'award',
  condition_type text not null,
  condition_threshold integer not null default 1 check (condition_threshold >= 1),
  subject text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_achievements_updated_at on public.achievements;
create trigger trg_achievements_updated_at
  before update on public.achievements
  for each row execute function public.set_diagnosis_updated_at();

alter table public.achievements enable row level security;

revoke insert, update, delete on table public.achievements from anon, authenticated;

drop policy if exists "Authenticated users can view active achievements catalog" on public.achievements;
create policy "Authenticated users can view active achievements catalog"
  on public.achievements
  for select
  to authenticated
  using (is_active = true);

create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  unlocked_at timestamptz not null default timezone('utc', now()),
  evidence_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint user_achievements_unique_user_achievement unique (user_id, achievement_id)
);

create index if not exists idx_user_achievements_user_unlocked
  on public.user_achievements (user_id, unlocked_at desc);

alter table public.user_achievements enable row level security;

-- Strictly prevent direct client tampering / fake achievement unlocking
revoke insert, update, delete on table public.user_achievements from anon, authenticated;

drop policy if exists "Students can view their own unlocked achievements" on public.user_achievements;
create policy "Students can view their own unlocked achievements"
  on public.user_achievements
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Seed built-in achievement catalog across all 4 categories
insert into public.achievements (
  code,
  category,
  title,
  description,
  badge_icon,
  condition_type,
  condition_threshold,
  subject,
  sort_order
) values
  ('STREAK_3_DAYS', 'streak', 'Khởi đầu bền bỉ', 'Duy trì học tập thực tế liên tiếp 3 ngày.', 'flame', 'active_streak_days', 3, null, 1),
  ('STREAK_7_DAYS', 'streak', 'Tuần lễ tập trung', 'Duy trì chuỗi học tập 7 ngày liên tiếp.', 'flame', 'active_streak_days', 7, null, 2),
  ('STREAK_30_DAYS', 'streak', 'Kỷ luật thép', 'Duy trì chuỗi học tập 30 ngày liên tiếp.', 'calendar-check', 'active_streak_days', 30, null, 3),
  ('KNOWLEDGE_FIRST_MASTERED', 'knowledge', 'Vững nền tảng đầu tiên', 'Hoàn thành và đạt mức thành thạo 1 chủ đề kiến thức.', 'check-circle', 'mastered_nodes_count', 1, null, 4),
  ('KNOWLEDGE_FIVE_MASTERED', 'knowledge', 'Chinh phục bản đồ tri thức', 'Đạt mức thành thạo từ 5 đơn vị kiến thức trở lên.', 'compass', 'mastered_nodes_count', 5, null, 5),
  ('KNOWLEDGE_WEAKNESS_RECOVERED', 'knowledge', 'Vượt qua điểm yếu', 'Hoàn thành chặng ôn tập và nâng mức làm chủ từ cần ôn tập lên đạt chuẩn.', 'trending-up', 'path_review_completed', 1, null, 6),
  ('MILESTONE_FIRST_SESSION', 'milestone', 'Phiên học đầu tiên', 'Hoàn thành phiên học tập hợp lệ đầu tiên trên StudyHub.', 'clock', 'completed_sessions_count', 1, null, 7),
  ('MILESTONE_TEN_HOURS', 'milestone', '10 giờ tự học sâu', 'Tích lũy tối thiểu 10 giờ học tập được hệ thống ghi nhận.', 'timer', 'total_study_minutes', 600, null, 8),
  ('MILESTONE_FIRST_ASSESSMENT', 'milestone', 'Bước đầu chẩn đoán', 'Hoàn thành bài đánh giá năng lực đầu tiên.', 'clipboard-check', 'completed_assessments_count', 1, null, 9),
  ('MILESTONE_FIVE_GOALS', 'milestone', 'Hoàn thành 5 mục tiêu ngày', 'Hoàn tất 5 mục tiêu học tập hằng ngày tự đặt.', 'target', 'completed_goals_count', 5, null, 10),
  ('SUBJECT_PHYSICS_3_TOPICS', 'subject', 'Khám phá Vật lý 10', 'Đạt mức thành thạo tối thiểu 3 chủ đề Vật lý 10.', 'atom', 'subject_mastered_nodes', 3, 'Vật lý', 11),
  ('SUBJECT_PHYSICS_PRACTICE_10', 'subject', 'Thực hành Vật lý chuẩn xác', 'Trả lời đúng tối thiểu 10 bài luyện tập Vật lý.', 'sparkles', 'subject_correct_practices', 10, 'Vật lý', 12)
on conflict (code) do nothing;

-- =============================================================================
-- 7. SERVER-VERIFIED IDEMPOTENT ACHIEVEMENT EVALUATOR RPC
-- =============================================================================
create or replace function public.sync_student_achievements(p_user_id uuid)
returns table (
  achievement_id uuid,
  code text,
  title text,
  unlocked_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessions_count integer := 0;
  v_total_minutes integer := 0;
  v_assessments_count integer := 0;
  v_mastered_count integer := 0;
  v_goals_count integer := 0;
  v_review_path_count integer := 0;
  v_physics_mastered integer := 0;
  v_physics_correct integer := 0;
  v_streak_days integer := 0;
  v_ach record;
  v_current_value integer := 0;
  v_unlocked_at timestamptz;
begin
  -- Enforce caller owns target user id when invoked under authenticated JWT
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'Permission denied evaluating achievements for another user.'
      using errcode = '42501';
  end if;

  select
    count(*)::integer,
    coalesce(sum(ss.duration_seconds) / 60, 0)::integer
  into v_sessions_count, v_total_minutes
  from public.study_sessions ss
  where ss.user_id = p_user_id
    and ss.status = 'completed'
    and ss.duration_seconds > 0;

  select count(*)::integer
  into v_assessments_count
  from public.assessment_attempts aa
  where aa.user_id = p_user_id
    and aa.status in ('submitted', 'graded');

  select count(*)::integer
  into v_mastered_count
  from public.knowledge_mastery km
  where km.user_id = p_user_id
    and km.status = 'mastered';

  select count(*)::integer
  into v_goals_count
  from public.daily_learning_goals dlg
  where dlg.user_id = p_user_id
    and dlg.status = 'COMPLETED';

  select count(*)::integer
  into v_review_path_count
  from public.learning_path_items lpi
  where lpi.user_id = p_user_id
    and lpi.task_type in ('REVIEW', 'PREREQUISITE')
    and lpi.status = 'COMPLETED';

  select count(*)::integer
  into v_physics_mastered
  from public.knowledge_mastery km
  join public.curricula c on c.id = km.curriculum_id
  where km.user_id = p_user_id
    and km.status = 'mastered'
    and c.subject = 'Vật lý';

  select count(*)::integer
  into v_physics_correct
  from public.ai_practice_sessions aps
  where aps.user_id = p_user_id
    and aps.is_correct = true
    and aps.subject = 'Vật lý';

  -- Compute consecutive active study days ending today or yesterday (UTC)
  with distinct_days as (
    select distinct (lae.occurred_at at time zone 'utc')::date as d
    from public.learning_activity_events lae
    where lae.user_id = p_user_id
  ),
  anchor as (
    select max(d) as latest_day
    from distinct_days
    where d >= ((timezone('utc', now()))::date - interval '1 day')::date
  ),
  numbered as (
    select
      dd.d,
      row_number() over (order by dd.d desc) - 1 as rn
    from distinct_days dd
    cross join anchor a
    where a.latest_day is not null
      and dd.d <= a.latest_day
  )
  select count(*)::integer
  into v_streak_days
  from numbered n
  cross join anchor a
  where n.d = (a.latest_day - (n.rn * interval '1 day'))::date;

  for v_ach in
    select a.*
    from public.achievements a
    where a.is_active = true
  loop
    v_current_value := 0;

    case v_ach.condition_type
      when 'active_streak_days' then v_current_value := v_streak_days;
      when 'mastered_nodes_count' then v_current_value := v_mastered_count;
      when 'path_review_completed' then v_current_value := v_review_path_count;
      when 'completed_sessions_count' then v_current_value := v_sessions_count;
      when 'total_study_minutes' then v_current_value := v_total_minutes;
      when 'completed_assessments_count' then v_current_value := v_assessments_count;
      when 'completed_goals_count' then v_current_value := v_goals_count;
      when 'subject_mastered_nodes' then v_current_value := v_physics_mastered;
      when 'subject_correct_practices' then v_current_value := v_physics_correct;
      else v_current_value := 0;
    end case;

    if v_current_value >= v_ach.condition_threshold then
      insert into public.user_achievements (
        user_id,
        achievement_id,
        evidence_summary
      ) values (
        p_user_id,
        v_ach.id,
        jsonb_build_object(
          'condition_type', v_ach.condition_type,
          'threshold', v_ach.condition_threshold,
          'observed_value', v_current_value
        )
      )
      on conflict (user_id, achievement_id) do nothing
      returning user_achievements.unlocked_at into v_unlocked_at;

      if v_unlocked_at is not null then
        achievement_id := v_ach.id;
        code := v_ach.code;
        title := v_ach.title;
        unlocked_at := v_unlocked_at;
        return next;
      end if;
    end if;
  end loop;
end;
$$;
