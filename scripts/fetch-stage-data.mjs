// Fetches the sub-chapter structure for the stage tracker and emits stages.json.
//
// Run:  node scripts/fetch-stage-data.mjs
//
// TWO SOURCES, because neither one alone is both current and authoritative:
//
// 1. BCData resLocal/Map_Name.csv — the game's own English strings, so it wins
//    on naming wherever it has an entry. It is a flat "mapId | name" list whose
//    ids cluster into ranges by content type; the ranges below were identified
//    by reading each cluster's landmark names (id 0 = "The Legend Begins" =
//    Stories of Legend #1; 3000 = "Empire of Cats Ch. 1"; 13000 = Uncanny
//    Legends; 34000 = Zero Legends). Untranslated (Japanese-only) entries are
//    dropped — they aren't in the EN release yet.
//
// 2. The wiki's Legend Stages page — names for any ZL sub-chapter BCData
//    doesn't have yet, and a second opinion on ZL crowns (the game's own
//    Map_option.csv decides them; see CROWNS). Historically
//    that was a big tail: BCData's GitHub dump froze at 14.7.0 (25 ZL
//    sub-chapters) while 15.4 shipped 32. Since the move to Forgejo the EN dump
//    tracks the release (scripts/lib/bcdata.mjs), so the tail should be empty —
//    and where both sides name a sub-chapter, they are now cross-checked.
//
// Ranges below are fixed, so anything the game adds past them would be skipped
// silently; the script prints translated Map_Name entries just past each range
// so a new chapter shows up as a line to act on rather than a gap.
//
// CROWNS are per sub-chapter, not per category. Zero Legends gives its early
// sub-chapters 2 crowns and the rest 1 (at 16.0: 2 through #17, En Garde
// Shrine), and PONOS moves that line as it adds second crowns — a category-wide
// "4" (what this script used to emit) renders crowns the player can never earn.
// Every count is re-checked against the game's own Map_option.csv at the end of
// the run, and for ZL the game's count wins over the wiki's, which lags. SoL and
// UL genuinely are 4 crowns throughout, which the Legend Stages prose states
// and their per-sub-chapter sections consequently don't bother to mark up.
//
// THE "growing" CATEGORY is the Catamin Stages (the wiki's name): Map_Name
// 14000-14051, BCData's "B" family (MapStageDataB_### / stageRB###), separate
// maps that re-run event stages (Crazed, Maniac, Cyclone, XP, Catfruit) for
// Catamins. Two exceptions, both explicit tables below rather than rules:
//   - RETIRED: Growing Yellow-Green (14000-14004) were removed from the game in
//     15.2. They stay listed under their old ids, because saved clears key on them.
//   - EXTRA_MAPS: Growing Catfruit, the replacement, is an EVENT-range map
//     (1422), so the category's id range can't reach it.
// Its 53 maps are also GROUPED by stage type for display (CATAMIN_GROUPS, from
// the wiki's own categories); the run aborts if a map is in no group.

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { BCDATA_VERSION, BCDATA_LABEL, BCDATA_BASE as BASE, DATA_DIR as OUT_DIR, updateMeta } from './lib/bcdata.mjs'

const WIKI = 'https://battlecats.miraheze.org'
const UA = { 'User-Agent': 'battlecats-companion data pipeline' }

const ZL_BASE_ID = 34000

/**
 * Zombie Outbreaks are the same nine Main Story chapters overrun by zombies, so
 * each one is tracked as an overlay on its normal counterpart rather than as a
 * standalone list. The pairing is 1:1 and was verified against Map_Name.csv's
 * own strings ("Empire of Cats Ch. 1" ↔ "Empire of Cats Ch. 1 (Zombie)", …) —
 * three blocks of three, matching EoC / ITF / CotC.
 */
const ZOMBIE_OVERLAY = {
  20000: 'main_3000', 20001: 'main_3001', 20002: 'main_3002',
  21000: 'main_3003', 21001: 'main_3004', 21002: 'main_3005',
  22000: 'main_3006', 22001: 'main_3007', 22002: 'main_3008',
}

