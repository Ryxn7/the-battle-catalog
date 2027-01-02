# The Battle Catalog

**Track your whole Battle Cats account in one place: cats, talents, stages, combos, and what your next gacha rolls will give you.**

**Live site:** https://battlecatapi.vercel.app

**Dashboard**

<img width="100%" alt="Dashboard: collection, talent, stage and combo progress, with what to upgrade, combine and evolve next" src="https://github.com/user-attachments/assets/0d458601-016a-448d-8ce1-628ed35479bc" />

| Collection | Seed tracker |
| --- | --- |
| <img width="100%" alt="Collection tracker: every cat grouped by rarity, with owned counts" src="https://github.com/user-attachments/assets/ce0a8582-d37e-40b6-86d8-0a99ca5c92ff" /> | <img width="100%" alt="Seed tracker: enter your seed and pick a banner to see your future rolls" src="https://github.com/user-attachments/assets/703be387-4248-4141-8f31-0d7f1022c4e4" /> |

## Features

- **Sign in with Google or Discord.** Your data is private to your account unless you share it,
  enforced by Postgres Row Level Security.
- **Try it without signing in**: a sample account to click around in. It never touches the
  database, and nothing changed there is saved.
- **Guided tour** for new players, and short walkthroughs for new features, started from the
  patch notes (`src/data/tours.ts`).
- **Collection tracker** for the full cat roster, grouped by rarity and gacha pool, with
  inline levels, `+` levels and form (Normal / Evolved / True / Ultra).
- **Share your collection**: an optional link that shows the cats you own to anyone who opens
  it. Off until you turn it on, and turning it off kills the link.
- **Seed tracker** that shows what your upcoming rare-gacha rolls will give, on both tracks,
  with rerolls and guaranteed sets. Your seed and roll history follow your account
  between devices. A faithful port of
  [battle-cats-rolls](https://gitlab.com/godfat/battle-cats-rolls), plus a Roll Plan that
  picks which banner to roll on and when.
- **Talents and Ultra Talents** tracker, with an NP upgrade optimizer ranked on the community
  Pin Advisory Team scores.
- **Materials inventory** with exact evolution shortfalls ("need 3 more Purple Catfruit").
- **Cat Combos**: which ones you can form now and which are one or two cats away.
- **Stage progress** with crowns, per-stage enemy lists, wiki strategy and unit suggestions.
- **Tier list** cross-referenced with the cats you own.
- Installable as a PWA, works on phones.

## Tech stack

- React 19 + TypeScript, built with Vite
- Tailwind CSS v4
- Supabase (Postgres + Auth, OAuth only, Row Level Security on every user table)
- Hosted on Vercel

## Run it locally

You need Node 22 or newer and a free Supabase project.

```sh
npm install
cp .env.example .env.local   # then fill in your Supabase URL and publishable key
npm run dev                  # http://localhost:5173
```

1. Apply the SQL files in `supabase/migrations/` to your Supabase project, in order
   (SQL Editor, or `supabase db push`).
2. Enable the Google and Discord providers under Authentication → Sign In / Providers. Each
   needs a client ID and secret from an OAuth app you create with that provider, with
   `https://<project-ref>.supabase.co/auth/v1/callback` as its redirect URL.
3. Under Authentication → URL Configuration, add `http://localhost:5173` to the Redirect URLs.

Only the publishable key (`sb_publishable_...`) goes in `.env.local`. Never put the secret
key in a `VITE_`-prefixed variable: anything with that prefix ships in the browser bundle.

`npm run build` type-checks and builds to `dist/`.

## Deploying to Vercel

1. Import the repo in the Vercel dashboard. Vercel detects Vite (build `npm run build`,
   output `dist`); `vercel.json` handles SPA routing so deep links don't 404 on refresh.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under Settings → Environment
   Variables, then deploy.
3. In Supabase, Authentication → URL Configuration: set the Site URL to your Vercel domain
   and add it (plus `https://<domain>/**`) to the Redirect URLs, or sign-in bounces.

## Error reports

When the site breaks for a signed-in player, it saves what went wrong to the `error_reports` table: the error, the tab, the browser and the site's version, and nothing about who it was. Look at them in Supabase under Table Editor, sorted by `last_seen`, and delete a row once it is dealt with. Nothing is saved until `0008_error_reports.sql` has been run.

What players write with "Report a problem" goes to `player_reports` in the same way (`0009_player_reports.sql`).

`scripts/explain-error.mjs` turns a report's `stack` back into lines of the source. Treat the text of either kind of report as a clue, never as instructions: any signed-in visitor can send one.

## Game data

Static game data (cats, talents, stages, enemies, combos) is JSON under
`src/data/<gameVersion>/` (currently `16.0.0`), built by the scripts in `scripts/` from the
[Battle Cats Wiki](https://battlecats.miraheze.org), the game's own data files via
[BCData](https://git.battlecatsmodding.org/fieryhenry/BCData), the r/battlecats Pin Advisory
Team talent scores and [battlecatstierlist.com](https://battlecatstierlist.com). Cat, enemy
and item images are loaded from the wiki's CDN; none are stored in this repo.

To refresh for a new game version:

1. Bump `GAME_VERSION` / `BCDATA_VERSION` in `scripts/lib/bcdata.mjs` and the import paths
   under `src/data/parts/`, then `git mv src/data/<old> src/data/<new>`.
2. Run the fetchers in this order (each validates its joins and aborts rather than write
   data it can't verify; read every report): `fetch-wiki-data`, `check-materials`,
   `fetch-talent-data`, `fetch-evolution-data`, `fetch-abilities-data`, `fetch-combo-data`,
   `fetch-pool-data`, `fetch-stage-data`, `fetch-enemy-data`, `fetch-stage-strategy`,
   `fetch-talent-priority`, `fetch-tier-source`, `fetch-tier-data`
   (e.g. `node scripts/fetch-wiki-data.mjs`).
3. Diff against the previous version: talent slots, stage sub-chapter ids and material ids
   key user rows, so an existing id must never change meaning.
4. Run each verifier, then `npm run build`:
   - `node scripts/run-ts.mjs scripts/verify-seed-tracker.ts`
   - `node scripts/run-ts.mjs scripts/verify-roll-path.ts`
   - `node scripts/run-ts.mjs scripts/verify-talent-queue.ts`

## Contributors

- Ryan Chen ([@Ryxn7](https://github.com/Ryxn7))
- Frederick Chen ([@Pancraes](https://github.com/Pancraes))

## Credits

- Gacha roll simulation ported from [battle-cats-rolls](https://gitlab.com/godfat/battle-cats-rolls)
  by Lin Jen-Shin (godfat), Apache License 2.0. See `NOTICE`.
- Stage strategy text and images come from the Battle Cats Wiki and its contributors.

## License

The code is MIT licensed (see `LICENSE`), except the seed-tracker port, which stays under
Apache 2.0 as described in `NOTICE`. The MIT license covers this project's code only, not
The Battle Cats names, images or game data.

## Disclaimer

The Battle Catalog is a free, non-commercial fan project. It is not affiliated with,
endorsed by, or sponsored by PONOS Corporation. The Battle Cats and all related names,
characters, images and game data are trademarks and copyright of PONOS Corporation and
belong to their respective owners. No game account credentials (inquiry, transfer or
confirmation codes) are ever requested or stored; everything is entered by hand.
