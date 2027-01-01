// Fetches enemy traits and per-sub-chapter enemy composition from BCData, and
// emits enemies.json + stageEnemies.json. Feeds the loadout recommender (M7b).
//
// Run:  node scripts/fetch-enemy-data.mjs
//
// Two joins make this work, both verified rather than assumed:
//
// 1. Enemy id -> traits. `DataLocal/t_unit.csv` is the enemy stat table, indexed
//    by the same id the stage files use (rows 0-1 are padding, row 2 = Doge:
//    HP 90 / KB 3 / ATK 8, which matches the game). Its trait columns are not
//    labelled, so they were DERIVED, not guessed: each column was tested against
//    the wiki's own `bucket('enemy_stats')` traits over all 536 enemies whose
//    names join, and only columns agreeing on every single one were accepted.
//    Every targetable trait resolved to exactly one such column (see TRAIT_COLS).
//    Alien is the one special case: col 18 covers Alien and Starred Alien alike,
//    and col 69 separates the starred ones — so starred = col18 && col69.
//    "Typeless" on the wiki simply means no trait flag at all (Doge Base, Moai
//    Statue, the Dojo dummy) — a prop, not a trait, so it is not emitted.
//
// 2. Map id -> stage files. MapStageData{X}_### pairs with stage{R+X}###_##, and
//    each prefix's map count and index range match the Map_Name.csv id ranges
//    exactly (16.0.0: N=49 <-> SoL 0-48, NA=49 <-> UL 13000+, ND=38 <-> ZL
//    34000+, V=12 <-> Towers 7000+, G=12 <-> Dojo 37000+, B=52 <-> the Catamin
//    Stages 14000-14051, S=437 <-> EVENT stages 1000+). The family is resolved
//    per MAP ID (MAP_FAMILIES), not per category, because the "growing"
//    category mixes two: the Catamin maps (B) plus Growing Catfruit, which is
//    event map 1422 (stageRS422_##).
//    Main story is the exception — EoC ch1-3 share stage00..47, while ITF/CotC
//    get per-chapter files (worlds 4-6 and 7-9; world 3 is unused, which the
//    stageZ outbreak files independently corroborate).
//
//    A wrong family still yields plausible stages, so the mapping is checked by
//    CONTENT on every run (LANDMARKS, near the end): EoC 1-1 (Korea) = Doge,
//    "A New Legend" opens with Relic Doge + a Relic Bun-Bun boss, Clionel
//    Ascendant holds Cruel Angel Clionel, every Crazed/Manic map its own cat.
//    That check exists because this went wrong for months: until 2026-12 the
//    14000+ ids read stageRS### (the EVENT family, whose index 0 is map 1000),
//    so "Growing Yellow" showed Monday Stage's Rich Cat levels, "The Crazed Cat"
//    showed The Crazed Lizard, and the strategy join attached those pages too.
//    The Catamin family is RB: stageRB000 is Growing Yellow (Gabriel, Heavenly
//    Hippoe, Angelic Sleipnir: angels, Yellow Catfruit), and all 52 RB maps'
//    bosses and level names match their Map_Name entries (checked 2026-12-11).
//
// Any sub-chapter BCData has no stage files for (historically the Zero Legends
// tail, back when BCData's GitHub dump froze at 14.7.0) would otherwise show an
// empty Loadout panel, so a SECOND PASS scrapes those from the wiki — see the
// wiki phase below. BCData stays authoritative wherever it has files; the wiki
// only fills gaps. With BCData now tracking the release (scripts/lib/bcdata.mjs)
// that pass should find little or nothing to do.

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { INVASIONS, invasionsBySub, invasionBelongsTo } from './invasions.mjs'
import { BCDATA_LABEL, BCDATA_BASE as BASE, DATA_DIR as OUT_DIR, listBcdataDir, updateMeta } from './lib/bcdata.mjs'

const WIKI = 'https://battlecats.miraheze.org'
const UA = { 'User-Agent': 'battlecats-companion data pipeline' }

// Wiki trait word -> our key, for the column re-check below (the wiki phase
// keeps its own fuller map, WIKI_TRAITS, which also carries Kaijin).
const WIKI_TRAITS_CHECK = {
  Red: 'red', Floating: 'floating', Dark: 'dark', Metal: 'metal', Traitless: 'traitless', Angel: 'angel',
  Alien: 'alien', Zombie: 'zombie', Relic: 'relic', Aku: 'aku', Behemoth: 'behemoth', Colossus: 'colossus',
  Sage: 'sage', Witch: 'witch', 'EVA Angel': 'eva',
}

// Verified column -> trait key. Keys match the cat-side `targets` vocabulary in
// catAbilities.json so the two sides join directly.
const TRAIT_COLS = {
  red: 10,
  floating: 13,
  dark: 14, // the Dark trait (called Black before EN 16.0)
  metal: 15,
  traitless: 16,
  angel: 17,
  alien: 18, // includes starred aliens
  zombie: 19,
  relic: 72,
  aku: 93,
}

// Sub-traits targeted by slayer/killer abilities rather than trait-targeting.
const SPECIAL_COLS = { witch: 48, eva: 71, colossus: 94, behemoth: 101, sage: 104 }
const STARRED_COL = 69

const pad = (n, len) => String(n).padStart(len, '0')

async function text(url) {
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`Fetch failed ${res.status}: ${url}`)
  return res.text()
}

// ---- enemy traits ---------------------------------------------------------

console.log('Fetching enemy stats + names...')
const enemyNames = (await text(`${BASE}/resLocal/Enemyname.tsv`))
  .split('\n')
  .map((s) => s.replace(/\r$/, '').trim())
const tUnit = (await text(`${BASE}/DataLocal/t_unit.csv`))
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => l.split(',').map((v) => Number(v.trim())))

const MAX_ENEMY_ID = tUnit.length - 1

function traitsOf(id) {
  const row = tUnit[id]
  if (!row) return []
  const out = []
  for (const [key, col] of Object.entries(TRAIT_COLS)) {
    if ((row[col] ?? 0) !== 0) out.push(key)
  }
  for (const [key, col] of Object.entries(SPECIAL_COLS)) {
    if ((row[col] ?? 0) !== 0) out.push(key)
  }
  if ((row[TRAIT_COLS.alien] ?? 0) !== 0 && (row[STARRED_COL] ?? 0) !== 0) out.push('starred')
  return out
}

