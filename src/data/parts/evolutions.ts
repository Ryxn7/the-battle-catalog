// True and Ultra Form recipes.
import evolutionsJson from '../16.0.0/evolutions.json'
import type { EvolutionRecipe, EvolutionsFile } from '../types'

export const evolutions = evolutionsJson as unknown as EvolutionsFile
export const evolutionFor = (catId: number): EvolutionRecipe | undefined =>
  evolutions[String(catId)]
