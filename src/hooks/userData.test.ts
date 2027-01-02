// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { FakeServer, SERVER_ERROR, USER_ID } from '../test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown, session: null as unknown }))
vi.mock('../lib/supabase', () => ({
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: ctx.session, loading: false }) }))

let server: FakeServer
let listen: MockInstance<typeof window.addEventListener>
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const failWrites = (method: string) => (method === 'GET' ? null : SERVER_ERROR)
const failLoads = (method: string) => (method === 'GET' ? SERVER_ERROR : null)

// Each test gets its own copy of the app modules, as if the page was reloaded.
const hooks = async () => ({
  ...(await import('./useUserCats')),
  ...(await import('./useUserTalents')),
  ...(await import('./useUserMaterials')),
  ...(await import('./useUserStages')),
  ...(await import('./useUserResources')),
  ...(await import('./useSeedSession')),
  ...(await import('./useUserShare')),
  ...(await import('./useFriends')),
})

const TAMA = { user_id: USER_ID, cat_id: 7, owned: true, form: 2, level: 50, plus_level: 30 }

const SEED_ROW = {
  user_id: USER_ID,
  seed: 222,
  last_id: 30,
  history: [{ seed: '111', lastId: 0, from: '1A', name: 'Tin Cat' }],
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  vi.resetModules()
  server = new FakeServer()
  ctx.server = server
  ctx.session = { user: { id: USER_ID } }
  listen = vi.spyOn(window, 'addEventListener')
})
afterEach(() => {
  cleanup()
  // Drop the listeners of this test's copy of the app.
  for (const [type, fn] of listen.mock.calls) window.removeEventListener(type, fn)
  listen.mockRestore()
  vi.useRealTimers()
})

/** One edit per hook, starting from data that the edit must not damage. */
const cases = [
  {
    name: 'cats',
    table: 'user_cats',
    seed: [TAMA],
    edit: (h: any) => h.update(7, { plus_level: 31 }),
    use: async () => (await hooks()).useUserCats,
    saved: { ...TAMA, plus_level: 31 },
  },
  {
    name: 'talents',
    table: 'user_talents',
    seed: [{ user_id: USER_ID, cat_id: 7, talent_id: 1, level: 9 }],
    edit: (h: any) => h.setLevel(7, 1, h.getLevel(7, 1) + 1),
    use: async () => (await hooks()).useUserTalents,
    saved: { user_id: USER_ID, cat_id: 7, talent_id: 1, level: 10 },
  },
  {
    name: 'materials',
    table: 'user_materials',
    seed: [{ user_id: USER_ID, material_id: 'red', quantity: 40 }],
    edit: (h: any) => h.setQuantity('red', h.getQuantity('red') + 1),
    use: async () => (await hooks()).useUserMaterials,
    saved: { user_id: USER_ID, material_id: 'red', quantity: 41 },
  },
  {
    name: 'stages',
    table: 'user_stage_progress',
    seed: [{ user_id: USER_ID, stage_id: 's1', cleared: true, stars: 3 }],
    edit: (h: any) => h.setStars('s1', h.getStars('s1') + 1),
    use: async () => (await hooks()).useUserStages,
    saved: { user_id: USER_ID, stage_id: 's1', cleared: true, stars: 4 },
  },
  {
    name: 'resources',
    table: 'user_resources',
    seed: [{ user_id: USER_ID, cat_food: 900, rare_tickets: 5, platinum_tickets: 2, legend_tickets: 1 }],
    edit: (h: any) => h.update({ cat_food: 1050 }),
    use: async () => (await hooks()).useUserResources,
    saved: { user_id: USER_ID, cat_food: 1050, rare_tickets: 5, platinum_tickets: 2, legend_tickets: 1 },
  },
  {
    name: 'seed',
    table: 'user_seed_state',
    seed: [SEED_ROW],
    edit: (h: any) => h.undoRoll(),
    use: async () => (await hooks()).useSeedSession,
    saved: { user_id: USER_ID, seed: 111, last_id: 0, history: [] },
  },
  {
    name: 'sharing',
    table: 'user_shares',
    seed: [{ user_id: USER_ID, code: 'abcdefgh23456789', name: 'Tama' }],
    edit: (h: any) => h.setName('Mina'),
    use: async () => (await hooks()).useUserShare,
    saved: { user_id: USER_ID, code: 'abcdefgh23456789', name: 'Mina' },
  },
  {
    name: 'friend code',
    table: 'user_friend_codes',
    seed: [{ user_id: USER_ID, code: 'abcd2345' }],
    edit: (h: any) => h.makeCode(),
    use: async () => (await hooks()).useFriends,
    saved: { user_id: USER_ID, code: expect.stringMatching(/^(?!abcd2345)[a-z0-9]{8}$/) },
  },
]