const enemies = {}
for (let id = 2; id <= MAX_ENEMY_ID; id++) {
  const name = enemyNames[id - 2]
  if (!name || name === 'ダミー') continue // absent or an untranslated placeholder
  enemies[id] = { name, traits: traitsOf(id) }
}
console.log(`  ${Object.keys(enemies).length} enemies`)

// ---- re-verify the trait columns, every run --------------------------------
//
// TRAIT_COLS / SPECIAL_COLS were derived against 14.7.0 by agreement with the
// wiki. A game update can insert a column and shift every index after it, which
// would silently re-label traits, so the agreement is re-checked on each run:
// for every enemy whose name is unique on both sides, our t_unit traits must
// match the wiki's enemy_stats traits. A shifted column disagrees on hundreds of
// enemies; a handful of disagreements is wiki-side noise, printed for review.
// (Kaijin has no t_unit column — the wiki is its only source — so it's skipped.)

const MAX_TRAIT_DISAGREEMENTS = 5
{
  const bucketUrl =
    `${WIKI}/w/api.php?action=bucket&format=json&query=` +
    encodeURIComponent("bucket('enemy_stats').select('name','traits').limit(2000).run()")
  const wikiRows = JSON.parse(await text(bucketUrl)).bucket ?? []
  const count = (arr) => arr.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map())
  const wikiNameCount = count(wikiRows.map((r) => r.name))
  const ourNameCount = count(Object.values(enemies).map((e) => e.name))
  const ourByName = new Map(Object.values(enemies).map((e) => [e.name, e]))

  const keys = [...Object.keys(TRAIT_COLS), ...Object.keys(SPECIAL_COLS), 'starred']
  const disagree = Object.fromEntries(keys.map((k) => [k, []]))
  let compared = 0
  for (const row of wikiRows) {
    if (wikiNameCount.get(row.name) !== 1 || ourNameCount.get(row.name) !== 1) continue
    const ours = new Set(ourByName.get(row.name).traits)
    const theirs = new Set(
      (row.traits ?? []).map((t) => (t === 'StarredAlien' ? 'starred' : (WIKI_TRAITS_CHECK[t] ?? null))).filter(Boolean),
    )
    if (theirs.has('starred')) theirs.add('alien')
    compared++
    for (const k of keys) if (ours.has(k) !== theirs.has(k)) disagree[k].push(row.name)
  }
  console.log(`  trait columns re-checked against the wiki on ${compared} enemies`)
  if (compared < 300) throw new Error(`only ${compared} enemies joined by name — too few to verify trait columns`)
  let failed = false
  for (const [k, names] of Object.entries(disagree)) {
    if (!names.length) continue
    const flag = names.length > MAX_TRAIT_DISAGREEMENTS
    failed ||= flag
    console.log(`  ${flag ? '✗' : '·'} ${k}: ${names.length} disagree — ${names.slice(0, 8).join(', ')}${names.length > 8 ? ', …' : ''}`)
  }
  if (failed) throw new Error('t_unit trait columns no longer agree with the wiki — the column layout likely moved; re-derive TRAIT_COLS')
}

// ---- map id -> stage files -----------------------------------------------

console.log('Listing BCData DataLocal...')
const dataFiles = new Set(await listBcdataDir('DataLocal'))
console.log(`  ${dataFiles.size} files`)

/**
 * BCData file family per Map_Name id range. For a map in a family, its stage
 * files are `stage{code}{NNN}_{LL}.csv` and its level names are line NNN of
 * `resLocal/StageName_{code}_en.csv`, with NNN = mapId - base.
 *
 * Keyed by MAP ID, never by category: a category can span families (growing =
 * Catamin maps in RB plus Growing Catfruit in RS), and a per-category table is
 * how 14000+ ended up reading the event family. Each family was matched to its
 * range by content, not by its letter (see the header and LANDMARKS).
 */
const MAP_FAMILIES = [
  { code: 'RN', base: 0, last: 999 }, // Stories of Legend
  { code: 'RS', base: 1000, last: 1999 }, // event stages (tracked: Growing Catfruit, 1422)
  { code: 'RV', base: 7000, last: 7999 }, // Towers
  { code: 'RNA', base: 13000, last: 13999 }, // Uncanny Legends
  { code: 'RB', base: 14000, last: 14999 }, // Catamin Stages (the "growing" category)
  // The Aku Realms is a single map: MapStageDataDM_000 <-> stageDM000_##.
  // Confirmed by content, not by the name pattern — stageDM000_00 holds Aku
  // Doge and _48 holds Sinner Snache / Ragin' Gory, which are Aku Realms enemies.
  { code: 'DM', base: 30000, last: 30999 },
  { code: 'RND', base: 34000, last: 34999 }, // Zero Legends
  { code: 'G', base: 37000, last: 37999 }, // Catclaw Dojo
]
const familyOf = (mapId) => MAP_FAMILIES.find((f) => mapId >= f.base && mapId <= f.last) ?? null

/**
 * Zombie Outbreaks are `stageZ{chapter}_{level}`, and their chapter indices are
 * the SAME nine main-story slots — 0,1,2 then 4,5,6 then 7,8,9, with 3 skipped
 * exactly as the normal campaign does (EoC stage##, ITF stageW04-06, CotC
 * stageSpace07-09). Verified by content: stageZ00_00 is Zoge + Doge (EoC 1-1
 * overrun) and stageZ09_47 is late CotC with Zollow/Zory.
 */
const ZOMBIE_CHAPTER = {
  20000: 0, 20001: 1, 20002: 2,
  21000: 4, 21001: 5, 21002: 6,
  22000: 7, 22001: 8, 22002: 9,
}

/**
 * Invasion Stages belong to an existing sub-chapter but have no stage file of
 * their own — an Invasion replaces a stage that's already on the map, so it's
 * appended as its host sub-chapter's last level rather than tracked as a chapter
 * of its own. The list (and the sub-chapter each one claims) lives in
 * invasions.mjs, shared with the strategy pipeline.
 */