// key, display name, mapId range(s), and the crown ceiling per category. `null`
// means the ceiling varies per sub-chapter and comes from the wiki instead.
// `overlayOn` marks a category the UI layers over another instead of listing
// separately; its sub-chapters carry an `overlayOf` pointer. `extraMaps` names
// maps from OUTSIDE the ranges, listed first; each must have an EXTRA_MAPS entry.
const CATEGORIES = [
  { key: 'main', name: 'Main Story', ranges: [[3000, 3008]], maxStars: 1 },
  {
    key: 'zombie',
    name: 'Zombie Outbreaks',
    ranges: [[20000, 20002], [21000, 21002], [22000, 22002]],
    maxStars: 1,
    overlayOn: 'main',
  },
  { key: 'sol', name: 'Stories of Legend', ranges: [[0, 48]], maxStars: 4 },
  { key: 'ul', name: 'Uncanny Legends', ranges: [[13000, 13048]], maxStars: 4 },
  { key: 'zl', name: 'Zero Legends', ranges: [[ZL_BASE_ID, ZL_BASE_ID + 199]], maxStars: null },
  // 7011 Temptation's Tower arrived in 15.x (caught by the past-range report).
  { key: 'tower', name: 'Towers', ranges: [[7000, 7011]], maxStars: 1 },
  // Catamin Stages (B family). Order: Growing Catfruit (extra, event-range 1422)
  // first, then the range in id order, so the five retired Growing maps it
  // replaced (14000-14004) sit directly under it, followed by 14005+. That
  // `subChapters` order is kept as it was; the Stages tab DISPLAYS them by
  // `groups` (CATAMIN_GROUPS), which every sub-chapter must land in exactly once.
  {
    key: 'growing',
    name: 'Catfruit & Growing Stages',
    ranges: [[14000, 14051]],
    maxStars: 1,
    extraMaps: [1422],
    groups: 'CATAMIN_GROUPS',
  },
  { key: 'dojo', name: 'Catclaw Dojo', ranges: [[37000, 37011]], maxStars: 1 },
  // Both of these hang off the main campaign, so they're listed inside the Main
  // Story section rather than as sections of their own. They keep their own
  // category keys (and therefore their own stage ids and BCData/wiki stage-file
  // mapping) — `groupUnder` is purely where the UI files them.
  { key: 'aku', name: 'The Aku Realms', ranges: [[30000, 30000]], maxStars: 1, groupUnder: 'main' },
  // NOTE: Filibuster Invasion (map 23000, and 38000 for its zombie variant) is
  // deliberately NOT a sub-chapter. It's one more stage of Cats of the Cosmos
  // Ch. 3, so fetch-enemy-data.mjs appends it as a 49th level of main_3008 (and
  // its outbreak variant to zombie_22002) instead of listing it separately.
]

/**
 * Maps a category lists from OUTSIDE its id ranges (CATEGORIES `extraMaps`).
 * Each entry pins the Map_Name string the id must carry, so a shifted or reused
 * id aborts instead of quietly listing a different map. The sub-chapter id is
 * `${category}_${mapId}` like every other.
 *
 * 1422 Growing Catfruit: the permanent replacement for the five retired Growing
 * maps (see RETIRED). It's an EVENT map (stageRS422_##, StageName_RS line 422),
 * not a Catamin one, so the growing range can't reach it. Verified 2026-12-11:
 *   - the wiki's Growing Catfruit page: "added in Version 15.2, replacing Growing
 *     Green, Growing Purple, Growing Red, Growing Blue and Growing Yellow", and the
 *     Version 15.2 Update page lists all five as "Removed in favor of Growing Catfruit";
 *   - its five stages (Green Envy, Violet Flash, Red Passions, Blue Illusion,
 *     Rays of Gold) are exactly those maps' first (Hard) stages, enemy for enemy
 *     (stageRS422_0N vs stageRB00M_00), so it is the same content consolidated;
 *   - crowns: 1. Every stage page states `star = 1`, and BCData's own
 *     Map_option.csv gives 星解放 (crowns) = 1 (re-checked on every run below).
 */
const EXTRA_MAPS = {
  1422: { name: 'Growing Catfruit', maxStars: 1 },
}

/**
 * Sub-chapters PONOS removed from the game. They stay in stages.json under their
 * ESTABLISHED ids, because user_stage_progress rows are keyed by those ids and a
 * player's saved clears must keep their context. The UI shows them crossed out
 * and read-only and leaves them out of every total (StageSubChapter.retired in
 * src/data/types.ts). Never re-id or drop one to tidy the list.
 *
 * EXPLICIT BY MAP ID, ON PURPOSE. Map_Name.csv marks a retired map with a "(旧)"
 * ("old") suffix, but that is not a rule to generalise: (旧) entries also exist
 * for maps we have never tracked (event maps 1097-1101, 1413, 1414 and 1416,
 * collab maps 2013-2015, 2017 and 2048, 11006, 24064, 24076; 16.0.0), and "(旧) means retired"
 * would leak them in. Each entry below asserts that Map_Name still marks its map
 * (旧) and that stripping the marker yields exactly `name`; anything else aborts.
 * A (旧) map inside a tracked range that is NOT listed here also aborts, so the
 * next retirement becomes a decision instead of a silently vanished sub-chapter.
 *
 * Growing Yellow / Blue / Red / Purple / Green (Catamin maps 14000-14004, stage
 * files stageRB000-004, still shipped in BCData 16.0.0 so their levels keep
 * enemies and strategy). Removed in 15.2, replaced by Growing Catfruit:
 *   - the wiki's Version 15.2 Update page (International release 2026-03-09)
 *     lists all five, by these exact map images (Mapname000-004 b), as
 *     "Removed in favor of Growing Catfruit", and each map page carries
 *     {{RemovedContent}};
 *   - BCData EN 15.2.0 is the first dump with map 1422 "Growing Catfruit", and
 *     15.3.0 the first to mark 14000-14004 (旧). (The app only noticed at 16.0
 *     because its stage names came from the 14.7.0 GitHub dump until then.)
 *   - crowns: 1 (every stage page states `star = 1`; Map_option.csv agrees).
 * The stages themselves live on in the weekend Catfruit Buffet event, which is
 * why their wiki pages still exist; the maps don't.
 */
