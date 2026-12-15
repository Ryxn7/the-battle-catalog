/**
 * Per-STAGE strategy data from the wiki, for the Stages page's loadout panel.
 *
 * Why this exists: our own recommender scores a cat against a whole SUB-CHAPTER's
 * blended enemy list and knows nothing about range, speed or attack type. That
 * produces confidently wrong advice (a short-ranged, slow area attacker "counters"
 * a stage whose threat is a fast 1-KB rusher). The wiki's per-stage Strategy and
 * Recommended Units sections are the community's actual answer, written by people
 * who played the stage — so we surface those verbatim and attribute them.
 *
 * Each individual stage has its own wiki page (verified: "Neutrino Snowlands is
 * the sixth and final stage in The Edge of Spacetime"). We join our
 * stageEnemies.json levels[] to those pages BY NAME, then VERIFY the page's
 * `sub-chapter` field (`event-chapter` on event/Catamin stage pages) names our
 * sub-chapter. A page that fails that check is DROPPED AND REPORTED, never
 * assumed — stage names repeat across the game.
 *
 * Cat links resolve through cats.json `pageName` (e.g. "Mer-Cat (Rare Cat)" ->
 * 149 Cameraman Cat), an exact join, not a fuzzy name match. Enemy names resolve
 * through enemies.json. Anything unresolved is reported.
 *
 * Output: one file per sub-chapter in src/data/<GAME_VERSION>/strategy/<id>.json, so the
 * app lazy-loads only the sub-chapter being viewed (the full corpus is ~4 MB and
 * must never enter the main bundle).
 *
 * Run: node scripts/fetch-stage-strategy.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { invasionTitleByLevel } from './invasions.mjs'
import { GAME_VERSION } from './lib/bcdata.mjs'

/**
 * Raw wikitext cache so re-runs (parser tweaks) don't re-hit the wiki.
 *
 * DELETE IT before any run whose output you intend to COMMIT. Entries never
 * expire, so a cache older than the committed corpus will silently *revert*
 * stages to the revision it holds — that is not hypothetical: a 2026-08-03 run
 * put Dictionary Estate's Strategy back to "-" from a pre-edit copy. Keeping it
 * is only safe while iterating on the parser.
 */
const CACHE_FILE = join(tmpdir(), 'bc-stage-wikicache.json')

const here = dirname(fileURLToPath(import.meta.url))
const DATA = join(here, '..', 'src', 'data', GAME_VERSION)
const OUT_DIR = join(DATA, 'strategy')

const WIKI = 'https://battlecats.miraheze.org'
const API = `${WIKI}/w/api.php`
const UA = 'battlecats-companion data pipeline'
/** MediaWiki caps `titles` at 50 per query for anonymous clients. */
const BATCH = 50

const cats = JSON.parse(readFileSync(join(DATA, 'cats.json'), 'utf8'))
const enemies = JSON.parse(readFileSync(join(DATA, 'enemies.json'), 'utf8')).enemies
const stageCats = JSON.parse(readFileSync(join(DATA, 'stages.json'), 'utf8')).categories
const stageEnemies = JSON.parse(readFileSync(join(DATA, 'stageEnemies.json'), 'utf8')).stages

/* ── Join tables ─────────────────────────────────────────────────────────── */

/** Wiki page title -> our cat id. The wiki links units by their page name. */
const catByPage = new Map(cats.map((c) => [c.pageName, c]))
/** Fallback: any form name -> cat, used only when the page-name join misses. */
const catByForm = new Map()
for (const c of cats) {
  for (const f of c.forms) {
    const k = f.name.toLowerCase()
    if (!catByForm.has(k)) catByForm.set(k, c)
  }
}

const enemyByName = new Map()
for (const [id, e] of Object.entries(enemies)) {
  enemyByName.set(e.name.toLowerCase(), Number(id))
}

/* ── Wikitext helpers ────────────────────────────────────────────────────── */

