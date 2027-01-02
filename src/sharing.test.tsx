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

const CODE = 'abcdefgh23456789'
const slow = { timeout: 10_000 }
let server: FakeServer
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
const pastSaveDelay = () => act(() => new Promise((r) => setTimeout(r, 600)))
const share = () => server.tables.user_shares?.[0]
const signedIn = (yes: boolean) => {
  server.signedInAs = yes ? USER_ID : null
  server.client.auth.getSession = (async () => ({
    data: { session: yes ? { user: { id: USER_ID, user_metadata: { full_name: 'Real Name' } } } : null },
    error: null,
  })) as unknown as typeof server.client.auth.getSession
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  window.scrollTo = () => {}
  sessionStorage.clear()
  localStorage.clear()
  server = new FakeServer()
  ctx.server = server
  server.client.auth.onAuthStateChange = (() => ({
    data: { subscription: { unsubscribe: () => {} } },
  })) as unknown as typeof server.client.auth.onAuthStateChange
  server.tables.user_cats = [
    { user_id: USER_ID, cat_id: 0, owned: true, form: 1, level: 50, plus_level: 30 },
    { user_id: USER_ID, cat_id: 1, owned: false, form: 0, level: 20, plus_level: 0 },
  ]
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
})

it('is off until turned on, and each link stays dead once turned off', async () => {
  signedIn(true)
  open('/collection')
  const turnOn = await screen.findByText('Turn on sharing', {}, slow)
  await pastSaveDelay()
  expect(server.writes('user_shares')).toEqual([])
  fireEvent.click(turnOn)
  await pastSaveDelay()
  const first = share()!.code
  expect(first).toMatch(/^[a-z0-9]{16}$/) // as the database demands
  expect(share()!.name).toBe('') // never the name from the sign-in
  expect(screen.getByLabelText<HTMLInputElement>('Link to your collection').value).toContain(`/c/${first}`)
  fireEvent.click(screen.getByText('Turn off'))
  fireEvent.click(screen.getByText('Yes, turn off'))
  await pastSaveDelay()
  expect(share()!.code).toBeNull()
  fireEvent.click(screen.getByText('Turn on sharing'))
  await pastSaveDelay()
  expect(share()!.code).not.toBe(first)
}, 30_000)

it('shows a signed-out visitor the owned cats and the chosen name only', async () => {
  signedIn(false)
  server.tables.user_shares = [{ user_id: USER_ID, code: CODE, name: 'Mina' }]
  open(`/c/${CODE}`)
  await screen.findByText('Mina’s collection', {}, slow)
  expect(screen.getByText('Lv 50+30 · Evolved')).toBeTruthy()
  expect(screen.getAllByText(/^Lv /)).toHaveLength(1)
  expect(server.requests.map((r) => r.table)).toEqual(['shared_collection'])
}, 20_000)

it('says so when nothing is shared there, and can retry when the server is down', async () => {
  signedIn(false)
  open(`/c/${CODE}`)
  await screen.findByText(/no collection at this link/, {}, slow)
  cleanup()
  server.fail = () => SERVER_ERROR
  open(`/c/${CODE}`)
  const again = await screen.findByText('Try again', {}, slow)
  server.fail = () => null
  server.tables.user_shares = [{ user_id: USER_ID, code: CODE, name: '' }]
  fireEvent.click(again)
  await screen.findByText('A Battle Cats collection', {}, slow)
}, 30_000)

it('hides sharing until the database has the table', async () => {
  signedIn(true)
  server.fail = (_m, table) =>
    table === 'user_shares' ? { status: 404, body: { code: 'PGRST205', message: 'no table' } } : null
  open('/collection')
  await screen.findByText('Cats owned', {}, slow)
  await pastSaveDelay()
  expect(screen.queryByText('Share your collection')).toBeNull()
  expect(screen.queryByText(/Failed to load/)).toBeNull()
}, 20_000)

it('works in the demo without the database', async () => {
  signedIn(false)
  rememberDemo(true)
  open('/collection')
  const turnOn = await screen.findByText<HTMLButtonElement>('Turn on sharing', {}, slow)
  await waitFor(() => expect(turnOn.disabled).toBe(false))
  fireEvent.click(turnOn)
  const link = screen.getByLabelText<HTMLInputElement>('Link to your collection').value
  await pastSaveDelay()
  cleanup()
  open(new URL(link).pathname)
  await screen.findByText('Sample player’s collection', {}, slow)
  expect(server.requests).toEqual([])
}, 30_000)
