-- 0007: let a player share their collection with a link.
--
-- Off until the player turns it on. One row per user: `code` is the secret part
-- of the link (/c/<code>) and null while sharing is off. Turning it off clears
-- the code, so an old link stops working for good, and turning it on again makes
-- a new one.
--
-- Nobody gets to read anyone else's rows. A visitor only has the function at the
-- bottom, which takes a code and answers with the name the player typed for the
-- page and the cats they own. No user id, email, talents, stages or seed.
--
-- Run in the Supabase SQL Editor after 0006.

create table public.user_shares (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- 16 characters out of 32, made in the browser: 80 random bits, not guessable.
  code text unique check (code ~ '^[a-z0-9]{16}$'),
  -- Shown on the shared page. Typed by the player, never taken from their Google
  -- or Discord account, which can hold a real name.
  name text not null default '' check (char_length(name) <= 30),
  updated_at timestamptz not null default now()
);

alter table public.user_shares enable row level security;

revoke all on public.user_shares from anon;
grant select, insert, update, delete on public.user_shares to authenticated;

create policy "user_shares_select_own" on public.user_shares
  for select using ((select auth.uid()) = user_id);

create policy "user_shares_insert_own" on public.user_shares
  for insert with check ((select auth.uid()) = user_id);

create policy "user_shares_update_own" on public.user_shares
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_shares_delete_own" on public.user_shares
  for delete using ((select auth.uid()) = user_id);

create trigger set_updated_at before update on public.user_shares
  for each row execute function public.set_updated_at();

-- The shared page's only way in. SECURITY DEFINER lets it read past the own-row
-- policies, so it must keep returning nothing beyond what sharing promises.
-- Null when no one is sharing under that code. One JSON value rather than rows,
-- so the 1000-row limit on answers does not apply.
create function public.shared_collection(share_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', s.name,
    -- [cat id, form, level, plus level]
    'cats', coalesce(
      (select jsonb_agg(jsonb_build_array(c.cat_id, c.form, c.level, c.plus_level) order by c.cat_id)
       from public.user_cats c
       where c.user_id = s.user_id and c.owned),
      '[]'::jsonb)
  )
  from public.user_shares s
  where s.code = share_code
$$;

revoke all on function public.shared_collection(text) from public;
grant execute on function public.shared_collection(text) to anon, authenticated;
