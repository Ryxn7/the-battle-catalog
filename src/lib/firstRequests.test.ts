// @vitest-environment jsdom
import { createClient, type Session } from '@supabase/supabase-js'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchWithEarlyRows } from './earlyRows'
import { firstRequests, PAGE_TABLES } from './firstRequests'
import { PAGE_PATHS } from './pages'
import { keepRowsOf } from './tableStore'

const asked: string[] = []
vi.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: createClient('https://fake.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url) => {
        asked.push(String(url))
        return new Response('[]', { headers: { 'content-type': 'application/json' } })
      },
    },
  }),
}))
vi.mock('./auth', () => ({ useAuth: () => ({ session: { user: { id: 'a' } }, demo: false }) }))

afterEach(() => {
  keepRowsOf(undefined)
  vi.unstubAllGlobals()
  delete window.__early
})

it('asks early for exactly what the hooks ask for first', async () => {
  const { supabase } = await import('./supabase')
  vi.spyOn(supabase!.auth, 'getSession').mockResolvedValue({
    data: { session: { user: { id: 'a' } } as Session },
    error: null,
  })
  const hooks = [
    (await import('../hooks/useUserCats')).useUserCats,
    (await import('../hooks/useUserTalents')).useUserTalents,
    (await import('../hooks/useUserStages')).useUserStages,
    (await import('../hooks/useUserMaterials')).useUserMaterials,
  ]
  renderHook(() => hooks.map((use) => use()))
  await waitFor(() => expect(asked).toHaveLength(4))
  // The Dashboard shows all four tables.
  expect(asked.sort()).toEqual(
    firstRequests('/').map((path) => `https://fake.invalid/rest/v1/${path}`).sort(),
  )
})

it('covers every page', () => {
  expect(Object.keys(PAGE_TABLES).sort()).toEqual([...PAGE_PATHS].sort())
})

const ADDRESS = 'https://fake.invalid/rest/v1/user_cats'
const as = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })
const early = (answer: Response | null, at = Date.now()) => {
  window.__early = { token: 'mine', at, rows: { [ADDRESS]: Promise.resolve(answer) } }
}
const text = async (r: Promise<Response>) => (await r).text()

beforeEach(() => vi.stubGlobal('fetch', async () => new Response('server')))

it('uses an early answer once, then asks the server', async () => {
  early(new Response('early'))
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('early')
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('server')
})

it('ignores an early answer that is for another sign-in, too old, or failed', async () => {
  early(new Response('early'))
  expect(await text(fetchWithEarlyRows(ADDRESS, as('someone else')))).toBe('server')
  early(new Response('early'), Date.now() - 60_000)
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('server')
  early(new Response('expired', { status: 401 }))
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('server')
  early(null)
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('server')
})

it('drops early answers once anything is saved', async () => {
  early(new Response('early'))
  await fetchWithEarlyRows(ADDRESS, { method: 'POST', ...as('mine') })
  expect(await text(fetchWithEarlyRows(ADDRESS, as('mine')))).toBe('server')
})
