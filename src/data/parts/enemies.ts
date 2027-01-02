// Enemy names and traits.
import enemiesJson from '../16.0.0/enemies.json'
import type { EnemiesFile, EnemyData } from '../types'

export const enemiesData = enemiesJson as unknown as EnemiesFile
export const enemyById = (id: number): EnemyData | undefined => enemiesData.enemies[String(id)]
