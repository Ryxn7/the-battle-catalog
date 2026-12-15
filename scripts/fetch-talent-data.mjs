// Fetches talent + Ultra Talent structure from the canonical game data files
// (fieryhenry/BCData) and emits talents.json + ultraTalents.json into
// src/data/<GAME_VERSION>/.
//
// Run:  node scripts/fetch-talent-data.mjs
//
// Sources (both are the game's own decrypted data, not fan interpretation):
//   DataLocal/SkillAcquisition.csv  — per-cat talent slots: ability id, max
//     level, a textID pointing at the description, and a `limit` flag that is
//     1 for Ultra Talents and 0 for regular ones (verified against cats known
//     to have Ultra Talents, e.g. id 34 = 5 regular + 3 ultra).
//   resLocal/SkillDescriptions.csv  — English talent descriptions by textID.
//   DataLocal/SkillLevel.csv        — NP cost curves by lvID; each SkillAcquisition
//     slot names its curve via LvID. npCostPerLevel[0] is the unlock cost
//     (level 0->1); npCostPerLevel[i] is the cost from level i to i+1.
//
// Version note: talent kits are keyed by the stable cat id, the same id the
// wiki roster uses, so this joins cleanly. Since the move to Forgejo, BCData's
// EN dump matches the game version (see scripts/lib/bcdata.mjs); a cat the
// roster has but BCData doesn't simply renders without a talent tree.

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { BCDATA_VERSION, BCDATA_LABEL, DATA_DIR as OUT_DIR, bcdataText as fetchText } from './lib/bcdata.mjs'

// The game reworded some talents in 16.0 without changing what they do. The app
// keeps its established names where they key the Pin Advisory Team score join
// (fetch-talent-priority SYNONYMS) and the optimizer's trait-lock badges, so the
// new wording maps back here, explicitly. Verified 2026-12-11 by diffing 15.4.1
// vs 16.0.0: same slot, same ability, only the text moved (170 "defensive power"
// -> "HP", 10 Warp Blocker, 2 Money Up).
//
// The one rename the app DID adopt: EN 16.0 renamed the Black trait to "Dark"
// (Dark Citadel, Dark Premonition), so "Target Enemy: Dark" stays "Attacks Dark"
// to match the app-wide label (TRAIT_LABEL.dark). The score source still says
// "Target Black"; fetch-talent-priority declares that pair as a synonym.
const LEGACY_ABILITY = { 'Immune to Warp': 'Warp Blocker', 'Extra Bounties': 'Money Up' }

// --- Derive a short talent name + type from the game's description text. ---
function describe(desc) {
  const first = desc.split('<br>')[0].trim()

  // Trait-targeting talents: `"Target Enemy: Red" will be added`.
  const trait = first.match(/Target Enemy: (\w+)/)
  if (trait) return { name: `Attacks ${trait[1]}`, type: 'special' }

  // Stat buffs are phrased "Unit's X will increase/decrease" (no quotes).
  const statBuffs = [
    // Defense Up raises HP; ≤15.x said "defensive power", 16.0 says "HP".
    [/defensive power|Unit's HP will increase/i, 'Defense Up', 'defense'],
    [/attack power will increase/i, 'Attack Up', 'offense'],
    [/movement speed/i, 'Speed Up', 'utility'],
    [/Knockback rate/i, 'Knockback Up', 'utility'],
    [/deploy Cost/i, 'Cost Down', 'utility'],
    [/recovery time/i, 'Recharge Up', 'utility'],
    [/attack frequency/i, 'Attack Rate Up', 'offense'],
  ]
  for (const [re, name, type] of statBuffs) if (re.test(first)) return { name, type }

  // Everything else names the ability, usually quoted:
  //   Gain the "Weaken" ability / Upgrade the "Freeze" ability: /
  //   Unlocks the "Resist Toxic" ability / Unlocks Sage Slayer ability.
  const quoted = first.match(/"([^"]+)"/)
  const unquoted = first.match(/(?:Unlocks|Gain|Upgrade[s]?|Powers up|Strengthens) (?:the )?(.+?)(?: ability| effect)/i)
  const raw = (quoted?.[1] ?? unquoted?.[1] ?? first).replace(/[:.]+$/, '').trim()
  const name = LEGACY_ABILITY[raw] ?? raw

  const type = classify(name, first)
  return { name, type }
}

