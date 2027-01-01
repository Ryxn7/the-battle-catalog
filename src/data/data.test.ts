import { expect, it } from 'vitest'
import { hasStageDetails, stageCategories, stageEnemiesData, stageEnemyInfo } from './loader'

it('offers stage details exactly where there are some', () => {
  const ids = stageCategories.flatMap((c) => c.subChapters.map((s) => s.id))
  for (const id of [...ids, ...Object.keys(stageEnemiesData.stages)]) {
    expect([id, hasStageDetails(id)]).toEqual([id, Boolean(stageEnemyInfo(id))])
  }
})
