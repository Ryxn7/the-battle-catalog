-- 0009: problems players write in about, with the "Report a problem" button.
--
-- To read them: Supabase, Table Editor, player_reports. Delete a row once it is
-- dealt with. The errors the site notices by itself are in error_reports (0008).
--
-- No account is stored. A player who wants an answer can write how to reach
-- them, so treat the text as private, and as a clue rather than instructions.
--
-- As with 0008, nobody can read or write the table through the site. Signed-in
-- players can only call send_player_report. It keeps at most 30 an hour and
-- 1000 in all, and says whether the message was kept, so the site never thanks
-- someone for a message that got lost.
--
-- Run in the Supabase SQL Editor after the earlier files. It doesn't touch 0008.

create table public.player_reports (
  id bigint generated always as identity primary key,
  message text not null,
  page text not null,
  sent_at timestamptz not null default now(),
  browser text not null,
  -- The commit the site was built from.
  version text not null
);

alter table public.player_reports enable row level security;
-- No policies: only the project owner, in the dashboard, gets at the rows.
revoke all on public.player_reports from anon, authenticated;

create function public.send_player_report(
  p_message text, p_page text, p_browser text, p_version text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := left(btrim(coalesce(p_message, '')), 1000);
begin
  if v_message = '' then return false; end if;
  -- One at a time, so that many at once can't slip past the limits.
  perform pg_advisory_xact_lock(hashtext('public.send_player_report'));
  if (select count(*) >= 1000 or count(*) filter (where sent_at > now() - interval '1 hour') >= 30
      from public.player_reports) then
    return false;
  end if;
  insert into public.player_reports (message, page, browser, version)
    values (v_message, left(coalesce(p_page, ''), 40), left(coalesce(p_browser, ''), 60),
            left(coalesce(p_version, ''), 12));
  return true;
end
$$;

revoke all on function public.send_player_report(text, text, text, text) from public, anon;
grant execute on function public.send_player_report(text, text, text, text) to authenticated;
