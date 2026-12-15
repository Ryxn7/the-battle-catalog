/**
 * Debug helper: prints, per tier, what each raw tier-list name RESOLVED to
 * (our cat id + every form name) so a human can eyeball misresolutions.
 * Reuses the exact resolve() logic from fetch-tier-data.mjs.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { GAME_VERSION } from './lib/bcdata.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = JSON.parse(readFileSync(join(here, 'tier-list-source.json'), 'utf8'))
const cats = JSON.parse(readFileSync(join(here, '..', 'src', 'data', GAME_VERSION, 'cats.json'), 'utf8'))

const norm = (s) =>
  s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const pool = cats.filter((c) => c.rarity === 'UR' || c.rarity === 'LR')
const byExact = new Map()
for (const c of pool) {
  for (const f of c.forms) {
    const k = norm(f.name)
    if (!byExact.has(k)) byExact.set(k, new Set())
    byExact.get(k).add(c.id)
  }
}
const substringMatches = (needle) => {
  const n = norm(needle)
  const ids = new Set()
  for (const c of pool) {
    if (c.forms.some((f) => norm(f.name).split(' ').includes(n) || norm(f.name).includes(n)))
      ids.add(c.id)
  }
  return [...ids]
}

// Pull the ALIASES object literal out of fetch-tier-data.mjs and eval it.
const src = readFileSync(join(here, 'fetch-tier-data.mjs'), 'utf8')
const m = src.match(/const ALIASES = (\{[\s\S]*?\n\})/)
// eslint-disable-next-line no-eval
const ALIASES = eval('(' + m[1] + ')')

const formsOf = (id) => {
  const c = cats.find((x) => x.id === id)
  return c ? `${c.rarity} [${c.forms.map((f) => f.name).join(' / ')}]` : '??'
}

function resolve(rawName) {
  const name = rawName.replace(/\((UF|UT)\)/g, '').trim()
  if (name in ALIASES && ALIASES[name] != null) return { id: ALIASES[name], how: 'alias' }
  const exact = byExact.get(norm(name))
  if (exact && exact.size === 1) return { id: [...exact][0], how: 'exact' }
  const subs = substringMatches(name)
  if (subs.length === 1) return { id: subs[0], how: 'substr' }
  if (subs.length > 1) return { id: null, how: `AMBIG(${subs.join(',')})` }
  return { id: null, how: 'NONE' }
}

for (const [tier, names] of Object.entries(source.tiers)) {
  console.log(`\n=== ${tier} ===`)
  for (const raw of names) {
    const { id, how } = resolve(raw)
    console.log(`  ${raw.padEnd(24)} -> ${id ?? '—'} ${how === 'exact' ? '' : `(${how})`} ${id ? formsOf(id) : ''}`)
  }
}
