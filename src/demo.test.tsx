// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import App from './App'
import { AuthProvider } from './lib/auth'
import { loadSample } from './lib/demo'
import { keepRowsOf } from './lib/tableStore'
import { deviceState, NO_POSITION, setDeviceState } from './lib/seedState'
import { catById, materialById, subChapterIds, talentsFor } from './data/loader'
import { FakeServer, USER_ID } from './test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown }))
vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('./components/NightSides', () => ({ default: () => null }))
vi.mock('./lib/godfat', async (original) => ({
  ...(await original<typeof import('./lib/godfat')>()),
  loadGodfatData: async () => ({ events: [], kinds: {}, cats: {}, gacha: {} }),
  groupEvents: () => ({ ongoing: [], upcoming: [], past: [], platinum: [], legend: [], otherCapsules: [] }),
  bannerNotice: () => null,
}))

let server: FakeServer
let signIn: (session: Session | null) => void
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
const tryIt = async () => fireEvent.click(await screen.findByText('Try it without signing in'))
/** Longer than the delay before an edit is sent. */
const pastSaveDelay = () => act(() => new Promise((r) => setTimeout(r, 600)))

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  window.scrollTo = () => {}
  sessionStorage.clear()
  server = new FakeServer()
  server.signedInAs = null
  ctx.server = server
  server.client.auth.onAuthStateChange = ((listener: (event: string, s: Session | null) => void) => {
    signIn = (s) => listener('SIGNED_IN', s)
    return { data: { subscription: { unsubscribe: () => {} } } }
  }) as unknown as typeof server.client.auth.onAuthStateChange
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
  setDeviceState(NO_POSITION)
})

it('shows the sample account and never contacts the database, even for edits', async () => {
  open('/collection')
  await tryIt()
  // This one button, not how many there are: the list is still drawing itself.
  const [button] = await screen.findAllByTitle('Mark owned', {}, { timeout: 10_000 })
  fireEvent.click(button)
  expect(button.getAttribute('aria-pressed')).toBe('true')
  // Coming back to the browser tab must not undo the edit.
  act(() => void window.dispatchEvent(new Event('focus')))
  await pastSaveDelay()
  expect(button.isConnected && button.getAttribute('aria-pressed')).toBe('true')
  expect(server.requests).toEqual([])
  expect(screen.getByText('Sign in')).toBeTruthy()
  expect(screen.queryByText('Sign out')).toBeNull()
}, 20_000)

it('leaves a seed this browser kept for a real player alone', async () => {
  setDeviceState({ seedInput: '777', lastId: 5 })
  open('/seed')
  await tryIt()
  await screen.findByDisplayValue((await loadSample()).seed.seedInput, {}, { timeout: 10_000 })
  await pastSaveDelay()
  expect(deviceState()).toMatchObject({ seedInput: '777', lastId: 5 })
  expect(screen.queryByDisplayValue('777')).toBeNull()
}, 20_000)

it('stays in the demo after a reload, and leaves it on request', async () => {
  open('/materials')
  await tryIt()
  cleanup()
  open('/materials')
  fireEvent.click(await screen.findByText('Leave the demo'))
  expect(await screen.findByText('Continue with Google')).toBeTruthy()
  cleanup()
  open('/materials')
  expect(await screen.findByText('Continue with Google')).toBeTruthy()
})

it('offers every way to sign in from the demo, and signs in with the one picked', async () => {
  const signInWithOAuth = vi.fn(async () => ({}))
  Object.assign(server.client.auth, { signInWithOAuth })
  open('/materials')
  await tryIt()
  fireEvent.click(await screen.findByText('Sign in'))
  expect(await screen.findByText('Continue with Google')).toBeTruthy()
  fireEvent.click(screen.getByText('Continue with Discord'))
  expect(signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({ provider: 'discord' }))
})

it('replaces the sample with the real account on signing in, for good', async () => {
  server.tables.user_cats = [{ user_id: USER_ID, cat_id: 0, owned: true, form: 0, level: 1, plus_level: 0 }]
  open('/')
  await tryIt()
  await screen.findByText(/270 cats tracked/, {}, { timeout: 10_000 })
  server.signedInAs = USER_ID
  act(() => signIn({ user: { id: USER_ID, user_metadata: {} } } as unknown as Session))
  await screen.findByText(/1 cats tracked/, {}, { timeout: 10_000 })
  expect(screen.queryByText('Leave the demo')).toBeNull()
  expect(server.requests.every((r) => r.method === 'GET')).toBe(true)
  server.signedInAs = null
  act(() => signIn(null))
  expect(await screen.findByText('Continue with Google')).toBeTruthy()
}, 20_000)

it('has a sample account that matches the game data', async () => {
  const sample = await loadSample()
  for (const [id, form] of sample.cats) expect(catById.get(id)?.forms[form], `cat ${id}`).toBeTruthy()
  const forms = new Map(sample.cats.map(([id, form]) => [id, form]))
  for (const [id, talentId, level] of sample.talents) {
    const talent = talentsFor(id).find((t) => t.id === talentId)
    expect(level, `talent ${id}:${talentId}`).toBeLessThanOrEqual(talent?.maxLevel ?? -1)
    expect(forms.get(id), `cat ${id} has talents`).toBeGreaterThanOrEqual(2)
  }
  for (const id of Object.keys(sample.materials)) expect(materialById.has(id), id).toBe(true)
  for (const id of Object.keys(sample.stages)) expect(subChapterIds.has(id), id).toBe(true)
})
