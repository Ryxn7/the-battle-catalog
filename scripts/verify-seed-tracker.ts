/**
 * Verifies the seed-tracker port against godfat's own data + live site.
 * Run: node --experimental-strip-types scripts/verify-seed-tracker.ts [seed] [eventKey] [count]
 *
 * Reads build/bc-en.yaml straight from godfat's GitLab (falling back to a
 * sibling clone), simulates the tracks, and prints them in godfat's table
 * format so the output can be diffed against
 * https://bc.godfat.org/?seed=...&event=...
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import { buildPool, trimBall } from '../src/lib/godfat.ts'
import { buildTracks, catNumber, type TrackCat } from '../src/lib/seedTracker.ts'

const here = dirname(fileURLToPath(import.meta.url))
const ballPath = join(here, '..', '..', 'battle-cats-rolls', 'build', 'bc-en.yaml')
const RAW_URL =
  'https://gitlab.com/api/v4/projects/godfat%2Fbattle-cats-rolls/repository/files/build%2Fbc-en.yaml/raw?ref=master'

// run-ts.mjs rewrites the entry into a temp dir, so `here` isn't this folder and
// the sibling-clone path can't be resolved from it — hence the live fetch first,
// same as verify-roll-path.ts. Numeric args land at a different index under
// run-ts than under plain `node --experimental-strip-types`.
const args = process.argv.slice(2).filter((a) => !a.endsWith('.ts'))
const seed = Number(args[0] ?? 3717163605)
const eventKey = args[1] ?? '2026-07-11_1051'
const count = Number(args[2] ?? 20)

async function loadBall(): Promise<string> {
  try {
    const res = await fetch(RAW_URL)
    if (!res.ok) throw new Error(`GitLab responded ${res.status}`)
    return await res.text()
  } catch (err) {
    console.warn(`! live fetch failed (${String(err)}); falling back to the clone at ${ballPath}`)
    return readFileSync(ballPath, 'utf8')
  }
}

const data = trimBall(parse(await loadBall()))
const event = data.events.find((e) => e.key === eventKey)
if (!event) {
  console.error(`Event ${eventKey} not found. Nearest keys:`)
  console.error(data.events.slice(-10).map((e) => e.key).join('\n'))
  process.exit(1)
}

const pool = buildPool(data, event)
if (!pool) {
  console.error(`No pool for gacha set ${event.id}`)
  process.exit(1)
}

console.log(`event: ${event.key} "${event.name}"`)
console.log(
  `rates: rare ${pool.rare} supa ${pool.supa} uber ${pool.uber} legend ${pool.legend}` +
    ` | slots R:${pool.slots[2].length} S:${pool.slots[3].length}` +
    ` U:${pool.slots[4].length} L:${pool.slots[5].length}` +
    ` | guaranteed rolls: ${pool.guaranteedRolls}`,
)
console.log(`seed: ${seed}\n`)

const name = (c: TrackCat) => data.cats[c.id]?.name[0] ?? `#${c.id}`
const cell = (c: TrackCat) => {
  let s = `${name(c)} (${c.score})`
  if (c.rerolled) {
    s += `  -> R ${name(c.rerolled)} lands ${c.rerolled.next ? catNumber(c.rerolled.next) : '?'}`
  }
  if (c.guaranteed) {
    s += `  [G ${name(c.guaranteed)} -> ${c.guaranteed.next ? catNumber(c.guaranteed.next) : '?'}]`
  }
  return s
}

const rows = buildTracks(pool, seed, count)
rows.forEach((row, i) => {
  console.log(`${String(i + 1).padStart(3)}A  ${cell(row.a)}`)
  console.log(`${String(i + 1).padStart(3)}B  ${cell(row.b)}`)
})
