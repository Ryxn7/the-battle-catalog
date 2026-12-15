-- 0004: track crown/star difficulty for Legend sub-chapters.
--
-- Stories of Legend / Uncanny / Zero Legends sub-chapters can each be cleared
-- at 1–4 star (crown) difficulty. A row in user_stage_progress exists only for
-- a cleared sub-chapter, so stars is always 1–4; other categories (Main Story,
-- Towers, Dojo, etc.) always store 1. RLS is unchanged (existing own-rows-only
-- policies already cover the new column).
--
-- Run in the Supabase SQL Editor after 0003.

alter table public.user_stage_progress
  add column if not exists stars smallint not null default 1 check (stars between 1 and 4);