describe.each(cases)('$name', ({ table, seed, edit, use, saved }) => {
  beforeEach(() => {
    server.tables[table] = seed.map((r) => ({ ...r }))
  })

  it('refuses edits after a failed load, so stored data survives', async () => {
    server.fail = failLoads
    const { result } = renderHook((await use()) as () => any)
    await later(20_000)
    act(() => edit(result.current))
    await later(5_000)
    expect(server.tables[table]).toEqual(seed)
  })

  it('refuses edits while still loading', async () => {
    let open = () => {}
    server.gate = (m) => (m === 'GET' ? new Promise<void>((r) => (open = r)) : Promise.resolve())
    const { result } = renderHook((await use()) as () => any)
    act(() => edit(result.current))
    await later(5_000)
    open()
    await later(5_000)
    expect(server.tables[table]).toEqual(seed)
  })

  it('retries a failed save until the server has it', async () => {
    const { result } = renderHook((await use()) as () => any)
    await later(100)
    server.fail = failWrites
    act(() => edit(result.current))
    await later(1_000)
    expect(server.writes(table).length).toBeGreaterThan(0)
    server.fail = () => null
    await later(120_000)
    expect(server.tables[table]).toEqual([saved])
  })

  it('keeps an unsaved edit when the session object is refreshed', async () => {
    const { result, rerender } = renderHook((await use()) as () => any)
    await later(100)
    server.fail = failWrites
    act(() => edit(result.current))
    await later(1_000)
    // Supabase hands out a new session object on every token refresh.
    ctx.session = { user: { id: USER_ID } }
    rerender()
    await later(1_000)
    server.fail = () => null
    await later(120_000)
    expect(server.tables[table]).toEqual([saved])
  })
})

describe('saving', () => {
  const cats = async () => (await hooks()).useUserCats
  const cat = (id: number) => server.row('user_cats', { cat_id: id })

  beforeEach(() => {
    server.tables.user_cats = [{ ...TAMA }]
  })

  it('keeps retrying after the page that made the edit is left', async () => {
    const { result, unmount } = renderHook(await cats())
    await later(100)
    server.fail = failWrites
    act(() => result.current.update(7, { level: 51 }))
    await later(1_000)
    unmount()
    server.fail = () => null
    await later(120_000)
    expect(cat(7)).toMatchObject({ level: 51, form: 2 })
  })

  it('shows and builds on an unsaved edit when the page is reopened', async () => {
    const useCats = await cats()
    const first = renderHook(useCats)
    await later(100)
    server.fail = failWrites
    act(() => first.result.current.update(7, { level: 51 }))
    await later(1_000)
    first.unmount()
    const second = renderHook(useCats)
    await later(100)
    expect(second.result.current.rows.get(7)?.level).toBe(51)
    act(() => second.result.current.update(7, { form: 3 }))
    server.fail = () => null
    await later(120_000)
    expect(cat(7)).toMatchObject({ level: 51, form: 3 })
  })

  it('never lets a slow older save land on top of a newer one', async () => {
    const { result } = renderHook(await cats())
    await later(100)
    let first = true
    server.gate = (m) => {
      if (m === 'GET' || !first) return Promise.resolve()
      first = false
      return new Promise((r) => setTimeout(r, 3_000))
    }
    act(() => result.current.update(7, { level: 51 }))
    await later(1_000)
    act(() => result.current.update(7, { level: 52 }))
    await later(10_000)
    expect(cat(7)?.level).toBe(52)
  })

  it('still saves the other edits when the server rejects one of them', async () => {
    const { result } = renderHook(await cats())
    await later(100)
    server.fail = (m, _t, body) =>
      m !== 'GET' && body.some((r) => r.cat_id === 8)
        ? { status: 400, body: { code: '23514', message: 'check constraint' } }
        : null
    act(() => result.current.markManyOwned([7, 8, 9, 10]))
    await later(1_000)
    expect([cat(8), cat(9)?.owned, cat(10)?.owned]).toEqual([undefined, true, true])
  })

  it('does not send edits once another account is signed in', async () => {
    const { result } = renderHook(await cats())
    await later(100)
    act(() => result.current.update(7, { level: 51 }))
    server.signedInAs = 'user-b'
    await later(5_000)
    expect(server.writes('user_cats')).toEqual([])
  })

  it('warns before the tab closes only while something is unsaved', async () => {
    const { result } = renderHook(await cats())
    await later(100)
    const close = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(close()).toBe(false)
    act(() => result.current.update(7, { level: 51 }))
    expect(close()).toBe(true)
    await later(5_000)
    expect(close()).toBe(false)
  })
})