const RETIRED_GROWING = { since: '15.2', replacedBy: 'growing_1422' }
const RETIRED = {
  14000: { name: 'Growing Yellow', maxStars: 1, ...RETIRED_GROWING },
  14001: { name: 'Growing Blue', maxStars: 1, ...RETIRED_GROWING },
  14002: { name: 'Growing Red', maxStars: 1, ...RETIRED_GROWING },
  14003: { name: 'Growing Purple', maxStars: 1, ...RETIRED_GROWING },
  14004: { name: 'Growing Green', maxStars: 1, ...RETIRED_GROWING },
}
/** Map_Name's "(旧)" ("old") suffix, ASCII or full-width brackets. */
const RETIRED_MARK = /\s*[(（]旧[)）]\s*$/

/**
 * How the Catamin ("growing") sub-chapters are grouped on the Stages tab, in
 * display order: one entry per group, its maps as [mapId, name] in the order
 * shown. Emitted into stages.json as `groups: [{ key, name, ids }]` on the
 * category; `subChapters` itself is untouched, so nothing keyed on it moves.
 *
 * EVERY MAP IS PLACED BY THE WIKI'S OWN CLASSIFICATION, NEVER BY ITS NAME
 * (researched on battlecats.miraheze.org, 2026-12-11):
 *   - placement follows each map's stage-type category: Catfruit Stages, XP
 *     Guerrilla Stages, Cat Ticket Stages, Crazed Cat Stages, Cyclone Stages or
 *     Advent Stages (the Maniac pages also carry Awakening Stages, and Crazed
 *     Moneko has a category of its own; see below). Crazed and Manic are split
 *     per Template:Crazed, the wiki's "Crazed/Manic Stages" navbox, whose
 *     headers are Crazed Stages, Manic Stages and Other Stages. "Stage page" =
 *     the page the map's row on Catamin
 *     Stages links to (The Crazed Cat -> "Dark Souls (Insane)", Facing Danger ->
 *     "Steel Visage (Deadly)"); maps with a page of their own (XP Stage, XP
 *     Bonanza!, Growing Evil, Crazed Moneko, Growing Catfruit and the five old
 *     Growing maps) carry it there.
 *   - order WITHIN a group follows the Catamin Stages table or release order.
 *     The order OF the groups is the app's own: Catfruit first, matching the
 *     category's name, then by type much as the Catamin Stages table runs (XP,
 *     Cat Ticket, Crazed, Manic, Cyclone, Advent; it lists Growing Evil between
 *     Cat Ticket and Crazed and omits the Growing maps).
 * Group by group:
 *   - Catfruit: all seven pages are in Category:Catfruit Stages, Growing Evil
 *     included (it drops Aku Seeds, which the wiki still files as Catfruit).
 *     The two playable maps first, Growing Catfruit then Growing Evil, then the
 *     five Growing maps Growing Catfruit replaced in 15.2 (RETIRED, game-id
 *     order). Listing Growing Evil after them left the one live map stranded
 *     below five crossed-out tiles, where it read as part of the retired block.
 *   - XP: Category:XP Guerrilla Stages. Catamin Stages table order, which runs
 *     easiest first (XP Stage Easy-Insane, Megablitz Insane, Colosseum Deadly,
 *     Merciless XP!, then XP Bonanza!, "even more XP than other XP stages").
 *   - Cat Ticket: Category:Cat Ticket Stages, which holds Facing Danger too.
 *     Table order: Hard, Expert, Deadly.
 *   - Crazed: Category:Crazed Cat Stages, whose pages number themselves "first"
 *     to "ninth" in Cat/Tank/Axe/Gross/Cow/Bird/Fish/Lizard/Titan order, and
 *     exactly the nine under Template:Crazed's "Crazed Stages" header.
 *   - Manic: the nine "X Maniac" pages sit in Category:Crazed Cat Stages as well
 *     (plus Awakening Stages), as the Deadly follow-ups that award each Crazed
 *     Cat's true form. The wiki names the set "Manic Cats" / "manic stages"
 *     (Category:Crazed Cat Stages, Crazed Cats (origin)), the game's own word for
 *     those true forms (Manic Mohawk Cat, ...), so the group says Manic while the
 *     maps keep the game's "X Maniac". Same canonical order as Crazed.
 *   - Cyclone: Category:Cyclone Stages, in release order, which each page states
 *     ("the first" ... "the 11th Cyclone Stage"; added 2.2.3 ... 10.8).
 *   - Advent: Category:Advent Stages, in release order (added 4.7 ... 9.2), the
 *     same order as the wiki's Tier 1 Advent table.
 *   - Special: Crazed Moneko. It is NOT one of the Crazed stages: it is not in
 *     Category:Crazed Cat Stages (it has Category:Crazed Moneko), Template:Crazed
 *     files it under "Other Stages" beside Clan of the Maniacs, Crazed Cats
 *     (origin) counts "every Crazed Cat Stage (excluding Crazed Moneko)", and
 *     its own page calls it "a set of special stages". The owner asked for the
 *     special ones to get a group of their own (2026-12-11), hence the name.
 *     Placed after Manic, where the navbox puts it.
 * This is not a catch-all: every map has a reasoned home. New Catamin maps arrive
 * roughly monthly, and the check in groupSubChapters ABORTS when a sub-chapter is
 * in no group or two, a group names a map that isn't a sub-chapter, or a pinned
 * name no longer matches (renamed, or the id re-used): a new map is a
 * classification decision, made from its wiki category, never a silent default.
 */
