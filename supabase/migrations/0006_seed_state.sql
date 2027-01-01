-- 0006: keep each player's gacha seed with their account.
--
-- The Seed Tracker kept the seed, the cat rolled last and the rolls clicked so
-- far in the browser, so a phone and a computer each had their own. One row per
-- user, replaced as a whole: the three only make sense together.
--
-- Which banner you look at and how many rolls are shown stay in the browser.
--
-- The grant is spelled out because not every Supabase project gives new tables
-- one. Signed-out visitors get no access.
--
-- Run in the Supabase SQL Editor after 0005.

create table public.user_seed_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- As typed, null when empty. A real seed fits 32 bits, but a half-finished
  -- or mistyped one must not stop the row from saving.
  seed bigint check (seed >= 0),
  -- godfat id of the cat rolled last, 0 when unknown.
  last_id integer not null default 0 check (last_id >= 0),
  -- Rolls clicked through, oldest first, so they can be undone.
  history jsonb not null default '[]' check (jsonb_typeof(history) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.user_seed_state enable row level security;

revoke all on public.user_seed_state from anon;
grant select, insert, update, delete on public.user_seed_state to authenticated;

create policy "user_seed_state_select_own" on public.user_seed_state
  for select using ((select auth.uid()) = user_id);

create policy "user_seed_state_insert_own" on public.user_seed_state
  for insert with check ((select auth.uid()) = user_id);

create policy "user_seed_state_update_own" on public.user_seed_state
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_seed_state_delete_own" on public.user_seed_state
  for delete using ((select auth.uid()) = user_id);

create trigger set_updated_at before update on public.user_seed_state
  for each row execute function public.set_updated_at();