const EXTRA_STAGES = invasionsBySub()

// Main story doesn't follow the MapStageData convention.
const MAIN_FILES = {
  3000: () => Array.from({ length: 48 }, (_, i) => `stage${pad(i, 2)}.csv`), // EoC ch1-3
  3001: () => MAIN_FILES[3000](), //   share one set of stage files
  3002: () => MAIN_FILES[3000](),
  3003: () => Array.from({ length: 48 }, (_, i) => `stageW04_${pad(i, 2)}.csv`),
  3004: () => Array.from({ length: 48 }, (_, i) => `stageW05_${pad(i, 2)}.csv`),
  3005: () => Array.from({ length: 48 }, (_, i) => `stageW06_${pad(i, 2)}.csv`),
  3006: () => Array.from({ length: 48 }, (_, i) => `stageSpace07_${pad(i, 2)}.csv`),
  3007: () => Array.from({ length: 48 }, (_, i) => `stageSpace08_${pad(i, 2)}.csv`),
  3008: () => Array.from({ length: 48 }, (_, i) => `stageSpace09_${pad(i, 2)}.csv`),
}

/** Stage files for a map, by map id alone (see MAP_FAMILIES). */
function filesFor(mapId) {
  if (MAIN_FILES[mapId]) return MAIN_FILES[mapId]().filter((f) => dataFiles.has(f))
  const ch = ZOMBIE_CHAPTER[mapId]
  if (ch !== undefined) {
    return Array.from({ length: 48 }, (_, i) => `stageZ${pad(ch, 2)}_${pad(i, 2)}.csv`).filter((f) =>
      dataFiles.has(f),
    )
  }
  const fam = familyOf(mapId)
  if (!fam) return []
  const prefix = `stage${fam.code}${pad(mapId - fam.base, 3)}_`
  return [...dataFiles].filter((f) => f.startsWith(prefix) && /_\d+\.csv$/.test(f)).sort()
}

// ---- individual stage names ----------------------------------------------
//
// A sub-chapter is 6-ish separate levels, and "39 enemy types somewhere across
// this sub-chapter" is too coarse to plan a lineup from — you fight one stage at
// a time. `resLocal/StageName_{code}_en.csv` gives the per-level names: one
// LINE per sub-chapter (index = mapId - base), pipe-separated level names
// terminated by a '＠' sentinel. Verified against the wiki: RND line 0 is Zero
// Field's single level "A Whole New World", line 1 is Edge of Spacetime's six.
// Line counts match the MapStageData counts exactly (16.0.0: RN 49, RNA 49,
// RND 38, RV 12, G 12, RB 52, RS 437); RND had only 25 in the old 14.7.0 dump,
// the gap the wiki used to fill. The file is the map's family (MAP_FAMILIES), so
// Growing Catfruit reads StageName_RS line 422 while the Catamin maps read RB:
// RB line 0 = "Rays of Gold (Hard/Expert/Insane)" = Growing Yellow, matching the
// wiki's own pages for those stages, which name Growing Yellow as their map.
//
// Main story is the exception again, twice over. EoC/ITF/CotC use
// StageName{0,1,2}_en.csv, which are one level per LINE rather than one
// sub-chapter per line — and those lines are NOT in play order. Verified
// against the wiki's own ordinals (12 checks spanning both ends of all three
// campaigns):
//
//   line 0  = Alaska    = EoC stage 46      line 45 = Korea  = EoC stage 1
//   line 1  = Hollywood = EoC stage 45      line 46 = Hawaii = EoC stage 47
//   line 2  = Las Vegas = EoC stage 44      line 47 = Moon   = EoC stage 48
//   ITF  line 0 = Brazil    (46th), line 1 = Bermuda    (45th)
//   CotC line 0 = Andromeda (46th), line 1 = N77 Nebula (45th)
//
// So the first 46 entries run BACKWARDS from stage 46 down to stage 1, then the
// last two are appended in order. Stage files are in play order (stage00.csv is
// stage 1 = Korea = Doge only, which is how EoC 1-1 is known to look), so file
// index i maps to line (45 - i) for the first 46 and to line i after that.
const MAIN_NAME_LINE = (i) => (i <= 45 ? 45 - i : i)

const MAIN_NAME_FILE = { 3000: 0, 3001: 0, 3002: 0, 3003: 1, 3004: 1, 3005: 1, 3006: 2, 3007: 2, 3008: 2 }

// Zombie Outbreaks have no StageName file of their own: they overrun the same
// chapters, so the levels carry the normal campaign's names and read from
// StageName{0,1,2}_en.csv with the same reversed ordering.
const ZOMBIE_NAME_FILE = {
  20000: 0, 20001: 0, 20002: 0,
  21000: 1, 21001: 1, 21002: 1,
  22000: 2, 22001: 2, 22002: 2,
}

const stageNames = {} // family code -> one array of level names per map (line)
for (const { code } of MAP_FAMILIES) {
  const raw = await text(`${BASE}/resLocal/StageName_${code}_en.csv`)
  stageNames[code] = raw.split('\n').map((line) =>
    line
      .replace(/\r$/, '')
      .split('|')
      .map((s) => s.trim())
      // '＠' marks the end of the real entries; everything after is padding.
      .reduce((acc, s) => (acc.done || s === '＠' ? { ...acc, done: true } : { ...acc, out: [...acc.out, s] }), {
        out: [],
        done: false,
      }).out,
  )
}
const mainNames = []
for (const i of [0, 1, 2]) {
  const raw = await text(`${BASE}/resLocal/StageName${i}_en.csv`)
  mainNames[i] = raw.split('\n').map((l) => l.replace(/\r$/, '').split('|')[0].trim())
}
console.log(
  `  stage names: ${Object.entries(stageNames)
    .map(([k, v]) => `${k} ${v.length}`)
    .join(', ')}, main ${mainNames.map((m) => m.length).join('/')}`,
)

/** Level names BCData has for a (non-main) map: its family's StageName line. */
const nameRowFor = (mapId) => {
  const fam = familyOf(mapId)
  return fam ? stageNames[fam.code]?.[mapId - fam.base] : undefined
}

