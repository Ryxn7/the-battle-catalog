// Fetches Cat Combo data from the Battle Cats Wiki (Module:Lineup/combos2.json)
// and emits combos.json.
//
// Run:  node scripts/fetch-combo-data.mjs
//
// Each combo lists required cats as [catId, formIndex] pairs. Per the game
// (and the wiki): a combo activates if each required cat is present at the
// listed form OR a more advanced one — so the tracker treats a slot as
// satisfied when owned form >= required form. The effect string is split into
// a buff name and a size (Sm / M / L).

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { DATA_DIR as OUT_DIR, updateMeta } from './lib/bcdata.mjs'
const WIKI = 'https://battlecats.miraheze.org'

const res = await fetch(`${WIKI}/wiki/Module:Lineup/combos2.json?action=raw`, {
  headers: { 'User-Agent': 'battlecats-companion data pipeline' },
})
if (!res.ok) throw new Error(`Fetch combos failed: HTTP ${res.status}`)
const raw = await res.json()

const sizes = new Set()
const combos = raw
  .filter((c) => c.name && Array.isArray(c.cats) && c.cats.length > 0)
  .map((c) => {
    const m = String(c.effect).match(/^(.*?)\s*\(([^)]+)\)\s*$/)
    const buff = (m ? m[1] : c.effect).trim()
    const size = m ? m[2].trim() : ''
    if (size) sizes.add(size)
    return {
      name: c.name,
      buff,
      size,
      // normalize to [catId, requiredForm]
      cats: c.cats.map((pair) => [Number(pair[0]), Number(pair[1])]),
    }
  })
  // By name, so the pages can break ties on order instead of comparing names.
  .sort((a, b) => a.name.localeCompare(b.name, 'en'))

await mkdir(OUT_DIR, { recursive: true })
await writeFile(
  path.join(OUT_DIR, 'combos.json'),
  JSON.stringify({ source: `${WIKI} Module:Lineup/combos2.json`, count: combos.length, combos }, null, 1),
)

await updateMeta('combos', {
  source: `${WIKI} Module:Lineup/combos2.json`,
  fetchedAt: new Date().toISOString(),
  count: combos.length,
})

console.log(`Wrote ${combos.length} combos to ${OUT_DIR}`)
console.log(`Sizes seen: ${[...sizes].join(', ')}`)
console.log(`Slot-count distribution: ${JSON.stringify(
  combos.reduce((a, c) => ((a[c.cats.length] = (a[c.cats.length] ?? 0) + 1), a), {}),
)}`)
