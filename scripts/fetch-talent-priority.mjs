// Rebuilds src/data/<GAME_VERSION>/talentPriority.json from the r/battlecats Pin
// Advisory Team talent list (thanksfeanor.pythonanywhere.com/talentpriority).
//
// Two pages are combined:
//
//  1. /talentpriority/data/{0..3}  — Appendix A "Score Tables". The real
//     product of the team's vote: every talent scored 0-10 with a standard
//     deviation. 583 rows over 116 cats.
//  2. /talentpriority               — the tier page, which buckets those same
//     scores into Top/High/Medium/Low/Do Not Unlock and adds the per-talent
//     markers the score tables drop: "(*)" controversial, "<&>" unlock-together,
//     and level caps like "[Lv1 Only]".
//
// JOIN DISCIPLINE — the thing to understand before editing this file:
//
// Both pages link each cat as `/UDP/NNN`, and NNN is our cats.json id (verified
// across all 116). The score tables list a cat's talents in slot order, which is
// the same order as our talents.json, so talents join POSITIONALLY, not by name.
// That matters because the source's vocabulary differs from ours ("Defense Buff"
// vs "Defense Up", "Target Angel" vs "Attacks Angel", "Corpse Killer" vs
// "Soulstrike"). Rather than hand-maintain an alias map, we take the positional
// join as the source of truth and VERIFY it: every implied name pair must be
// either identical or a known synonym below. An unrecognised pair means the
// alignment has drifted, so we fail loudly instead of silently mis-scoring.
//
// The positional map is then reused to resolve the tier page's names — the score
// tables are the Rosetta Stone, so the tier page needs no alias logic of its own.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { GAME_VERSION, updateMeta } from './lib/bcdata.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, `src/data/${GAME_VERSION}/talentPriority.json`)
const TALENTS = join(ROOT, `src/data/${GAME_VERSION}/talents.json`)
const CATS = join(ROOT, `src/data/${GAME_VERSION}/cats.json`)
const CACHE = join(tmpdir(), 'bc-talent-priority-cache')

const BASE = 'https://thanksfeanor.pythonanywhere.com'
const UA = 'battlecats-companion data pipeline'

// Source vocabulary -> ours. This is a VERIFIER, not a resolver: the join is
// positional, and these are the pairs that join is allowed to imply. Anything
// else aborts the build.
const SYNONYMS = {
  'Defense Buff': 'Defense Up',
  'Attack Buff': 'Attack Up',
  Survives: 'Survive',
  'Survive Chance': 'Survive',
  'Move Speed Up': 'Speed Up',
  'Recover Speed Up': 'Recharge Up',
  'Critical Chance': 'Critical',
  'Slow Duration': 'Slow',
  'Slow Chance': 'Slow',
  'Freeze Duration': 'Freeze',
  'Freeze Chance': 'Freeze',
  'Weaken Duration': 'Weaken',
  'Knockback Chance': 'Knockback',
  'Knockback Alien': 'Knockback Aliens',
  'Barrier Breaker Chance': 'Barrier Breaker',
  'Shield Pierce': 'Shield Piercing',
  'Strengthen Increase': 'Strengthen',
  'Dodge Attack': 'Dodge',
  'Corpse Killer': 'Soulstrike',
  Resistant: 'Tough Vs',
  'Target Angel': 'Attacks Angel',
  'Target Alien': 'Attacks Alien',
  'Target Relic': 'Attacks Relic',
  'Target Zombie': 'Attacks Zombie',
  'Target Aku': 'Attacks Aku',
  // The source predates EN 16.0, which renamed the Black trait to Dark.
  'Target Black': 'Attacks Dark',
  'Target Red': 'Attacks Red',
  'Immune To Toxic': 'Immune to Toxic',
}

