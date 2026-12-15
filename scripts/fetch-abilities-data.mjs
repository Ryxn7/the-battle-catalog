// Fetches per-cat ability + trait-target data from the wiki's Custom-CatData.json
// and emits catAbilities.json. Also serves the (later) stage loadout recommender,
// which needs to know which cats are effective against which enemy traits.
//
// Run:  node scripts/fetch-abilities-data.mjs
//
// Custom-CatData.json has one entry per (cat id, form) with an `abilities`
// object (internal keys like "massive-damage", "strong", "freeze"), a
// `targets` array of traits ("red", "angel", ...), and `type` = the base
// attack type ("Area" | "Single"). Attack type is a base effect that is NOT in
// the abilities object, so it is captured separately. We take each cat's most
// advanced form (the built version) as its profile.

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { DATA_DIR as OUT_DIR, updateMeta } from './lib/bcdata.mjs'
const WIKI = 'https://battlecats.miraheze.org'

const res = await fetch(`${WIKI}/wiki/MediaWiki:Custom-CatData.json?action=raw`, {
  headers: { 'User-Agent': 'battlecats-companion data pipeline' },
})
if (!res.ok) throw new Error(`Fetch Custom-CatData.json failed: HTTP ${res.status}`)
const data = await res.json()

// Keep the highest-form entry per cat id.
const best = new Map()
for (const e of data) {
  if (typeof e.id !== 'number') continue
  const cur = best.get(e.id)
  if (!cur || e.form > cur.form) best.set(e.id, e)
}

const out = {}
for (const [id, e] of best) {
  const abilities = e.abilities ? Object.keys(e.abilities) : []
  const targets = Array.isArray(e.targets) ? e.targets : []
  const attackType = e.type ?? null // "Area" | "Single"
  if (abilities.length === 0 && targets.length === 0 && !attackType) continue
  out[id] = { abilities, targets, attackType }
}

await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'catAbilities.json'), JSON.stringify(out, null, 0))

await updateMeta('abilities', {
  source: `${WIKI} MediaWiki:Custom-CatData.json (highest form per cat)`,
  fetchedAt: new Date().toISOString(),
  catsWithAbilities: Object.keys(out).length,
})

console.log(`Wrote catAbilities.json (${Object.keys(out).length} cats) to ${OUT_DIR}`)
