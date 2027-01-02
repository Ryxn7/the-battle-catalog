import { DEMO_USER, loadSample, type SampleAccount } from './demo'
import { reportRefusal } from './errorReports'
import type { saveQueues } from './saveQueue'

/** `E` is what an edit holds: the whole value, or only the columns it changes. */
export interface SyncedTable<K, V, E = V> {
  /** Used in "Failed to load ...". */
  label: string
  load: () => Promise<{ data: Map<K, V>; error: null } | { data: null; error: { message: string } }>
  /** This table's rows in the demo's made-up account. */
  sample: (account: SampleAccount) => Map<K, V>
  queueFor: ReturnType<typeof saveQueues<K, E>>
  /** The value after an edit. `current` is undefined when nothing is stored. */
  apply: (current: V | undefined, edit: E, key: K) => V
}

export interface TableState<K, V> {
  values: ReadonlyMap<K, V>
  /** True only until the first load ends. Later refreshes happen in silence. */
  loading: boolean
  loadError: string | null
}

/** Switching tabs fires several events at once, and sometimes rapidly. */
const REFRESH_GAP = 5_000

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => Object.is(x[k], y[k]))
}

const sameRows = <K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): boolean =>
  a.size === b.size && [...a].every(([k, v]) => b.has(k) && sameValue(v, b.get(k)))

/**
 * One user's rows of one table, kept in memory between pages. It lives outside
 * React so that opening a page shows what an earlier page already loaded.
 *
 * Edits are ignored until the first load has succeeded. Until then the screen
 * shows defaults, and an edit made from those would replace what is stored.
 */
class TableStore<K, V, E> {
  state: TableState<K, V> = { values: new Map(), loading: true, loadError: null }
  private loaded = false
  private running = false
  private startedAt = 0
  /** Edits the running load may have missed. */
  private sinceLoadBegan: [K, E][] | null = null
  private listeners = new Set<() => void>()

  constructor(
    private table: SyncedTable<K, V, E>,
    private userId: string,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = () => this.state

  /** For opening a page or trying again: loads, or refreshes what is there. */
  open = () => {
    if (this.loaded) return this.refresh()
    if (this.running) return
    this.set({ loading: true, loadError: null })
    void this.load()
  }

  /** Another device may have changed the rows, so read them again. */
  refresh = () => {
    // The demo's edits exist only here, and a second load would undo them.
    if (this.userId === DEMO_USER) return
    if (!this.loaded || this.running || document.visibilityState === 'hidden') return
    if (Date.now() - this.startedAt >= REFRESH_GAP) void this.load()
  }

  edit = (change: (current: ReadonlyMap<K, V>) => [K, E][]) => {
    if (!this.loaded) return
    const changes = change(this.state.values)
    this.sinceLoadBegan?.push(...changes)
    this.set({ values: this.withEdits(this.state.values, changes) })
    if (this.userId !== DEMO_USER) this.table.queueFor(this.userId).put(changes)
  }

  private async load() {
    this.running = true
    this.startedAt = Date.now()
    // A save still running now, or started during the load, may finish before
    // the load answers with the older row. So put all of them back on top.
    const edits = this.table.queueFor(this.userId).unsaved()
    this.sinceLoadBegan = edits
    const { data, error } = await this.read().catch((e: unknown) => ({
      data: null,
      error: { message: e instanceof Error ? e.message : String(e) },
    }))
    this.running = false
    this.sinceLoadBegan = null
    if (!error) {
      const values = this.withEdits(data!, edits)
      // Usually nothing changed. Keeping the same map then spares the page
      // from working everything out again.
      const unchanged = this.loaded && sameRows(this.state.values, values)
      this.loaded = true
      if (!unchanged) this.set({ values, loading: false })
    } else if (!this.loaded) {
      reportRefusal('load', error)
      this.set({ loading: false, loadError: `Failed to load ${this.table.label}: ${error.message}` })
    }
    // A failed refresh keeps what is on screen. The next one may work.
  }

  private async read(): ReturnType<SyncedTable<K, V, E>['load']> {
    if (this.userId !== DEMO_USER) return this.table.load()
    return { data: this.table.sample(await loadSample()), error: null }
  }

  private withEdits(values: ReadonlyMap<K, V>, edits: [K, E][]): ReadonlyMap<K, V> {
    const next = new Map(values)
    for (const [k, e] of edits) next.set(k, this.table.apply(next.get(k), e, k))
    return next
  }

  private set(change: Partial<TableState<K, V>>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((l) => l())
  }
}

/* ── The signed-in user's stores ─────────────────────────────────────────── */

let owner: string | undefined
const stores = new Map<object, TableStore<any, any, any>>()

/**
 * Forgets loaded rows unless they belong to this user. A load still running
 * then ends in a store nobody reads. Unsaved edits are not touched: they stay
 * in the save queues until their own account is signed in again.
 */
export function keepRowsOf(userId: string | undefined) {
  if (userId === owner) return
  owner = userId
  stores.clear()
}

export function storeFor<K, V, E>(
  table: SyncedTable<K, V, E>,
  userId: string,
): TableStore<K, V, E> {
  keepRowsOf(userId)
  let store = stores.get(table)
  if (!store) {
    store = new TableStore(table, userId)
    stores.set(table, store)
  }
  return store
}