describe('loading', () => {
  it('works after trying again', async () => {
    server.tables.user_cats = [{ ...TAMA }]
    server.fail = failLoads
    const { result } = renderHook((await hooks()).useUserCats)
    await later(20_000)
    expect(result.current.loadError).toContain('server down')
    server.fail = () => null
    act(() => result.current.retryLoad())
    await later(100)
    expect(result.current.loadError).toBeNull()
    act(() => result.current.update(7, { level: 51 }))
    await later(1_000)
    expect(server.tables.user_cats).toEqual([{ ...TAMA, level: 51 }])
  })

  it('reads past the 1000 rows Supabase returns at a time', async () => {
    server.tables.user_talents = Array.from({ length: 1060 }, (_, i) => ({
      user_id: USER_ID,
      cat_id: i,
      talent_id: 1,
      level: 5,
    }))
    const { result } = renderHook((await hooks()).useUserTalents)
    await later(100)
    expect(result.current.getLevel(1059, 1)).toBe(5)
  })

  it('clears stages and keeps the rest', async () => {
    server.tables.user_stage_progress = ['s1', 's2', 's3'].map((stage_id) => ({
      user_id: USER_ID,
      stage_id,
      cleared: true,
      stars: 1,
    }))
    const { result } = renderHook((await hooks()).useUserStages)
    await later(100)
    act(() => result.current.setMany(['s1', 's2'], 0))
    act(() => result.current.setStars('s4', 2))
    expect([...result.current.cleared].sort()).toEqual(['s3', 's4'])
    await later(1_000)
    expect(server.tables.user_stage_progress.map((r) => [r.stage_id, r.stars])).toEqual([
      ['s3', 1],
      ['s4', 2],
    ])
  })

  it('still saves resources on a database without legend tickets', async () => {
    server.tables.user_resources = [
      { user_id: USER_ID, cat_food: 900, rare_tickets: 5, platinum_tickets: 2 },
    ]
    let gets = 0
    server.fail = (m) =>
      m === 'GET' && gets++ === 0
        ? { status: 400, body: { code: '42703', message: 'column legend_tickets does not exist' } }
        : null
    const { result } = renderHook((await hooks()).useUserResources)
    await later(100)
    expect(result.current.hasLegendTickets).toBe(false)
    act(() => result.current.update({ cat_food: 1050 }))
    await later(1_000)
    expect(server.writes('user_resources')[0].body).toEqual([
      { user_id: USER_ID, cat_food: 1050 },
    ])
  })
})

describe('a page that has no copy to show', () => {
  it('loads by itself once the server answers, without flashing in between', async () => {
    const { useFriends } = await import('./useFriends')
    server.fail = () => SERVER_ERROR
    const { result } = renderHook(useFriends)
    await later(12_000)
    const failed = () => result.current.sources.map((s) => Boolean(s.loadError))
    expect(failed()).toEqual([true, true])
    const seen = new Set<boolean>()
    for (let i = 0; i < 30; i++) {
      await later(1_000)
      seen.add(result.current.loading)
    }
    expect([...seen]).toEqual([false])
    server.fail = () => null
    await later(40_000)
    expect(failed()).toEqual([false, false])
    expect(result.current.loading).toBe(false)
  })
})

