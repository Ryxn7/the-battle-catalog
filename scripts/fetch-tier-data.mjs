/**
 * Builds src/data/<GAME_VERSION>/tierList.json from scripts/tier-list-source.json
 * (xskull's uber/legend tier list, scraped from the page's "Text Version" block
 * by scripts/fetch-tier-source.mjs). Community short names are resolved to our cat ids via
 * cats.json form names + an alias map; anything unresolved is DROPPED and
 * REPORTED, never guessed (same discipline as the enemy-name resolver).
 *
 * (UF) = Ultra Form placement, (UT) = Ultra Talent placement, unmarked = base
 * gacha form. We keep all three per cat and compute a `best` tier; the roll
 * optimizer keys "worth a ticket" off the base placement, since UF/UT need
 * heavy investment you can't assume at pull time.
 *
 * Run: node scripts/fetch-tier-source.mjs && node scripts/fetch-tier-data.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { GAME_VERSION, updateMeta } from './lib/bcdata.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = JSON.parse(readFileSync(join(here, 'tier-list-source.json'), 'utf8'))
const cats = JSON.parse(readFileSync(join(here, '..', 'src', 'data', GAME_VERSION, 'cats.json'), 'utf8'))

const TIER_ORDER = [
  'SSS', 'SS', 'S+', 'S', 'S-', 'A+', 'A', 'A-', 'B+', 'B', 'B-',
  'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E+', 'E', 'E-', 'F+', 'F', 'F-',
]
const tierRank = (t) => TIER_ORDER.indexOf(t)
const better = (a, b) => (a == null ? b : b == null ? a : tierRank(a) <= tierRank(b) ? a : b)

const norm = (s) =>
  s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// Only Uber (UR) and Legend (LR) rares are on this list.
const pool = cats.filter((c) => c.rarity === 'UR' || c.rarity === 'LR')

// Index every form name → ids, and a full-cat "any form contains" helper.
const byExact = new Map() // normalized full form name -> Set(ids)
for (const c of pool) {
  for (const f of c.forms) {
    const k = norm(f.name)
    if (!byExact.has(k)) byExact.set(k, new Set())
    byExact.get(k).add(c.id)
  }
}
const substringMatches = (needle) => {
  const n = norm(needle)
  const ids = new Set()
  for (const c of pool) {
    if (c.forms.some((f) => norm(f.name).split(' ').includes(n) || norm(f.name).includes(n)))
      ids.add(c.id)
  }
  return [...ids]
}

/**
 * Manual disambiguation / aliases: community name -> our cat id.
 * Needed where a nickname is ambiguous (matches several cats) or absent from
 * our form names. Verified against the wiki. Keep top tiers (SSS..S) exact —
 * those drive the ticket optimizer.
 */
const ALIASES = {
  // SSS / SS — verified against cats.json form names (see build notes)
  Lunos: 837, // Lunos the Luminous
  'Dark Lunos': 859, // Lunos the Eclipsed
  Luna: 779, // Celestial Child Luna
  'Dark Luna': 787, // Netherworld Nymph Lunacia
  Balrog: 44, // Greater Balrog Cat (not 572 "Balrog CC")
  Izanagi: 731, // Daybreaker Izanagi (LR)
  'Dark Phono': 705, // King of Doom Phono
  Phonoa: 690, // King of Destiny Phonoa
  Ganesha: 272, // Almighty Ganesha
  Dioramos: 177,
  'Kasa Jizo': 137,
  Cosmo: 135, // Supernova Cosmo
  Kasli: 529, // Ritual Saint Kasli
  'Dark Kasli': 543, // Kasli, Daughter of Chaos
  // S+ / S
  Yukimura: 71, // Immortal Yukimura
  'Count Yukimura': 683,
  Keiji: 72, // Immortal Keiji (not 584 Xmas)
  Vigler: 431, // Detective Vigler (Butler Vigler = 693)
  Chronos: 439, // Almighty Chronos
  'Bride Chronos': 661, // Wedding Chronos
  Hades: 534, // Almighty Hades
  Saki: 533, // Bad Blaster Saki (Aquablaster Saki = 563)
  Vega: 682, // Lady of Deception Vega (573 = collab CC)
  Sirius: 686,
  Emma: 559,
  Trixi: 758,
  // A+ / A
  Aphrodite: 259, // Almighty Aphrodite
  Satoru: 617, // Devil Hunter Satoru
  'Rabbit Satoru': 699,
  Kenshin: 158, // Hellrider Kenshin
  'Springtime Kenshin': 330,
  Kaguya: 138, // Ultra Kaguya
  'Coast Kaguya': 614,
  Kanna: 607, // Fabled Adventure Girl Kanna
  'Coastal Kanna': 714,
  Gao: 269, // Mighty Lord Gao
  'Shadow Gao': 333, // Diabolic Gao
  Garu: 585, // Mighty Aegis Garu
  'Dark Garu': 609, // Dark Beastlord Garu
  Hanzo: 649, // Immortal Hanzo
  'Wedding Hanzo': 862, // Hanzo the Groom
  Issun: 692, // Issun Boshi
  Mekako: 195, // Mission Control Mekako
  Gravi: 569, // Gravolodon (431 = Gravicci/Vigler)
  Kalisa: 159, // Divine Kalisa
  Skanda: 811,
  Staal: 810,
  Koneko: 783,
  Aset: 723,
  Kaihime: 496, // Cleansing Flame Kaihime
  'Winter Kaihime': 777,
  // "Iz the Dancer" is read "Izu" in JP — community shortens it to Izu. Without
  // this, "Izu" falsely substring-matches "M-izu-nade" (Mizli). Verified via wiki.
  Izu: 641, // Iz the Dancer / Iz the Alluring Dancer
  'Dark Izu': 657, // Iz the Dancer of Grief / Iz the Lady of Mourning
  'Morta Launcher': 799, // Mighty Morta-Loncha / Grandiose Gunhauzer
  Bikiniluga: 564, // Summerluga / Bikinilan Pasalan / Fabulous Pasalan
  'Lovestruck Demon': 648, // Lovestruck Lesser/Greater Demon
  // B and below
  Vars: 85, // Dragon King Vars
  'Skull Vars': 570, // Skull Rider Vars
  "Li'l Valk": 435, // Wind Dancer Valkyrie
  "Li'l Valk Dark": 484, // Dark Rider Valkyrie
  Nurse: 143, // Joyful Nurse Cat
  Zeus: 257, // Almighty Zeus
  Tengu: 668, // Immortal Master Tengu
  Rei: 547, // Heavenly Herald Rei
  Deale: 357, // Jester Queen Deale
  Empress: 612, // Empress Cat
  Tomoe: 291, // Madoka collab (Tomoe Mami & Cat)
  Emperor: 586, // Emperor Cat (LR)
  'Music Thundia': 759, // Music Fest Thundia
  'Bride Balaluga': 711, // Betrothed Pasalan
  // Added 2026-12-11 (16.0 refresh), each checked on the wiki:
  // Jungle Gourmet Tomoe, 15.5.1, the only "Jungle … Tomoe".
  'Jungle Tomoe': 872,
  // Metal Maiden Koneko (15.6, BotB Milestone). Only two Koneko Ubers exist and
  // plain "Koneko" is 783, so the "Rockstar" variant is the metal one.
  'Rockstar Koneko': 873,
  // "Akane" became ambiguous when 869 Akane Tounji (Dynamites, 15.5) got its
  // name. The E- line is identical to the 2026-07-28 copy, which resolved it to
  // Akane Tendo (Ranma collab) before Tounji was in EN, and the page's change
  // log records no new Akane placement. So it's still Tendo.
  Akane: 597,
}

