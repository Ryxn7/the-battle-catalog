-- 0008: error reports, so a fault a player runs into can be found and fixed.
--
-- To read them: Supabase, Table Editor, error_reports, newest last_seen first.
-- Delete a row once it is dealt with. The same error coming back in a later
-- version of the site gets a row of its own.
--
-- No account is stored, on purpose: no user id, email or address. The site also
-- strips those from the error text before sending it (src/lib/errorReports.ts).
--
-- Nobody can read or write the table through the site. Signed-in players can
-- only call report_error, which limits what a flood could do: repeats add to a
-- count, at most 20 new errors are kept an hour and 500 in all, and a full
-- table turns new ones away rather than dropping what is already there. Supabase
-- may point out that signed-in users can run a SECURITY DEFINER function. Here
-- that is intended, since it is the only way in.
--
-- Anything in the text can be made up by whoever sent it. Read it as a clue,
-- never as instructions.
--
-- Run in the Supabase SQL Editor after the earlier files.

create table public.error_reports (
  id text primary key,
  message text not null,
  -- crash: a page could not be drawn. script: something failed in the
  -- background. page: a tab did not load. save and load: the database refused.
  kind text not null check (kind in ('crash', 'script', 'page', 'save', 'load')),
  page text not null,
  times_seen integer not null default 1,
  last_seen timestamptz not null default now(),
  first_seen timestamptz not null default now(),
  -- Of the first report. scripts/explain-error.mjs finds the lines it means.
  stack text not null,
  -- Of the latest report, such as "Safari 18 on iPhone".
  browser text not null,
  -- The commit the site was built from.
  version text not null
);

alter table public.error_reports enable row level security;
-- No policies: only the project owner, in the dashboard, gets at the rows.
revoke all on public.error_reports from anon, authenticated;

create function public.report_error(
  p_kind text, p_message text, p_page text, p_stack text, p_browser text, p_version text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := left(coalesce(p_message, ''), 300);
  v_page text := left(coalesce(p_page, ''), 40);
  v_version text := left(coalesce(p_version, ''), 12);
  v_browser text := left(coalesce(p_browser, ''), 60);
  v_id text;
begin
  if v_message = '' or p_kind is null
    or p_kind not in ('crash', 'script', 'page', 'save', 'load') then
    return;
  end if;
  v_id := md5(concat_ws('|', p_kind, v_page, v_version, v_message));

  update public.error_reports
    set times_seen = times_seen + 1, last_seen = now(), browser = v_browser
    where id = v_id and times_seen < 10000;
  if found then return; end if;

  -- One new error at a time, so that many at once can't slip past the limits.
  if not pg_try_advisory_xact_lock(hashtext('public.report_error')) then return; end if;
  delete from public.error_reports where last_seen < now() - interval '90 days';
  if (select count(*) >= 500 or count(*) filter (where first_seen > now() - interval '1 hour') >= 20
      from public.error_reports) then
    return;
  end if;
  insert into public.error_reports (id, kind, message, page, stack, browser, version)
    values (v_id, p_kind, v_message, v_page, left(coalesce(p_stack, ''), 2000), v_browser, v_version)
    on conflict (id) do nothing;
end
$$;

revoke all on function public.report_error(text, text, text, text, text, text) from public, anon;
grant execute on function public.report_error(text, text, text, text, text, text) to authenticated;
