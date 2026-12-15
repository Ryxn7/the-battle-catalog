// Trait-matching loadout recommender: given a sub-chapter's enemy composition,
// rank the user's owned cats by how much their anti-trait kit actually applies.
//
// Pure functions over static data + the caller's collection, no I/O, no React.
//
// Enemy traits come from BCData (see scripts/fetch-enemy-data.mjs); cat targets
// and abilities come from the wiki's Custom-CatData. Both use the same trait
// keys, so they join directly.
//
// Scoring is share-weighted on purpose. Counting a trait as merely "present"
// would recommend anti-Traitless cats for the Alien Citadel, because Ms. Sign
// (a traitless marker enemy) spawns in nearly every stage in the game. A trait
// carried by 1 of 20 enemies is worth ~5% of one carried by all 20.

import { abilitiesFor, catById, enemyById, stageEnemyInfo } from '../data/loader'
import type { CatData } from '../data/types'

/** How much each trait-targeting ability is worth, roughly tracking the real
 *  damage multipliers: Insane ×5, Massive ×3, Strong ×1.5 plus mitigation,
 *  Resistant mitigation only. These stack, Strong + Massive is both. */
const OFFENSE_WEIGHT: Record<string, number> = {
  'insane-damage': 5,
  'massive-damage': 3,
  strong: 2,
  resistant: 2,
}

/** Abilities that counter a specific sub-trait regardless of the cat's targets. */
const SLAYER: Record<string, { trait: string; weight: number }> = {
  'zombie-killer': { trait: 'zombie', weight: 2 },
  'metal-killer': { trait: 'metal', weight: 2 },
  'behemoth-slayer': { trait: 'behemoth', weight: 2 },
  'colossus-slayer': { trait: 'colossus', weight: 2 },
  'sage-slayer': { trait: 'sage', weight: 2 },
  'witch-killer': { trait: 'witch', weight: 2 },
  'eva-angel-killer': { trait: 'eva', weight: 2 },
  'barrier-breaker': { trait: 'starred', weight: 1.5 },
}

const ABILITY_LABEL: Record<string, string> = {
  'insane-damage': 'Insane Damage',
  'massive-damage': 'Massive Damage',
  strong: 'Strong',
  resistant: 'Resistant',
  'zombie-killer': 'Zombie Killer',
  'metal-killer': 'Metal Killer',
  'behemoth-slayer': 'Behemoth Slayer',
  'colossus-slayer': 'Colossus Slayer',
  'sage-slayer': 'Sage Slayer',
  'witch-killer': 'Witch Killer',
  'eva-angel-killer': 'EVA Angel Killer',
  'barrier-breaker': 'Barrier Breaker',
}

export interface TraitShare {
  trait: string
  /** Distinct enemy types in the sub-chapter carrying this trait. */
  count: number
  /** count / total distinct enemy types, 0..1. */
  share: number
}

export interface ThreatProfile {
  /** Sorted by share, descending. */
  traits: TraitShare[]
  enemyCount: number
  stageCount: number
  bossIds: number[]
  shareOf: (trait: string) => number
}

/**
 * Trait counts over an explicit enemy list. Scoring a whole sub-chapter blends
 * ~6-8 separate stages into one average, which recommends cats for threats that
 * aren't in the stage you're about to play, so callers should prefer passing a
 * SINGLE level's enemies.
 */
