// Fetches the full cat roster from the Battle Cats Wiki (battlecats.miraheze.org)
// and emits normalized, versioned JSON into src/data/<GAME_VERSION>/.
//
// Run:  node scripts/fetch-wiki-data.mjs
// Rerun whenever the game updates (new units land roughly monthly), then bump
// GAME_VERSION in scripts/lib/bcdata.mjs and the paths in src/data/loader.ts.
//
// Source: the wiki's Bucket API (action=bucket), the same structured store
// that powers the wiki's own cat tooling. Icon filenames follow the wiki's
// Module:Cats/images conventions, including the Ancient Egg special cases
// from Module:Cats/data/eggs.json.

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { GAME_VERSION, DATA_DIR as OUT_DIR, updateMeta } from './lib/bcdata.mjs'

const WIKI = 'https://battlecats.miraheze.org'

async function bucketQuery(query) {
  const url = `${WIKI}/w/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`
  const res = await fetch(url, { headers: { 'User-Agent': 'battlecats-companion data pipeline' } })
  if (!res.ok) throw new Error(`Bucket query failed: HTTP ${res.status}`)
  const json = await res.json()
  if (json.error) throw new Error(`Bucket query error: ${JSON.stringify(json.error)}`)
  return json.bucket
}

async function fetchRawJson(title) {
  const res = await fetch(`${WIKI}/wiki/${encodeURIComponent(title)}?action=raw`, {
    headers: { 'User-Agent': 'battlecats-companion data pipeline' },
  })
  if (!res.ok) throw new Error(`Raw fetch of ${title} failed: HTTP ${res.status}`)
  return res.json()
}

const pad = (n, len) => String(n).padStart(len, '0')

// Deploy-icon filename, ported from Module:Cats/images (img.deploy).
// form is 0-based here (0=Normal, 1=Evolved, 2=True, 3=Ultra).
function deployIcon(id, form, eggs) {
  const egg = eggs[String(id)]
  const eggNum = egg ? (form === 0 ? egg.normal : form === 1 ? egg.evolved : null) : null
  const num = eggNum ?? id
  const fcode = eggNum != null ? 'm' : ['f', 'c', 's', 'u'][form]
  const suffix = eggNum != null && form === 1 ? 1 : 0
  return `Uni${pad(num, 3)} ${fcode}${pad(suffix, 2)}.png`
}

console.log('Fetching cat roster from the Bucket API...')
const units = await bucketQuery(
  "bucket('cat').select('id','name1','name2','name3','name4','rarity','categories','version','page_name').limit(5000).run()",
)
console.log(`  ${units.length} units`)
if (units.length >= 5000) throw new Error('Hit the 5000 limit — pagination needed now')

// Moved by the wiki 2026-08-25 (from Module:Cats/data/eggs.json, via
// "Module:Cats/data (old)/eggs.json"), with the redirect suppressed — so a
// 404 here means "moved again": check the page's move log
// (list=logevents&letitle=<old title>) rather than guessing a new name.
console.log('Fetching Ancient Egg icon overrides...')
const eggs = await fetchRawJson('Module:Cat images/eggs.json')

const cats = units
  .filter((u) => typeof u.id === 'number' && u.name1)
  .sort((a, b) => a.id - b.id)
  .map((u) => {
    const names = [u.name1, u.name2, u.name3, u.name4].filter(Boolean)
    const cat = {
      id: u.id,
      rarity: u.rarity,
      pageName: u.page_name,
      forms: names.map((name, i) => ({ name, icon: deployIcon(u.id, i, eggs) })),
    }
    if (u.categories?.length) cat.categories = u.categories
    if (u.version) cat.versionAdded = u.version
    return cat
  })

const rarityCounts = {}
for (const c of cats) rarityCounts[c.rarity] = (rarityCounts[c.rarity] ?? 0) + 1

await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'cats.json'), JSON.stringify(cats, null, 1))
// Top-level fields only: the other sections belong to the other fetchers, and
// a whole-file write here used to wipe them.
await updateMeta(null, null, {
  gameVersion: GAME_VERSION,
  fetchedAt: new Date().toISOString(),
  source: 'battlecats.miraheze.org (Bucket API, bucket: cat)',
  catCount: cats.length,
  rarityCounts,
})

console.log(`Wrote ${cats.length} cats to ${path.join(OUT_DIR, 'cats.json')}`)
console.log(`Rarities: ${JSON.stringify(rarityCounts)}`)
