-- 0002: schema reconciliation for the v15.4.1 feature build.
--
-- Changes vs 0001:
--   1. profiles gains avatar_url, captured from OAuth metadata on signup and
--      backfilled for existing accounts.
--   2. Currency counts (cat food / tickets) move into their own user_resources
--      table instead of living inside seed state.
--   3. user_seed_state is dropped: the seed tracker is deferred to its own
--      pass and will arrive with its own table (seed, track, position,
--      last_verified_banner). Nothing else references it; it held no data.
--
-- Run in the Supabase SQL Editor after 0001.

alter table public.profiles add column if not exists avatar_url text;

-- Recreate the signup trigger function to also capture the avatar.
-- Google puts it in 'picture' (Supabase usually mirrors it to 'avatar_url');
-- Discord will use 'avatar_url' when it's added later.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  );
  return new;
end;
$$;

-- Backfill avatars for accounts created before this migration.
update public.profiles p
set avatar_url = coalesce(
  u.raw_user_meta_data ->> 'avatar_url',
  u.raw_user_meta_data ->> 'picture'
)
from auth.users u
where u.id = p.id
  and p.avatar_url is null;

-- One row per user of spendable roll currency. The deferred seed tracker will
-- read these for "you have N rolls banked" rather than duplicating them.
create table public.user_resources (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  cat_food integer not null default 0 check (cat_food >= 0),
  rare_tickets integer not null default 0 check (rare_tickets >= 0),
  platinum_tickets integer not null default 0 check (platinum_tickets >= 0),
  updated_at timestamptz not null default now()
);

alter table public.user_resources enable row level security;

create policy "user_resources_select_own" on public.user_resources
  for select using ((select auth.uid()) = user_id);

create policy "user_resources_insert_own" on public.user_resources
  for insert with check ((select auth.uid()) = user_id);

create policy "user_resources_update_own" on public.user_resources
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_resources_delete_own" on public.user_resources
  for delete using ((select auth.uid()) = user_id);

create trigger set_updated_at before update on public.user_resources
  for each row execute function public.set_updated_at();

drop table public.user_seed_state;
