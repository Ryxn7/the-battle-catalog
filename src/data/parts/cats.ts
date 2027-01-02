// Every cat, plus the version stamp of the whole data set.
import catsJson from '../16.0.0/cats.json'
import metaJson from '../16.0.0/meta.json'
import type { CatData, DataMeta } from '../types'

type RawCat = Omit<CatData, 'forms'> & { forms: { name: string; icon?: string }[] }

/** The build leaves out icon names that follow the usual pattern (scripts/data-plugin.ts). */
export const withIcons = (raw: RawCat[]): CatData[] => {
  for (const cat of raw) {
    cat.forms.forEach((form, i) => {
      form.icon ??= `Uni${String(cat.id).padStart(3, '0')} ${'fcsu'[i]}00.png`
    })
  }
  return raw as CatData[]
}

export const cats = withIcons(catsJson as unknown as RawCat[])
export const dataMeta = metaJson as unknown as DataMeta

export const catById: ReadonlyMap<number, CatData> = new Map(cats.map((c) => [c.id, c]))
