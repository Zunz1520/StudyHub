-- =============================================================================
-- StudyHub 2.0 - Ensure `public.profiles` Table, Strict Security & Schema Sync
-- Migration: 018_ensure_public_profiles_and_schema_sync.sql
--
-- Security & Integrity Guarantees:
--   1. Idempotently creates `public.profiles` (1:1 UUID FK -> `auth.users(id)`)
--      and verifies PK/FK constraints even when the table pre-existed without them.
--   2. Backfills NULL/invalid numeric defaults without touching valid XP/streak
--      rows, then enforces `NOT NULL`, `DEFAULT`, and `CHECK` constraints.
--   3. Protects all system-managed learning & governance columns from direct
--      client modification (`xp`, `level`, `current_streak`, `pet_xp`,
--      `pet_level`, `account_status`, `status_reason`, `status_updated_at`,
--      `updated_by`, `id`, `created_at`).
--   4. Enforces strict owner-only RLS + zero anon access + locked `user_roles`.
--   5. Installs safe `handle_new_user()` signup trigger, guarded confirmation
--      transition (`handle_auth_user_confirmed()`), and non-destructive backfill
--      that respects banned/deleted/pending Auth states.
--   6. Reloads PostgREST schema cache (`NOTIFY pgrst, 'reload schema'`).
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  xp integer not null default 0,
  level integer not null default 1,
  current_streak integer not null default 0,
  pet_name text not null default 'Pomo',
  pet_xp integer not null default 0,
  pet_level integer not null default 1,
  account_status text not null default 'active',
  status_reason text,
  status_updated_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safely add any missing columns if `public.profiles` already existed from an older schema
alter table public.profiles
  add column if not exists email text,
  add column if not exists full_name text,
  add column if not exists avatar_url text,
  add column if not exists xp integer not null default 0,
  add column if not exists level integer not null default 1,
  add column if not exists current_streak integer not null default 0,
  add column if not exists pet_name text not null default 'Pomo',
  add column if not exists pet_xp integer not null default 0,
  add column if not exists pet_level integer not null default 1,
  add column if not exists account_status text not null default 'active',
  add column if not exists status_reason text,
  add column if not exists status_updated_at timestamptz,
  add column if not exists updated_by uuid,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Backfill ONLY NULL or invalid system values without ever overwriting valid XP, level, or streak data
update public.profiles
set
  xp = greatest(coalesce(xp, 0), 0),
  level = greatest(coalesce(level, 1), 1),
  current_streak = greatest(coalesce(current_streak, 0), 0),
  pet_name = coalesce(nullif(btrim(pet_name), ''), 'Pomo'),
  pet_xp = greatest(coalesce(pet_xp, 0), 0),
  pet_level = greatest(coalesce(pet_level, 1), 1),
  account_status = case
    when account_status in ('active', 'suspended', 'locked', 'pending') then account_status
    else 'active'
  end,
  created_at = coalesce(created_at, updated_at, now()),
  updated_at = coalesce(updated_at, created_at, now())
where xp is null or xp < 0
   or level is null or level < 1
   or current_streak is null or current_streak < 0
   or pet_name is null or btrim(pet_name) = ''
   or pet_xp is null or pet_xp < 0
   or pet_level is null or pet_level < 1
   or account_status is null or account_status not in ('active', 'suspended', 'locked', 'pending')
   or created_at is null
   or updated_at is null;

-- Standardize DEFAULT and NOT NULL across all required profile columns
alter table public.profiles
  alter column xp set default 0,
  alter column xp set not null,
  alter column level set default 1,
  alter column level set not null,
  alter column current_streak set default 0,
  alter column current_streak set not null,
  alter column pet_name set default 'Pomo',
  alter column pet_name set not null,
  alter column pet_xp set default 0,
  alter column pet_xp set not null,
  alter column pet_level set default 1,
  alter column pet_level set not null,
  alter column account_status set default 'active',
  alter column account_status set not null,
  alter column created_at set default now(),
  alter column created_at set not null,
  alter column updated_at set default now(),
  alter column updated_at set not null;

-- Verify Primary Key and Foreign Keys exist even if columns pre-existed without constraints (no duplicates)
do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'p'
  ) then
    alter table public.profiles
      add constraint profiles_pkey primary key (id);
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = c.conkey[1]
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and array_length(c.conkey, 1) = 1
      and a.attname = 'id'
  ) then
    alter table public.profiles
      add constraint profiles_id_fkey
      foreign key (id) references auth.users(id) on delete cascade;
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = c.conkey[1]
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'f'
      and c.confrelid = 'public.profiles'::regclass
      and array_length(c.conkey, 1) = 1
      and a.attname = 'updated_by'
  ) then
    alter table public.profiles
      add constraint profiles_updated_by_fkey
      foreign key (updated_by) references public.profiles(id) on delete set null;
  end if;