const CATAMIN_GROUPS = [
  {
    key: 'catfruit',
    name: 'Catfruit Stages',
    maps: [
      [1422, 'Growing Catfruit'],
      [14051, 'Growing Evil'],
      [14000, 'Growing Yellow'],
      [14001, 'Growing Blue'],
      [14002, 'Growing Red'],
      [14003, 'Growing Purple'],
      [14004, 'Growing Green'],
    ],
  },
  {
    key: 'xp',
    name: 'XP Stages',
    maps: [
      [14011, 'XP Stage'],
      [14010, 'XP Megablitz!'],
      [14009, 'XP Colosseum'],
      [14008, 'Merciless XP!'],
      [14050, 'XP Bonanza!'],
    ],
  },
  {
    key: 'ticket',
    name: 'Cat Ticket Stages',
    maps: [
      [14007, 'Cat Ticket Chance!'],
      [14006, 'Siege of Hippoe!'],
      [14005, 'Facing Danger'],
    ],
  },
  {
    key: 'crazed',
    name: 'Crazed Stages',
    maps: [
      [14024, 'The Crazed Cat'],
      [14025, 'The Crazed Tank'],
      [14026, 'The Crazed Axe'],
      [14027, 'The Crazed Gross'],
      [14028, 'The Crazed Cow'],
      [14029, 'The Crazed Bird'],
      [14030, 'The Crazed Fish'],
      [14031, 'The Crazed Lizard'],
      [14032, 'The Crazed Titan'],
    ],
  },
  {
    key: 'manic',
    name: 'Manic Stages',
    maps: [
      [14040, 'Cat Maniac'],
      [14041, 'Tank Maniac'],
      [14042, 'Axe Maniac'],
      [14043, 'Gross Maniac'],
      [14044, 'Cow Maniac'],
      [14045, 'Bird Maniac'],
      [14046, 'Fish Maniac'],
      [14047, 'Lizard Maniac'],
      [14048, 'Titan Maniac'],
    ],
  },
  {
    key: 'special',
    name: 'Special Stages',
    maps: [[14034, 'Crazed Moneko']],
  },
  {
    key: 'cyclone',
    name: 'Cyclone Stages',
    maps: [
      [14018, 'Crimson Catastrophe'],
      [14019, 'Heaven of Darkness'],
      [14020, 'Peerless'],
      [14021, 'Wrath of Heaven'],
      [14022, 'Sweet Irony'],
      [14023, 'Dimension of Despair'],
      [14035, 'Red Sky at Morning'],
      [14036, 'The Rolling Dead'],
      [14049, 'The 2nd Dimension'],
      [14037, 'Typhoon Nemo'],
      [14038, 'The Great Diablo'],
    ],
  },
  {
    key: 'advent',
    name: 'Advent Stages',
    maps: [
      [14012, 'Clionel Ascendant'],
      [14013, 'River Styx'],
      [14014, "Queen's Coronation"],
      [14015, 'Dead on Debut'],
      [14016, "King Wahwah's Revenge"],
      [14017, 'Deeply Dreaming'],
      [14033, 'Blue Impact'],
      [14039, 'Bottom of the Swamp'],
    ],
  },
]

