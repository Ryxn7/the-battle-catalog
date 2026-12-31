// Abilities and target traits per cat.
import catAbilitiesJson from '../16.0.0/catAbilities.json'
import type { CatAbilities, CatAbilitiesFile } from '../types'

export const catAbilitiesData = catAbilitiesJson as unknown as CatAbilitiesFile
export const abilitiesFor = (catId: number): CatAbilities | undefined =>
  catAbilitiesData[String(catId)]

/** Cats that target a given trait (used by the trait filter). */
export const catTargetsTrait = (catId: number, trait: string): boolean =>
  abilitiesFor(catId)?.targets.includes(trait) ?? false