async function fetchCached(path) {
  if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true })
  const file = join(CACHE, path.replace(/[^a-z0-9]+/gi, '_') + '.html')
  if (existsSync(file)) return readFileSync(file, 'utf8')
  const res = await fetch(BASE + path, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`)
  const body = await res.text()
  writeFileSync(file, body)
  return body
}

const decode = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Appendix A tables -> [{ id, catName, talent, score, sd }] in slot order. */
function parseScores(html) {
  const rows = []
  let cat = null
  for (const tr of html.split(/<tr[^>]*>/).slice(1)) {
    const idm = tr.match(/UDP\/(\d+)/)
    if (idm) {
      const nm = tr.match(/<br>\s*([^<]+?)\s*<\/a>/)
      cat = { id: Number(idm[1]), catName: nm ? decode(nm[1]) : null }
    }
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
      .map((m) => decode(m[1].replace(/<[^>]+>/g, ' ')))
      .filter((c) => !/UnitProcessed|^$/.test(c))
    // Data cells trail the (row-spanning) cat cell: talent, score, s.d.
    if (cat && cells.length >= 3) {
      const [talent, score, sd] = cells.slice(-3)
      if (!Number.isNaN(Number(score))) {
        rows.push({ ...cat, talent, score: Number(score), sd: Number(sd) })
      }
    }
  }
  return rows
}

/**
 * Tier page -> [{ id, tier, list, talent, controversial, bundle, note }].
 * Bounded to the two list sections; the Appendices below them also carry
 * /UDP/ links and would otherwise be scraped as phantom entries.
 */
function parseTiers(html) {
  const start = html.indexOf('<h3 id="rss">')
  const end = html.indexOf('<h3 id="apd">')
  if (start < 0 || end < 0) throw new Error('tier page: section markers moved')
  const body = html.slice(start, end)

  const out = []
  let list = null
  let tier = null
  const tokens = [
    ...body.matchAll(
      /<h3[^>]*>([^<]*)<\/h3>|<h4>([^<]*)<\/h4>|<a href="\/UDP\/(\d+)"><b>([^<]*)<\/b><\/a>\s*-\s*([\s\S]*?)<br>/g,
    ),
  ]
  for (const m of tokens) {
    if (m[1] !== undefined) {
      list = decode(m[1])
      continue
    }
    if (m[2] !== undefined) {
      const t = decode(m[2]).replace(/\s*Priority$/i, '')
      tier = t === 'Do Not Unlock' ? 'DoNotUnlock' : t
      continue
    }
    const id = Number(m[3])
    // Each talent is a <u>name</u> followed by its own markers, up to the next
    // <u> — so split on the tag and keep the trailing run with its talent.
    const parts = decode(m[5]).split(/<u>/).slice(1)
    for (const part of parts) {
      const nm = part.match(/^([^<]*)<\/u>([\s\S]*)$/)
      if (!nm) continue
      const trailer = nm[2]
      out.push({
        id,
        catName: decode(m[4]),
        list,
        tier,
        talent: decode(nm[1]),
        controversial: /\(\*\)/.test(trailer),
        bundle: /<&>/.test(trailer),
        note: (trailer.match(/\[([^\]]+)\]/) || [])[1] ?? null,
      })
    }
  }
  return out
}

/** "[Lv1 Only]" / "[Level 8 Only]" / "[Lv5 Only]" -> a max level. */
function capFromNote(note) {
  const m = note && note.match(/^(?:Lv|Level)\s*(\d+)\s*Only$/i)
  return m ? Number(m[1]) : null
}

const scoreRows = parseScores(
  (await Promise.all([0, 1, 2, 3].map((i) => fetchCached(`/talentpriority/data/${i}`)))).join('\n'),
)
const tierPage = await fetchCached('/talentpriority')
const tierRows = parseTiers(tierPage)
const version =
  decode((tierPage.match(/<h2>([^<]*)<\/h2>/) || [])[1] ?? '').replace(/^Talent Priority\s*/, '') ||
  'unknown'

const talents = JSON.parse(readFileSync(TALENTS, 'utf8'))
const cats = JSON.parse(readFileSync(CATS, 'utf8'))
const catList = cats.cats ?? cats
const ourTalents = (id) => {
  const e = talents[String(id)]
  return e ? (e.talents ?? e) : null
}

// ---- Positional join + verification -----------------------------------------
const byCat = new Map()
for (const r of scoreRows) {
  if (!byCat.has(r.id)) byCat.set(r.id, [])
  byCat.get(r.id).push(r)
}

/** cat id -> { sourceTalentName: ourTalentName } */
const nameMap = new Map()
const problems = []
for (const [id, list] of byCat) {
  const mine = ourTalents(id)
  if (!mine) {
    problems.push(`cat ${id} (${list[0].catName}): no entry in talents.json`)
    continue
  }
  if (mine.length !== list.length) {
    problems.push(
      `cat ${id} (${list[0].catName}): source has ${list.length} talents, we have ${mine.length} — ` +
        `alignment cannot be trusted [src: ${list.map((r) => r.talent).join(', ')}] ` +
        `[ours: ${mine.map((t) => t.name).join(', ')}]`,
    )
    continue
  }
  const map = {}
  for (let i = 0; i < list.length; i++) {
    const src = list[i].talent
    const ours = mine[i].name
    if (src !== ours && SYNONYMS[src] !== ours) {
      problems.push(
        `cat ${id} (${list[0].catName}) slot ${i}: "${src}" aligned to "${ours}", ` +
          `which is not a known synonym — add it to SYNONYMS or fix the alignment`,
      )
    }
    map[src] = ours
  }
  nameMap.set(id, map)
}

if (problems.length) {
  console.error(`\n${problems.length} alignment problem(s) — refusing to write:\n`)
  for (const p of problems) console.error('  - ' + p)
  process.exit(1)
}

// ---- Merge ------------------------------------------------------------------
const priorities = {}
const unresolvedTiers = []

const entryFor = (id, catName) => {
  if (!priorities[id]) {
    const cat = catList.find((c) => c.id === id)
    priorities[id] = {
      catName: cat ? (cat.forms[2]?.name ?? cat.forms[cat.forms.length - 1].name) : catName,
      rarity: cat ? cat.rarity : null,
      tiers: {},
      scores: {},
      sd: {},
    }
  }
  return priorities[id]
}

for (const [id, list] of byCat) {
  const e = entryFor(id, list[0].catName)
  const map = nameMap.get(id)
  for (const r of list) {
    const name = map[r.talent]
    e.scores[name] = r.score
    e.sd[name] = r.sd
  }
}

for (const r of tierRows) {
  const map = nameMap.get(r.id)
  const name = map?.[r.talent] ?? (ourTalents(r.id)?.some((t) => t.name === r.talent) ? r.talent : null)
  if (!name) {
    unresolvedTiers.push(`${r.id} ${r.catName} - "${r.talent}" (${r.tier})`)
    continue
  }
  const e = entryFor(r.id, r.catName)
  e.tiers[name] = r.tier
  if (r.controversial) (e.controversial ??= []).push(name)
  if (r.bundle) (e.bundle ??= []).push(name)
  if (r.note) {
    ;(e.notes ??= {})[name] = r.note
    const cap = capFromNote(r.note)
    if (cap != null) (e.caps ??= {})[name] = cap
  }
}

const talentCount = Object.values(priorities).reduce((n, e) => n + Object.keys(e.scores).length, 0)
const tiered = Object.values(priorities).reduce((n, e) => n + Object.keys(e.tiers).length, 0)
const ourCatsWithTalents = Object.keys(talents).length

const file = {
  source: `${BASE}/talentpriority (r/battlecats Pin Advisory Team)`,
  sourceVersion: version,
  fetchedAt: new Date().toISOString().slice(0, 10),
  note:
    'Generated by scripts/fetch-talent-priority.mjs — do not hand-edit. `scores` is the ' +
    "team's mean 0-10 vote per talent and `sd` its standard deviation (high sd = the team " +
    'disagreed); `tiers` is the same data bucketed Top/High/Medium/Low/DoNotUnlock on the ' +
    'tier page. The optimizer ranks on score and NP cost, not on the tier bucket, because ' +
    'the buckets turn small score gaps into absolute precedence. Cats join by /UDP/NNN = our ' +
    'cat id; talents join POSITIONALLY (slot order), verified against a synonym list — the ' +
    'build aborts rather than emit a misaligned score.',
  staleness: `Source is ${version}. Cats released after that date have no community score and ` +
    `are left unrated (shown, never auto-queued). ${Object.keys(priorities).length} of ` +
    `${ourCatsWithTalents} cats with talents are covered.`,
  catsCovered: Object.keys(priorities).length,
  catsWithTalents: ourCatsWithTalents,
  talentsScored: talentCount,
  talentsTiered: tiered,
  priorities,
}

writeFileSync(OUT, JSON.stringify(file, null, 2) + '\n')

// The meta.json section comes from the same counts, so it can't drift. It was
// hand-kept until 2026-12 and still read "174 cats, fetched 2026-08-02" after the
// 16.0.0 refresh had already regenerated this file.
await updateMeta('talentPriority', {
  source: file.source,
  sourceVersion: version,
  fetchedAt: file.fetchedAt,
  catsCovered: file.catsCovered,
  catsWithTalents: ourCatsWithTalents,
  talentsScored: talentCount,
  note:
    "Two pages merged by scripts/fetch-talent-priority.mjs: Appendix A's score tables " +
    "(/talentpriority/data/0..3) give the team's mean 0-10 vote per talent plus its standard " +
    'deviation, and the main tier page buckets those into Top/High/Medium/Low/DoNotUnlock and ' +
    "adds markers the tables drop ('(*)' controversial, '<&>' unlock-together, '[Lv1 Only]' caps). " +
    'JOIN: both pages link cats as /UDP/NNN = our cats.json id. Talents join POSITIONALLY (slot ' +
    'order, matching talents.json) because the vocabularies differ, and the join is VERIFIED: ' +
    'every implied name pair must be identical or a listed synonym, else the build aborts. ' +
    `All ${file.catsCovered} cats matched on talent count and all ${talentCount} name pairs ` +
    `verified. STALENESS: the source is ${version}, so the ` +
    `${ourCatsWithTalents - file.catsCovered} cats with talents released since have no score ` +
    'and are left unrated (shown, never queued); do not invent scores for them. The optimizer ' +
    'ranks on score against NP, NOT on the tier bucket (see src/lib/optimizer.ts). Refresh: ' +
    'node scripts/fetch-talent-priority.mjs (raw HTML cached in the OS temp dir; delete it to ' +
    'force a refetch). Review the ranking: node scripts/run-ts.mjs scripts/verify-talent-queue.ts',
})

console.log(`source version : ${version}`)
console.log(`cats covered   : ${file.catsCovered} / ${ourCatsWithTalents} cats with talents`)
console.log(`talents scored : ${talentCount}`)
console.log(`talents tiered : ${tiered}`)
console.log(`controversial  : ${Object.values(priorities).filter((e) => e.controversial).length} cats`)
console.log(`capped         : ${Object.values(priorities).filter((e) => e.caps).length} cats`)
console.log(`bundles        : ${Object.values(priorities).filter((e) => e.bundle).length} cats`)
if (unresolvedTiers.length) {
  console.log(`\nunresolved tier rows (${unresolvedTiers.length}) — reported, not guessed:`)
  for (const u of unresolvedTiers) console.log('  - ' + u)
}
console.log(`\nwrote ${OUT}`)