/** Group tables a CATEGORIES entry can name in `groups`. */
const GROUP_TABLES = { CATAMIN_GROUPS }

const hasCJK = (s) => /[　-鿿＀-￯]/.test(s)

/** The wiki names not-yet-localized sub-chapters "ZL 33", "ZL 34", … */
const isPlaceholderName = (s) => /^ZL\s*\d+$/i.test(s.trim())

async function text(url) {
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`Fetch failed ${res.status}: ${url}`)
  return res.text()
}

async function wikiSource(title) {
  const url =
    `${WIKI}/w/api.php?action=query&format=json&prop=revisions&rvprop=content&rvslots=main` +
    `&titles=${encodeURIComponent(title)}`
  const json = JSON.parse(await text(url))
  const page = Object.values(json.query.pages)[0]
  const content = page?.revisions?.[0]?.slots?.main?.['*']
  if (!content) throw new Error(`No wikitext for ${title}`)
  return content
}

// ---- BCData: the game's own map names ------------------------------------

console.log('Fetching Map_Name.csv from BCData...')
const names = new Map()
for (const line of (await text(`${BASE}/resLocal/Map_Name.csv`)).split('\n')) {
  if (!line.trim()) continue
  const [id, name] = line.split('|')
  names.set(Number(id), (name ?? '').replace(/\r$/, '').trim())
}
console.log(`  ${names.size} map names`)

// ---- Wiki: the Zero Legends tail + crown limits ---------------------------

console.log('Fetching Zero Legends sub-chapters from the wiki...')
const legendWikitext = await wikiSource('Legend Stages')
// The ZL section starts at the collapsible whose id is Legend_story_0; SoL and
// UL live in transcluded sub-pages, so everything after it is Zero Legends.
const zlStart = legendWikitext.indexOf('Legend_story_0')
if (zlStart < 0) throw new Error('Could not locate the Zero Legends section on Legend Stages')

// Each sub-chapter is a level-4 heading; its body carries a {{Nc}} crown marker.
const zlWiki = new Map()
const SUB_CHAPTER_RE =
  /====\s*Sub-chapter\s+(\d+):\s*\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*====([\s\S]*?)(?=====\s*Sub-chapter|$)/g
for (const m of legendWikitext.slice(zlStart).matchAll(SUB_CHAPTER_RE)) {
  const n = Number(m[1])
  const name = m[2].trim()
  const crown = m[3].match(/\{\{(\d)c\}\}/)
  if (!crown) throw new Error(`ZL sub-chapter ${n} (${name}) has no {{Nc}} crown marker`)
  zlWiki.set(n, { name, maxStars: Number(crown[1]) })
}
if (zlWiki.size === 0) throw new Error('Parsed zero ZL sub-chapters — the wiki layout changed')
console.log(`  ${zlWiki.size} ZL sub-chapters on the wiki`)

// ---- Merge ----------------------------------------------------------------

// Same normalisation the strategy join uses: curly vs ASCII apostrophes and
// case differ between BCData and the wiki without being different names.
const norm = (s) => s.replace(/[‘’]/g, "'").toLowerCase().trim()
const zlNameDiffs = []

function zlSubChapters() {
  const out = []
  for (const [n, wiki] of [...zlWiki].sort((a, b) => a[0] - b[0])) {
    const mapId = ZL_BASE_ID + n - 1
    const bcName = names.get(mapId)
    // A (旧) name would read as untranslated below and quietly fall back to the
    // wiki's name, listing a removed sub-chapter as live. Make it a decision.
    if (bcName && RETIRED_MARK.test(bcName)) {
      throw new Error(`ZL map ${mapId} is "${bcName}" in Map_Name.csv (retired?) — decide, then handle it like RETIRED`)
    }
    // Untranslated on both sides = not in the EN release yet.
    const wikiReady = !isPlaceholderName(wiki.name) && !hasCJK(wiki.name)
    if (!wikiReady) {
      console.log(`  skipping ZL ${n} "${wiki.name}" — not localized yet`)
      continue
    }
    const name = bcName && !hasCJK(bcName) ? bcName : wiki.name
    if (bcName && !hasCJK(bcName) && norm(bcName) !== norm(wiki.name))
      zlNameDiffs.push(`ZL ${n}: BCData "${bcName}" vs wiki "${wiki.name}"`)
    out.push({
      id: `zl_${mapId}`,
      mapId,
      name,
      maxStars: wiki.maxStars,
      ...(bcName ? {} : { nameSource: 'wiki' }),
    })
  }
  return out
}

const retiredSeen = new Set()
const warnings = []

