// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { AuthProvider } from './lib/auth'
import { rememberDemo } from './lib/demo'
import { newFriendCode, parseCode, showCode } from './lib/friends'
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

const OTHER = 'user-b'
const slow = { timeout: 10_000 }
let server: FakeServer

const openAs = (user: string | null, path = '/friends') => {
  cleanup()
  keepRowsOf(undefined)
  server.signedInAs = user
  server.client.auth.getSession = (async () => ({
    data: { session: user ? { user: { id: user, user_metadata: { full_name: 'Real Name' } } } : null },
    error: null,
  })) as unknown as typeof server.client.auth.getSession
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
}
const pastSaveDelay = () => act(() => new Promise((r) => setTimeout(r, 600)))
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const ask = async (code: string) => {
  await screen.findByLabelText(/Add a friend/, {}, slow)
  type(/Add a friend/, code)
  fireEvent.click(screen.getByText('Send request'))
}
const friendship = () => server.tables.friendships?.[0]

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  // As newer browsers do, which once crashed the way back from a friend's cats.
  window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo
  sessionStorage.clear()
  localStorage.clear()
  server = new FakeServer()
  ctx.server = server
  server.client.auth.onAuthStateChange = (() => ({
    data: { subscription: { unsubscribe: () => {} } },
  })) as unknown as typeof server.client.auth.onAuthStateChange
  server.tables.user_cats = [
    { user_id: OTHER, cat_id: 0, owned: true, form: 1, level: 50, plus_level: 30 },
    { user_id: OTHER, cat_id: 1, owned: false, form: 0, level: 20, plus_level: 0 },
  ]
  server.tables.user_shares = [
    { user_id: USER_ID, code: null, name: 'Mina' },
    { user_id: OTHER, code: null, name: 'Tomo' },
  ]
  server.tables.user_friend_codes = [
    { user_id: USER_ID, code: 'aaaa2222' },
    { user_id: OTHER, code: 'bbbb3333' },
  ]
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
})

it('makes codes the database accepts, and reads them however they are typed', () => {
  const code = newFriendCode()
  expect(code).toMatch(/^[a-z0-9]{8}$/)
  expect(parseCode(` ${showCode(code)} `)).toBe(code)
  expect(parseCode('abcd-234')).toBeNull()
  expect(parseCode('abcd-234!')).toBeNull()
})

it('gives no code until a name is typed, and never takes it from the sign-in', async () => {
  server.tables.user_shares = []
  server.tables.user_friend_codes = []
  openAs(USER_ID)
  const button = await screen.findByText<HTMLButtonElement>('Get my code', {}, slow)
  expect(button.disabled).toBe(true)
  expect(screen.queryByDisplayValue('Real Name')).toBeNull()
  type(/Your name/, 'Mina')
  fireEvent.click(button)
  await pastSaveDelay()
  expect(server.tables.user_shares).toMatchObject([{ user_id: USER_ID, name: 'Mina', code: null }])
  const { code } = server.tables.user_friend_codes[0] as { code: string }
  expect(screen.getByText(showCode(code))).toBeTruthy()
}, 30_000)

it('goes from a request to seeing each other’s cats, and stops when removed', async () => {
  openAs(USER_ID)
  await ask('BBBB-3333')
  await screen.findByText('Request sent to Tomo.')
  expect(screen.getByText('Waiting for an answer')).toBeTruthy()
  expect(screen.queryByText('See cats')).toBeNull()

  openAs(OTHER)
  fireEvent.click(await screen.findByLabelText('Accept Mina', {}, slow))
  await pastSaveDelay()
  expect(friendship()!.accepted_at).toBeTruthy()

  openAs(USER_ID)
  fireEvent.click(await screen.findByLabelText('See Tomo’s cats', {}, slow))
  await screen.findByText('Tomo’s collection', {}, slow)
  expect(screen.getByText('Lv 50+30 · Evolved')).toBeTruthy()
  expect(screen.getAllByText(/^Lv /)).toHaveLength(1)

  fireEvent.click(screen.getByText('All friends'))
  fireEvent.click(screen.getByLabelText('Remove Tomo'))
  fireEvent.click(screen.getByText('Yes, remove'))
  expect(screen.queryByText('Tomo')).toBeNull()
  await pastSaveDelay()
  expect(server.tables.friendships).toEqual([])
}, 40_000)

it('makes two players who ask each other friends at once', async () => {
  server.tables.friendships = [{ id: 'f', requester: OTHER, addressee: USER_ID, accepted_at: null }]
  openAs(USER_ID)
  await ask('bbbb3333')
  await screen.findByText('You and Tomo are friends.')
  expect(screen.getByText('See cats')).toBeTruthy()
  expect(server.tables.friendships).toHaveLength(1)
}, 20_000)

it('explains a code that leads nowhere, and a request that did not get through', async () => {
  openAs(USER_ID)
  await ask('abc')
  await screen.findByText(/has 8 letters and numbers/)
  await ask('cccc4444')
  await screen.findByText(/No player has this code/)
  await ask('aaaa2222')
  await screen.findByText(/your own code/)
  server.fail = () => SERVER_ERROR
  await ask('bbbb3333')
  await screen.findByText(/didn’t go through/, {}, slow)
  expect(server.tables.friendships ?? []).toEqual([])
}, 40_000)

it('shows nothing of someone who is not a friend', async () => {
  server.tables.friendships = [{ id: 'f', requester: USER_ID, addressee: OTHER, accepted_at: null }]
  openAs(USER_ID, '/friends?see=f')
  await screen.findByText(/aren’t friends here/, {}, slow)
  expect(screen.queryByText(/Tomo/)).toBeNull()
}, 20_000)

it('says so until the database has the tables', async () => {
  server.fail = (_m, table) =>
    table === 'user_friend_codes'
      ? { status: 404, body: { code: 'PGRST205', message: 'no table' } }
      : table === 'my_friends'
        ? { status: 404, body: { code: 'PGRST202', message: 'no function' } }
        : null
  openAs(USER_ID)
  await screen.findByText(/isn’t switched on yet/, {}, slow)
}, 20_000)

it('works in the demo without the database', async () => {
  rememberDemo(true)
  openAs(null)
  fireEvent.click(await screen.findByLabelText('Accept Another player', {}, slow))
  expect(screen.getAllByText('See cats')).toHaveLength(2)
  type(/Your name/, 'Mina')
  fireEvent.click(screen.getByText('Get my code'))
  await ask('bbbb3333')
  await screen.findByText(/This is the sample account/)
  fireEvent.click(screen.getByLabelText('See Sample friend’s cats'))
  await screen.findByText('Sample friend’s collection', {}, slow)
  await waitFor(() => expect(screen.getAllByText(/^Lv /).length).toBeGreaterThan(0))
  await pastSaveDelay()
  expect(server.requests).toEqual([])
}, 30_000)