/** Display name for level `index` of a map, or a positional fallback. */
function stageNameFor(mapId, index) {
  const mainFile = MAIN_NAME_FILE[mapId] ?? ZOMBIE_NAME_FILE[mapId]
  if (mainFile !== undefined) {
    const name = mainNames[mainFile]?.[MAIN_NAME_LINE(index)]
    return name || `Stage ${index + 1}`
  }
  return nameRowFor(mapId)?.[index] || `Stage ${index + 1}`
}

// ---- parse stage files ----------------------------------------------------

// Main-story files (stage00..47, stageW04_00.., stageSpace07_00..) open with ONE
// header line, the width/castle-health one; every other family opens with TWO
// (castle ids, then that line). Skipping a fixed two dropped each main-story
// level's first enemy row until 2026-12, and in Cats of the Cosmos that row is
// the stage's BOSS (stageSpace07_00: Shibalien Elite, boss flag 1, which the
// wiki's Earth page confirms). Header counts checked on the 16.0.0 files of
// every family: stage##, W, Space = 1; RN, RB, RV, Z = 2.
const ONE_HEADER_LINE = /^stage(\d{2}|W\d{2}_\d{2}|Space\d{2}_\d{2})\.csv$/

// An enemy row has at least 9 cells (id .. boss flag) and a plausible enemy id.
// Nine, not ten: rows usually end in a trailing comma, i.e. an empty tenth cell,
// but 16.0 rewrote EoC's China (stage02.csv) without one, and requiring ten
// silently emptied that level in all three chapters.
function parseStage(csv, file) {
  const out = []
  const lines = csv.split('\n')
  for (let i = ONE_HEADER_LINE.test(file) ? 1 : 2; i < lines.length; i++) {
    const body = lines[i].split('//')[0]
    if (!body.trim()) continue
    const cells = body.split(',').map((v) => v.trim())
    if (cells.length < 9) continue
    const id = Number(cells[0])
    if (!Number.isInteger(id) || id < 2 || id > MAX_ENEMY_ID) continue
    out.push({ id, boss: cells[8] === '1' })
  }
  return out
}

async function pool(items, limit, fn) {
  const results = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++
        results[idx] = await fn(items[idx])
      }
    }),
  )
  return results
}

const stages = JSON.parse(await readFile(path.join(OUT_DIR, 'stages.json'), 'utf8'))

const jobs = []
for (const cat of stages.categories) {
  for (const sub of cat.subChapters) jobs.push({ cat, sub, files: filesFor(sub.mapId) })
}
const totalFiles = jobs.reduce((n, j) => n + j.files.length, 0)
console.log(`Fetching ${totalFiles} stage files across ${jobs.length} sub-chapters...`)

// A map's StageName line should name exactly as many levels as it has stage
// files. Where it doesn't, levels fall back to "Stage N" (and the strategy join
// has nothing to match), so list them rather than let them pass unseen. This is
// alignment within a family only: a wrong family is self-consistent and passes
// this, which is what LANDMARKS is for.
for (const { cat, sub, files } of jobs) {
  const row = nameRowFor(sub.mapId)
  if (row && files.length && row.length !== files.length) {
    console.log(`  note: ${sub.id} (${cat.key}) has ${files.length} stage files but ${row.length} level names`)
  }
}

// A failed download used to become an empty level (.catch(() => [])), so a
// stage could lose its enemies without anything noticing. Every file asked for
// is in the directory listing, so a failure is transport: retry, then abort.
async function fetchStage(file, tries = 3) {
  for (let t = 1; ; t++) {
    try {
      return parseStage(await text(`${BASE}/DataLocal/${file}`), file)
    } catch (e) {
      if (t >= tries) throw new Error(`stage file ${file} failed ${tries} times: ${e.message}`)
      await new Promise((r) => setTimeout(r, 1000 * t))
    }
  }
}

const cache = new Map()
function loadStage(file) {
  if (!cache.has(file)) cache.set(file, fetchStage(file))
  return cache.get(file)
}

let done = 0
const stageEnemies = {}
const built = await pool(jobs, 12, async (job) => {
  const ids = new Set()
  const bosses = new Set()
  const levels = []
  for (let i = 0; i < job.files.length; i++) {
    const rows = await loadStage(job.files[i])
    const levelIds = new Set()
    const levelBosses = new Set()
    for (const e of rows) {
      if (!enemies[e.id]) continue // placeholder/untranslated
      ids.add(e.id)
      levelIds.add(e.id)
      if (e.boss) {
        bosses.add(e.id)
        levelBosses.add(e.id)
      }
    }
    levels.push({
      name: stageNameFor(job.sub.mapId, i),
      enemies: [...levelIds].sort((a, b) => a - b),
      bosses: [...levelBosses].sort((a, b) => a - b),
    })
  }
  // Traits are deliberately NOT stored here: the loader derives them (and their
  // counts) from enemies.json, so enemy traits have exactly one source of truth.
  // Counts matter — Ms. Sign is a traitless marker that spawns in almost every
  // stage, so a flat trait list would claim every stage needs anti-Traitless.
  //
  // The sub-chapter aggregate stays alongside the per-level breakdown: the
  // threat profile and loadout scoring are a sub-chapter-wide question ("what
  // should I build for this chapter"), while `levels` answers "what is in front
  // of me right now".
  done += job.files.length
  if (done % 300 < job.files.length) console.log(`  ${done}/${totalFiles} files`)
  return {
    enemies: [...ids].sort((a, b) => a - b),
    bosses: [...bosses].sort((a, b) => a - b),
    stageCount: job.files.length,
    levels,
  }
})
// Insert in stages.json order, not in whatever order the 12 concurrent fetches
// happened to finish: that made the file's key order change on every run, so a
// refresh that touched one category showed up as a rewrite of all of them.
jobs.forEach((job, i) => {
  stageEnemies[job.sub.id] = built[i]
})