describe('changes made on another device', () => {
  const comeBack = async () => {
    act(() => void window.dispatchEvent(new Event('focus')))
    await later(100)
  }

  beforeEach(() => {
    server.tables.user_cats = [{ ...TAMA }]
  })

  it('survive an edit to another field of the same cat', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(100)
    server.row('user_cats', { cat_id: 7 })!.level = 60
    act(() => result.current.update(7, { form: 3 }))
    await later(1_000)
    expect(server.tables.user_cats).toEqual([{ ...TAMA, level: 60, form: 3 }])
  })

  it('survive marking a cat owned that the other device already added', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(100)
    server.tables.user_cats.push({ ...TAMA, cat_id: 8 })
    act(() => result.current.markManyOwned([8, 9]))
    await later(1_000)
    expect(server.row('user_cats', { cat_id: 8 })).toEqual({ ...TAMA, cat_id: 8 })
    expect(server.row('user_cats', { cat_id: 9 })).toMatchObject({ owned: true, form: 0, level: 1 })
  })

  it('survive an edit to another roll currency', async () => {
    const row = { user_id: USER_ID, cat_food: 900, rare_tickets: 5, platinum_tickets: 2, legend_tickets: 1 }
    server.tables.user_resources = [{ ...row }]
    const { result } = renderHook((await hooks()).useUserResources)
    await later(100)
    server.tables.user_resources[0].rare_tickets = 9
    act(() => result.current.update({ cat_food: 1050 }))
    await later(1_000)
    expect(server.tables.user_resources).toEqual([{ ...row, rare_tickets: 9, cat_food: 1050 }])
  })

  it('show up when you come back to the tab', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(60_000)
    server.row('user_cats', { cat_id: 7 })!.level = 60
    await comeBack()
    expect(result.current.rows.get(7)?.level).toBe(60)
  })

  it('do not replace edits still waiting to be saved here', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(60_000)
    server.fail = failWrites
    act(() => result.current.update(7, { form: 3 }))
    await later(1_000)
    server.row('user_cats', { cat_id: 7 })!.level = 60
    await comeBack()
    expect(result.current.rows.get(7)).toMatchObject({ form: 3, level: 60 })
  })

  it('do not replace an edit made and saved while the refresh was running', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(60_000)
    // The refresh reads the old row at once but is slow to answer.
    const stale = [{ ...TAMA }]
    let open = () => {}
    server.gate = (m) => (m === 'GET' ? new Promise<void>((r) => (open = r)) : Promise.resolve())
    act(() => void window.dispatchEvent(new Event('focus')))
    await later(10)
    act(() => result.current.update(7, { form: 3 }))
    await later(1_000)
    expect(server.tables.user_cats).toEqual([{ ...TAMA, form: 3 }])
    server.tables.user_cats = stale
    open()
    await later(100)
    expect(result.current.rows.get(7)?.form).toBe(3)
  })

  it('keeps the page usable when a refresh fails', async () => {
    const { result } = renderHook((await hooks()).useUserCats)
    await later(60_000)
    server.fail = failLoads
    await comeBack()
    await later(20_000)
    expect(result.current.loading).toBe(false)
    expect(result.current.loadError).toBeNull()
    act(() => result.current.update(7, { form: 3 }))
    await later(1_000)
    expect(server.tables.user_cats).toEqual([{ ...TAMA, form: 3 }])
  })
})

