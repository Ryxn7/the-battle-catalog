import { createClient, type SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>
type Failure = { status: number; body: { code: string; message: string } }

export const SERVER_ERROR: Failure = { status: 500, body: { code: 'XX000', message: 'server down' } }

export const USER_ID = 'user-a'

let created = 0

/** Primary key of each table, without user_id. */
const KEYS: Record<string, string[]> = {
  user_cats: ['cat_id'],
  user_talents: ['cat_id', 'talent_id'],
  user_materials: ['material_id'],
  user_stage_progress: ['stage_id'],
  user_resources: [],
  user_seed_state: [],
  user_shares: [],
  user_friend_codes: [],
}

/** What the real columns default to when an insert leaves them out. */
const DEFAULTS: Record<string, Row> = {
  user_cats: { owned: true, form: 0, level: 1, plus_level: 0 },
  user_resources: { cat_food: 0, rare_tickets: 0, platinum_tickets: 0, legend_tickets: 0 },
  user_seed_state: { seed: null, last_id: 0, history: [] },
  user_shares: { code: null, name: '' },
}

const FRIEND_CALLS = ['my_friends', 'send_friend_request', 'accept_friend', 'remove_friend', 'friend_collection']

/**
 * An in-memory stand-in for the Supabase REST API. Tests drive the real
 * supabase-js client against it, so what they check is what the server would
 * end up storing. Nothing here can reach a real project.
 */
export class FakeServer {
  tables: Record<string, Row[]> = {}
  /** Return a failure to refuse a request, or null to let it through. */
  fail: (method: string, table: string, body: Row[]) => Failure | null = () => null
  /** Await this before answering, to hold requests open. */
  gate: (method: string, table: string) => Promise<void> = async () => {}
  requests: { method: string; table: string; body: Row[] }[] = []
  signedInAs: string | null = USER_ID
  readonly client: SupabaseClient

  constructor() {
    this.client = createClient('http://fake.invalid', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `test-${++created}` },
      global: { fetch: (url, init) => this.handle(new URL(String(url)), init ?? {}) },
    })
    this.client.auth.getSession = (async () => ({
      data: { session: this.signedInAs ? { user: { id: this.signedInAs } } : null },
      error: null,
    })) as unknown as SupabaseClient['auth']['getSession']
  }

  writes(table: string) {
    return this.requests.filter((r) => r.table === table && r.method !== 'GET')
  }

  row(table: string, match: Row): Row | undefined {
    return (this.tables[table] ?? []).find((r) => Object.entries(match).every(([k, v]) => r[k] === v))
  }

  /** Migration 0010, as the signed-in user. */
  private friends(call: string, args: Row = {}): unknown {
    const me = this.signedInAs
    const all = (this.tables.friendships ??= [])
    const mine = all.filter((f) => f.requester === me || f.addressee === me)
    const other = (f: Row) => (f.requester === me ? f.addressee : f.requester)
    const nameOf = (id: unknown) => this.row('user_shares', { user_id: id })?.name ?? ''
    const entry = (f: Row) => ({
      id: f.id,
      name: nameOf(other(f)),
      status: f.accepted_at ? 'friend' : f.requester === me ? 'sent' : 'received',
    })
    const row = mine.find((f) => f.id === args.friendship)
    if (call === 'my_friends') return mine.map(entry)
    if (call === 'friend_collection') {
      if (!row?.accepted_at) return null
      const cats = (this.tables.user_cats ?? [])
        .filter((c) => c.user_id === other(row) && c.owned)
        .map((c) => [c.cat_id, c.form, c.level, c.plus_level])
      return { name: nameOf(other(row)), cats }
    }
    if (call === 'accept_friend') {
      if (row?.addressee === me) row!.accepted_at ??= 'now'
      return null
    }
    if (call === 'remove_friend') {
      this.tables.friendships = all.filter((f) => f !== row)
      return null
    }
    const them = this.row('user_friend_codes', { code: args.friend_code })?.user_id
    if (!them) return { result: 'not_found' }
    if (them === me) return { result: 'yourself' }
    if (!String(nameOf(me)).trim()) return { result: 'no_name' }
    let pair = mine.find((f) => other(f) === them)
    if (!pair) all.push((pair = { id: `f${++created}`, requester: me, addressee: them, accepted_at: null }))
    else if (pair.addressee === me) pair.accepted_at ??= 'now'
    return { result: 'ok', friend: entry(pair) }
  }

  private async handle(url: URL, init: RequestInit): Promise<Response> {
    const table = url.pathname.split('/').pop()!
    const method = init.method ?? 'GET'
    const parsed = init.body ? (JSON.parse(String(init.body)) as Row | Row[]) : []
    const body = Array.isArray(parsed) ? parsed : [parsed]
    this.requests.push({ method, table, body })
    // Decided on arrival, so changing `fail` does not affect a request in flight.
    const failure = this.fail(method, table, body)
    await this.gate(method, table)
    const reply = (status: number, value: unknown) =>
      new Response(status === 204 ? null : JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    if (failure) return reply(failure.status, failure.body)

    if (table === 'shared_collection') {
      // Migration 0007: answers from two tables, and only for a code in use.
      const share = this.row('user_shares', { code: body[0].share_code })
      const cats = (this.tables.user_cats ?? [])
        .filter((c) => c.user_id === share?.user_id && c.owned)
        .map((c) => [c.cat_id, c.form, c.level, c.plus_level])
      return reply(200, share ? { name: share.name, cats } : null)
    }
    if (url.pathname.includes('/rpc/') && FRIEND_CALLS.includes(table)) return reply(200, this.friends(table, body[0]))
    if (url.pathname.includes('/rpc/')) return table === 'send_player_report' ? reply(200, true) : reply(204, null)

    // Row level security: another player's rows are not there.
    const visible = (r: Row) => r.user_id === undefined || r.user_id === this.signedInAs
    const rows = (this.tables[table] ??= [])
    if (method === 'GET') {
      const offset = Number(url.searchParams.get('offset') ?? 0)
      // Supabase caps every response at 1000 rows unless told otherwise.
      const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000))
      return reply(200, rows.filter(visible).slice(offset, offset + limit))
    }
    if (method === 'POST') {
      for (const incoming of body) {
        const i = rows.findIndex((r) => visible(r) && KEYS[table].every((k) => r[k] === incoming[k]))
        if (i >= 0) rows[i] = { ...rows[i], ...incoming }
        else rows.push({ ...DEFAULTS[table], ...incoming })
      }
      return reply(201, null)
    }
    // DELETE
    const filter = url.searchParams.get('stage_id') ?? ''
    const ids = filter.startsWith('eq.')
      ? [filter.slice(3)]
      : filter.replace(/^in\.\(|\)$/g, '').split(',').map((s) => s.replace(/"/g, ''))
    this.tables[table] = rows.filter((r) => !ids.includes(r.stage_id as string))
    return reply(204, null)
  }
}