// ---- wiki phase: sub-chapters BCData has no stage files for ----------------
//
// Zero Legends 26+ shipped after BCData's EN dump was cut, so `filesFor` finds
// nothing for them. The wiki's stage pages carry the composition in structured
// form -- {{EnemiesAppearing|A|B|...}} plus a `boss = {{Magnification|Name|%}}`
// field -- but keyed by NAME, where everything else here is keyed by id. Two
// lookups bridge that, in order:
//   1. BCData's own Enemyname.tsv (index i = id i+2), which covers every enemy
//      in the BCData dump -- the vast majority, even in new stages.
//   2. For 15.x enemies BCData has never heard of, the enemy's wiki page. Its
//      {{Enemy Info}} `image = E {NNN}.png` field IS the enemy id minus 2 --
//      the same offset Enemyname.tsv uses. Verified 2026-07-15 against ids
//      spread across the range (2/3/50/150/250/400/500/550/700): 9 of 9 agree.
//      Traits for those come from the wiki's bucket('enemy_stats').
// A name that resolves through neither is dropped and reported, never guessed.

const WIKI_TRAITS = {
  Red: 'red',
  Floating: 'floating',
  Dark: 'dark', // the Dark trait (called Black before EN 16.0)
  Metal: 'metal',
  Traitless: 'traitless',
  Angel: 'angel',
  Alien: 'alien',
  Zombie: 'zombie',
  Relic: 'relic',
  Aku: 'aku',
  StarredAlien: 'starred',
  Behemoth: 'behemoth',
  Colossus: 'colossus',
  Sage: 'sage',
  Witch: 'witch',
  'EVA Angel': 'eva',
  Kaijin: 'kaijin',
  // "Typeless" is the wiki's word for an enemy with no trait flags at all
  // (bases, props) -- not a trait, and deliberately not emitted.
  Typeless: null,
}

async function wikiSource(title) {
  const url =
    `${WIKI}/w/api.php?action=query&format=json&prop=revisions&rvprop=content&rvslots=main` +
    `&redirects=1&titles=${encodeURIComponent(title)}`
  const json = JSON.parse(await text(url))
  const page = Object.values(json.query.pages)[0]
  return page?.revisions?.[0]?.slots?.main?.['*'] ?? null
}

const wikiGaps = jobs.filter((j) => j.files.length === 0)
const extraStageCount = [...EXTRA_STAGES].reduce((n, [, xs]) => n + xs.length, 0)

