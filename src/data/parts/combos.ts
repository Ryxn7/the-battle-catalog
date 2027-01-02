// Cat Combos.
import combosJson from '../16.0.0/combos.json'
import type { CombosFile, ComboData } from '../types'

export const combosData = combosJson as unknown as CombosFile
export const combos: ComboData[] = combosData.combos

/** Buff size ranked for the "complete next" recommender (bigger = better). */
export const COMBO_SIZE_RANK: Record<string, number> = { Sm: 1, M: 2, L: 3, XL: 4 }