export function profileForEnemies(
  enemyIds: readonly number[],
  bossIds: readonly number[] = [],
  stageCount = 1,
): ThreatProfile | null {
  const ids = [...new Set(enemyIds)]
  if (ids.length === 0) return null

  const counts = new Map<string, number>()
  for (const id of ids) {
    for (const t of enemyById(id)?.traits ?? []) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  const enemyCount = ids.length
  const traits = [...counts.entries()]
    .map(([trait, count]) => ({ trait, count, share: count / enemyCount }))
    .sort((a, b) => b.share - a.share || a.trait.localeCompare(b.trait))

  return {
    traits,
    enemyCount,
    stageCount,
    bossIds: [...bossIds],
    shareOf: (t) => (counts.get(t) ?? 0) / enemyCount,
  }
}

/** Distinct-enemy trait counts for a whole sub-chapter (all levels combined). */
export function threatProfile(stageId: string): ThreatProfile | null {
  const info = stageEnemyInfo(stageId)
  if (!info || info.enemies.length === 0) return null
  return profileForEnemies(info.enemies, info.bosses, info.stageCount)
}

export interface LoadoutPick {
  catId: number
  catName: string
  score: number
  /** Traits this cat actually counters here, for chips. */
  matchedTraits: string[]
  /** Plain-English justifications, e.g. "Massive Damage vs Alien (63% of enemies)". */
  reasons: string[]
}

export interface TraitGap {
  trait: string
  count: number
  share: number
}

export interface LoadoutResult {
  profile: ThreatProfile
  picks: LoadoutPick[]
  /** Common traits nothing in the collection counters. */
  gaps: TraitGap[]
}

const pct = (n: number) => `${Math.round(n * 100)}%`

/** Scores one cat against a threat profile. Returns null if its kit doesn't apply. */
export function scoreCat(cat: CatData, profile: ThreatProfile): LoadoutPick | null {
  const info = abilitiesFor(cat.id)
  if (!info) return null

  const abilities = info.abilities ?? []
  const targets = info.targets ?? []
  const matched = new Set<string>()
  const reasons: string[] = []
  let score = 0

  // Trait-targeting kit: applies to every trait the cat targets.
  const offenseAbilities = Object.keys(OFFENSE_WEIGHT).filter((a) => abilities.includes(a))
  if (offenseAbilities.length > 0) {
    const weight = offenseAbilities.reduce((n, a) => n + OFFENSE_WEIGHT[a], 0)
    const hits = targets
      .map((t) => ({ trait: t, share: profile.shareOf(t) }))
      .filter((h) => h.share > 0)
      .sort((a, b) => b.share - a.share)
    const shareSum = hits.reduce((n, h) => n + h.share, 0)
    if (shareSum > 0) {
      score += shareSum * weight
      for (const h of hits) matched.add(h.trait)
      const abilityText = offenseAbilities.map((a) => ABILITY_LABEL[a]).join(' + ')
      const traitText = hits.map((h) => `${traitName(h.trait)} ${pct(h.share)}`).join(', ')
      reasons.push(`${abilityText} vs ${traitText}`)
    }
  }

  // Slayer kit: independent of the cat's target traits.
  for (const [ability, { trait, weight }] of Object.entries(SLAYER)) {
    if (!abilities.includes(ability)) continue
    const share = profile.shareOf(trait)
    if (share <= 0) continue
    score += share * weight
    matched.add(trait)
    reasons.push(`${ABILITY_LABEL[ability]} vs ${traitName(trait)} ${pct(share)}`)
  }

  if (score <= 0) return null
  return {
    catId: cat.id,
    catName: cat.forms[cat.forms.length - 1]?.name ?? cat.forms[0].name,
    score,
    matchedTraits: [...matched],
    reasons,
  }
}

// Kept local to avoid a loader import cycle in tests; mirrors ALL_TRAIT_LABEL.
function traitName(t: string): string {
  const map: Record<string, string> = {
    red: 'Red', dark: 'Dark', alien: 'Alien', angel: 'Angel', floating: 'Floating',
    zombie: 'Zombie', aku: 'Aku', relic: 'Relic', traitless: 'Traitless', metal: 'Metal',
    starred: 'Starred Alien', behemoth: 'Behemoth', colossus: 'Colossus', sage: 'Sage',
    witch: 'Witch', eva: 'EVA Angel',
  }
  return map[t] ?? t
}

/** A trait is worth flagging as a gap only if it's actually common here. */
const GAP_SHARE_THRESHOLD = 0.15

/**
 * Ranks owned cats against ONE level's enemies. This is what the Stages panel
 * uses: you fight a single level at a time, so advice averaged over the whole
 * sub-chapter is advice for a fight that never happens.
 */
export function recommendForLevel(
  enemyIds: readonly number[],
  bossIds: readonly number[],
  ownedCats: CatData[],
  limit = 8,
): LoadoutResult | null {
  const profile = profileForEnemies(enemyIds, bossIds)
  return profile ? rankAgainst(profile, ownedCats, limit) : null
}

function rankAgainst(
  profile: ThreatProfile,
  ownedCats: CatData[],
  limit: number,
): LoadoutResult {
  const picks = ownedCats
    .map((c) => scoreCat(c, profile))
    .filter((p): p is LoadoutPick => p !== null)
    .sort((a, b) => b.score - a.score || a.catId - b.catId)

  const covered = new Set(picks.flatMap((p) => p.matchedTraits))
  const gaps = profile.traits
    .filter((t) => t.share >= GAP_SHARE_THRESHOLD && !covered.has(t.trait))
    .map(({ trait, count, share }) => ({ trait, count, share }))

  return { profile, picks: picks.slice(0, limit), gaps }
}

export function recommendLoadout(
  stageId: string,
  ownedCats: CatData[],
  limit = 12,
): LoadoutResult | null {
  const profile = threatProfile(stageId)
  if (!profile) return null

  const picks = ownedCats
    .map((c) => scoreCat(c, profile))
    .filter((p): p is LoadoutPick => p !== null)
    .sort((a, b) => b.score - a.score || a.catId - b.catId)

  const covered = new Set(picks.flatMap((p) => p.matchedTraits))
  const gaps = profile.traits
    .filter((t) => t.share >= GAP_SHARE_THRESHOLD && !covered.has(t.trait))
    .map(({ trait, count, share }) => ({ trait, count, share }))

  return { profile, picks: picks.slice(0, limit), gaps }
}

/** Convenience for callers holding ids rather than CatData. */
export function recommendLoadoutByIds(
  stageId: string,
  ownedCatIds: number[],
  limit = 12,
): LoadoutResult | null {
  const list = ownedCatIds.map((id) => catById.get(id)).filter((c): c is CatData => !!c)
  return recommendLoadout(stageId, list, limit)
}
