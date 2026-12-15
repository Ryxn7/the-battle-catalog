// Builds pools.json — which gacha set (pool) each Uber/Legend Rare belongs to,
// so the Collection and Talents tabs can group the 333 Ubers by family.
//
// Run:  node scripts/fetch-pool-data.mjs
//
// Sourcing: the wiki's Category:Gacha Event has 156 pages, but most are NOT
// families — mega-banners (EPICFEST, UBERFEST, Best of the Best, the Selections)
// deliberately mix Ubers from every set, so including them would mis-assign
// nearly everyone. The set list below is therefore curated to the real families
// (the 11 permanent Uber sets, plus seasonal sets and collabs, each of which is
// a genuine family). MEMBERSHIP is parsed from each wiki page's own
// {{GachaDescription|…}} list under its "Uber Super Rare" heading — not guessed.
// A cat's first matching pool wins (families don't meaningfully overlap).

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'

import { DATA_DIR as OUT_DIR, updateMeta } from './lib/bcdata.mjs'
const WIKI = 'https://battlecats.miraheze.org'

// [wiki page title, display pool name]. Order drives display order.
const SETS = [
  // The 11 permanent Uber Rare families
  ['Tales of the Nekoluga (Gacha Event)', 'Tales of the Nekoluga'],
  ['THE DYNAMITES (Gacha Event)', 'The Dynamites'],
  ['Cyber Academy Galaxy Gals (Gacha Event)', 'Galaxy Gals'],
  ['Lords of Destruction DRAGON EMPERORS (Gacha Event)', 'Dragon Emperors'],
  ['Sengoku Wargods Vajiras (Gacha Event)', 'Sengoku Wargods'],
  ['Ancient Heroes ULTRA SOULS (Gacha Event)', 'Ancient Heroes'],
  ['Frontline Assault IRON LEGION (Gacha Event)', 'Iron Legion'],
  ["Nature's Guardians ELEMENTAL PIXIES (Gacha Event)", 'Elemental Pixies'],
  ['Girls & Monsters: Angels of Terror (Gacha Event)', 'Girls & Monsters'],
  ['Justice Strikes Back! Dark Heroes (Gacha Event)', 'Dark Heroes'],
  ['The Almighties The Majestic Zeus (Gacha Event)', 'The Almighties'],
  // Seasonal / recurring sets
  ['Gals of Summer Sunshine (Gacha Event)', 'Gals of Summer'],
  ['Gals of Summer Blue Ocean (Gacha Event)', 'Gals of Summer'],
  ['Xmas Gals (Gacha Event)', 'Xmas Gals'],
  ['Valentine Gals (Gacha Event)', 'Valentine Gals'],
  ['June Bride (Gacha Event)', 'June Bride'],
  ['June Bride of the Devil (Event Gacha)', 'June Bride'],
  ['Summer Break Cats (Event Gacha)', 'Summer Break Cats'],
  ['Summer Break Cats Paradise (Event Gacha)', 'Summer Break Cats'],
  ['Summer Break Cats Castaway (Event Gacha)', 'Summer Break Cats'],
  ['Nyanko Rangers (Event Gacha)', 'Nyanko Rangers'],
  ['Heartbeat Catcademy (Event Gacha)', 'Heartbeat Catcademy'],
  ['Lunar New Year (Event Gacha)', 'Lunar New Year'],
  ["Medal King's Palace (Event Gacha)", "Medal King's Palace"],
  ['Legend Capsules (Gacha Event)', 'Legend Capsules'],
  // Collaborations — each is its own family
  ['Neon Genesis Evangelion Collaboration Event/Gacha Drop', 'Evangelion'],
  ['Hatsune Miku Collaboration Event/Gacha Drop', 'Hatsune Miku'],
  ['Street Fighter Collaboration Event/Gacha Drop', 'Street Fighter'],
  ['Sonic the Hedgehog Collaboration Event/Gacha Drop', 'Sonic the Hedgehog'],
  ['Metal Slug Collaboration Event/Gacha Drop', 'Metal Slug'],
  ['Demon Slayer: Kimetsu no Yaiba Collaboration Event/Gacha Drop', 'Demon Slayer'],
  ['Puella Magi Madoka Magica Collaboration Event/Gacha Drop', 'Madoka Magica'],
  ['Ranma 1/2 Collaboration Event/Gacha Drop', 'Ranma ½'],
  ['Rurouni Kenshin Collaboration Event/Gacha Drop', 'Rurouni Kenshin'],
  ['Merc Storia Collaboration Event/Gacha Drop', 'Merc Storia'],
  ['Million Arthur Collaboration Event/Gacha Drop', 'Million Arthur'],
  ['Tower of Saviors Collaboration Event/Gacha Drop', 'Tower of Saviors'],
  ['Crash Fever Collaboration Event/Gacha Drop', 'Crash Fever'],
  ['Shoumetsu Toshi Collaboration Event/Gacha Drop', 'Shoumetsu Toshi'],
  ['Princess Punt Sweets Collaboration Event/Gacha Drop', 'Princess Punt Sweets'],
  ['Power Pro Baseball Collaboration Event/Gacha Drop', 'Power Pro Baseball'],
  ['Fate/Stay Night: Heaven\'s Feel Collaboration Event/Gacha Drop', 'Fate/Stay Night'],
  ['Bikkuriman Collaboration Event/Gacha Drop', 'Bikkuriman'],
  ['Gudetama Collaboration Event/Gacha Drop', 'Gudetama'],
  ['Survive! Mola Mola! Collaboration Event/Gacha Drop', 'Mola Mola'],
  ['Yurudrasil Collaboration Event/Gacha Drop', 'Yurudrasil'],
  ['Baki Hanma Collaboration Event/Event Gacha', 'Baki Hanma'],
  ['Pac-Man Collaboration Event/Event Gacha', 'Pac-Man'],

  // Mega-banners LAST, on purpose. These mix Ubers from every family, so they
  // must not claim anyone who already has a family above. Because assignment is
  // first-match-wins, only Ubers exclusive to these banners land here — which is
  // exactly right, since an Epicfest/Uberfest exclusive has no other family.
  ['EPICFEST (Gacha Event)', 'Epicfest Exclusive'],
  ['UBERFEST (Gacha Event)', 'Uberfest Exclusive'],
  ['SUPERFEST (Gacha Event)', 'Superfest Exclusive'],
  ['BUSTERFEST (Gacha Event)', 'Busterfest'],
  ['Colossus Busters (Gacha Event)', 'Colossus Busters'],
  ['RED BUSTERS (Gacha Event)', 'Red Busters'],
  ['METAL BUSTERS (Gacha Event)', 'Metal Busters'],
  ['WAVE BUSTERS (Gacha Event)', 'Wave Busters'],
  ['AIR BUSTERS (Gacha Event)', 'Air Busters'],
  ['Dynasty Fest (Gacha Event)', 'Dynasty Fest'],
  ['RoyalFest (Gacha Event)', 'RoyalFest'],
  ['NEO Best of the Best (Gacha Event)', 'NEO Best of the Best'],
  ['Best of the Best (Gacha Event)', 'Best of the Best'],
  ['Excellent 4 Selection (Gacha Event)', 'Excellent Selection'],
  ['Miracle 4 Selection (Gacha Event)', 'Miracle Selection'],
  ['Ultra 4 Selection (Gacha Event)', 'Ultra Selection'],
  ['Platinum Capsules (Gacha Event)', 'Platinum Capsules'],
]

