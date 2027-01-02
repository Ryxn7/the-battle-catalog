// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { AuthProvider } from './lib/auth'
import { rememberDemo } from './lib/demo'
import { keepRowsOf } from './lib/tableStore'
import { FakeServer, SERVER_ERROR, USER_ID } from './test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown }))
vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('./components/NightSides', () => ({ default: () => null }))

const slow = { timeout: 10_000 }
const mine = <R extends object>(row: R) => ({ user_id: USER_ID, ...row })
const TAMA = mine({ cat_id: 7, owned: true, form: 2, level: 50, plus_level: 30 })
const TABLES = {
  user_cats: [mine({ cat_id: 0, owned: true, form: 1, level: 20, plus_level: 0 }), TAMA],
  user_talents: [mine({ cat_id: 7, talent_id: 1, level: 9 })],
  user_materials: [mine({ material_id: 'red', quantity: 40 })],
  user_stage_progress: [mine({ stage_id: 'main_3000', cleared: true, stars: 1 })],
  user_resources: [mine({ cat_food: 900, rare_tickets: 5, platinum_tickets: 2, legend_tickets: 1 })],
  user_seed_state: [mine({ seed: 222, last_id: 30, history: [{ seed: '111', lastId: 0, from: '1A', name: 'Tin Cat' }] })],
  user_shares: [mine({ code: 'abcdefgh23456789', name: 'Mina' })],
  user_friend_codes: [mine({ code: 'abcd2345' })],
}
const copyOf = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

let server: FakeServer
let files: Blob[]
const signedIn = (yes: boolean) => {
  server.signedInAs = yes ? USER_ID : null
  server.client.auth.getSession = (async () => ({
    data: { session: server.signedInAs ? { user: { id: USER_ID, email: 'real@example.com', user_metadata: { full_name: 'Real Name' } } } : null },
    error: null,
  })) as unknown as typeof server.client.auth.getSession
}
const open = async () => {
  render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByText('Back up your data', {}, slow)
}
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)))
const textOf = (blob: Blob) =>
  new Promise<string>((done) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result as string)
    reader.readAsText(blob)
  })
const download = async () => {
  const before = files.length
  fireEvent.click(screen.getByText('Download a backup'))
  await waitFor(() => expect(files).toHaveLength(before + 1), slow)
  return textOf(files.at(-1)!)
}
const choose = (text: string) =>
  fireEvent.change(screen.getByLabelText('Backup file'), {
    target: { files: [new File([text], 'backup.json', { type: 'application/json' })] },
  })
const replaceButton = () => screen.findByText('Replace my data', {}, slow)
const saved = () => screen.findByText(/is loaded and saved/, {}, slow)
const writes = () => server.requests.filter((r) => r.method !== 'GET' && r.table.startsWith('user_'))

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  window.scrollTo = () => {}
  sessionStorage.clear()
  localStorage.clear()
  localStorage.setItem('tour-seen:welcome', '1')
  files = []
  URL.createObjectURL = (blob) => {
    files.push(blob as Blob)
    return 'blob:backup'
  }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = () => {}
  server = new FakeServer()
  ctx.server = server
  server.client.auth.onAuthStateChange = (() => ({
    data: { subscription: { unsubscribe: () => {} } },
  })) as unknown as typeof server.client.auth.onAuthStateChange
  server.tables = copyOf(TABLES)
  signedIn(true)
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
})

it('brings back everything after it was wiped, and leaves sharing and friends alone', async () => {
  await open()
  const file = await download()
  cleanup()
  keepRowsOf(undefined)
  const { user_shares, user_friend_codes } = server.tables
  server.tables = { user_shares, user_friend_codes }
  await open()
  choose(file)
  fireEvent.click(await replaceButton())
  await saved()
  for (const [table, rows] of Object.entries(TABLES)) expect(server.tables[table], table).toEqual(rows)
}, 40_000)

it('holds nothing that says whose it is', async () => {
  await open()
  const file = await download()
  for (const secret of [USER_ID, 'real@example.com', 'Real Name', 'Mina', 'abcdefgh23456789', 'abcd2345'])
    expect(file).not.toContain(secret)
}, 20_000)

it('removes what was added after the backup, and can undo the whole thing', async () => {
  await open()
  const file = await download()
  cleanup()
  keepRowsOf(undefined)
  server.tables.user_cats[1] = { ...TAMA, level: 60 }
  server.tables.user_cats.push(mine({ cat_id: 9, owned: true, form: 1, level: 30, plus_level: 1 }))
  server.tables.user_talents.push(mine({ cat_id: 9, talent_id: 2, level: 5 }))
  server.tables.user_materials.push(mine({ material_id: 'blue', quantity: 3 }))
  server.tables.user_stage_progress.push(mine({ stage_id: 'main_3001', cleared: true, stars: 1 }))
  server.tables.user_resources[0].cat_food = 5
  const newer = copyOf(server.tables)
  await open()
  choose(file)
  await replaceButton()
  await wait(600)
  expect(writes()).toEqual([])
  fireEvent.click(await replaceButton())
  await saved()
  expect(server.row('user_cats', { cat_id: 7 })).toEqual(TAMA)
  expect(server.row('user_cats', { cat_id: 9 })).toMatchObject({ owned: false, form: 0, level: 1, plus_level: 0 })
  expect(server.row('user_talents', { cat_id: 9 })?.level).toBe(0)
  expect(server.row('user_materials', { material_id: 'blue' })?.quantity).toBe(0)
  expect(server.tables.user_stage_progress).toEqual(TABLES.user_stage_progress)
  expect(server.tables.user_resources).toEqual(TABLES.user_resources)
  fireEvent.click(screen.getByText('Undo'))
  await screen.findByText(/back to how it was/, {}, slow)
  await waitFor(() => expect(server.tables).toEqual(newer), slow)
}, 40_000)

