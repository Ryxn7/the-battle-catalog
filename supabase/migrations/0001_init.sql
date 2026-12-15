-- Battle Cats Companion: initial schema.
-- Run this in the Supabase SQL Editor (or via the supabase CLI) on a fresh project.
--
-- Security model in one paragraph: every table has Row Level Security enabled,
-- which makes Postgres default-deny. The browser talks to the database with the
-- publishable key plus the signed-in user's JWT; auth.uid() reads the user id
-- out of that JWT inside Postgres. Each policy below grants access only where
-- user_id matches auth.uid(), and the WITH CHECK clauses stop a user from
-- writing rows under someone else's id even with a hand-crafted request.
-- auth.uid() is wrapped in (select ...) so Postgres evaluates it once per
-- query instead of once per row (Supabase's recommended pattern).

-- ---------------------------------------------------------------------------
-- profiles: one row per account, created automatically on signup.
-- is_public is groundwork for a future opt-in leaderboard; nothing reads it yet.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select using ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Inserted by trigger (below), deleted by the auth.users cascade, so no
-- insert/delete policies: those operations are simply impossible from a client.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Shared updated_at bookkeeping.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- user_cats: ownership + build state per cat. cat_id refers to the bundled
-- static game data (wiki-derived JSON shipped with the app), not a table.
-- form: 0 Normal, 1 Evolved, 2 True, 3 Ultra.
-- ---------------------------------------------------------------------------
create table public.user_cats (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cat_id integer not null,
  owned boolean not null default true,
  form smallint not null default 0 check (form between 0 and 3),
  level integer not null default 1 check (level between 1 and 60),
  plus_level integer not null default 0 check (plus_level between 0 and 120),
  updated_at timestamptz not null default now(),
  primary key (user_id, cat_id)
);

-- user_talents: current level per talent per cat. talent_id also refers to
-- bundled static data. Ultra Talents live in the same table; the static data
-- knows which ids are Ultra.
create table public.user_talents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cat_id integer not null,
  talent_id integer not null,
  level integer not null default 0 check (level >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, cat_id, talent_id)
);

-- user_materials: Catfruit / Catseyes / Behemoth Stones, keyed by a stable
-- string id from static data (e.g. 'catfruit_purple', 'catseye_uber').
create table public.user_materials (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id text not null,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, material_id)
);

-- user_stage_progress: cleared stages, keyed by a stable string id from
-- static stage data (e.g. 'eoc_1_3' for Empire of Cats ch.1 stage 3).
create table public.user_stage_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stage_id text not null,
  cleared boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, stage_id)
);

-- user_seed_state: gacha seed plus roll-budget counts for the seed tracker.
-- One row per user. Seed is a 32-bit unsigned value in-game, hence bigint.
create table public.user_seed_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  seed bigint check (seed between 0 and 4294967295),
  cat_food integer not null default 0 check (cat_food >= 0),
  rare_tickets integer not null default 0 check (rare_tickets >= 0),
  platinum_tickets integer not null default 0 check (platinum_tickets >= 0),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- RLS: identical own-rows-only policy set on every user data table.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'user_cats', 'user_talents', 'user_materials', 'user_stage_progress', 'user_seed_state'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete using ((select auth.uid()) = user_id)',
      t || '_delete_own', t);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t);
  end loop;
end;
$$;