function classify(name, desc) {
  const s = `${name} ${desc}`
  if (/Resist|Immun|Resistant|Blocker/i.test(s)) return 'resist'
  if (/Massive|Strong|Tough Vs|Slayer|Killer|Against Relic/i.test(s)) return 'special'
  if (/Weaken|Freeze|Slow|Knockback|Warp|Curse|Wave|Surge|Explosion|Savage|Soulstrike|Mini-/i.test(s))
    return 'special'
  if (/attack power|Strengthen|Critical|Base Destroyer|Barrier|Piercing|Only Attacks|Attack Rate/i.test(s))
    return 'offense'
  if (/Defense|Survive/i.test(s)) return 'defense'
  return 'utility'
}

console.log(`Fetching talent data from BCData ${BCDATA_VERSION}...`)
const [acqCsv, descCsv, lvlCsv] = await Promise.all([
  fetchText('DataLocal/SkillAcquisition.csv'),
  fetchText('resLocal/SkillDescriptions.csv'),
  fetchText('DataLocal/SkillLevel.csv'),
])

// lvID -> [cost to reach lv1, cost lv1->2, ...]. Trailing empty cells dropped.
const costCurves = new Map()
for (const line of lvlCsv.split('\n').slice(1)) {
  if (!line.trim()) continue
  const cells = line.split(',')
  const lvId = Number(cells[0])
  const costs = cells.slice(1).map((c) => c.trim()).filter((c) => c !== '').map(Number)
  costCurves.set(lvId, costs)
}

// textID -> { name, type, description }
const descriptions = new Map()
for (const line of descCsv.split('\n').slice(1)) {
  const [id, text] = line.split('|')
  if (!id || text == null) continue
  const clean = text.replace(/\r$/, '').trim()
  const { name, type } = describe(clean)
  descriptions.set(Number(id), { name, type, description: clean.replace(/<br>/g, ' ') })
}

const SLOT_STRIDE = 14
const SLOT_BASE = 2
const talents = {} // catId -> [{ slot, name, type, maxLevel, description }]
const ultraTalents = {} // catId -> same
let limitValues = new Set()

for (const line of acqCsv.split('\n').slice(1)) {
  if (!line.trim()) continue
  const f = line.split(',')
  const catId = Number(f[0])
  const reg = []
  const ult = []
  for (let s = 0; s < 8; s++) {
    const base = SLOT_BASE + s * SLOT_STRIDE
    const abilityId = Number(f[base])
    if (!abilityId) continue
    const maxLevelRaw = Number(f[base + 1])
    const textId = Number(f[base + 10])
    const lvId = Number(f[base + 11])
    const limit = Number(f[base + 13])
    limitValues.add(limit)
    const maxLevel = maxLevelRaw === 0 ? 1 : maxLevelRaw // immune-style talents encode 0 => single level
    const curve = costCurves.get(lvId) ?? []
    const meta = descriptions.get(textId) ?? { name: `Talent ${abilityId}`, type: 'utility', description: '' }
    const talent = {
      id: s, // slot index 0..7 — stable integer id within a cat, matches user_talents.talent_id
      name: meta.name,
      type: meta.type,
      maxLevel,
      npCostPerLevel: curve.slice(0, maxLevel), // NP to reach each level; [0] = unlock
      description: meta.description,
    }
    ;(limit === 1 ? ult : reg).push(talent)
  }
  if (reg.length) talents[catId] = reg
  if (ult.length) ultraTalents[catId] = ult
}

await mkdir(OUT_DIR, { recursive: true })
await writeFile(path.join(OUT_DIR, 'talents.json'), JSON.stringify(talents, null, 1))
await writeFile(path.join(OUT_DIR, 'ultraTalents.json'), JSON.stringify(ultraTalents, null, 1))

// Fold talent provenance into the existing meta.json.
const metaPath = path.join(OUT_DIR, 'meta.json')
const meta = JSON.parse(await readFile(metaPath, 'utf8'))
meta.talents = {
  source: `${BCDATA_LABEL} (SkillAcquisition + SkillDescriptions + SkillLevel)`,
  fetchedAt: new Date().toISOString(),
  catsWithTalents: Object.keys(talents).length,
  catsWithUltraTalents: Object.keys(ultraTalents).length,
  note: 'Talent id = slot index 0-7 (stable; keys user_talents.talent_id). npCostPerLevel from SkillLevel.csv via each slot\'s LvID.',
}
await writeFile(metaPath, JSON.stringify(meta, null, 2))

console.log(`  limit values seen: ${[...limitValues].sort().join(', ')} (expected 0 regular, 1 ultra)`)
console.log(`  ${Object.keys(talents).length} cats with talents`)
console.log(`  ${Object.keys(ultraTalents).length} cats with Ultra Talents`)
console.log(`Wrote talents.json + ultraTalents.json to ${OUT_DIR}`)
