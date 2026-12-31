// Upgrade optimizer: pure functions that turn a user's owned cats + current
// talent levels into a recommended build per cat and a single ranked
// "upgrade next" queue across the whole roster.
//
// Rules encoded (from the r/battlecats Pin Advisory Team list + the brief):
//  - Never recommend a DoNotUnlock talent.
//  - Threat-gated resist talents (Curse/Freeze/Slow/Toxic/Surge/Relic) are
//    HELD until the Stages feature can confirm you actually face them.
//  - Queue order is by NP EFFICIENCY, see `efficiency()` below.
//  - Talents with no community score are "unrated": shown in their own
//    section (see `buildUnrankedPlans`), never auto-queued.
//
// WHY THE QUEUE NO LONGER SORTS BY TIER
//
// It used to sort tier -> rarity -> NP, so every Top item preceded every High
// item no matter the cost. That is wrong, and the source's own numbers show
// why: Sanzo's Attacks Angel scores 9.38 and Catasaurus's Critical 8.79, a
// 0.59 gap on a 10-point scale, but they land either side of the Top/High
// bucket line, so a 50 NP single-level unlock outranked a 5 NP one absolutely.
// The tier is a display bucket; the score is the data. We rank on the score
// and what it costs to get, and keep the tier only as a label.
import type { CatData, PriorityTier, RarityCode, TalentData, TierRank } from '../data/types'
import {
  catHasPriority,
  talentsFor,
  ultraTalentsFor,
  talentTier,
  talentCap,
  talentBundle,
  talentScore,
  talentScoreSd,
  talentIsControversial,
  talentNote,
  tierFor,
  tierValue,
  tierStepsGained,
} from '../data/loader'

export type PlanStatus = 'queued' | 'held' | 'avoid' | 'done' | 'unrated'

export interface PlanItem {
  catId: number
  catName: string
  rarity: RarityCode
  isUltra: boolean
  talent: TalentData
  tier: PriorityTier | null
  currentLevel: number
  targetLevel: number
  /** NP for the single next level (current -> current+1); 0 if none pending. */
  npToNext: number
  /** NP to go from current level to the recommended target. */
  npToTarget: number
  status: PlanStatus
  heldReason?: string
  /**
   * Other talents the source says to unlock together with this one ("<&>").
   * Present only on the representative row for the bundle.
   */
  bundleWith?: string[]
  /** Combined NP for the next level of every talent in the bundle. */
  bundleNp?: number
  /** Combined NP to finish every talent in the bundle. */
  bundleNpToTarget?: number
  /** True when the recommended target is below the talent's max, per `caps`. */
  capped?: boolean
  /** Pin Advisory Team mean score 0-10, or null if the source predates the cat. */
  score: number | null
  /** Standard deviation of that score; high means the team was split. */
  sd: number | null
  /** Ranking key, see `efficiency()`. Higher is a better use of your next NP. */
  efficiency: number
  /** The source flagged this "(*)": its own voters disagreed about it. */
  controversial: boolean
  /** Source's bracket note, e.g. "4-Crown", "For Aku Realms". */
  note: string | null
  /**
   * Set when the talent only does anything against one enemy trait, e.g.
   * "Angel" for Attacks Angel. Shown as a badge so a high rank can't be
   * mistaken for "useful everywhere", the reason Sanzo's Angel unlock looked
   * so wrong at the top of the old queue.
   */
  onlyVs?: string
}

export interface CatPlan {
  cat: CatData
  items: PlanItem[]
  /** NP still needed to reach the recommended build (queued items only). */
  npRemaining: number
  /** NP already invested toward the recommended build. */
  npInvested: number
  /** 0..100 progress toward the recommended build by NP. */
  pct: number
}

/** Sum of npCostPerLevel entries to move from level `from` to level `to`. */
export function npForRange(costs: number[], from: number, to: number): number {
  let sum = 0
  for (let i = from; i < to; i++) sum += costs[i] ?? 0
  return sum
}

/**
 * Talents that do nothing unless the enemy has one specific trait, mapped to
 * the trait they need. These are not worse than broad talents, the community
 * score already prices them in, but a player reading a ranked list deserves to
 * see "Angel only" next to a top-ranked Attacks Angel rather than infer it.
 */