/** An EXTRA_MAPS sub-chapter, after checking Map_Name still names it as pinned. */
function extraSubChapter(cat, mapId) {
  const extra = EXTRA_MAPS[mapId]
  if (!extra) throw new Error(`${cat.key} lists extra map ${mapId}, which has no EXTRA_MAPS entry`)
  if (cat.ranges.some(([lo, hi]) => mapId >= lo && mapId <= hi)) {
    throw new Error(`extra map ${mapId} is inside ${cat.key}'s own range — list it there instead`)
  }
  const name = names.get(mapId)
  if (name !== extra.name) {
    throw new Error(
      `EXTRA_MAPS ${mapId} is "${name ?? '(absent)'}" in Map_Name.csv, expected "${extra.name}" — ` +
        `re-check the id before listing it under ${cat.key}`,
    )
  }
  return { id: `${cat.key}_${mapId}`, mapId, name, maxStars: extra.maxStars }
}

/** A RETIRED sub-chapter: the established name, asserted against Map_Name. */
function retiredSubChapter(cat, mapId) {
  const r = RETIRED[mapId]
  const raw = names.get(mapId)
  if (raw === undefined || raw === '') {
    // Dropped from Map_Name entirely: nothing to contradict the table, and the
    // id still keys saved rows, so keep it — but say so.
    warnings.push(`RETIRED map ${mapId} "${r.name}" is no longer in Map_Name.csv; kept from the RETIRED table`)
  } else {
    if (!RETIRED_MARK.test(raw)) {
      throw new Error(
        `RETIRED map ${mapId} is "${raw}" in Map_Name.csv, no longer marked (旧) — restored or re-used? ` +
          `Re-check before listing it as retired`,
      )
    }
    const stripped = raw.replace(RETIRED_MARK, '')
    if (stripped !== r.name) {
      throw new Error(`RETIRED map ${mapId}: Map_Name gives "${stripped}" once (旧) is stripped, expected "${r.name}"`)
    }
  }
  retiredSeen.add(mapId)
  return {
    id: `${cat.key}_${mapId}`,
    mapId,
    name: r.name,
    maxStars: r.maxStars,
    retired: { since: r.since, ...(r.replacedBy ? { replacedBy: r.replacedBy } : {}) },
  }
}

/**
 * A category's display groups (CATEGORIES `groups` names a GROUP_TABLES entry),
 * resolved to sub-chapter ids. Aborts unless every sub-chapter lands in exactly
 * one group, every listed map is one of this category's sub-chapters, and every
 * pinned name still matches: see CATAMIN_GROUPS for why each rule exists.
 */
function groupSubChapters(cat, subChapters) {
  const table = GROUP_TABLES[cat.groups]
  if (!table) throw new Error(`${cat.key} names group table "${cat.groups}", which GROUP_TABLES doesn't have`)
  const byMap = new Map(subChapters.map((s) => [s.mapId, s]))
  const placedIn = new Map() // mapId -> group key
  const keys = new Set()
  const problems = []
  const groups = table.map((g) => {
    if (keys.has(g.key)) problems.push(`group key "${g.key}" is used twice`)
    keys.add(g.key)
    if (!g.maps.length) problems.push(`group "${g.key}" is empty`)
    const ids = []
    for (const [mapId, pinned] of g.maps) {
      const s = byMap.get(mapId)
      if (!s) {
        problems.push(`group "${g.key}" lists map ${mapId} "${pinned}", which is not a ${cat.key} sub-chapter (dropped from Map_Name?)`)
        continue
      }
      if (placedIn.has(mapId)) {
        problems.push(`${s.id} "${s.name}" is listed twice (in "${placedIn.get(mapId)}" and "${g.key}")`)
        continue
      }
      if (s.name !== pinned) {
        problems.push(
          `group "${g.key}" pins map ${mapId} as "${pinned}", but it is "${s.name}" now (renamed, or the id re-used?): ` +
            're-check its wiki category before updating the pin',
        )
      }
      placedIn.set(mapId, g.key)
      ids.push(s.id)
    }
    return { key: g.key, name: g.name, ids }
  })
  for (const s of subChapters) {
    if (!placedIn.has(s.mapId)) {
      problems.push(
        `${s.id} "${s.name}" is in no group: classify it by its wiki category (see ${cat.groups}) and add it there`,
      )
    }
  }
  if (problems.length) throw new Error(`${cat.key} display groups are out of date:\n  ${problems.join('\n  ')}`)
  return groups
}

