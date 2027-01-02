import { describe, expect, it } from 'vitest'
import { readBackup, writeBackup, type Backup } from './backup'

const backup: Backup = {
  savedAt: '2027-01-02T08:00:00.000Z',
  sample: false,
  cats: new Map([
    [0, { cat_id: 0, owned: true, form: 2, level: 50, plus_level: 30 }],
    [1, { cat_id: 1, owned: false, form: 0, level: 20, plus_level: 0 }],
  ]),
  talents: new Map([['0:3', { cat_id: 0, talent_id: 3, level: 9 }]]),
  materials: new Map([['red', 40]]),
  stages: new Map([['main_3000', 1]]),
  resources: { cat_food: 900, rare_tickets: 5, platinum_tickets: 2, legend_tickets: 1 },
  seed: { seedInput: '222', lastId: 30, history: [{ seed: '111', lastId: 0, from: '1A', name: 'Tin Cat' }] },
}
const text = writeBackup(backup)
const changed = (change: (file: any) => void) => {
  const file = JSON.parse(text)
  change(file)
  return () => readBackup(JSON.stringify(file))
}

it('reads back exactly what it wrote', () => {
  expect(readBackup(text)).toEqual(backup)
  expect(readBackup(writeBackup({ ...backup, seed: null }))).toEqual({ ...backup, seed: null })
})

it('reads a file whose first bytes are a byte order mark', () => {
  expect(readBackup('\ufeff' + text)).toEqual(backup)
})

it('refuses a file that was cut off anywhere', () => {
  for (let end = 0; end < text.trimEnd().length; end++) expect(() => readBackup(text.slice(0, end))).toThrow()
})

it.each(['', 'null', '[]', '5', '{}', '{"app":"other"}', '<html></html>'])('refuses %j as not a backup', (other) => {
  expect(() => readBackup(other)).toThrow(/isn’t a backup/)
})

it('asks for a reload when the file comes from a newer version of the site', () => {
  expect(changed((f) => (f.version = 2))).toThrow(/newer version/)
})

// Every one of these would be refused by the database, or wipe what it replaces.
describe('refuses a damaged file', () => {
  const damage: [string, (f: any) => void][] = [
    ...['cats', 'talents', 'materials', 'stages', 'resources', 'seed', 'savedAt', 'version'].map(
      (part): [string, (f: any) => void] => [`without ${part}`, (f) => delete f[part]],
    ),
    ['cat level 0', (f) => (f.cats[0][3] = 0)],
    ['cat level 61', (f) => (f.cats[0][3] = 61)],
    ['plus level 121', (f) => (f.cats[0][4] = 121)],
    ['form 4', (f) => (f.cats[0][2] = 4)],
    ['owned as text', (f) => (f.cats[0][1] = 'yes')],
    ['a fraction for a level', (f) => (f.cats[0][3] = 1.5)],
    ['a level as text', (f) => (f.cats[0][3] = '50')],
    ['a short cat row', (f) => f.cats[0].pop()],
    ['the same cat twice', (f) => f.cats.push(f.cats[0])],
    ['a negative talent level', (f) => (f.talents[0][2] = -1)],
    ['a negative count', (f) => (f.materials.red = -1)],
    ['a count too big to store', (f) => (f.materials.red = 2 ** 31)],
    ['five stars', (f) => (f.stages.main_3000 = 5)],
    ['a missing ticket count', (f) => delete f.resources.rare_tickets],
    ['a seed of letters', (f) => (f.seed.seedInput = 'abc')],
    ['a broken roll history', (f) => (f.seed.history = [{}])],
    ['a date that is none', (f) => (f.savedAt = 'yesterday')],
  ]
  it.each(damage)('%s', (_, change) => {
    expect(changed(change)).toThrow(/damaged/)
  })
})