const TRAIT_LOCKED: Record<string, string> = {
  'Attacks Angel': 'Angel',
  'Attacks Alien': 'Alien',
  'Attacks Relic': 'Relic',
  'Attacks Zombie': 'Zombie',
  'Attacks Aku': 'Aku',
  'Attacks Dark': 'Dark',
  'Attacks Red': 'Red',
  'Zombie Killer': 'Zombie',
  'Immune to Zombies': 'Zombie',
  Soulstrike: 'Zombie',
  'Knockback Zombie': 'Zombie',
  'Knockback Aliens': 'Alien',
  'Weaken Alien': 'Alien',
  'Weaken Relic': 'Relic',
  'Slow Relic': 'Relic',
  'Strong Against Relics': 'Relic',
  'Slow Metal': 'Metal',
  'Freeze Metal': 'Metal',
  'Colossus Slayer': 'Colossus',
}

/** The enemy trait a talent is locked to, or null if it works generally. */
export function traitLock(name: string): string | null {
  return TRAIT_LOCKED[name] ?? null
}

/**
 * Ranking key for the upgrade queue: how much value the community score says
 * you get, per NP it costs to finish the talent from where you are.
 *
 * The exponent is the load-bearing part. At k=1 or 2 cost dominates and
 * mediocre-but-cheap talents float to the top (Juliet's 4.96 Freeze outranked
 * Can Can's 10.0 Money Up). Raising the score to the 4th power keeps cost
 * meaningful while making a talent earn its place on quality first: across the
 * full 560-row list nothing scoring below 3.5 reaches the top 80.
 */
const QUALITY_EXPONENT = 4

export function efficiency(score: number | null, npRemaining: number): number {
  if (score == null || score <= 0 || npRemaining <= 0) return 0
  return Math.pow(score, QUALITY_EXPONENT) / npRemaining
}

/** Resist/immunity talents gated on actually facing the threat (per the brief). */
export function isThreatGatedResist(name: string): boolean {
  return threatKeyword(name) !== null
}

/** The threat a resist/immunity talent guards against, or null if not gated. */
export function threatKeyword(name: string): string | null {
  if (!/(resist|immun)/i.test(name)) return null
  const m = name.toLowerCase().match(/curse|freeze|slow|toxic|surge|relic/)
  return m ? m[0] : null
}

/**
 * Where each threat first becomes something you actually face. A gated resist
 * stays held until the user marks the matching sub-chapter cleared (Stages
 * tab). Checkpoints are conservative "you've reached this content" markers.
 */
export const THREAT_CHECKPOINTS: Record<string, { stageId: string; label: string }> = {
  freeze: { stageId: 'main_3000', label: 'Empire of Cats Ch. 1' },
  slow: { stageId: 'main_3000', label: 'Empire of Cats Ch. 1' },
  toxic: { stageId: 'main_3003', label: 'Into the Future Ch. 1' },
  relic: { stageId: 'main_3006', label: 'Cats of the Cosmos Ch. 1' },
  curse: { stageId: 'main_3006', label: 'Cats of the Cosmos Ch. 1' },
  surge: { stageId: 'ul_13000', label: 'Uncanny Legends' },
}

function planItem(
  cat: CatData,
  talent: TalentData,
  isUltra: boolean,
  currentLevel: number,
  clearedStages: Set<string>,
): PlanItem {
  const tier = talentTier(cat.id, talent.name)
  const costs = talent.npCostPerLevel
  // The list sometimes caps a talent below its ceiling ("[Lv1 Only]"); past
  // that point the extra levels aren't worth the NP, so treat the cap as max.
  const cap = talentCap(cat.id, talent.name)
  const max = cap != null ? Math.min(cap, talent.maxLevel) : talent.maxLevel
  const capped = max < talent.maxLevel
  const score = talentScore(cat.id, talent.name)
  const onlyVs = traitLock(talent.name)
  const base = {
    catId: cat.id,
    catName: cat.forms[2]?.name ?? cat.forms[cat.forms.length - 1].name,
    rarity: cat.rarity,
    isUltra,
    talent,
    tier,
    currentLevel,
    score,
    sd: talentScoreSd(cat.id, talent.name),
    controversial: talentIsControversial(cat.id, talent.name),
    note: talentNote(cat.id, talent.name),
    ...(onlyVs ? { onlyVs } : {}),
  }

  if (tier === 'DoNotUnlock') {
    return {
      ...base,
      targetLevel: 0,
      npToNext: 0,
      npToTarget: 0,
      efficiency: 0,
      status: 'avoid',
    }
  }

  const npToNext = currentLevel < max ? npForRange(costs, currentLevel, currentLevel + 1) : 0
  const npToTarget = npForRange(costs, currentLevel, max)
  const eff = efficiency(score, npToTarget)

  // Threat-gated resist: held until the matching stage checkpoint is cleared.
  const threat = threatKeyword(talent.name)
  if (threat) {
    const cp = THREAT_CHECKPOINTS[threat]
    if (!cp || !clearedStages.has(cp.stageId)) {
      return {
        ...base,
        targetLevel: max,
        npToNext,
        npToTarget,
        efficiency: eff,
        status: 'held',
        heldReason: cp
          ? `Held until you clear ${cp.label}. That's where ${threat} threats show up, so mark it in the Stages tab.`
          : 'Held until you actually face this threat.',
      }
    }
    // Threat faced: fall through to normal handling.
  }

  // No community score means the source (2021) predates this cat, we have
  // nothing to rank it by, so we show it and stay out of the way.
  if (score == null) {
    return { ...base, targetLevel: max, npToNext, npToTarget, efficiency: 0, status: 'unrated' }
  }

  return {
    ...base,
    targetLevel: max,
    npToNext,
    npToTarget,
    efficiency: eff,
    status: currentLevel >= max ? 'done' : 'queued',
    capped,
  }
}