async function fetchRaw(title) {
  const res = await fetch(`${WIKI}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}?action=raw`, {
    headers: { 'User-Agent': 'battlecats-companion data pipeline' },
  })
  if (!res.ok) return null
  return res.text()
}

/** Names listed in the {{GachaDescription|…}} following the Uber/Legend headings. */
function parseMembers(wikitext) {
  const names = new Set()
  // Each rarity heading is followed by its own GachaDescription block.
  const re = /--gacha-rarity-(ur|lr)\b[\s\S]*?\{\{GachaDescription\|([^}]*)\}\}/g
  let m
  while ((m = re.exec(wikitext)) !== null) {
    for (const part of m[2].split('|')) {
      const v = part.trim()
      if (!v) continue
      if (/^\d+(-\d+)?$/.test(v)) continue // rate/id tokens like "869-1"
      if (v.includes('=')) continue // named template params
      names.add(v)
    }
  }
  return [...names]
}

const cats = JSON.parse(await readFile(path.join(OUT_DIR, 'cats.json'), 'utf8'))
// name -> cat id (any form name; first form wins on collision)
const idByName = new Map()
for (const c of cats) {
  for (const f of c.forms) {
    const key = f.name.toLowerCase()
    if (!idByName.has(key)) idByName.set(key, c.id)
  }
}

const byCat = {}
const poolOrder = []
const unmatched = new Set()

for (const [title, pool] of SETS) {
  const raw = await fetchRaw(title)
  if (!raw) {
    console.warn(`  ! page not found: ${title}`)
    continue
  }
  if (!poolOrder.includes(pool)) poolOrder.push(pool)
  let hits = 0
  for (const name of parseMembers(raw)) {
    const id = idByName.get(name.toLowerCase())
    if (id === undefined) {
      unmatched.add(name)
      continue
    }
    if (byCat[id] === undefined) {
      byCat[id] = pool // first family wins
      hits++
    }
  }
  console.log(`  ${pool}: +${hits}`)
}

// Drop pools that ended up with no members (kept in SETS for future-proofing).
const assigned = new Set(Object.values(byCat))
const pools = poolOrder.filter((p) => assigned.has(p))

await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'pools.json'), JSON.stringify({ source: `${WIKI} Category:Gacha Event (curated family set list)`, pools, byCat }, null, 1))

await updateMeta('pools', {
  source: `${WIKI} Category:Gacha Event — curated family sets, membership parsed from each page`,
  fetchedAt: new Date().toISOString(),
  poolCount: pools.length,
  catsAssigned: Object.keys(byCat).length,
})

console.log(`\n${pools.length} pools, ${Object.keys(byCat).length} cats assigned`)
if (unmatched.size) console.log(`unmatched names (${unmatched.size}): ${[...unmatched].slice(0, 25).join(', ')}`)
