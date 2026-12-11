-- ==========================================
-- AI STUDY HUB - DATABASE SCHEMA FOR SUPABASE
-- ==========================================

-- Enable extensions if not already enabled
create extension if not exists "uuid-ossp";

-- 1. PROFILES TABLE
-- References auth.users from Supabase Auth
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text,
  full_name text,
  avatar_url text,
  xp integer default 0 not null,
  level integer default 1 not null,
  current_streak integer default 0 not null,
  pet_name text default 'Pomo' not null,
  pet_xp integer default 0 not null,
  pet_level integer default 1 not null,
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

alter table public.profiles enable row level security;

-- Profiles Policies
create policy "Public profiles are viewable by everyone." on public.profiles
  for select using (true);

create policy "Users can update their own profile." on public.profiles
  for update using (auth.uid() = id);

-- 2. STUDY LOGS TABLE
-- Logs study sessions (e.g., completed Pomodoro sessions)
create table public.study_logs (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  type text not null, -- 'pomodoro', 'whiteboard', 'study_room'
  duration_minutes integer not null,
  notes text,
  xp_gained integer not null,
  created_at timestamp with time zone default timezone('utc'::text, now())
);

alter table public.study_logs enable row level security;

-- Study Logs Policies
create policy "Users can view their own study logs." on public.study_logs
  for select using (auth.uid() = user_id);

create policy "Users can insert their own study logs." on public.study_logs
  for insert with check (auth.uid() = user_id);

-- 3. TODOS TABLE
-- Managing study goals, deadlines, and sticky notes
create table public.todos (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  title text not null,
  is_completed boolean default false not null,
  deadline timestamp with time zone,
  priority text default 'medium'::text check (priority in ('low', 'medium', 'high')),
  created_at timestamp with time zone default timezone('utc'::text, now())
);

alter table public.todos enable row level security;

-- Todos Policies
create policy "Users can view their own todos." on public.todos
  for select using (auth.uid() = user_id);

create policy "Users can manage their own todos." on public.todos
  for all using (auth.uid() = user_id);

-- 4. STUDY ROOMS TABLE
-- Group study sessions, voice/video spaces
create table public.study_rooms (
  id uuid default gen_random_uuid() primary key,
  creator_id uuid references public.profiles(id) on delete cascade not null,
  name text not null,
  description text,
  is_active boolean default true not null,
  participants_count integer default 0 not null,
  created_at timestamp with time zone default timezone('utc'::text, now())
);

alter table public.study_rooms enable row level security;

-- Study Rooms Policies
create policy "Study rooms are viewable by registered users." on public.study_rooms
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can create study rooms." on public.study_rooms
  for insert with check (auth.uid() = creator_id);

create policy "Creators can update their study rooms." on public.study_rooms
  for update using (auth.uid() = creator_id);

-- 5. WHITEBOARD STATES TABLE
-- Shared infinite canvas states
create table public.whiteboard_states (
  id uuid default gen_random_uuid() primary key,
  room_id uuid references public.study_rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  elements jsonb default '[]'::jsonb not null,
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

alter table public.whiteboard_states enable row level security;

-- Whiteboard States Policies
create policy "Whiteboards can be read by room participants." on public.whiteboard_states
  for select using (true);

create policy "Authenticated users can update whiteboards." on public.whiteboard_states
  for all using (auth.role() = 'authenticated');


-- ===================================================
-- AUTOMATIC PROFILE CREATION ON SIGNUP (GOOGLE / AUTH)
-- ===================================================

-- Create the trigger function
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, xp, level, current_streak, pet_name, pet_xp, pet_level)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Học viên mới'),
    coalesce(new.raw_user_meta_data->>'avatar_url', ''),
    0,
    1,
    0,
    'Pomo',
    0,
    1
  );
  return new;
end;
$$ language plpgsql security definer;

-- Bind the trigger to auth.users table
create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
