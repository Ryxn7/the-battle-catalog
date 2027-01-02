-- 0010: a friends list.
--
-- A player turns on a friend code and hands it out. Someone who types it in
-- sends a request, and once it is accepted the two can see each other's
-- collections. There is no search: without the code nobody can be found, by
-- email or otherwise.
--
-- As with sharing (0007), nobody gets to read anyone else's rows. Friendships
-- can't be read or written directly at all, only through the functions below.
-- They hand out the name a player typed and, between friends, the cats they
-- own. Never a user id, email, talents, stages or seed.
--
-- Run in the Supabase SQL Editor after 0007. (0008 and 0009 are error reports,
-- and the order between those and this one does not matter.)

create table public.user_friend_codes (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- 8 characters out of 32, made in the browser. Shorter than a share link's
  -- code because it gets typed, and because guessing one only lets you ask.
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  updated_at timestamptz not null default now()
);

alter table public.user_friend_codes enable row level security;

revoke all on public.user_friend_codes from anon;
grant select, insert, update, delete on public.user_friend_codes to authenticated;

create policy "user_friend_codes_select_own" on public.user_friend_codes
  for select using ((select auth.uid()) = user_id);

create policy "user_friend_codes_insert_own" on public.user_friend_codes
  for insert with check ((select auth.uid()) = user_id);

create policy "user_friend_codes_update_own" on public.user_friend_codes
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_friend_codes_delete_own" on public.user_friend_codes
  for delete using ((select auth.uid()) = user_id);

create trigger set_updated_at before update on public.user_friend_codes
  for each row execute function public.set_updated_at();

create table public.friendships (
  -- What the browser gets to know a friendship by, so it never sees a user id.
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Null while it is only a request.
  accepted_at timestamptz,
  check (requester <> addressee)
);

-- One per pair, whoever asked first.
create unique index friendships_pair on public.friendships
  (least(requester, addressee), greatest(requester, addressee));
create index friendships_requester on public.friendships (requester);
create index friendships_addressee on public.friendships (addressee);

-- On purpose no policies and no grants: only the functions below get in.
alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;

-- Everyone on the caller's list, requests in both directions included. One JSON
-- value rather than rows, so the 1000-row limit on answers does not apply.
create function public.my_friends()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', f.id,
        'name', coalesce(s.name, ''),
        'status', case
          when f.accepted_at is not null then 'friend'
          when f.requester = (select auth.uid()) then 'sent'
          else 'received'
        end
      )
      order by f.created_at, f.id
    ),
    '[]'::jsonb)
  from public.friendships f
  left join public.user_shares s
    on s.user_id = case when f.requester = (select auth.uid()) then f.addressee else f.requester end
  where (select auth.uid()) in (f.requester, f.addressee)
$$;

-- Asks the player with this code. If they had already asked the caller, that
-- makes them friends. Answers {"result": ...}, with the new list entry under
-- "friend" when there is one. Safe to repeat.
create function public.send_friend_request(friend_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  entry jsonb;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select c.user_id into them from public.user_friend_codes c where c.code = friend_code;
  if them is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if them = me then
    return jsonb_build_object('result', 'yourself');
  end if;
  -- A request from nobody in particular can't be judged by who receives it.
  if not exists (select 1 from public.user_shares s where s.user_id = me and btrim(s.name) <> '') then
    return jsonb_build_object('result', 'no_name');
  end if;

  if not exists (
    select 1 from public.friendships f
    where (f.requester = me and f.addressee = them) or (f.requester = them and f.addressee = me)
  ) then
    -- Keeps one account from flooding others, and one list from being flooded.
    if (select count(*) from public.friendships f where me in (f.requester, f.addressee)) >= 200
      or (select count(*) from public.friendships f where them in (f.requester, f.addressee)) >= 200
    then
      return jsonb_build_object('result', 'full');
    end if;
    -- Both may ask at the same moment. The second one finds the first's row.
    insert into public.friendships (requester, addressee) values (me, them) on conflict do nothing;
  end if;

  update public.friendships f set accepted_at = now()
  where f.requester = them and f.addressee = me and f.accepted_at is null;

  select e into entry
  from jsonb_array_elements(public.my_friends()) e
  where e ->> 'id' = (
    select f.id::text from public.friendships f
    where (f.requester = me and f.addressee = them) or (f.requester = them and f.addressee = me)
  );
  return jsonb_build_object('result', 'ok', 'friend', entry);
end
$$;

-- Only the one who was asked can accept.
create function public.accept_friend(friendship uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.friendships f set accepted_at = now()
  where f.id = friendship and f.addressee = (select auth.uid()) and f.accepted_at is null
$$;

-- Unfriends, declines a request, or takes one back. Either side can.
create function public.remove_friend(friendship uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.friendships f
  where f.id = friendship and (select auth.uid()) in (f.requester, f.addressee)
$$;

-- A friend's cats, in the same shape as shared_collection and with as little in
-- it. Null unless the caller is in this friendship and it has been accepted.
-- Does not depend on the friend's public link being on.
create function public.friend_collection(friendship uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', coalesce((select s.name from public.user_shares s where s.user_id = friend.user_id), ''),
    -- [cat id, form, level, plus level]
    'cats', coalesce(
      (select jsonb_agg(jsonb_build_array(c.cat_id, c.form, c.level, c.plus_level) order by c.cat_id)
       from public.user_cats c
       where c.user_id = friend.user_id and c.owned),
      '[]'::jsonb)
  )
  from (
    select case when f.requester = (select auth.uid()) then f.addressee else f.requester end as user_id
    from public.friendships f
    where f.id = friendship
      and f.accepted_at is not null
      and (select auth.uid()) in (f.requester, f.addressee)
  ) friend
$$;

-- Supabase lets everyone run new functions unless told otherwise.
revoke all on function public.my_friends() from public, anon;
revoke all on function public.send_friend_request(text) from public, anon;
revoke all on function public.accept_friend(uuid) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.friend_collection(uuid) from public, anon;
grant execute on function public.my_friends() to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.accept_friend(uuid) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.friend_collection(uuid) to authenticated;