describe('moving between pages', () => {
  const loads = () => server.requests.filter((r) => r.method === 'GET').length
  const open = async () => renderHook((await hooks()).useUserCats)

  beforeEach(() => {
    server.tables.user_cats = [{ ...TAMA }]
  })

  it('shows what is already loaded at once', async () => {
    const first = await open()
    await later(60_000)
    first.unmount()
    const { result } = await open()
    expect(result.current.loading).toBe(false)
    expect(result.current.rows.get(7)?.level).toBe(50)
  })

  it('still picks up a change from another device', async () => {
    const first = await open()
    await later(60_000)
    first.unmount()
    server.row('user_cats', { cat_id: 7 })!.level = 60
    const { result } = await open()
    await later(100)
    expect(result.current.rows.get(7)?.level).toBe(60)
  })

  it('keeps the same rows when a reload finds nothing new', async () => {
    const { result } = await open()
    await later(60_000)
    const before = result.current.rows
    const count = loads()
    act(() => void window.dispatchEvent(new Event('focus')))
    await later(100)
    expect(loads()).toBe(count + 1)
    expect(result.current.rows).toBe(before)
  })

  it('does not reload on every quick switch', async () => {
    const first = await open()
    await later(100)
    first.unmount()
    await open()
    await later(100)
    expect(loads()).toBe(1)
  })

  it('tries again when the earlier page could not load', async () => {
    server.fail = failLoads
    const first = await open()
    await later(20_000)
    expect(first.result.current.loadError).toContain('server down')
    first.unmount()
    server.fail = () => null
    const { result } = await open()
    await later(100)
    expect(result.current.loadError).toBeNull()
    expect(result.current.rows.get(7)?.level).toBe(50)
  })
})

describe('switching accounts', () => {
  const userB = { user: { id: 'user-b' } }

  beforeEach(() => {
    server.tables.user_cats = [{ ...TAMA }]
  })

  it('never shows the next account the last one\'s rows', async () => {
    const { result, rerender } = renderHook((await hooks()).useUserCats)
    await later(60_000)
    server.tables.user_cats = []
    ctx.session = userB
    rerender()
    expect(result.current.rows.size).toBe(0)
    expect(result.current.loading).toBe(true)
    await later(100)
    expect(result.current.rows.size).toBe(0)
  })

  it('throws away a load that answers after the switch', async () => {
    const answers: (() => void)[] = []
    server.gate = () => new Promise<void>((r) => answers.push(r))
    const { result, rerender } = renderHook((await hooks()).useUserCats)
    await later(10)
    ctx.session = userB
    server.signedInAs = 'user-b'
    rerender()
    await later(10)
    expect(answers).toHaveLength(2)
    answers[0]() // the first account's rows arrive now
    await later(100)
    expect(result.current.loading).toBe(true)
    expect(result.current.rows.size).toBe(0)
  })

  it('forgets rows on sign-out but keeps unsaved edits for that account', async () => {
    const { useUserCats } = await hooks()
    const { keepRowsOf } = await import('../lib/tableStore')
    const { keepCopiesOf } = await import('../lib/deviceCopy')
    const first = renderHook(useUserCats)
    await later(60_000)
    server.fail = failWrites
    act(() => first.result.current.update(7, { level: 51 }))
    first.unmount()
    server.signedInAs = null
    keepRowsOf(undefined)
    keepCopiesOf(undefined)
    await later(5_000)
    server.signedInAs = USER_ID
    server.fail = () => null
    const { result } = renderHook(useUserCats)
    expect(result.current.loading).toBe(true)
    await later(120_000)
    expect(result.current.rows.get(7)?.level).toBe(51)
    expect(server.row('user_cats', { cat_id: 7 })).toMatchObject({ level: 51, form: 2 })
  })
})

