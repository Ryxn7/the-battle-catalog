// Gets the game data into the site in smaller pieces. The files in src/data
// stay as the fetch scripts write them.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

type Json = any

/** Form art is nearly always named after the cat, see `withIcons` in parts/cats.ts. */
const usualIcon = (id: number, form: number) => `Uni${String(id).padStart(3, '0')} ${'fcsu'[form]}00.png`

/** Parts of a file that no page reads. Each must be safe to be missing. */
const SLIM: Record<string, (data: Json) => void> = {
  'cats.json': (cats) => {
    for (const cat of cats) {
      delete cat.pageName
      cat.forms.forEach((form: Json, i: number) => {
        if (form.icon === usualIcon(cat.id, i)) delete form.icon
      })
    }
  },
  'meta.json': (meta) => {
    for (const key of Object.keys(meta)) {
      if (!['gameVersion', 'fetchedAt', 'catCount', 'talents'].includes(key)) delete meta[key]
    }
  },
  'talentPriority.json': (file) => {
    delete file.note
    delete file.staleness
    for (const cat of Object.values<Json>(file.priorities)) {
      delete cat.catName
      delete cat.rarity
    }
  },
}

const slimData: Plugin = {
  name: 'slim-data',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    const name = /\/src\/data\/[^/]+\/(\w+\.json)$/.exec(id)?.[1]
    if (!name || !SLIM[name]) return
    const data = JSON.parse(code)
    SLIM[name](data)
    return { code: JSON.stringify(data), map: null }
  },
}

/**
 * Strategy comes as one file per sub-chapter, up to 50 stages long, and you look
 * at one stage at a time. This serves each file in parts of PART stages:
 * `virtual:strategy` is { PART, parts: { [id]: loaders, in stage order } }.
 */
const PART = 10
const DIR = fileURLToPath(new URL('../src/data/16.0.0/strategy/', import.meta.url))
const PREFIX = 'virtual:strategy'

const stagesOf = (id: string): Json[] => JSON.parse(readFileSync(`${DIR}${id}.json`, 'utf8')).stages

const strategyParts: Plugin = {
  name: 'strategy-parts',
  resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : undefined),
  load(id) {
    if (!id.startsWith(`\0${PREFIX}`)) return
    const [, name, part] = id.split('/')
    if (name) {
      const inPart = stagesOf(name).filter((s) => Math.floor(s.index / PART) === Number(part))
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(inPart))})`
    }
    const entries = readdirSync(DIR).map((file) => {
      const sub = file.replace('.json', '')
      const last = Math.max(0, ...stagesOf(sub).map((s) => s.index))
      const loaders = Array.from(
        { length: Math.floor(last / PART) + 1 },
        (_, i) => `() => import('${PREFIX}/${sub}/${i}')`,
      )
      return `${JSON.stringify(sub)}: [${loaders.join(', ')}]`
    })
    return `export const PART = ${PART}\nexport const parts = {${entries.join(',\n')}}`
  },
}

export default [slimData, strategyParts]