// The wiki phase serves TWO jobs that share its helpers: filling sub-chapters
// BCData has no files for, and appending Invasion Stages (which never have a
// stage file of their own). It used to run only for the first, so once BCData
// caught up (16.0, zero gaps) every Invasion silently vanished — the guard must
// cover both.
if (wikiGaps.length > 0 || extraStageCount > 0) {
  console.log(
    `\nWiki phase: ${wikiGaps.length} sub-chapters without BCData stage files, ${extraStageCount} Invasion Stages to append...`,
  )

  // name -> id, from the same list BCData's ids are indexed by.
  const idByName = new Map()
  for (let i = 0; i < enemyNames.length; i++) {
    const n = enemyNames[i]
    if (n && !idByName.has(n)) idByName.set(n, i + 2)
  }

  // Wiki traits by name, for enemies BCData predates.
  const bucketUrl =
    `${WIKI}/w/api.php?action=bucket&format=json&query=` +
    encodeURIComponent("bucket('enemy_stats').select('name','traits').limit(2000).run()")
  const traitsByName = new Map()
  for (const row of JSON.parse(await text(bucketUrl)).bucket ?? []) {
    const mapped = (row.traits ?? []).map((t) => {
      if (!(t in WIKI_TRAITS)) throw new Error(`Unknown wiki trait "${t}" on ${row.name}`)
      return WIKI_TRAITS[t]
    })
    // The wiki tags starred aliens with StarredAlien; our vocabulary treats
    // starred as a sub-trait *of* alien, the way the t_unit columns do.
    const set = new Set(mapped.filter(Boolean))
    if (set.has('starred')) set.add('alien')
    traitsByName.set(row.name, [...set])
  }
  console.log(`  ${traitsByName.size} enemies in the wiki's enemy_stats bucket`)

  // Stage page titles per sub-chapter, read off the Legend Stages page.
  const legend = await wikiSource('Legend Stages')
  const zlStart = legend.indexOf('Legend_story_0')
  const stageTitles = new Map() // "zl_34025" -> ["Booklet Islands stage 1", ...]
  const SUB_RE =
    /====\s*Sub-chapter\s+(\d+):\s*\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*====([\s\S]*?)(?=====\s*Sub-chapter|$)/g
  for (const m of legend.slice(zlStart).matchAll(SUB_RE)) {
    const mapId = 34000 + Number(m[1]) - 1
    const titles = [...m[3].matchAll(/^\*\s*Stage\s+[\d-]+:\s*\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/gm)].map(
      (s) => s[1].trim(),
    )
    if (titles.length) stageTitles.set(`zl_${mapId}`, titles)
  }


  // A wiki enemy name -> id, falling back to the enemy's own page.
  const unresolved = new Set()
  const pageIdCache = new Map()
  async function idForName(name) {
    if (idByName.has(name)) return idByName.get(name)
    if (pageIdCache.has(name)) return pageIdCache.get(name)
    // Enemy versions of cats collide with the cat's page, so try the
    // disambiguated title first (e.g. "Manic Island Cat (Enemy)").
    let found = null
    for (const title of [`${name} (Enemy)`, name]) {
      const src = await wikiSource(title)
      const m = src?.match(/\|\s*image\s*=\s*E\s*(\d+)\.png/)
      if (m) {
        found = Number(m[1]) + 2
        break
      }
    }
    if (found == null) unresolved.add(name)
    pageIdCache.set(name, found)
    return found
  }

  /**
   * Enemy + boss ids named on one stage's wiki page, registering any enemy
   * BCData predates. Returns null when the page doesn't exist.
   */
  async function scrapeStagePage(title) {
    const src = await wikiSource(title)
    if (!src) return null
    const appearing = src.match(/\{\{EnemiesAppearing\|([^}]*)\}\}/i)
    const bossField = src.match(/\|\s*boss\s*=\s*\{\{Magnification\|([^}]*)\}\}/i)

    const names = (appearing?.[1] ?? '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
    // {{Magnification|Name|100%|Name2|200%}} — names sit at even indices.
    const bossNames = (bossField?.[1] ?? '')
      .split('|')
      .map((s) => s.trim())
      .filter((s, i) => s && i % 2 === 0 && !/^[\d,]+%$/.test(s))

    const levelIds = new Set()
    const levelBosses = new Set()
    for (const n of [...names, ...bossNames]) {
      const id = await idForName(n)
      if (id == null) continue
      if (!enemies[id]) {
        const traits = traitsByName.get(n)
        if (!traits) {
          unresolved.add(`${n} (no traits)`)
          continue
        }
        enemies[id] = { name: n, traits }
      }
      levelIds.add(id)
      if (bossNames.includes(n)) levelBosses.add(id)
    }
    return { levelIds, levelBosses }
  }

  let scraped = 0
  for (const job of wikiGaps) {
    const titles = stageTitles.get(job.sub.id)
    if (!titles?.length) {
      console.log(`  ${job.sub.id} (${job.sub.name}): no stage list on the wiki — skipped`)
      continue
    }
    const ids = new Set()
    const bosses = new Set()
    const levels = []
    for (const title of titles) {
      const src = await wikiSource(title)
      const got = await scrapeStagePage(title)
      if (!got) continue
      for (const id of got.levelIds) ids.add(id)
      for (const id of got.levelBosses) bosses.add(id)
      // For Legend stages the wiki page title IS the level's English name.
      levels.push({
        name: title,
        enemies: [...got.levelIds].sort((a, b) => a - b),
        bosses: [...got.levelBosses].sort((a, b) => a - b),
      })
    }
    stageEnemies[job.sub.id] = {
      enemies: [...ids].sort((a, b) => a - b),
      bosses: [...bosses].sort((a, b) => a - b),
      stageCount: titles.length,
      levels,
      source: 'wiki',
    }
    scraped++
    console.log(
      `  ${job.sub.id} (${job.sub.name}): ${titles.length} stages, ${ids.size} enemies, ${bosses.size} bosses`,
    )
  }
  if (wikiGaps.length) console.log(`  scraped ${scraped}/${wikiGaps.length} sub-chapters from the wiki`)

  // Invasion Stages — appended as their host sub-chapter's final level so they
  // read as "stage 49" rather than a chapter of their own. Each page is VERIFIED
  // to claim the sub-chapter we're filing it under before anything is taken from
  // it; a rename on the wiki must fail loudly, not attach one fight's enemies to
  // a different fight.
  const subNameById = new Map(
    stages.categories.flatMap((c) => c.subChapters.map((s) => [s.id, s.name])),
  )
  let appended = 0
  for (const [subId, extras] of EXTRA_STAGES) {
    const target = stageEnemies[subId]
    if (!target) {
      console.log(`  extra stages for ${subId}: sub-chapter missing — skipped`)
      continue
    }
    for (const extra of extras) {
      const src = await wikiSource(extra.title)
      if (!src) {
        console.log(`  extra stage "${extra.title}" not found on the wiki — skipped`)
        continue
      }
      // {{Stage Info}} names it `sub-chapter`; {{Story Info}} uses `stage location`.
      const stated = (
        src.match(/\|\s*sub-chapter\s*=\s*(.+)/)?.[1] ??
        src.match(/\|\s*stage location\s*=\s*(.+)/)?.[1] ??
        ''
      )
        .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
        .replace(/\[\[([^\]]+)\]\]/g, '$1')
        .trim()
      if (stated !== extra.claims) {
        throw new Error(
          `Invasion "${extra.title}" now states "${stated}" where invasions.mjs expects ` +
            `"${extra.claims}" — re-read the page before trusting this join.`,
        )
      }
      if (!invasionBelongsTo(stated, subNameById.get(subId) ?? subId)) {
        throw new Error(
          `Invasion "${extra.title}" claims "${stated}", which is not ${subId} ` +
            `("${subNameById.get(subId)}") — wrong sub-chapter.`,
        )
      }
      const got = await scrapeStagePage(extra.title)
      if (!got) {
        console.log(`  extra stage "${extra.title}" not found on the wiki — skipped`)
        continue
      }
      const enemyIds = [...got.levelIds].sort((a, b) => a - b)
      const bossIds = [...got.levelBosses].sort((a, b) => a - b)
      target.levels.push({ name: extra.name, enemies: enemyIds, bosses: bossIds })
      target.stageCount = target.levels.length
      target.enemies = [...new Set([...target.enemies, ...enemyIds])].sort((a, b) => a - b)
      target.bosses = [...new Set([...target.bosses, ...bossIds])].sort((a, b) => a - b)
      appended++
      console.log(
        `  ${subId}: appended "${extra.name}" as level ${target.levels.length} (${enemyIds.length} enemies)`,
      )
    }
  }
  // Every listed Invasion must land; a skip above is a lost stage, not a detail.
  if (appended !== extraStageCount) {
    throw new Error(`appended ${appended} of ${extraStageCount} Invasion Stages — see the skips above`)
  }
  if (unresolved.size) {
    console.log(`  ${unresolved.size} names could not be resolved to an id (dropped, not guessed):`)
    for (const n of unresolved) console.log(`    - ${n}`)
  }
}

// ---- content landmarks: abort if a map reads the wrong stage files ----------
//
// A wrong file family or line offset still produces plausible-looking stages:
// the growing category read the event family for months and nothing looked
// broken. So these pin sub-chapters (or one level) to what the game is known to
// put there, mostly the enemy a map is named for, and the run aborts on any
// miss. Every entry was checked against BCData 16.0.0 and the wiki, 2026-12-11.
//   level  level index; omitted = anywhere in the sub-chapter
//   name   the level's name must be exactly this
//   has    enemies that must appear     boss  enemies that must spawn as a boss
//   only   the level's enemies must be exactly these
// A retired sub-chapter whose stage files BCData has since dropped is skipped
// (reported), not failed: losing the files is expected once a map is gone.