describe.each(cases.filter((c) => ['cats', 'talents', 'materials', 'stages'].includes(c.name)))(
  '$name on a return visit',
  ({ table, seed, edit, use, saved }) => {
    /** Visits once, then opens the site again in the same browser. */
    const comeBackLater = async () => {
      server.tables[table] = seed.map((r) => ({ ...r }))
      renderHook((await use()) as () => any)
      await later(2_000)
      cleanup()
      vi.resetModules()
      return (await use()) as () => any
    }
    const holdLoads = () => {
      let open = () => {}
      server.gate = (m) => (m === 'GET' ? new Promise<void>((r) => (open = r)) : Promise.resolve())
      return () => open()
    }

    it('shows the last visit at once, then what changed since', async () => {
      const useTable = await comeBackLater()
      const answer = holdLoads()
      const { result } = renderHook(useTable)
      expect(result.current.loading).toBe(false)
      server.tables[table] = [saved]
      answer()
      await later(1_000)
      // Showing newer rows is not an edit, so nothing may be sent back.
      expect(server.writes(table)).toEqual([])
    })

    it('saves an edit made before the newer rows arrive', async () => {
      const useTable = await comeBackLater()
      const answer = holdLoads()
      const { result } = renderHook(useTable)
      await later(10)
      act(() => edit(result.current))
      await later(5_000)
      expect(server.writes(table)).toEqual([])
      answer()
      await later(1_000)
      expect(server.tables[table]).toEqual([saved])
    })

    it('never lets an edit of an old copy replace what another device saved', async () => {
      const useTable = await comeBackLater()
      // The same value, changed on the phone since.
      const column = Object.keys(saved).find((k) => (saved as any)[k] !== (seed[0] as any)[k])!
      const newer = { ...seed[0], [column]: 2 }
      server.tables[table] = [{ ...newer }]
      const answer = holdLoads()
      const { result } = renderHook(useTable)
      await later(10)
      act(() => edit(result.current))
      answer()
      await later(5_000)
      expect(server.tables[table]).toEqual([newer])
      expect(server.writes(table)).toEqual([])
    })
  },
)

describe('the copy kept in the browser', () => {
  const copies = () => Object.keys(localStorage).filter((k) => k.startsWith('saved-copy:'))
  const reopen = () => {
    cleanup()
    vi.resetModules()
  }
  const openCats = async () => renderHook((await hooks()).useUserCats)
  const level = (r: Awaited<ReturnType<typeof openCats>>) => r.result.current.rows.get(7)?.level

  beforeEach(() => {
    server.tables.user_cats = [{ ...TAMA }]
  })

  it('is there after a visit too short to have written it yet', async () => {
    await openCats()
    await later(100)
    expect(copies()).toEqual([])
    window.dispatchEvent(new Event('pagehide'))
    expect(copies()).toHaveLength(1)
  })

  it('takes up newer rows', async () => {
    await openCats()
    await later(2_000)
    reopen()
    server.row('user_cats', { cat_id: 7 })!.level = 60
    const second = await openCats()
    expect(level(second)).toBe(50)
    await later(2_000)
    expect(level(second)).toBe(60)
    reopen()
    expect(level(await openCats())).toBe(60)
  })

  it('has an edit once it is saved, and not before', async () => {
    const first = await openCats()
    await later(2_000)
    server.fail = failWrites
    act(() => first.result.current.update(7, { level: 51 }))
    await later(2_500)
    expect(localStorage.getItem(copies()[0])).not.toContain('51')
    server.fail = () => null
    await later(120_000)
    expect(localStorage.getItem(copies()[0])).toContain('51')
  })

  it('keeps an edit to one field when another device changed a different one', async () => {
    await openCats()
    await later(2_000)
    reopen()
    server.row('user_cats', { cat_id: 7 })!.level = 60
    const { result } = await openCats()
    act(() => result.current.update(7, { form: 3 }))
    await later(2_500)
    expect(server.tables.user_cats).toEqual([{ ...TAMA, level: 60, form: 3 }])
  })

  it('can clear a stage again that was unticked and ticked before', async () => {
    const open = async () => renderHook((await hooks()).useUserStages)
    server.tables.user_stage_progress = [{ user_id: USER_ID, stage_id: 's1', cleared: true, stars: 1 }]
    const first = await open()
    await later(2_000)
    act(() => first.result.current.setStars('s1', 0))
    await later(2_500)
    reopen()
    const second = await open()
    act(() => second.result.current.setStars('s1', 2))
    await later(2_500)
    expect(server.row('user_stage_progress', { stage_id: 's1' })?.stars).toBe(2)
  })

  it('stays on screen when the server cannot be reached, takes no edits, and recovers by itself', async () => {
    await openCats()
    await later(2_000)
    reopen()
    server.fail = failLoads
    const second = await openCats()
    const { copyProblem } = await import('../lib/tableStore')
    expect(copyProblem()).toBeNull()
    await later(12_000)
    expect(second.result.current).toMatchObject({ loading: false, loadError: null })
    expect(level(second)).toBe(50)
    expect(copyProblem()).toContain('server down')
    // The project owner hears about it, even though the player still has a page.
    expect(server.requests.some((r) => r.table === 'report_error')).toBe(true)
    act(() => second.result.current.update(7, { level: 51 }))
    expect(level(second)).toBe(50)
    server.fail = () => null
    server.row('user_cats', { cat_id: 7 })!.level = 60
    await later(60_000)
    expect(level(second)).toBe(60)
    expect(copyProblem()).toBeNull()
  })

  it('brings back the rest of the page too once the server answers', async () => {
    await openCats()
    await later(2_000)
    reopen()
    server.fail = failLoads
    await openCats()
    const { result } = renderHook((await hooks()).useUserShare)
    await later(12_000)
    expect(result.current.loadError).toContain('server down')
    server.fail = () => null
    await later(60_000)
    expect(result.current.loadError).toBeNull()
  })

  it('is not replaced by the empty answer a lapsed sign-in gets', async () => {
    await openCats()
    await later(2_000)
    reopen()
    server.signedInAs = null
    server.tables.user_cats = []
    const second = await openCats()
    await later(5_000)
    expect(level(second)).toBe(50)
    reopen()
    expect(level(await openCats())).toBe(50)
  })

  it('is never shown to another account', async () => {
    await openCats()
    await later(2_000)
    reopen()
    ctx.session = { user: { id: 'user-b' } }
    const { result } = await openCats()
    expect(result.current.loading).toBe(true)
    expect(result.current.rows.size).toBe(0)
  })

  it('is not written by a load that ends after signing out', async () => {
    let open = () => {}
    server.gate = () => new Promise<void>((r) => (open = r))
    await openCats()
    await later(10)
    const { keepRowsOf } = await import('../lib/tableStore')
    keepRowsOf(undefined)
    open()
    await later(2_000)
    expect(copies()).toEqual([])
  })

  it('is ignored when damaged, and not needed when storage is full', async () => {
    await openCats()
    await later(2_000)
    localStorage.setItem(copies()[0], '{"rows":7')
    reopen()
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const second = await openCats()
    expect(second.result.current.loading).toBe(true)
    await later(2_000)
    expect(level(second)).toBe(50)
    full.mockRestore()
  })

  it('does not take an account without cats for a new one', async () => {
    server.tables.user_cats = []
    await openCats()
    await later(2_000)
    reopen()
    // Otherwise the welcome tour would greet someone who added cats elsewhere.
    expect((await openCats()).result.current.loading).toBe(true)
  })
})

