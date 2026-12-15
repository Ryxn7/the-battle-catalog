// Fetches True Form + Ultra Form evolution recipes (which materials, how many)
// from the game's own DataLocal/unitbuy.csv and emits evolutions.json.
//
// Run:  node scripts/fetch-evolution-data.mjs
//
// unitbuy.csv layout decoded and validated (see below). Per unit row:
//   cols 28..37  True Form  recipe: 5 (gameItemId, count) pairs
//   col  38      Ultra Form XP cost (ignored here — the tracker cares about
//                Catfruit/Behemoth materials, not XP)
//   cols 39..48  Ultra Form recipe: 5 (gameItemId, count) pairs
// A pair with itemId 0 is an empty slot. Validation: across all 830 units the
// item-id slots only ever hold real material ids (catfruit 30-44, aku/gold
// 160/161/164, Behemoth Stones 167-171/184, Behemoth Gems 179-183) — never a
// stray stat value — which pins the column alignment.

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { BCDATA_VERSION, BCDATA_LABEL, DATA_DIR as OUT_DIR, bcdataText as fetchText } from './lib/bcdata.mjs'

// gameId -> stable material id, from the materials catalog.
const catalog = JSON.parse(await readFile(path.join(OUT_DIR, 'materials.json'), 'utf8'))
const idByGameId = new Map(catalog.materials.map((m) => [m.gameId, m.id]))

function parseRecipe(fields, startCol) {
  const recipe = []
  for (let p = 0; p < 5; p++) {
    const gameId = Number(fields[startCol + p * 2])
    const count = Number(fields[startCol + p * 2 + 1])
    if (!gameId || !count) continue
    if (count < 1 || count > 30) badCounts.push(`${catId}@${startCol + p * 2 + 1}=${count}`)
    const materialId = idByGameId.get(gameId)
    if (!materialId) {
      unmapped.add(gameId)
      continue
    }
    recipe.push({ materialId, count })
  }
  return recipe
}

const unmapped = new Set()
const badCounts = []
console.log(`Fetching unitbuy.csv from BCData ${BCDATA_VERSION}...`)
const csv = await fetchText('DataLocal/unitbuy.csv')

const evolutions = {} // catId -> { trueForm?: [...], ultraForm?: [...] }
let catId = 0
for (const line of csv.split('\n')) {
  if (!line.trim()) continue
  const f = line.split(',')
  if (f.length >= 38) {
    const trueForm = parseRecipe(f, 28)
    const ultraForm = f.length >= 49 ? parseRecipe(f, 39) : []
    if (trueForm.length || ultraForm.length) {
      const entry = {}
      if (trueForm.length) entry.trueForm = trueForm
      if (ultraForm.length) entry.ultraForm = ultraForm
      evolutions[catId] = entry
    }
  }
  catId++
}

// Both checks pin the column alignment; either failing means the layout moved
// (or a new material shipped) — stop rather than emit recipes missing a slot.
if (badCounts.length) throw new Error(`count slots outside 1-30 (column drift?): ${badCounts.slice(0, 10).join(', ')}`)
if (unmapped.size)
  throw new Error(`recipe item ids not in materials.json: ${[...unmapped].join(', ')} — run scripts/check-materials.mjs and add them`)

await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'evolutions.json'), JSON.stringify(evolutions, null, 1))

// Fold provenance into meta.json.
const metaPath = path.join(OUT_DIR, 'meta.json')
const meta = JSON.parse(await readFile(metaPath, 'utf8'))
meta.evolutions = {
  source: `${BCDATA_LABEL} DataLocal/unitbuy.csv (cols 28-37 True, 39-48 Ultra)`,
  fetchedAt: new Date().toISOString(),
  catsWithTrueRecipe: Object.values(evolutions).filter((e) => e.trueForm).length,
  catsWithUltraRecipe: Object.values(evolutions).filter((e) => e.ultraForm).length,
}
await writeFile(metaPath, JSON.stringify(meta, null, 2))

console.log(`  cats with True Form recipe:  ${meta.evolutions.catsWithTrueRecipe}`)
console.log(`  cats with Ultra Form recipe: ${meta.evolutions.catsWithUltraRecipe}`)
console.log(`Wrote evolutions.json to ${OUT_DIR}`)