/** Catamin map -> the enemy it is named for or built around. */
const NAMESAKE = {
  growing_14005: 'CyberFace', // Facing Danger
  growing_14006: 'Super Metal Hippoe', // Siege of Hippoe!
  growing_14007: 'Metal Hippoe', // Cat Ticket Chance! ("Love, Metal Hippoe")
  growing_14012: 'Cruel Angel Clionel', // Clionel Ascendant
  growing_14013: 'Hannya', // River Styx
  growing_14014: 'Queen B', // Queen's Coronation
  growing_14015: 'Daboo of the Dead', // Dead on Debut
  growing_14016: 'King Wahwah', // King Wahwah's Revenge
  growing_14017: 'Bakoo', // Deeply Dreaming
  growing_14018: 'Red Cyclone', // Crimson Catastrophe
  growing_14019: 'Dark Cyclone', // Heaven of Darkness
  growing_14020: 'White Cyclone', // Peerless
  growing_14021: 'Divine Cyclone', // Wrath of Heaven
  growing_14022: 'Metal Cyclone', // Sweet Irony
  growing_14023: 'Cosmic Cyclone', // Dimension of Despair
  growing_14024: 'Crazed Cat',
  growing_14025: 'Crazed Tank Cat',
  growing_14026: 'Crazed Axe Cat',
  growing_14027: 'Crazed Gross Cat',
  growing_14028: 'Crazed Cow Cat',
  growing_14029: 'Crazed Bird Cat',
  growing_14030: 'Crazed Fish Cat',
  growing_14031: 'Crazed Lizard Cat',
  growing_14032: 'Crazed Titan Cat',
  growing_14033: "Puffsley's Comet", // Blue Impact
  growing_14034: 'Crazed Moneko',
  growing_14035: 'The Perfect Cyclone', // Red Sky at Morning
  growing_14036: 'Zyclone', // The Rolling Dead
  growing_14037: 'Primeval Cyclone', // Typhoon Nemo
  growing_14038: 'Aku Cyclone', // The Great Diablo
  growing_14039: 'Kappy Jr.', // Bottom of the Swamp
  growing_14040: 'Manic Mohawk Cat', // Cat Maniac
  growing_14041: 'Manic Eraser Cat', // Tank Maniac
  growing_14042: 'Manic Dark Cat', // Axe Maniac
  growing_14043: 'Manic Macho Legs', // Gross Maniac
  growing_14044: 'Manic Lion Cat', // Cow Maniac
  growing_14045: 'Manic Flying Cat', // Bird Maniac
  growing_14046: 'Manic Island Cat', // Fish Maniac
  growing_14047: 'Manic King Dragon', // Lizard Maniac
  growing_14048: 'Manic Jamiera Cat', // Titan Maniac
  growing_14049: 'Super Cosmic Cyclone', // The 2nd Dimension
}

const LANDMARKS = [
  // The spot-checks the header has always cited, now enforced.
  { sub: 'main_3000', level: 0, name: 'Korea', only: ['Doge', 'Ms. Sign'] }, // EoC 1-1; Ms. Sign is the near-universal marker
  { sub: 'main_3000', level: 47, name: 'Moon', has: ['The Face'] },
  // EoC 3 China opens with Doge (the first row) in a file 16.0 rewrote with
  // 9-cell rows; CotC 1-1 Earth's boss is its first row. Both per the wiki.
  { sub: 'main_3000', level: 2, name: 'China', has: ['Doge', 'Snache', 'Those Guys'] },
  { sub: 'main_3006', level: 0, name: 'Earth', has: ['Dagshund'], boss: ['Shibalien Elite'] },
  { sub: 'zombie_20000', level: 0, name: 'Korea', has: ['Zoge', 'Doge'] },
  { sub: 'aku_30000', level: 0, has: ['Aku Doge'] },
  { sub: 'ul_13000', level: 0, has: ['Relic Doge'], boss: ['Relic Bun-Bun'] }, // A New Legend
  // Growing Catfruit (event family, RS422): stage order and names per its wiki page.
  { sub: 'growing_1422', level: 0, name: 'Green Envy', boss: ['The Face'] },
  { sub: 'growing_1422', level: 1, name: 'Violet Flash', boss: ['Shadow Boxer K'] },
  { sub: 'growing_1422', level: 2, name: 'Red Passions', boss: ['B.B.Bunny'] },
  { sub: 'growing_1422', level: 3, name: 'Blue Illusion', boss: ['Maawth'] },
  { sub: 'growing_1422', level: 4, name: 'Rays of Gold', boss: ['Gabriel'] },
  // The retired Growing maps (RB000-004): the same stages at Hard, plus two more tiers.
  { sub: 'growing_14000', level: 0, name: 'Rays of Gold (Hard)', boss: ['Gabriel'] },
  { sub: 'growing_14001', level: 0, name: 'Blue Illusion (Hard)', boss: ['Maawth'] },
  { sub: 'growing_14002', level: 0, name: 'Red Passions (Hard)', boss: ['B.B.Bunny'] },
  { sub: 'growing_14003', level: 0, name: 'Violet Flash (Hard)', boss: ['Shadow Boxer K'] },
  { sub: 'growing_14004', level: 0, name: 'Green Envy (Hard)', boss: ['The Face'] },
  // Catamin maps with no namesake enemy: pinned by level name instead.
  { sub: 'growing_14008', level: 0, name: 'Taste of Success (Merciless)' }, // Merciless XP!
  { sub: 'growing_14009', level: 0, name: 'Tempered in Flame (Deadly)' }, // XP Colosseum
  { sub: 'growing_14010', level: 0, name: 'Refined Palate (Insane)' }, // XP Megablitz!
  { sub: 'growing_14011', level: 0, name: 'Sweet XP (Easy)' }, // XP Stage
  { sub: 'growing_14050', level: 0, name: "Imp's Temptation" }, // XP Bonanza!
  { sub: 'growing_14051', level: 0, name: "Aku's Murmur (Insane)" }, // Growing Evil
  ...Object.entries(NAMESAKE).map(([sub, enemy]) => ({ sub, has: [enemy] })),
]

