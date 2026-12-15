// Validates the curated materials catalog (src/data/<ver>/materials.json)
// against the game's own item names, and finds any evolution material the
// catalog is missing.
//
// Run:  node scripts/check-materials.mjs        (before fetch-evolution-data)
//
// Why a CHECK and not a fetcher: materials.json is curated — display order,
// group and colour are choices, not data — and its `id` strings key
// user_materials rows, so regenerating it could silently orphan saved counts.
// The game data's job is to keep it honest:
//   1. every catalog entry's gameId must still name the same item in
//      resLocal/GatyaitemName.csv (row index = item id), and
//   2. every item id a True/Ultra recipe in DataLocal/unitbuy.csv uses must be
//      in the catalog — otherwise fetch-evolution-data would have to drop it.
// Either failure exits non-zero and prints what to add; nothing is guessed.

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { BCDATA_LABEL, DATA_DIR, bcdataText } from './lib/bcdata.mjs'

const catalogPath = path.join(DATA_DIR, 'materials.json')
const catalogText = await readFile(catalogPath, 'utf8')
const catalog = JSON.parse(catalogText)

const names = (await bcdataText('resLocal/GatyaitemName.csv')).split('\n').map((l) => l.split(/[,|]/)[0]?.trim())
const unitbuy = (await bcdataText('DataLocal/unitbuy.csv')).split('\n').filter((l) => l.trim())

const problems = []
for (const m of catalog.materials) {
  if (names[m.gameId] !== m.name) problems.push(`gameId ${m.gameId}: catalog "${m.name}" but game says "${names[m.gameId]}"`)
}

const known = new Set(catalog.materials.map((m) => m.gameId))
const missing = new Map() // gameId -> cat ids using it
unitbuy.forEach((line, catId) => {
  const f = line.split(',')
  for (const start of [28, 39]) {
    for (let p = 0; p < 5; p++) {
      const id = Number(f[start + p * 2])
      const count = Number(f[start + p * 2 + 1])
      if (id && count && !known.has(id)) missing.set(id, [...(missing.get(id) ?? []), catId])
    }
  }
})
for (const [id, cats] of missing)
  problems.push(`recipe item ${id} "${names[id]}" missing from catalog (used by ${cats.length} cats, e.g. ${cats.slice(0, 5).join(', ')})`)

console.log(`${catalog.materials.length} catalog materials, ${unitbuy.length} unitbuy rows checked`)
if (problems.length) {
  for (const p of problems) console.error(`  ✗ ${p}`)
  process.exit(1)
}

// Re-stamp provenance by replacing just the "source" line, so the hand-laid-out
// catalog keeps its formatting byte for byte.
const source = `${BCDATA_LABEL} resLocal/GatyaitemName.csv (item ids in gameId; verified by scripts/check-materials.mjs)`
await writeFile(catalogPath, catalogText.replace(/"source": "[^"]*"/, `"source": ${JSON.stringify(source)}`))
console.log('  ✓ every name matches and every recipe material is catalogued')