const categories = CATEGORIES.map((cat) => {
  if (cat.key === 'zl') {
    const subChapters = zlSubChapters()
    // Crowns vary here, so the category ceiling is just the widest one — the UI
    // reads maxStars off each sub-chapter.
    const maxStars = Math.max(...subChapters.map((s) => s.maxStars))
    return { key: cat.key, name: cat.name, maxStars, subChapters }
  }
  const subChapters = (cat.extraMaps ?? []).map((id) => extraSubChapter(cat, id))
  for (const [lo, hi] of cat.ranges) {
    for (let id = lo; id <= hi; id++) {
      if (RETIRED[id]) {
        subChapters.push(retiredSubChapter(cat, id))
        continue
      }
      const name = names.get(id)
      // Without this, hasCJK below would drop a newly retired map without a word.
      if (name && RETIRED_MARK.test(name)) {
        throw new Error(
          `${cat.key} map ${id} is "${name}" in Map_Name.csv (retired?) but not in RETIRED — saved clears ` +
            `may key on ${cat.key}_${id}; decide, and add it to RETIRED if PONOS removed it`,
        )
      }
      if (!name || hasCJK(name)) continue // absent or untranslated
      const sub = { id: `${cat.key}_${id}`, mapId: id, name, maxStars: cat.maxStars }
      if (cat.overlayOn) {
        const target = ZOMBIE_OVERLAY[id]
        if (!target) throw new Error(`No overlay target for ${cat.key} map ${id} (${name})`)
        sub.overlayOf = target
      }
      subChapters.push(sub)
    }
  }
  return {
    key: cat.key,
    name: cat.name,
    maxStars: cat.maxStars,
    ...(cat.overlayOn ? { overlayOn: cat.overlayOn } : {}),
    ...(cat.groupUnder ? { groupUnder: cat.groupUnder } : {}),
    subChapters,
    // After subChapters, so the field is a pure addition to the emitted JSON.
    ...(cat.groups ? { groups: groupSubChapters(cat, subChapters) } : {}),
  }
}).filter((c) => c.subChapters.length > 0)

// ---- Checks on the merged list ----------------------------------------------

const allSubs = categories.flatMap((c) => c.subChapters)
const subById = new Map()
for (const s of allSubs) {
  if (subById.has(s.id)) throw new Error(`duplicate sub-chapter id ${s.id}`)
  subById.set(s.id, s)
}
for (const id of Object.keys(RETIRED).map(Number)) {
  if (!retiredSeen.has(id)) throw new Error(`RETIRED map ${id} is not inside any category's range — it would vanish`)
}
for (const s of allSubs.filter((x) => x.retired?.replacedBy)) {
  const to = subById.get(s.retired.replacedBy)
  if (!to) throw new Error(`${s.id} is replacedBy ${s.retired.replacedBy}, which is not in stages.json`)
  if (to.retired) throw new Error(`${s.id} is replacedBy ${to.id}, which is itself retired`)
}

// Crowns, against the game's own file. BCData's Map_option.csv has a per-map
// crown count (column 星解放), and it is the authority:
//   - Every category except ZL writes its crowns down (the per-category count,
//     EXTRA_MAPS, RETIRED), and a hardcoded count is exactly how Zero Legends
//     once drew crowns nobody could earn, so any disagreement aborts.
//   - Zero Legends reads its crowns off the wiki, which updates them by hand and
//     lags: at 16.0 the Legend Stages page gave #14-#17 one crown where the game
//     gives two (and its own Secluded Cavy Island page disagreed with it). So the
//     game's count wins, and every difference is printed to keep the lag visible.
//     A ZL map with no row at all keeps the wiki's count.
const zlCrownsFromGame = []
{
  const rows = (await text(`${BASE}/DataLocal/Map_option.csv`)).split('\n').map((l) => l.replace(/\r$/, '').split(','))
  const col = rows[0].indexOf('星解放')
  if (col < 0) throw new Error('Map_option.csv has no 星解放 (crown count) column — the layout changed')
  const crowns = new Map(rows.slice(1).filter((r) => r.length > col).map((r) => [Number(r[0]), Number(r[col])]))
  const off = []
  let checked = 0
  for (const cat of categories) {
    for (const s of cat.subChapters) {
      const game = crowns.get(s.mapId)
      if (cat.key === 'zl') {
        if (game === undefined) {
          console.log(`  ${s.id} "${s.name}" has no Map_option.csv row; keeping the wiki's ${s.maxStars}`)
          continue
        }
        if (!Number.isInteger(game) || game < 1 || game > 4) {
          throw new Error(`Map_option.csv gives ${s.id} ${game} crowns — the column moved?`)
        }
        if (game !== s.maxStars) {
          zlCrownsFromGame.push(`${s.id} "${s.name}": wiki ${s.maxStars}, game ${game}`)
          s.maxStars = game
        }
      } else if (game !== s.maxStars) {
        off.push(`${s.id} "${s.name}": we say ${s.maxStars}, Map_option.csv says ${game ?? '(no row)'}`)
      }
      checked++
    }
    if (cat.key === 'zl') cat.maxStars = Math.max(...cat.subChapters.map((s) => s.maxStars))
  }
  if (off.length) throw new Error(`crown counts disagree with Map_option.csv:\n  ${off.join('\n  ')}`)
  console.log(`  crowns re-checked against Map_option.csv (${checked} sub-chapters)`)
  if (zlCrownsFromGame.length) {
    console.log(`  ZL crowns taken from the game where the wiki lags (${zlCrownsFromGame.length}):`)
    for (const line of zlCrownsFromGame) console.log(`    ${line}`)
  }
}