// No level may come out empty: a stage with no enemies is a parse or transport
// failure, never data (16.0's China did exactly this, unnoticed, for one run).
{
  const empty = []
  for (const [id, s] of Object.entries(stageEnemies)) {
    for (const [i, l] of (s.levels ?? []).entries()) {
      if (!l.enemies.length && !l.bosses.length) empty.push(`${id} level ${i} "${l.name}"`)
    }
  }
  if (empty.length) throw new Error(`${empty.length} level(s) came out with no enemies:\n  ${empty.join('\n  ')}`)
}

{
  const subById = new Map(stages.categories.flatMap((c) => c.subChapters.map((s) => [s.id, s])))
  const nameOf = (id) => enemies[id]?.name
  const failures = []
  let checked = 0
  for (const lm of LANDMARKS) {
    const sub = subById.get(lm.sub)
    const data = stageEnemies[lm.sub]
    if (!sub) {
      failures.push(`${lm.sub}: not in stages.json`)
      continue
    }
    if (!data?.levels?.length) {
      if (sub.retired) {
        console.log(`  landmark ${lm.sub}: skipped (retired, BCData no longer ships its stage files)`)
        continue
      }
      failures.push(`${lm.sub} "${sub.name}": no stage data`)
      continue
    }
    const scope = lm.level === undefined ? data : data.levels[lm.level]
    const where = `${lm.sub} "${sub.name}"${lm.level === undefined ? '' : ` level ${lm.level} "${scope?.name}"`}`
    if (!scope) {
      failures.push(`${where}: no such level`)
      continue
    }
    const got = new Set(scope.enemies.map(nameOf))
    const gotBoss = new Set(scope.bosses.map(nameOf))
    if (lm.name !== undefined && scope.name !== lm.name) failures.push(`${where}: expected the level "${lm.name}"`)
    for (const n of lm.has ?? []) if (!got.has(n)) failures.push(`${where}: no ${n}`)
    for (const n of lm.boss ?? []) if (!gotBoss.has(n)) failures.push(`${where}: ${n} is not a boss here`)
    if (lm.only && (got.size !== lm.only.length || lm.only.some((n) => !got.has(n)))) {
      failures.push(`${where}: expected exactly ${lm.only.join(' + ')}, got ${[...got].join(', ')}`)
    }
    checked++
  }
  if (failures.length) {
    throw new Error(
      `${failures.length} content landmark(s) failed — a sub-chapter is reading the wrong stage files ` +
        `(family or line offset in MAP_FAMILIES / MAIN_FILES), or the game changed it:\n  ${failures.join('\n  ')}`,
    )
  }
  console.log(`\n  content landmarks: ${checked}/${LANDMARKS.length} checked, all hold`)
}

// Only keep enemies actually referenced, to keep the bundle lean.
const used = new Set()
for (const v of Object.values(stageEnemies)) for (const id of v.enemies) used.add(id)
const usedEnemies = {}
for (const id of [...used].sort((a, b) => a - b)) usedEnemies[id] = enemies[id]

await mkdir(OUT_DIR, { recursive: true })
await writeFile(
  path.join(OUT_DIR, 'enemies.json'),
  JSON.stringify({ source: `${BASE}/DataLocal/t_unit.csv + resLocal/Enemyname.tsv`, enemies: usedEnemies }, null, 1),
)
await writeFile(
  path.join(OUT_DIR, 'stageEnemies.json'),
  JSON.stringify({ source: `${BASE}/DataLocal/stage*.csv`, stages: stageEnemies }, null, 1),
)
// Just the ids, so the Stages tab can tell which sub-chapters have details
// without downloading all of them.
await writeFile(
  path.join(OUT_DIR, 'stageEnemyIds.json'),
  JSON.stringify(Object.keys(stageEnemies), null, 1) + '\n',
)

const wikiScraped = Object.values(stageEnemies).filter((s) => s.source === 'wiki').length
await updateMeta('enemies', {
  source: `${BCDATA_LABEL} DataLocal/t_unit.csv + stage*.csv, plus battlecats.miraheze.org stage pages for sub-chapters BCData has no files for`,
  fetchedAt: new Date().toISOString(),
  enemyCount: Object.keys(usedEnemies).length,
  stageFilesParsed: totalFiles,
  wikiScrapedSubChapters: wikiScraped,
  invasionStages: INVASIONS.length,
  contentLandmarks: LANDMARKS.length,
  note: 'Trait columns derived by agreement with the wiki bucket(enemy_stats), and RE-VERIFIED on every run (the script aborts if a column stops agreeing). Stage files and level names are resolved PER MAP ID (MAP_FAMILIES): the growing category is the Catamin Stages, stageRB### + StageName_RB (Map_Name 14000+), plus Growing Catfruit, event map 1422 (stageRS422 + StageName_RS line 422). Until 2026-12 the 14000+ ids read the event family (stageRS###) by mistake, so content landmarks (LANDMARKS: namesake bosses and level names) are now asserted on every run and abort on any miss. Wiki-scraped sub-chapters join enemy names to ids via the {{Enemy Info}} image number (= id - 2). Invasion Stages (scripts/invasions.mjs) have no stage file of their own — an Invasion replaces a stage already on the map — so each is scraped from its wiki page and appended as its host sub-chapter\'s final level, after that page is verified to claim the sub-chapter we file it under. Enemy BASES (Aku Altar, Origin Base, Relic Doge Base, Surge Base) live at "<name> (Enemy Base)" and do not resolve; they are reported and dropped, never guessed. Main-story stage files (stage##, W, Space) open with ONE header line and every other family with two; until 2026-12 a fixed two dropped each main-story level\'s first row, Cats of the Cosmos stage bosses among them. Rows may have 9 cells (16.0 rewrote China without trailing commas). A failed download or a level with no enemies now aborts the run.',
})

console.log(`\nWrote enemies.json (${Object.keys(usedEnemies).length} enemies)`)
console.log(`Wrote stageEnemies.json (${Object.keys(stageEnemies).length} sub-chapters, ${totalFiles} stage files)`)
for (const cat of stages.categories) {
  const subs = cat.subChapters.map((s) => stageEnemies[s.id]).filter(Boolean)
  const empty = subs.filter((s) => s.enemies.length === 0).length
  console.log(`  ${cat.name}: ${subs.length} sub-chapters, ${empty} empty`)
}