it('replaces what another device saved while this page was open', async () => {
  await open()
  const file = await download()
  choose(file)
  const replace = await replaceButton()
  // This page still shows level 50, so comparing with the screen would miss it.
  server.tables.user_cats[1] = { ...TAMA, level: 60 }
  server.tables.user_materials.push(mine({ material_id: 'blue', quantity: 3 }))
  fireEvent.click(replace)
  await saved()
  expect(server.row('user_cats', { cat_id: 7 })).toEqual(TAMA)
  expect(server.row('user_materials', { material_id: 'blue' })?.quantity).toBe(0)
  // And only that: nothing else was different.
  expect(writes().flatMap((r) => r.body)).toEqual(
    expect.arrayContaining([mine({ cat_id: 7, level: 50 }), mine({ material_id: 'blue', quantity: 0 })]),
  )
  expect(writes().flatMap((r) => r.body)).toHaveLength(2)
}, 30_000)

it('puts what another device saved into the backup', async () => {
  await open()
  server.tables.user_cats[1] = { ...TAMA, level: 60 }
  expect(JSON.parse(await download()).cats).toContainEqual([7, true, 2, 60, 30])
}, 20_000)

it('never puts an older seed over the one in use, but fills an empty one', async () => {
  await open()
  const file = await download()
  server.tables.user_seed_state[0] = mine({ seed: 999, last_id: 1, history: [] })
  choose(file)
  fireEvent.click(await replaceButton())
  await saved()
  await wait(600)
  expect(server.tables.user_seed_state[0].seed).toBe(999)
}, 30_000)

it('takes a filled-in seed out again when undone', async () => {
  await open()
  const file = await download()
  server.tables.user_seed_state = []
  choose(file)
  fireEvent.click(await replaceButton())
  await saved()
  expect(server.tables.user_seed_state).toEqual(TABLES.user_seed_state)
  fireEvent.click(screen.getByText('Undo'))
  await screen.findByText(/back to how it was/, {}, slow)
  expect(server.tables.user_seed_state[0]).toMatchObject({ seed: null, history: [] })
}, 30_000)

it.each(['user_cats', 'user_resources'])('makes no file and changes nothing when %s does not answer', async (down) => {
  await open()
  const file = await download()
  server.fail = (m, table) => (m === 'GET' && table === down ? SERVER_ERROR : null)
  fireEvent.click(screen.getByText('Download a backup'))
  await screen.findByText(/No backup was made/, {}, slow)
  expect(files).toHaveLength(1)
  choose(file)
  await screen.findByText(/Nothing was changed/, {}, slow)
  expect(screen.queryByText('Replace my data')).toBeNull()
  server.fail = () => null
  choose(file)
  const replace = await replaceButton()
  server.tables.user_cats = []
  server.fail = (m, table) => (m === 'GET' && table === down ? SERVER_ERROR : null)
  fireEvent.click(replace)
  await screen.findByText(/Nothing was changed/, {}, slow)
  await wait(600)
  expect(writes()).toEqual([])
}, 30_000)

it('does not say saved before the server has it, and keeps trying', async () => {
  await open()
  const file = await download()
  server.tables.user_cats = []
  server.fail = (m) => (m === 'GET' ? null : SERVER_ERROR)
  choose(file)
  fireEvent.click(await replaceButton())
  await screen.findByText(/Saving/, {}, slow)
  await wait(1_000)
  expect(screen.queryByText(/is loaded and saved/)).toBeNull()
  server.fail = () => null
  await saved()
  expect(server.tables.user_cats).toEqual(TABLES.user_cats)
}, 30_000)

it('explains a wrong file and lets the player choose another', async () => {
  await open()
  const file = await download()
  choose('a holiday photo')
  await screen.findByText(/isn’t a backup/, {}, slow)
  expect(screen.queryByText('Replace my data')).toBeNull()
  choose(file)
  await replaceButton()
  expect(screen.queryByText(/isn’t a backup/)).toBeNull()
  fireEvent.click(screen.getByText('Cancel'))
  await wait(600)
  expect(writes()).toEqual([])
}, 20_000)

it('works in the demo without the database, and keeps its cats out of a real account', async () => {
  signedIn(false)
  rememberDemo(true)
  await open()
  const file = await download()
  choose(file)
  fireEvent.click(await replaceButton())
  await screen.findByText(/is loaded/, {}, slow)
  expect(server.requests).toEqual([])
  cleanup()
  keepRowsOf(undefined)
  rememberDemo(false)
  signedIn(true)
  await open()
  choose(file)
  await screen.findByText(/sample account/, {}, slow)
  expect(screen.queryByText('Replace my data')).toBeNull()
}, 40_000)