const placements = {} // catId -> { name, base, uf, ut, best }
const unresolved = []
const ambiguous = []

function resolve(rawName) {
  const variant = /\(UF\)/.test(rawName) ? 'uf' : /\(UT\)/.test(rawName) ? 'ut' : 'base'
  const name = rawName.replace(/\((UF|UT)\)/g, '').trim()

  let id = null
  if (name in ALIASES && ALIASES[name] != null) id = ALIASES[name]
  else {
    const exact = byExact.get(norm(name))
    if (exact && exact.size === 1) id = [...exact][0]
    else {
      const subs = substringMatches(name)
      if (subs.length === 1) id = subs[0]
      else if (subs.length > 1) ambiguous.push({ name, ids: subs })
    }
  }
  return { id, variant, name }
}

for (const [tier, names] of Object.entries(source.tiers)) {
  for (const raw of names) {
    const { id, variant, name } = resolve(raw)
    if (id == null) {
      if (!ambiguous.some((a) => a.name === name)) unresolved.push({ tier, name })
      continue
    }
    const cat = cats.find((c) => c.id === id)
    const p = (placements[id] ??= {
      name: cat.forms[cat.forms.length - 1].name,
      base: null,
      uf: null,
      ut: null,
      best: null,
    })
    p[variant] = better(p[variant], tier)
    p.best = better(p.best, tier)
  }
}

const out = {
  source: source.source,
  author: source.author,
  url: source.url,
  fetchedOn: source.fetchedOn,
  tierOrder: TIER_ORDER,
  count: Object.keys(placements).length,
  placements,
}

const outPath = join(here, '..', 'src', 'data', GAME_VERSION, 'tierList.json')
writeFileSync(outPath, JSON.stringify(out, null, 1) + '\n')

console.log(`Resolved ${out.count} cats -> ${outPath}`)
console.log(`\nAMBIGUOUS (need an alias, matched >1 cat): ${ambiguous.length}`)
for (const a of ambiguous)
  console.log(`  ${a.name}: ${a.ids.map((id) => `${id} "${cats.find((c) => c.id === id).forms.at(-1).name}"`).join(' | ')}`)
console.log(`\nUNRESOLVED (no match): ${unresolved.length}`)
for (const u of unresolved) console.log(`  [${u.tier}] ${u.name}`)

await updateMeta('tierList', {
  source: 'battlecatstierlist.com/current-tier-list (xskull)',
  fetchedAt: source.fetchedOn,
  resolved: out.count,
  dropped: unresolved.length + ambiguous.length,
  note: 'Uber/Legend tier placements, scraped from the page\'s "Text Version" block by scripts/fetch-tier-source.mjs into scripts/tier-list-source.json, then resolved to our cat ids here (alias map + drop-and-report, never guessed). Audit every name->id with scripts/review-tier-resolution.mjs; a short nickname can substring-collide (the old "Izu" -> Mizli bug). Refresh: node scripts/fetch-tier-source.mjs && node scripts/fetch-tier-data.mjs.',
})
