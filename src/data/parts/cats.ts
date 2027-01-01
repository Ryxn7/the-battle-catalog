// Every cat, plus the version stamp of the whole data set.
import catsJson from '../16.0.0/cats.json'
import metaJson from '../16.0.0/meta.json'
import type { CatData, DataMeta } from '../types'

export const cats = catsJson as unknown as CatData[]
export const dataMeta = metaJson as DataMeta

export const catById: ReadonlyMap<number, CatData> = new Map(cats.map((c) => [c.id, c]))