await mkdir(OUT_DIR, { recursive: true })
await writeFile(
  path.join(OUT_DIR, 'stages.json'),
  JSON.stringify(
    {
      source: `${BASE}/resLocal/Map_Name.csv + ${WIKI}/wiki/Legend_Stages`,
      categories,
    },
    null,
    1,
  ),
)

const subChapterCount = categories.reduce((n, c) => n + c.subChapters.length, 0)
const fromWiki = categories.flatMap((c) => c.subChapters).filter((s) => s.nameSource === 'wiki')
const retiredSubs = allSubs.filter((s) => s.retired)
const extraSubs = categories.flatMap((c) => (c.subChapters ?? []).filter((s) => EXTRA_MAPS[s.mapId]))

await updateMeta('stages', {
  source: `${BCDATA_LABEL} resLocal/Map_Name.csv (names) + DataLocal/Map_option.csv (crowns) + battlecats.miraheze.org Legend Stages (ZL names BCData lacks, ZL crown cross-check)`,
  fetchedAt: new Date().toISOString(),
  subChapterCount,
  activeSubChapterCount: subChapterCount - retiredSubs.length,
  retiredSubChapters: retiredSubs.length,
  wikiSourcedSubChapters: fromWiki.length,
  note:
    'Crowns are per sub-chapter. Where BCData and the wiki both name a ZL sub-chapter, the names are cross-checked. ' +
    'Retired sub-chapters (RETIRED table: Growing Yellow-Green, growing_14000-14004, removed in 15.2) stay listed under ' +
    'their old ids with a `retired` marker, since saved clears key on them; Growing Catfruit, their replacement, is ' +
    'event map 1422, listed first under growing via EXTRA_MAPS. Every crown count is re-checked against BCData ' +
    'DataLocal/Map_option.csv on every run: a mismatch aborts, except in Zero Legends, where the wiki lags and the ' +
    `game's count wins (${zlCrownsFromGame.length} this run: ${zlCrownsFromGame.map((l) => l.split(' ')[0]).join(', ') || 'none'}). The growing` +
    ' category also carries display-only `groups` (CATAMIN_GROUPS, placed ' +
    'by each map\'s wiki stage-type category); every growing sub-chapter must be in exactly one group or the run aborts.',
})

for (const c of categories) {
  const crowns = [...new Set(c.subChapters.map((s) => s.maxStars))].sort()
  const retiredHere = c.subChapters.filter((s) => s.retired).length
  console.log(
    `  ${c.name}: ${c.subChapters.length} (crowns: ${crowns.join('/')})${retiredHere ? `, ${retiredHere} retired` : ''}`,
  )
  if (c.groups) console.log(`    grouped: ${c.groups.map((g) => `${g.name} ${g.ids.length}`).join(', ')}`)
}
if (extraSubs.length) {
  console.log('\nListed from outside their category range (EXTRA_MAPS):')
  for (const s of extraSubs) console.log(`  ${s.id}  ${s.name}`)
}
if (retiredSubs.length) {
  console.log('\nRetired, kept under their established ids (RETIRED):')
  for (const s of retiredSubs) {
    console.log(`  ${s.id}  ${s.name}  (since ${s.retired.since}${s.retired.replacedBy ? `, replaced by ${s.retired.replacedBy}` : ''})`)
  }
}
for (const w of warnings) console.log(`\nWARNING: ${w}`)
if (fromWiki.length) {
  console.log(`\nName from the wiki (BCData ${BCDATA_VERSION} doesn't have them):`)
  for (const s of fromWiki) console.log(`  ${s.id}  ${s.name}`)
}
if (zlNameDiffs.length) {
  console.log('\nZL names that differ between BCData and the wiki (BCData used):')
  for (const d of zlNameDiffs) console.log(`  ${d}`)
}
// Anything translated just past a fixed range is probably new content.
const past = []
for (const cat of CATEGORIES.filter((c) => c.key !== 'zl')) {
  const hi = cat.ranges[cat.ranges.length - 1][1]
  for (let id = hi + 1; id <= hi + 20; id++) {
    const name = names.get(id)
    if (name && !hasCJK(name)) past.push(`${cat.key}: map ${id} "${name}"`)
  }
}
if (past.length) {
  console.log('\nTranslated maps just past a tracked range (not tracked — new content?):')
  for (const p of past) console.log(`  ${p}`)
}
console.log(`\nWrote stages.json (${subChapterCount} sub-chapters) to ${OUT_DIR}`)
