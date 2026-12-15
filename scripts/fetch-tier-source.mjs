/**
 * Refreshes scripts/tier-list-source.json from xskull's live tier list.
 *
 *   node scripts/fetch-tier-source.mjs && node scripts/fetch-tier-data.mjs
 *
 * The page IS scrapable after all. It's Google Sites, so the tier GRAPHIC is
 * image-only, but the page also serves a plain-HTML "Text Version" block, one
 * line per tier:
 *     [SSS]: Dark Lunos, Lunos
 *     [SS]: Luna, Cosmo (UF), ...
 * (The July note said "JS-rendered, not machine-scrapable"; that was wrong.
 * Corrected 2026-12-11.)
 *
 * This script only TRANSCRIBES: names stay exactly as the page writes them,
 * except that curly apostrophes become ASCII to match the alias keys in
 * fetch-tier-data.mjs. Resolving names to cat ids stays in fetch-tier-data.mjs,
 * which drops and reports, never guesses. Anything that doesn't look like the
 * expected 23-tier block aborts, so a layout change can't leave a partial list.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const URL = 'https://www.battlecatstierlist.com/current-tier-list'
const here = dirname(fileURLToPath(import.meta.url))
const OUT = join(here, 'tier-list-source.json')

// Must match TIER_ORDER in fetch-tier-data.mjs.
const TIERS = ['SSS', 'SS', 'S+', 'S', 'S-', 'A+', 'A', 'A-', 'B+', 'B', 'B-',
  'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E+', 'E', 'E-', 'F+', 'F', 'F-']

const res = await fetch(URL, { headers: { 'User-Agent': 'battlecats-companion data pipeline' } })
if (!res.ok) throw new Error(`${URL}: HTTP ${res.status}`)
const text = (await res.text())
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|li|h\d|span)>/gi, '$&\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&#39;|&rsquo;|&#8217;/g, '’')
  .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')

const start = text.indexOf('Text Version')
if (start < 0) throw new Error('No "Text Version" block on the page; the layout changed, so re-check by hand')
const ascii = (s) => s.replace(/[‘’]/g, "'").trim()

const tiers = {}
for (const line of text.slice(start).split('\n')) {
  const m = line.trim().match(/^\[([A-F]|S{1,3})([+-]?)\]:\s*(.*)$/)
  if (!m) continue
  const tier = m[1] + m[2]
  if (tiers[tier]) throw new Error(`Tier ${tier} appears twice`)
  const names = m[3].split(',').map(ascii).filter(Boolean)
  if (!names.length) throw new Error(`Tier ${tier} is empty`)
  tiers[tier] = names
}
const got = Object.keys(tiers)
if (got.join() !== TIERS.join())
  throw new Error(`Expected tiers ${TIERS.join(' ')}, got ${got.join(' ')}`)

// The page's own change log, kept for review (it's undated, so it can't be diffed by date).
const logStart = text.indexOf('Placement Change Log')
const changeLog = logStart >= 0 && logStart < start
  ? text.slice(logStart + 'Placement Change Log'.length, start).split('\n').map(ascii).filter(Boolean)
  : []

const prev = JSON.parse(readFileSync(OUT, 'utf8'))
const prevNames = new Set(Object.values(prev.tiers).flat())
const nowNames = new Set(Object.values(tiers).flat())

writeFileSync(OUT, JSON.stringify({
  source: 'battlecatstierlist.com/current-tier-list',
  author: 'xskull (The Battle Cats Tier List)',
  url: URL,
  fetchedOn: new Date().toISOString().slice(0, 10),
  note: "Raw uber/legend tier placements from the page's \"Text Version\" block, scraped by scripts/fetch-tier-source.mjs. Names are the page's community short names (curly apostrophes made ASCII); (UF)=Ultra Form placement, (UT)=Ultra Talent placement, unmarked=base gacha form. fetch-tier-data.mjs resolves them to cat ids via cats.json + aliases and reports anything unmatched.",
  changeLog,
  tiers,
}, null, 2) + '\n')

const total = [...nowNames].length
console.log(`${got.length} tiers, ${total} placements → ${OUT}`)
console.log(`  new since last copy: ${[...nowNames].filter((n) => !prevNames.has(n)).join(', ') || '(none)'}`)
console.log(`  gone since last copy: ${[...prevNames].filter((n) => !nowNames.has(n)).join(', ') || '(none)'}`)
