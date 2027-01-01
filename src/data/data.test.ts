import { expect, it } from 'vitest'
import { withIcons } from './parts/cats'
import { combos, hasStageDetails, loadStrategy, stageCategories, stageEnemiesData, stageEnemyInfo } from './loader'

it('offers stage details exactly where there are some', () => {
  const ids = stageCategories.flatMap((c) => c.subChapters.map((s) => s.id))
  for (const id of [...ids, ...Object.keys(stageEnemiesData.stages)]) {
    expect([id, hasStageDetails(id)]).toEqual([id, Boolean(stageEnemyInfo(id))])
  }
})

it('finds the strategy of every stage, whichever part it is in', async () => {
  const files = import.meta.glob<{ default: { id: string; stages: { index: number }[] } }>('./16.0.0/strategy/*.json')
  for (const load of Object.values(files)) {
    const { id, stages } = (await load()).default
    for (const stage of stages) expect(await loadStrategy(id, stage.index)).toEqual(stage)
  }
  expect(await loadStrategy('no_such_stage', 0)).toBeNull()
})

it('keeps combos in name order, which ties on the Dashboard and Combos rely on', () => {
  const names = combos.map((c) => c.name)
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')))
})

it('can work out the icon names the build leaves out', () => {
  const [cat] = withIcons([{ id: 7, rarity: 'N', forms: [{ name: 'a' }, { name: 'b', icon: 'Odd.png' }] }])
  expect(cat.forms.map((f) => f.icon)).toEqual(['Uni007 f00.png', 'Odd.png'])
})
