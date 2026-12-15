-- 0005: hold Legend Ticket counts alongside the other roll currencies.
--
-- user_resources (0002) was written before the Legend Capsule existed as its
-- own pool in the tracker, so it has cat_food / rare_tickets / platinum_tickets
-- but nothing for Legend Tickets. The roll planner schedules all four against
-- the shared rare-gacha seed, so it needs the fourth count to say when to spend
-- one. RLS is unchanged — the existing own-rows-only policies cover the new
-- column, and the set_updated_at trigger already fires on update.
--
-- Run in the Supabase SQL Editor after 0004.

alter table public.user_resources
  add column if not exists legend_tickets integer not null default 0
    check (legend_tickets >= 0);
