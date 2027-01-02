# Shared rules for Claude

Claude Code loads this file by itself. It holds the rules everyone's Claude follows in this repository. README.md covers setup, deploying and refreshing the game data.

This repository is public. Keep this file to working rules: no keys, personal details or private notes. Those go in a local `CLAUDE.md`, which git ignores.

## Working together

More than one person works here, each with their own Claude, and the Claudes can't see each other's chats.

- Before each task, get the latest `main` and start a new branch from it. Look at the open pull requests. If one touches the files you need, tell the person you're working for before you start.
- Every change goes through a pull request, never straight to `main`. Keep it to one change, so it can be merged soon.
- Merge only when the person you're working for asks you to. A merge to `main` goes live.
- Leave `Co-Authored-By: Claude` lines out of commits.

## Making a change

- **Find the cause first.** See the problem happen before you change code, then fix what causes it instead of hiding the symptom. Look for the same mistake elsewhere: one copy-pasted box that was wrong usually means others are too.
- **Add a test for every bug you fix.** Run it against the old code to see it fail, then against the fix to see it pass. Where you can, test for the whole kind of mistake, like the grid check in `src/pages/siteCheck.test.tsx`.
- **Use the site before calling it done.** Click through what you changed in a real browser, at phone and computer size, with the console open. Bugs here have mostly hidden in failed loads, retyping in number boxes, remembered choices that no longer exist, and downloads that drop partway.
- **Check facts instead of guessing.** Look up current docs for a library, and count or measure any number you give. If something seems to hit a limit, work out what sets it before accepting it.
- **Look over the full diff** before you open the pull request, and take out anything the change doesn't need.
- **Write the pull request for someone who wasn't there:** what was wrong, the cause, the fix, how you tested it, and what you couldn't test. Say so plainly if something failed or was skipped.
- **Before a merge,** bring the branch up to date with `main` and wait for GitHub's checks to pass on that version. If they fail, fix the cause. Never skip or loosen a test to get past it.
- **Keep these rules current.** When you learn something the next session would trip over, add it here in the same pull request, in a line or two.

## Commands

```sh
npm test                                            # all tests
npx vitest run src/hooks/userData.test.ts           # one file
npx vitest run src/hooks/userData.test.ts -t "retries a failed save"   # one test
npm run build                                       # type check, then build
node scripts/run-ts.mjs scripts/verify-talent-queue.ts
```

GitHub runs the full tests, the build and `verify-talent-queue` on every pull request. There is no linter.

After changing the seed tracker or roll plan, also run `verify-seed-tracker.ts` and `verify-roll-path.ts` the same way. GitHub skips them because they download live data from gitlab.com.

## Running the site without the database

Without `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` you only get a setup notice, and a build leaves out the signed-in pages. Made-up values in `.env.local` are enough for the sample account ("Try it without signing in"), which has every tab:

```
VITE_SUPABASE_URL=https://example.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_dummy
```

Real values connect to whatever database they belong to. If that is the live one, never test with players' data.

## Player data

A mistake here can wipe what a player has entered by hand.

- Read and write player tables only through `useSyncedMap` (`src/hooks/`), which uses `src/lib/tableStore.ts` and `src/lib/saveQueue.ts`. They block edits until the data has loaded, retry failed saves, and keep an older save from landing on top of a newer one.
- People use the site on a phone and a computer at once. Where a row has several independent fields, save only the ones that changed (`mergePatch`, and `groupByColumns` when saving several rows, as in `useUserCats.ts`). The seed row is the exception: its fields only make sense together, so it is saved whole.
- The browser keeps a copy of some tables for the next visit (`copyAs`, `src/lib/deviceCopy.ts`). It can be older than the database, so it is only shown: `tableStore.ts` holds edits made on it until fresh rows arrive, and drops one if another device changed the same value. Never save from a copy directly. Leave `copyAs` out for the seed. If the shape of a copied row changes, raise `VERSION`.
- Supabase returns at most 1000 rows without saying it left some out. Use `loadAll` for any table that can grow.
- The sample account must never contact the database. Its rows come from `src/data/sampleAccount.json`, and its edits stay in memory.
- Ids for cats, talents, materials and stages are stored in players' rows. An existing id must never change meaning.
- A player's rows are never readable by others. Sharing and friends go through database functions (`0007`, `0010`) that return only the typed name and the owned cats. Extend those instead of widening a table's policies.

To add a player table:

1. Write the next numbered file in `supabase/migrations/` (open pull requests may already use that number), using `0006_seed_state.sql` as the model. It needs row level security, own-row policies and explicit grants.
2. Add `sample` rows for the demo.
3. Add the table to `src/test/fakeServer.ts` and to the cases in `src/hooks/userData.test.ts`.
4. If players enter it by hand, add it to the backup file (`src/lib/backup.ts`, `src/hooks/useBackup.ts`). Players keep those files for years, so raise its `VERSION` and keep reading the older ones.

Never run SQL on the live database or change Supabase settings yourself. Put the SQL file in the pull request and say there that the project owner has to run it. Code can go live before the SQL is run, so it has to keep working without it (see `isMissingTable` in `useSeedSession.ts`).

## Tests

Tests use `FakeServer`, an in-memory stand-in for Supabase, so they never reach a real project. Loaded rows outlive a page on purpose, so call `keepRowsOf(undefined)` after each test that doesn't reset its modules.

## Loading speed

- Each tab is its own download. A new tab needs an entry in both `src/lib/pages.tsx` and `src/lib/tabs.ts`.
- `src/data/loader.ts` only re-exports. Anything defined there lands in every page's download, so put it in `src/data/parts/`.
- Don't switch tabs to `React.lazy` with `Suspense`. It was measured and made loading slower (see `PageSlot`).
- `index.html` asks for the page's code and the player's rows before the app has arrived. When a page starts or stops using a table, update `src/lib/firstRequests.ts`.
- Live updates, file storage and edge functions are left out of the Supabase client. To use one, see `src/lib/noSupabaseExtras.ts`.
- Measure speed changes before and after with `scripts/bench-load.mjs`, and report the real numbers.

## Shipping something players will notice

Add an entry to `src/data/patchNotes.ts`. Count every number in it, never estimate. If the feature changes how the site is used, give it a short tour too: the steps are at the top of `src/data/tours.ts`, and its patch note title goes in the list in `src/tour.test.tsx`.