end $$;

alter table public.profiles
  drop constraint if exists profiles_account_status_check,
  drop constraint if exists profiles_xp_non_negative_check,
  drop constraint if exists profiles_level_min_check,
  drop constraint if exists profiles_streak_non_negative_check,
  drop constraint if exists profiles_pet_xp_non_negative_check,
  drop constraint if exists profiles_pet_level_min_check;

alter table public.profiles
  add constraint profiles_account_status_check check (
    account_status in ('active', 'suspended', 'locked', 'pending')
  ),
  add constraint profiles_xp_non_negative_check check (xp >= 0),
  add constraint profiles_level_min_check check (level >= 1),
  add constraint profiles_streak_non_negative_check check (current_streak >= 0),
  add constraint profiles_pet_xp_non_negative_check check (pet_xp >= 0),
  add constraint profiles_pet_level_min_check check (pet_level >= 1);

create index if not exists idx_profiles_created_at
  on public.profiles (created_at desc);

create index if not exists idx_profiles_account_status
  on public.profiles (account_status);

-- Maintain `updated_at` automatically on updates
create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

-- Strictly protect system-managed learning progression and governance fields
-- Uses SECURITY INVOKER so `current_user` reflects the caller's actual DB role (`authenticated`, `anon`, `service_role`, etc.).
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    current_setting('role', true),
    ''
  );
  is_client_caller boolean := (
    current_user in ('authenticated', 'anon')
    or jwt_role in ('authenticated', 'anon')
  );
  is_admin boolean := false;
begin
  if is_client_caller then
    -- Learning progression, identity PK, and creation timestamp are strictly server-managed
    if new.id is distinct from old.id
      or new.created_at is distinct from old.created_at
      or new.xp is distinct from old.xp
      or new.level is distinct from old.level
      or new.current_streak is distinct from old.current_streak
      or new.pet_xp is distinct from old.pet_xp
      or new.pet_level is distinct from old.pet_level then
      raise exception 'Clients cannot directly modify system-managed learning or immutable profile fields.'
        using errcode = '42501';
    end if;

    -- Governance / moderation lifecycle fields require verified admin/super_admin or backend service_role
    if to_regprocedure('public.has_diagnosis_role(uuid, text[])') is not null then
      is_admin := public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']);
    end if;

    if not coalesce(is_admin, false) then
      if new.account_status is distinct from old.account_status
        or new.status_reason is distinct from old.status_reason
        or new.status_updated_at is distinct from old.status_updated_at
        or new.updated_by is distinct from old.updated_by then
        raise exception 'Authenticated users cannot modify protected profile status or audit fields.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

-- Strict Row Level Security (RLS) & Table Privileges
alter table public.profiles enable row level security;

revoke all on table public.profiles from anon;
revoke delete on table public.profiles from authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

drop policy if exists "Public profiles are viewable by everyone." on public.profiles;

drop policy if exists "Users can view their own profile." on public.profiles;
create policy "Users can view their own profile."
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

do $$
begin
  if to_regprocedure('public.has_diagnosis_role(uuid, text[])') is not null then
    drop policy if exists "Admins can view all profiles." on public.profiles;
    create policy "Admins can view all profiles."
      on public.profiles
      for select
      to authenticated
      using (public.has_diagnosis_role(auth.uid(), array['admin', 'super_admin']));
  end if;
end $$;

drop policy if exists "Users can insert their own profile." on public.profiles;
create policy "Users can insert their own profile."
  on public.profiles
  for insert
  to authenticated
  with check (
    auth.uid() = id
    and xp = 0
    and level = 1
    and current_streak = 0
    and pet_xp = 0
    and pet_level = 1
    and account_status = 'active'
    and status_reason is null
    and status_updated_at is null
    and updated_by is null
  );

drop policy if exists "Users can update their own profile." on public.profiles;
create policy "Users can update their own profile."
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

do $$
begin
  if to_regclass('public.user_roles') is not null then
    revoke insert, update, delete on table public.user_roles from anon, authenticated;
  end if;
end $$;

-- Idempotent Auth signup trigger: derives initial status safely from auth.users without ever overwriting existing rows
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived_status text;
  derived_reason text := null;
  derived_status_at timestamptz := null;
  explicit_meta_status text := lower(coalesce(
    nullif(btrim(new.raw_app_meta_data->>'account_status'), ''),
    ''
  ));
