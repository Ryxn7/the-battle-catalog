// Which enemies appear in which stage. The largest data file: keep it off pages that do not need it.
import stageEnemiesJson from '../16.0.0/stageEnemies.json'
import type { StageEnemiesFile, StageEnemyData } from '../types'

export const stageEnemiesData = stageEnemiesJson as unknown as StageEnemiesFile
export const stageEnemyInfo = (stageId: string): StageEnemyData | undefined =>
  stageEnemiesData.stages[stageId]