describe('seed', () => {
  const KEY = 'seed-tracker-state-v2'
  const seedRow = () => server.tables.user_seed_state?.[0]
  const open = async () => renderHook((await hooks()).useSeedSession)
  const onThisDevice = (state: object) => localStorage.setItem(KEY, JSON.stringify(state))
  const inStorage = () => JSON.parse(localStorage.getItem(KEY) ?? '{}')
  const roll = (slotSeed: number, id: number) => ({ slotSeed, id, sequence: 1, track: 0, extraLabel: '' }) as any
  const missingTable = {
    status: 404,
    body: { code: 'PGRST205', message: "Could not find the table 'public.user_seed_state' in the schema cache" },
  }

  it('saves each roll with its history, and can go back to the start', async () => {
    const { result } = await open()
    await later(100)
    act(() => result.current.setSeedInput('111'))
    act(() => result.current.rollTo(roll(222, 30), 'Tin Cat'))
    act(() => result.current.rollTo(roll(333, 31), 'Rover Cat'))
    await later(1_000)
    expect(seedRow()).toMatchObject({ seed: 333, last_id: 31 })
    expect(seedRow()!.history).toHaveLength(2)
    act(() => result.current.resetRolls())
    await later(1_000)
    expect(seedRow()).toMatchObject({ seed: 111, last_id: 0, history: [] })
  })

  it('shows a roll made on another device after coming back', async () => {
    server.tables.user_seed_state = [{ ...SEED_ROW }]
    const { result } = await open()
    await later(60_000)
    expect(result.current).toMatchObject({ seedInput: '222', lastId: 30 })
    server.tables.user_seed_state = [{ ...SEED_ROW, seed: 444, last_id: 40 }]
    act(() => void window.dispatchEvent(new Event('focus')))
    await later(100)
    expect(result.current).toMatchObject({ seedInput: '444', lastId: 40 })
  })

  it('takes the seed, last cat and a known banner from a godfat link', async () => {
    const { result } = await open()
    await later(100)
    act(() => result.current.setSeedInput('https://bc.godfat.org/?seed=987&last=12&event=2027-01-01_5', () => true))
    expect(result.current).toMatchObject({ seedInput: '987', lastId: 12, eventKey: '2027-01-01_5' })
    await later(1_000)
    expect(seedRow()).toMatchObject({ seed: 987, last_id: 12 })
  })

  it('saves a cleared seed, and one too long to be real does not block saving', async () => {
    server.tables.user_seed_state = [{ ...SEED_ROW }]
    const { result } = await open()
    await later(100)
    act(() => result.current.setSeedInput('9'.repeat(40)))
    await later(1_000)
    expect(Number.isSafeInteger(seedRow()!.seed)).toBe(true)
    act(() => result.current.setSeedInput(''))
    await later(1_000)
    expect(seedRow()).toMatchObject({ seed: null, last_id: 0, history: [] })
  })

  it('uploads the seed this browser kept from before syncing', async () => {
    onThisDevice({ seedInput: '222', lastId: 30, history: SEED_ROW.history, eventKey: 'e1', count: 50 })
    const { result } = await open()
    await later(1_000)
    expect(result.current).toMatchObject({ seedInput: '222', eventKey: 'e1', count: 50, deviceSeed: null })
    expect(seedRow()).toMatchObject({ seed: 222, last_id: 30, history: SEED_ROW.history })
    expect(inStorage()).toMatchObject({ seedInput: '', history: [], eventKey: 'e1' })
  })

  it('asks before replacing a synced seed with a different one kept here', async () => {
    server.tables.user_seed_state = [{ ...SEED_ROW }]
    onThisDevice({ seedInput: '999', lastId: 5, history: [] })
    const { result } = await open()
    await later(1_000)
    expect(seedRow()).toEqual(SEED_ROW)
    expect(result.current).toMatchObject({ seedInput: '222', deviceSeed: { seedInput: '999' } })
    act(() => result.current.keepDeviceSeed())
    await later(1_000)
    expect(result.current).toMatchObject({ seedInput: '999', deviceSeed: null })
    expect(seedRow()).toMatchObject({ seed: 999, last_id: 5, history: [] })
  })

  it('can drop the one kept here instead', async () => {
    server.tables.user_seed_state = [{ ...SEED_ROW }]
    onThisDevice({ seedInput: '999', lastId: 5, history: [] })
    const { result } = await open()
    await later(1_000)
    act(() => result.current.dropDeviceSeed())
    await later(1_000)
    expect(result.current).toMatchObject({ seedInput: '222', deviceSeed: null })
    expect(server.writes('user_seed_state')).toEqual([])
    expect(inStorage().seedInput).toBe('')
  })

  it('does not touch the kept seed when loading fails', async () => {
    onThisDevice({ seedInput: '999', lastId: 5, history: [] })
    server.fail = failLoads
    const { result } = await open()
    await later(20_000)
    expect(result.current.loadError).toContain('server down')
    expect(inStorage().seedInput).toBe('999')
  })

  it('works in this browser only until the database has the table, then syncs', async () => {
    onThisDevice({ seedInput: '111', lastId: 0, history: [] })
    server.fail = (_m, table) => (table === 'user_seed_state' ? missingTable : null)
    const { result } = await open()
    await later(1_000)
    expect(result.current).toMatchObject({ seedInput: '111', loadError: null, deviceSeed: null })
    act(() => result.current.rollTo(roll(222, 30), 'Tin Cat'))
    await later(1_000)
    expect(result.current.seedInput).toBe('222')
    expect(inStorage()).toMatchObject({ seedInput: '222', lastId: 30 })
    expect(server.writes('user_seed_state')).toEqual([])
    server.fail = () => null
    await later(60_000)
    act(() => void window.dispatchEvent(new Event('focus')))
    await later(1_000)
    expect(seedRow()).toMatchObject({ seed: 222, last_id: 30 })
  })
})