begin
  if new.deleted_at is not null then
    derived_status := 'locked';
    derived_reason := 'Auth user marked deleted at signup/sync.';
    derived_status_at := now();
  elsif new.banned_until is not null and new.banned_until > now() then
    derived_status := 'locked';
    derived_reason := 'Synced from auth.users.banned_until.';
    derived_status_at := now();
  elsif explicit_meta_status in ('suspended', 'locked', 'pending') then
    derived_status := explicit_meta_status;
    derived_reason := 'Synced from auth.users metadata.';
    derived_status_at := now();
  elsif new.email_confirmed_at is null
    and new.phone_confirmed_at is null
    and new.confirmed_at is null then
    derived_status := 'pending';
    derived_reason := 'Awaiting email or phone confirmation.';
    derived_status_at := now();
  else
    derived_status := 'active';
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    xp,
    level,
    current_streak,
    pet_name,
    pet_xp,
    pet_level,
    account_status,
    status_reason,
    status_updated_at
  )
  values (
    new.id,
    new.email,
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      'Học viên mới'
    ),
    coalesce(new.raw_user_meta_data->>'avatar_url', ''),
    0,
    1,
    0,
    'Pomo',
    0,
    1,
    derived_status,
    derived_reason,
    derived_status_at
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Promote ONLY confirmation-pending accounts upon email/phone confirmation
-- Never activates metadata-pending or manual-review accounts, and never unlocks 'suspended' or 'locked'
create or replace function public.handle_auth_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.email_confirmed_at is null and new.email_confirmed_at is not null)
    or (old.phone_confirmed_at is null and new.phone_confirmed_at is not null) then
    if new.deleted_at is null
      and (new.banned_until is null or new.banned_until <= now()) then
      update public.profiles
      set
        account_status = 'active',
        status_reason = null,
        status_updated_at = now(),
        updated_at = now()
      where id = new.id
        and account_status = 'pending'
        and status_reason = 'Awaiting email or phone confirmation.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after update of email_confirmed_at, phone_confirmed_at on auth.users
  for each row execute function public.handle_auth_user_confirmed();

-- Safely backfill existing `auth.users` missing a `public.profiles` row
-- Never overwrites existing profiles and never auto-activates banned/deleted/unconfirmed/suspended accounts
insert into public.profiles (
  id,
  email,
  full_name,
  avatar_url,
  xp,
  level,
  current_streak,
  pet_name,
  pet_xp,
  pet_level,
  account_status,
  status_reason,
  status_updated_at
)
select
  u.id,
  u.email,
  coalesce(
    nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(btrim(u.raw_user_meta_data->>'name'), ''),
    'Học viên mới'
  ),
  coalesce(u.raw_user_meta_data->>'avatar_url', ''),
  0,
  1,
  0,
  'Pomo',
  0,
  1,
  case
    when u.deleted_at is not null then 'locked'
    when u.banned_until is not null and u.banned_until > now() then 'locked'
    when lower(coalesce(nullif(btrim(u.raw_app_meta_data->>'account_status'), ''), ''))
         in ('suspended', 'locked', 'pending')
      then lower(btrim(u.raw_app_meta_data->>'account_status'))
    when u.email_confirmed_at is null
      and u.phone_confirmed_at is null
      and u.confirmed_at is null
      then 'pending'
    else 'active'
  end,
  case
    when u.deleted_at is not null then 'Auth user marked deleted before backfill.'
    when u.banned_until is not null and u.banned_until > now() then 'Synced from auth.users.banned_until.'
    when lower(coalesce(nullif(btrim(u.raw_app_meta_data->>'account_status'), ''), ''))
         in ('suspended', 'locked', 'pending')
      then 'Synced from auth.users metadata.'
    when u.email_confirmed_at is null
      and u.phone_confirmed_at is null
      and u.confirmed_at is null
      then 'Awaiting email or phone confirmation.'
    else null
  end,
  case
    when u.deleted_at is not null
      or (u.banned_until is not null and u.banned_until > now())
      or lower(coalesce(nullif(btrim(u.raw_app_meta_data->>'account_status'), ''), ''))
         in ('suspended', 'locked', 'pending')
      or (u.email_confirmed_at is null and u.phone_confirmed_at is null and u.confirmed_at is null)
      then now()
    else null
  end
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (id) do nothing;

-- Reload PostgREST schema cache so `/rest/v1/profiles` is immediately visible
notify pgrst, 'reload schema';