/** [[A|B]] -> B, [[A]] -> A, strip bold/italic/sup/templates/comments. */
function plain(s) {
  return s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<sup>[\s\S]*?<\/sup>/g, '')
    .replace(/<ref>[\s\S]*?<\/ref>/g, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/'''?/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/**
 * Splits a template body on top-level "|" only — magnification templates nest,
 * and a naive split would shred them.
 */
function splitTop(body) {
  const out = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2)
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue }
    const ch = body[i]
    if (ch === '|' && depth === 0) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out
}

/** Extracts {{Name|...}} body with brace matching (templates nest). */
function templateBody(text, name) {
  const start = text.search(new RegExp(`\\{\\{\\s*${name}\\s*[|}]`, 'i'))
  if (start === -1) return null
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text.slice(i, i + 2) === '{{') { depth++; i++; continue }
    if (text.slice(i, i + 2) === '}}') {
      depth--
      i++
      if (depth === 0) return text.slice(start + 2, i - 1)
    }
  }
  return null
}

/** {{Stage Info|k = v|...}} -> { k: v }, keys lowercased. */
function stageInfo(text) {
  // Legend/Tower/Dojo/invasion pages use {{Stage Info}}; Main Story and the two
  // invasions that hang off it use {{Story Info}}, which carries the SAME field
  // names — with per-chapter variants (`enemies2`, `energy3`, …) because one
  // page serves all three chapters. See `chapterField` for how those are picked.
  const body = templateBody(text, 'Stage Info') ?? templateBody(text, 'Story Info')
  if (!body) return null
  const fields = {}
  for (const part of splitTop(body).slice(1)) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    fields[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim()
  }
  return fields
}

/**
 * {{Magnification|Name|400%|Name2|200%}} -> [{name, mag}].
 * Percentages can carry a second value for the 2-crown run ("400%|480%"); we
 * keep the first, which is the base difficulty shown in-game.
 */
function magnifications(value) {
  if (!value) return []
  const body = templateBody(value, 'Magnification')
  if (!body) return []
  const parts = splitTop(body).slice(1).map((p) => plain(p))
  const out = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const name = parts[i]
    const mag = parts[i + 1]
    if (name) out.push({ name, mag: mag || null })
  }
  return out
}

/**
 * Body of a == Heading == section, up to the next heading of the same/higher level.
 * Headings are sometimes bold-wrapped (`==='''Recommended Units'''===` on tower
 * floor pages), so the quotes are tolerated rather than required.
 */
function section(text, heading, level = 2) {
  const eq = '='.repeat(level)
  const re = new RegExp(`^\\s*${eq}\\s*'*\\s*${heading}\\s*'*\\s*${eq}\\s*$`, 'im')
  const m = text.match(re)
  if (!m) return null
  const from = m.index + m[0].length
  const rest = text.slice(from)
  // Stop at the next heading with <= this many '=' (i.e. same or higher level).
  const next = rest.search(new RegExp(`^\\s*={1,${level}}[^=]`, 'm'))
  return (next === -1 ? rest : rest.slice(0, next)).trim()
}

/** Leading "*" bullets of a section body, as plain text. */
function bullets(body) {
  if (!body) return []
  return body
    .split('\n')
    .filter((l) => /^\s*\*/.test(l))
    .map((l) => plain(l.replace(/^\s*\*+\s*/, '')))
    .filter(Boolean)
}

/* ── Recommended Units ───────────────────────────────────────────────────── */

const unresolvedUnits = new Map()

/**
 * "*[[Mer-Cat (Rare Cat)|Cameraman Cat]] - Used to deal heavy damage..."
 * The FIRST link is the unit; everything after the dash is the rationale (which
 * often links other pages, e.g. Cat Combo — those must not be mistaken for units).
 */
function parseRecommended(body) {
  if (!body) return []
  const out = []
  for (const line of body.split('\n')) {
    if (!/^\s*\*/.test(line)) continue
    const raw = line.replace(/^\s*\*+\s*/, '')
    const link = raw.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/)
    if (!link) continue

    const page = link[1].trim()
    const shown = (link[2] ?? link[1]).trim()

    let cat = catByPage.get(page) ?? catByForm.get(shown.toLowerCase())
    if (!cat) {
      unresolvedUnits.set(page, (unresolvedUnits.get(page) ?? 0) + 1)
      continue
    }

    // Rationale = text after the unit link, minus a leading dash.
    const after = raw.slice(link.index + link[0].length)
    const reason = plain(after).replace(/^\s*[-–—:]\s*/, '').trim()

    out.push({
      catId: cat.id,
      // The wiki's display name is the form being recommended — keep it, it's
      // more specific than "highest form" (e.g. "Cameraman Cat", not "Mer-Cat").
      name: shown,
      reason: reason || null,
    })
  }
  return out
}

/**
 * Units named inline in the Strategy prose ("...best to nuke it with
 * [[Swimmer Cat (Super Rare Cat)|Fishman Cat]]"). A dedicated
 * ===Recommended Units=== section is a newer wiki convention present on only a
 * handful of stages, but almost every strategy links the units it discusses —
 * so these links are where most of the real advice lives. Same exact page-name
 * join; no fuzzy guessing.
 */
function parseUnitLinks(raw, exclude = new Set()) {
  if (!raw) return []
  const out = []
  const seen = new Set(exclude)
  for (const m of raw.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    const page = m[1].trim()
    const cat = catByPage.get(page)
    if (!cat || seen.has(cat.id)) continue
    seen.add(cat.id)
    out.push({ catId: cat.id, name: (m[2] ?? m[1]).trim() })
  }
  return out
}

/* ── Fetch ───────────────────────────────────────────────────────────────── */

async function fetchPages(titles) {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    format: 'json',
    formatversion: '2',
    redirects: '1',
    titles: titles.join('|'),
  })
  const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`Wiki API ${res.status} for ${titles.length} titles`)
  const json = await res.json()

  const byTitle = new Map()
  // Follow normalizations + redirects so we can map results back to what we asked for.
  const alias = new Map()
  for (const n of json.query?.normalized ?? []) alias.set(n.from, n.to)
  for (const r of json.query?.redirects ?? []) alias.set(r.from, r.to)

  for (const p of json.query?.pages ?? []) {
    if (p.missing) continue
    const content = p.revisions?.[0]?.slots?.main?.content
    if (content) byTitle.set(p.title, content)
  }
  return { byTitle, alias }
}

const resolveAlias = (alias, title) => {
  let t = title
  for (let i = 0; i < 5 && alias.has(t); i++) t = alias.get(t)
  return t
}

/* ── Build ───────────────────────────────────────────────────────────────── */

// Every (subChapter, level) we want a page for.
const wanted = []
for (const cat of stageCats) {
  for (const sc of cat.subChapters) {
    const info = stageEnemies[sc.id]
    if (!info?.levels) continue
    info.levels.forEach((lvl, index) => {
      if (lvl.name?.trim()) {
        wanted.push({ subId: sc.id, subName: sc.name, category: cat.name, catKey: cat.key, index, level: lvl })
      }
    })
  }
}

/**
 * Sub-chapters the wiki files under a different name than BCData's English string.
 * Verified by enumerating real pages (list=allpages), not guessed: BCData's
 * "Black Citadel" is "Dark Citadel" on the wiki — `Citadel/...` is a disambiguation
 * page that lists it. Add to this map only after confirming the pages exist.
 */
const SUB_PAGE_ALIAS = {
  'Black Citadel': 'Dark Citadel',
}

/** Campaign name behind a main-story sub-chapter: "Empire of Cats Ch. 2" -> "Empire of Cats". */
const campaignOf = (subName) => subName.replace(/\s*Ch\.?\s*\d+\s*$/i, '').trim()
/** Chapter number, used to pick the right sub-section of a shared main-story page. */
const chapterOf = (subName) => Number(subName.match(/Ch\.?\s*(\d+)\s*$/i)?.[1] ?? 0)

/**
 * Wiki titles to try for a level, most specific first. The game uses several
 * different page schemes and guessing one for all of them silently loses content:
 *   - Towers/Dojo: subpages, "Heavenly Tower/Floor 50"
 *   - Main Story:  one page per stage per campaign, "Korea (Empire of Cats)"
 *                  (shared by all 3 chapters, with per-chapter Strategy sections)
 *   - Legend:      the bare stage name, "Neutrino Snowlands"
 *   - Catamin/event stages (the growing category): the bare stage name too,
 *                  except where two events share one and the wiki brackets the
 *                  event on: "In JAPAN (Crazed Moneko)" beside "In JAPAN (MIKU
 *                  EXPO)" (found with list=allpages&apprefix=In J, 2026-12-11).
 * A qualified title names its own sub-chapter, so it needs no further check; a
 * bare title still gets verified against the page's own field below (growing
 * pages are always verified; see `verifyStrict`).
 */
const INVASION_TITLE = invasionTitleByLevel()

function candidateTitles(w) {
  const lvl = w.level.name.trim()
  const sub = SUB_PAGE_ALIAS[w.subName] ?? w.subName
  const out = []

  // Invasion Stages are subpages of the stage they replace ("Eldritch
  // Forces/Invasion", "Mount Aku (Aku Realm)/Invasion"), so neither the bare
  // name nor any of the schemes below would find them. Their titles are listed
  // in invasions.mjs alongside the enemy join, and that is the only candidate:
  // a bare "Eldritch Forces Invasion" page does not exist, and falling through
  // would let the search pass attach the *normal* stage's strategy to the
  // invasion, which is a different fight.
  const invasion = INVASION_TITLE.get(`${w.subId}|${lvl}`)
  if (invasion) return [invasion]

  // Towers: "Heavenly Tower/Floor 50", "Red Citadel/Top Floor". Our level names
  // already match the wiki's ("Top Floor", not "Floor 10") — use them verbatim.
  if (w.category === 'Towers') out.push(`${sub}/${lvl}`)

  // Dojo: "Rank-Up Test 1 (Rank 1)" — the rank comes from the sub-chapter name.
  if (w.category === 'Catclaw Dojo') {
    const rank = sub.match(/Rank\s*(\d+)/i)?.[1]
    if (rank) out.push(`${lvl} (Rank ${rank})`)
    out.push(`${sub}/${lvl}`)
  }

  if (w.category === 'Main Story') {
    const c = campaignOf(sub)
    if (c && c !== sub) out.push(`${lvl} (${c})`)
  }

  // Catamin/event stages: "In JAPAN (Crazed Moneko)". The bracketed form only
  // exists where a name collides, so most levels fall through to the bare name.
  if (w.catKey === 'growing') out.push(`${lvl} (${sub})`)

  // Zombie Outbreaks and The Aku Realms reuse the normal campaign's stage names
  // ("Korea", …) but have no per-stage wiki pages of their own — only overview
  // pages listing their enemies. They deliberately contribute no bare candidate:
  // "Korea" would resolve to the Empire of Cats stage and attach strategy for a
  // fight that isn't the one you're in. (The sub-chapter check below would
  // reject it anyway; skipping it keeps the miss report honest.) The invasions
  // these two categories host — Filibuster's /Outbreak and Mount Aku's — are the
  // exception, and they already returned above with a page of their own.
  if (w.category === 'Zombie Outbreaks' || w.category === 'The Aku Realms') return out

  out.push(lvl)

  // BCData writes curly apostrophes ("Liar’s Fate"); the wiki titles them with
  // plain ASCII ("Liar's Fate"). Verified on Liar's Fate / Satan's Bedroom /
  // Sunset's Howl. Try both spellings of every candidate.
  for (const t of [...out]) {
    const ascii = t.replace(/[’‘]/g, "'")
    if (ascii !== t) out.push(ascii)
  }
  return [...new Set(out)]
}

for (const w of wanted) w.candidates = candidateTitles(w)
const titles = [...new Set(wanted.flatMap((w) => w.candidates))]

const cache = existsSync(CACHE_FILE)
  ? JSON.parse(readFileSync(CACHE_FILE, 'utf8'))
  : { pages: {}, alias: {} }
const pageText = new Map(Object.entries(cache.pages))
const aliasAll = new Map(Object.entries(cache.alias))

// Only fetch titles we have neither content nor a known alias for.
const todo = titles.filter((t) => !pageText.has(t) && !aliasAll.has(t))
if (todo.length === 0) {
  console.log(`All ${titles.length} stage pages served from cache (${CACHE_FILE}).`)
} else {
  console.log(`Fetching ${todo.length} stage pages in ${Math.ceil(todo.length / BATCH)} batches…`)
  for (let i = 0; i < todo.length; i += BATCH) {
    try {
      const { byTitle, alias } = await fetchPages(todo.slice(i, i + BATCH))
      for (const [k, v] of byTitle) pageText.set(k, v)
      for (const [k, v] of alias) aliasAll.set(k, v)
    } catch (err) {
      console.warn(`  batch ${i / BATCH + 1} failed: ${err.message}`)
    }
    process.stdout.write(`\r  ${Math.min(i + BATCH, todo.length)}/${todo.length}`)
    await new Promise((r) => setTimeout(r, 150)) // be a polite client
  }
  console.log('\n')
  writeFileSync(
    CACHE_FILE,
    JSON.stringify({
      pages: Object.fromEntries(pageText),
      alias: Object.fromEntries(aliasAll),
    }),
  )
}

/**
 * Does this page actually belong to the sub-chapter we're building?
 * Diacritics are stripped because BCData's English strings drop them where the
 * wiki keeps them ("Risque Terrain" vs "Risqué Terrain"), and we accept
 * containment either way for wording variance ("New World Area: Ehen" vs
 * "New World Ehen"). Anything looser would risk attaching a wrong strategy.
 */
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const sameSubChapter = (a, b) => {
  const [x, y] = [norm(a), norm(b)]
  if (x === y || x.includes(y) || y.includes(x)) return true
  // Token-subset: "New World Ehen" vs "New World Area: Ehen" — same place, the
  // wiki just omits a filler word. Requires every token of one to be present.
  const [xs, ys] = [new Set(x.split(' ')), new Set(y.split(' '))]
  const subset = (s, t) => [...s].every((w) => t.has(w))
  return subset(xs, ys) || subset(ys, xs)
}

/* ── Second pass: titles that differ only in case/punctuation ────────────── */

// MediaWiki titles are case-sensitive after the first letter, and BCData's
// capitalisation doesn't always agree with the wiki's ("Utopia Is Over There"
// vs "Utopia is Over There", "Imp's Cold Sweat" vs "Imp's cold sweat"). Rather
// than guess at variants, ask the search API and accept a hit ONLY when it
// normalises to the same string — so this can't silently attach a wrong page.
const unresolvedTitles = [
  ...new Set(
    wanted
      .filter((w) => !w.candidates.some((c) => pageText.has(resolveAlias(aliasAll, c))))
      .map((w) => w.level.name.trim()),
  ),
]

if (unresolvedTitles.length) {
  console.log(`Resolving ${unresolvedTitles.length} titles by search (case/punctuation variants)…`)
  const extra = []
  for (const name of unresolvedTitles) {
    try {
      // Search with plain ASCII: curly quotes and "…" throw the query off even
      // though the target page is titled with their ASCII equivalents.
      const params = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2',
        list: 'search',
        srsearch: name.replace(/[’‘]/g, "'").replace(/…/g, '...'),
        srlimit: '5',
      })
      const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': UA } })
      const hit = ((await res.json()).query?.search ?? []).find(
        (r) => norm(r.title) === norm(name),
      )
      if (hit) {
        aliasAll.set(name, hit.title)
        extra.push(hit.title)
      }
    } catch {
      /* leave it unresolved; it gets reported below */
    }
    await new Promise((r) => setTimeout(r, 150))
  }

  for (let i = 0; i < extra.length; i += BATCH) {
    const { byTitle } = await fetchPages(extra.slice(i, i + BATCH))
    for (const [k, v] of byTitle) pageText.set(k, v)
  }
  console.log(`  recovered ${extra.length}`)
  writeFileSync(
    CACHE_FILE,
    JSON.stringify({
      pages: Object.fromEntries(pageText),
      alias: Object.fromEntries(aliasAll),
    }),
  )
}

const stats = {
  stages: 0, withPage: 0, verified: 0, mismatched: 0, missing: 0,
  withStrategy: 0, withUnits: 0, units: 0, withMentions: 0, mentions: 0,
}
const mismatchSamples = []
/** Every level we found no page for — printed so gaps are visible, not assumed. */
const missSamples = []
const bySub = new Map()

/**
 * Main-story pages are shared by all three chapters and split their advice into
 * ===Chapter 1=== / ===Chapters 2 & 3=== sub-sections. Return the slice for our
 * chapter so Ch.1 doesn't get told to bring Ch.3 answers.
 */
function chapterSlice(strat, chapterNum) {
  if (!chapterNum) return strat
  const parts = strat.split(/^\s*===\s*'*\s*([^=\n']+?)\s*'*\s*===\s*$/m)
  if (parts.length < 3) return strat
  for (let i = 1; i < parts.length; i += 2) {
    const nums = [...parts[i].matchAll(/\d+/g)].map((m) => Number(m[0]))
    if (nums.includes(chapterNum)) return parts[i + 1]
  }
  return parts[0] || strat
}

for (const w of wanted) {
  stats.stages++

  // First candidate that actually resolved to a page wins.
  let title = null
  let text = null
  let qualified = false
  for (const cand of w.candidates) {
    const t = resolveAlias(aliasAll, cand)
    const body = pageText.get(t)
    // A disambiguation page ("Citadel/Top Floor" lists every citadel's top floor)
    // is not a stage — parsing one would silently attach nonsense.
    if (body && /\{\{\s*Disambig/i.test(body)) continue
    if (body) {
      title = t
      text = body
      qualified = cand !== w.level.name.trim()
      break
    }
  }

  const entry = {
    index: w.index,
    name: w.level.name,
    enemies: [],
    strategy: null,
    recommended: [],
    mentioned: [],
    battleground: [],
  }

  if (!text) {
    stats.missing++
    missSamples.push(`${w.category} / ${w.subName} / "${w.level.name}"  tried: ${w.candidates.join(' | ')}`)
  } else {
    stats.withPage++
    const info = stageInfo(text) ?? {}

    // VERIFY: a BARE title must be confirmed by the page's own sub-chapter field,
    // since stage names repeat across the game. A qualified title ("Heavenly
    // Tower/Floor 50", "Korea (Empire of Cats)") already names its sub-chapter or
    // campaign, and those pages often carry no sub-chapter field at all.
    // Invasions are qualified titles, but they get verified anyway: they're the
    // one qualified scheme whose title doesn't spell out the sub-chapter, and
    // attaching the wrong invasion would be invisible. Their {{Story Info}}
    // pages state it as `stage location` instead of `sub-chapter`.
    //
    // Event and Catamin stage pages (the growing category) name their map in
    // `event-chapter` instead ("|event-chapter = [[Growing Yellow]]"), so that is
    // the last field read. Measured before adding it (2026-12-11): no Legend,
    // Tower, Main or Dojo page joined here carries an `event-chapter` that
    // disagrees, so it changes nothing outside growing.
    const isInvasion = INVASION_TITLE.has(`${w.subId}|${w.level.name.trim()}`)
    const pageSub =
      plain(info['sub-chapter'] ?? '') ||
      (isInvasion ? plain(info['stage location'] ?? '') : '') ||
      plain(info['event-chapter'] ?? '')
    // verifyStrict: growing pages are ALWAYS verified, and a page that names no
    // map at all is rejected rather than waved through. Stage names there are
    // not unique (a Catamin map re-runs an event map's stage under the same
    // name), and "states nothing, so nothing contradicts it" is exactly how the
    // growing category's wrong-map joins passed for months: those event pages
    // carry no `sub-chapter`, and 146 of the 149 they "verified" name a different
    // map in `event-chapter`.
    const verifyStrict = w.catKey === 'growing'
    const unstated = verifyStrict && !pageSub
    if (unstated || ((!qualified || isInvasion || verifyStrict) && pageSub && !sameSubChapter(pageSub, w.subName))) {
      stats.mismatched++
      if (mismatchSamples.length < 12) {
        mismatchSamples.push(
          unstated
            ? `${w.subName} / "${w.level.name}" -> ${title} names no sub-chapter or event-chapter`
            : `${w.subName} / "${w.level.name}" -> page says "${pageSub}"`,
        )
      }
    } else {
      stats.verified++
      // A {{Story Info}} page serves all three chapters of a campaign and its
      // difficulty-dependent fields are suffixed — Korea's Doge is 100% in Ch.1
      // (`enemies`), 150% in Ch.2 (`enemies2`) and 400% in Ch.3 (`enemies3`).
      // Reading the bare field for every chapter would report Ch.1 strengths on
      // a Ch.3 fight, so the chapter picks the field, exactly as `chapterSlice`
      // picks the Strategy section.
      const ch = chapterOf(w.subName)
      const field = (name) => (ch > 1 ? (info[`${name}${ch}`] ?? info[name]) : info[name])

      const bosses = magnifications(field('boss')).map((m) => ({ ...m, boss: true }))
      const mobs = magnifications(field('enemies')).map((m) => ({ ...m, boss: false }))
      entry.enemies = [...bosses, ...mobs].map((m) => ({
        id: enemyByName.get(m.name.toLowerCase()) ?? null,
        name: m.name,
        mag: m.mag,
        boss: m.boss,
      }))

      entry.energy = field('energy') ? plain(field('energy')) : null
      entry.castleHp = field('enemy castle hp') ? plain(field('enemy castle hp')) : null
      entry.xp = info.xp ? plain(info.xp) : null
      entry.difficulty = info.difficulty ? plain(info.difficulty) : null
      entry.wikiTitle = title

      // In-game stage-name plate (256x64) — authentic art for the stage selector.
      const plate = (info['stage name'] ?? '').match(/\[\[File:\s*(Mapsn[^\]|]+?)\s*[\]|]/i)
      entry.plate = plate ? plate[1].trim() : null

      const stratAll = section(text, 'Strategy')
      if (stratAll) {
        // Main story shares one page across chapters — take only our chapter's part.
        const strat = chapterSlice(stratAll, chapterOf(w.subName))
        // Recommended Units/Ubers are === sub-sections === inside Strategy; keep
        // the prose above them as the strategy blurb.
        const rawProse = strat.split(/^\s*===/m)[0]
        const units = [
          ...parseRecommended(section(text, 'Recommended Units', 3)),
          ...parseRecommended(section(text, 'Recommended Ubers', 3)),
        ]
        const prose = plain(rawProse)

        entry.strategy = prose || null
        entry.recommended = units
        // Units the prose links but the (often absent) Recommended Units
        // section doesn't list — this is where most stages' advice actually is.
        entry.mentioned = parseUnitLinks(rawProse, new Set(units.map((u) => u.catId)))

        if (prose) stats.withStrategy++
        if (units.length) { stats.withUnits++; stats.units += units.length }
        if (entry.mentioned.length) {
          stats.withMentions++
          stats.mentions += entry.mentioned.length
        }
      }
      entry.battleground = bullets(section(text, 'Battleground')).slice(0, 24)
    }
  }

  if (!bySub.has(w.subId)) bySub.set(w.subId, { id: w.subId, name: w.subName, stages: [] })
  bySub.get(w.subId).stages.push(entry)
}

rmSync(OUT_DIR, { recursive: true, force: true })
mkdirSync(OUT_DIR, { recursive: true })

for (const [subId, data] of bySub) {
  data.stages.sort((a, b) => a.index - b.index)
  writeFileSync(join(OUT_DIR, `${subId}.json`), JSON.stringify(data) + '\n')
}

// Record the run in meta.json. These numbers used to be transcribed by hand and
// went stale the moment a category was added (the Zombie/Aku levels landed in
// stageEnemies.json without this ever being re-run), so the script owns them now.
// The `note` is prose maintained by hand and is deliberately left alone.
const metaPath = join(DATA, 'meta.json')
const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
meta.stageStrategy = {
  ...meta.stageStrategy,
  fetchedAt: new Date().toISOString().slice(0, 10),
  stagesTotal: stats.stages,
  withPage: stats.withPage,
  verified: stats.verified,
  mismatched: stats.mismatched,
  noPage: stats.missing,
  withStrategy: stats.withStrategy,
  withUnitAdvice: stats.withUnits,
  withMentions: stats.withMentions,
}
writeFileSync(metaPath, JSON.stringify(meta, null, 2))

console.log(`Wrote ${bySub.size} sub-chapter files -> ${OUT_DIR}`)
console.log(`
  stages total     ${stats.stages}
  wiki page found  ${stats.withPage}
  sub-chapter OK   ${stats.verified}
  MISMATCHED       ${stats.mismatched}  (dropped — page belongs to another sub-chapter)
  no page          ${stats.missing}
  with strategy    ${stats.withStrategy}
  with unit recs   ${stats.withUnits}  (${stats.units} unit entries)
  with mentions    ${stats.withMentions}  (${stats.mentions} linked units in prose)`)

if (mismatchSamples.length) {
  console.log('\nMISMATCH SAMPLES:')
  for (const s of mismatchSamples) console.log(`  ${s}`)
}

if (missSamples.length) {
  console.log(`\nNO PAGE FOUND (${missSamples.length}) — check these before assuming the wiki lacks them:`)
  for (const s of missSamples.slice(0, 40)) console.log(`  ${s}`)
  if (missSamples.length > 40) console.log(`  …and ${missSamples.length - 40} more`)
}

const topUnresolved = [...unresolvedUnits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
if (topUnresolved.length) {
  console.log(`\nUNRESOLVED UNIT LINKS (top ${topUnresolved.length} of ${unresolvedUnits.size}):`)
  for (const [page, n] of topUnresolved) console.log(`  ${n}x  ${page}`)
}