/** Full plan for one cat: every talent classified, plus NP roll-ups. */
export function buildCatPlan(
  cat: CatData,
  getLevel: (talentId: number) => number,
  clearedStages: Set<string>,
): CatPlan {
  const items = [
    ...talentsFor(cat.id).map((t) => planItem(cat, t, false, getLevel(t.id), clearedStages)),
    ...ultraTalentsFor(cat.id).map((t) => planItem(cat, t, true, getLevel(t.id), clearedStages)),
  ]

  // "<&>" talents are one decision, not several: you unlock them together or
  // not at all. Annotate each with the combined next-step NP so the queue can
  // rank the real commitment instead of one deceptively cheap level.
  const bundle = talentBundle(cat.id)
  if (bundle.length > 1) {
    const inBundle = items.filter((i) => bundle.includes(i.talent.name))
    const bundleNp = inBundle.reduce((sum, i) => sum + i.npToNext, 0)
    const bundleNpToTarget = inBundle.reduce((sum, i) => sum + i.npToTarget, 0)
    // The set's value is its headline talent, not the sum, the others are
    // there to make that one work, but you pay for all of them.
    const bundleScore = inBundle.reduce<number | null>(
      (best, i) => (i.score != null && (best == null || i.score > best) ? i.score : best),
      null,
    )
    for (const it of inBundle) {
      it.bundleWith = bundle.filter((n) => n !== it.talent.name)
      it.bundleNp = bundleNp
      it.bundleNpToTarget = bundleNpToTarget
      it.efficiency = efficiency(bundleScore, bundleNpToTarget)
    }
  }

  let npRemaining = 0
  let npInvested = 0
  let npRecommendedTotal = 0
  for (const it of items) {
    if (it.status === 'queued' || it.status === 'done') {
      npRemaining += it.npToTarget
      npInvested += npForRange(it.talent.npCostPerLevel, 0, it.currentLevel)
      npRecommendedTotal += npForRange(it.talent.npCostPerLevel, 0, it.targetLevel)
    }
  }
  const pct = npRecommendedTotal ? (npInvested / npRecommendedTotal) * 100 : 0
  return { cat, items, npRemaining, npInvested, pct }
}

/** Non-Ultra Rare/Super Rare/Special rank ahead of Uber/Legend; Ultra last. */
function rarityRank(rarity: RarityCode, isUltra: boolean): number {
  if (isUltra) return 2
  return rarity === 'UR' || rarity === 'LR' ? 1 : 0
}

/**
 * Single ranked "upgrade next" queue across every owned cat, ordered by NP
 * efficiency: the community score raised to `QUALITY_EXPONENT`, divided by the
 * NP left to finish the talent. Rarity survives only as a tie-breaker (the
 * source's own advice is to clear cheap Rare/Super talents before Ubers).
 */
export function buildUpgradeQueue(
  ownedCats: CatData[],
  getLevel: (catId: number, talentId: number) => number,
  clearedStages: Set<string>,
): PlanItem[] {
  const queue: PlanItem[] = []
  for (const cat of ownedCats) {
    let bundleSeen = false
    for (const it of buildCatPlan(cat, (tid) => getLevel(cat.id, tid), clearedStages).items) {
      if (it.status !== 'queued') continue
      // Ultra Talents are a different decision entirely, see buildUltraQueue.
      if (it.isUltra) continue
      // A bundle is a single decision, show one row for it, not one per talent.
      if (it.bundleWith) {
        if (bundleSeen) continue
        bundleSeen = true
      }
      queue.push(it)
    }
  }
  return queue.sort((a, b) => {
    if (a.efficiency !== b.efficiency) return b.efficiency - a.efficiency
    const ar = rarityRank(a.rarity, a.isUltra)
    const br = rarityRank(b.rarity, b.isUltra)
    if (ar !== br) return ar - br
    return (a.bundleNp ?? a.npToNext) - (b.bundleNp ?? b.npToNext)
  })
}

