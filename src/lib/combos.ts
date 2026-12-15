// Pure logic for Cat Combo formability. A combo slot [catId, requiredForm] is
// satisfied when the user owns that cat at the required form OR a more advanced
// one (confirmed against the game: combos still activate with higher forms).
import type { ComboData } from '../data/types'
import type { UserCat } from '../hooks/useUserCats'

export type SlotStatus = 'have' | 'wrongForm' | 'missing'

export interface ComboSlot {
  catId: number
  form: number
  status: SlotStatus
}

export interface ComboStatus {
  combo: ComboData
  slots: ComboSlot[]
  /** Slots not yet satisfied (wrong form + not owned). */
  missingCount: number
  formable: boolean
}

export function comboStatus(
  combo: ComboData,
  getRow: (catId: number) => UserCat | undefined,
): ComboStatus {
  const slots: ComboSlot[] = combo.cats.map(([catId, form]) => {
    const row = getRow(catId)
    let status: SlotStatus
    if (!row?.owned) status = 'missing'
    else if (row.form >= form) status = 'have'
    else status = 'wrongForm'
    return { catId, form, status }
  })
  const missingCount = slots.filter((s) => s.status !== 'have').length
  return { combo, slots, missingCount, formable: missingCount === 0 }
}

// ── Usefulness ranking ──────────────────────────────────────────────────────
// Combos vary enormously in value, and the wiki lists them in no useful order.
// Economy engines (worker level, research, wallet, bounty, starting money) and
// raw attack are the staples every guide and r/battlecats thread recommends;
// ability- and killer-"Effects Up" boosts are situational. We tier by buff so
// the tracker can lead with combos actually worth building, instead of by
// lineup size, which perversely floats the most niche event combos to the top
// (the XL combos are all single-cat "Strike" event combos and Killer boosts).

export type ComboTier = 1 | 2 | 3 | 4 // 1 = best

/** Explicit tier per named buff. Every buff ending in "Effects Up" (ability /
 *  killer boosts, ~40% of all combos) is tier 4 via a suffix rule below, so
 *  those are intentionally not listed here. */
const BUFF_TIER: Record<string, ComboTier> = {
  // Tier 1 "Meta", economy engines + raw damage
  'Worker Start Level Up': 1,
  'Research Power Up': 1,
  'Worker Max Up': 1,
  'Starting Money Up': 1,
  'Bounty Up': 1,
  'Unit Attack Up': 1,
  // Tier 2 "Strong", durability
  'Unit Defense Up': 2,
  'Base Defense Up': 2,
  // Tier 3 "Situational", tempo, Cat Cannon, conditional damage
  'Unit Speed Up': 3,
  'Cannon Attack Up': 3,
  'Cannon Recharge Up': 3,
  'Cannon Start Level Up': 3,
  'Critical Rate Up': 3,
  // Tier 4 "Niche", misc. The "…Effects Up" (ability/killer boosts) and
  // "…Activated" procs (surge/wave immunity, Kaijin slayer) are caught by the
  // suffix rule in comboTier, so they aren't listed here.
  'Deploy Cost Down': 4,
  'XP Rewards Up': 4,
}

/**
 * Combos whose effect only applies to a specific unit family, not your whole
 * lineup, so a headline buff is worth far less than the same buff universally.
 * Per the wiki's Cat Combo page (Version 15.4): "the only unit-specific Combos
 * are the Nyanko Rangers' Combos, which exclusively affect Nyanko Rangers."
 * Each of these six carries `restriction=Nyanko Rangers only` in the wiki source.
 * Without this, Blue Strike ("Research Power Up (XL)") sorts to #1 overall on a
 * buff that only boosts Rangers.
 */
const RESTRICTED_COMBOS = new Set([
  'Red Strike',
  'Blue Strike',
  'Yellow Strike',
  'Green Strike',
  'Pink Strike',
  'Gold Silver Strike',
])

/** Some buffs carry quotes around the ability, e.g. `"Freeze" Effects Up`. */
const normalizeBuff = (buff: string): string => buff.replace(/"/g, '').trim()

export function comboTier(combo: ComboData): ComboTier {
  // Unit-restricted before anything else: the buff text alone overstates these.
  if (RESTRICTED_COMBOS.has(combo.name)) return 4
  const buff = normalizeBuff(combo.buff)
  // "…Effects Up" (ability / killer boosts) and "…Activated" procs (surge & wave
  // immunity, Kaijin slayer) are all situational one-offs.
  if (/(Effects Up|Activated)$/.test(buff)) return 4
  return BUFF_TIER[buff] ?? 3 // unknown buff → situational, never crash the sort
}

// Local mirror of the loader's COMBO_SIZE_RANK; the game only has these four
// sizes and this keeps combos.ts free of a loader dependency.
const SIZE_RANK: Record<string, number> = { Sm: 1, M: 2, L: 3, XL: 4 }

/** Higher = more worth building. Usefulness (tier) dominates; size is only a
 *  within-tier tiebreak, so a bigger Research Power Up beats a smaller one but
 *  any economy combo beats any Killer combo regardless of size. */
export function comboRank(combo: ComboData): number {
  return (5 - comboTier(combo)) * 10 + (SIZE_RANK[combo.size] ?? 0)
}

export interface TierMeta {
  label: string
  /** Which of the shared badge tones this tier reads as. */
  tone: 'success' | 'accent' | 'caution' | 'neutral'
}

/** Best → worst as a green→cyan→amber→grey quality scale (existing theme roles:
 *  emerald = good, accent = notable, amber = caution, zinc = muted). These name
 *  a tone rather than raw classes so every badge in the app is one component. */
export const TIER_META: Record<ComboTier, TierMeta> = {
  1: { label: 'Meta', tone: 'success' },
  2: { label: 'Strong', tone: 'accent' },
  3: { label: 'Situational', tone: 'caution' },
  4: { label: 'Niche', tone: 'neutral' },
}