/* ── Unranked cats ────────────────────────────────────────────────────────── */

/** An owned cat the score list predates: what its talents cost, no verdict. */
export interface UnrankedPlan {
  cat: CatData
  catName: string
  /** Every regular talent. Ultra Talents have their own section. */
  items: PlanItem[]
  /** NP to max every regular talent; there is no recommended build to aim for. */
  npRemaining: number
}

/**
 * Owned cats with talents but no community score. Nothing here says which
 * talent is better, so the order is alphabetical rather than a ranking, with
 * fully maxed cats last because they need no decision.
 */
export function buildUnrankedPlans(
  ownedCats: CatData[],
  getLevel: (catId: number, talentId: number) => number,
  clearedStages: Set<string>,
): UnrankedPlan[] {
  return ownedCats
    .filter((cat) => talentsFor(cat.id).length > 0 && !catHasPriority(cat.id))
    .map((cat) => {
      const items = talentsFor(cat.id).map((t) =>
        planItem(cat, t, false, getLevel(cat.id, t.id), clearedStages),
      )
      return {
        cat,
        catName: items[0].catName,
        items,
        npRemaining: items.reduce((sum, i) => sum + i.npToTarget, 0),
      }
    })
    .sort(
      (a, b) =>
        Number(a.npRemaining === 0) - Number(b.npRemaining === 0) ||
        a.catName.localeCompare(b.catName),
    )
}

/* ── Ultra Talents ────────────────────────────────────────────────────────── */

/**
 * One cat's Ultra Talent decision. Ultra Talents are deliberately kept out of
 * the main queue: they are gated behind getting the unit to Lv.60 (Ultra Form
 * plus a pile of Catseyes), not just NP, so ranking them against a 5 NP Rare
 * talent compares things a player cannot actually trade off against each other.
 *
 * They also can't be ranked the same way. The community score list is from
 * 2021-10-02 and Ultra Talents postdate it, none has a score (0 of 108 at 16.0.0). The only
 * current evidence we have is the tier list, which places these cats twice:
 * base and with the Ultra Talent. So we rank on how far the UT actually moves
 * the cat, valued convexly (see `tierValue`), against what it costs.
 */
export interface UltraPlan {
  cat: CatData
  catName: string
  /** The individual Ultra Talents, so the UI can list what you're buying. */
  items: PlanItem[]
  /** NP still needed to take every Ultra Talent to its target. */
  npRemaining: number
  /** NP for the whole Ultra Talent set from scratch. */
  npTotal: number
  baseTier: TierRank | null
  ultraTier: TierRank | null
  /** Tier steps the UT gains. 0 means it doesn't move the cat at all. */
  tierSteps: number
  /** Ranking key: convex tier value gained per NP remaining. */
  efficiency: number
}

/**
 * Ranked Ultra Talent plans, one row per cat (the tier list rates the unlocked
 * unit, not each talent slot, and a player decides per cat anyway).
 * Cats whose UT is already finished are excluded; cats the tier list doesn't
 * place are included last with efficiency 0 rather than dropped, so nothing
 * silently disappears.
 */
export function buildUltraQueue(
  ownedCats: CatData[],
  getLevel: (catId: number, talentId: number) => number,
  clearedStages: Set<string>,
): UltraPlan[] {
  const plans: UltraPlan[] = []
  for (const cat of ownedCats) {
    const ultras = ultraTalentsFor(cat.id)
    if (ultras.length === 0) continue

    const items = ultras.map((t) =>
      planItem(cat, t, true, getLevel(cat.id, t.id), clearedStages),
    )
    const npRemaining = items.reduce((s, i) => s + i.npToTarget, 0)
    if (npRemaining === 0) continue

    const npTotal = items.reduce(
      (s, i) => s + npForRange(i.talent.npCostPerLevel, 0, i.targetLevel),
      0,
    )
    const placement = tierFor(cat.id)
    const baseTier = placement?.base ?? null
    const ultraTier = placement?.ut ?? null
    const gain = tierValue(ultraTier) - tierValue(baseTier)

    plans.push({
      cat,
      catName: items[0]?.catName ?? cat.forms[cat.forms.length - 1].name,
      items,
      npRemaining,
      npTotal,
      baseTier,
      ultraTier,
      tierSteps: tierStepsGained(baseTier, ultraTier),
      efficiency: gain > 0 && npRemaining > 0 ? gain / npRemaining : 0,
    })
  }
  return plans.sort((a, b) => b.efficiency - a.efficiency || a.npRemaining - b.npRemaining)
}
