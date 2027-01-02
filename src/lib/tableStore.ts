import { DEMO_USER, loadSample, type SampleAccount } from './demo'
import { readCopy, writeCopy } from './deviceCopy'
import { reportRefusal } from './errorReports'
import { subscribeSaves, type saveQueues } from './saveQueue'
import { supabase } from './supabase'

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
  /**
   * Set to keep a copy in the browser under this name, shown at the start of the
   * next visit. Leave it out where acting on old rows would be a mistake.
   */
  copyAs?: string
  /** An empty copy may be from before another device added rows, so don't show it. */
  skipEmptyCopy?: boolean
}

export interface TableState<K, V> {
  values: ReadonlyMap<K, V>
  /** True only until the first load ends. Later refreshes happen in silence. */
  loading: boolean
  loadError: string | null
}

/** Switching tabs fires several events at once, and sometimes rapidly. */
const REFRESH_GAP = 5_000
/** How long to wait after a failed first load before trying again. */
const LOAD_RETRY = 15_000
/** Writing the copy takes the phone a moment, so let the page draw first. */
const COPY_DELAY = 1_000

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
 * Whether what an edit changes still has the value the player was looking at.
 * A count that isn't stored is the same as 0.
 */
function sameWhereEdited(edit: unknown, seen: unknown, stored: unknown): boolean {
  const edited = (value: unknown) =>
    typeof edit === 'object' && edit
      ? Object.keys(edit).map((column) => (value as Record<string, unknown> | undefined)?.[column])
      : [value ?? 0]
  return JSON.stringify(edited(seen)) === JSON.stringify(edited(stored))
}

/**
 * One user's rows of one table, kept in memory between pages. It lives outside
 * React so that opening a page shows what an earlier page already loaded.
 *
 * Edits are ignored until the first load has succeeded. Until then the screen
 * shows defaults, and an edit made from those would replace what is stored.
 *
 * A return visit starts from the copy kept in the browser, which may be older
 * than what another device has saved since. So an edit made on top of it waits
 * for the first load, and is dropped if the value it changes is a newer one.
 */
class TableStore<K, V, E> {
  state: TableState<K, V> = { values: new Map(), loading: true, loadError: null }
  private loaded = false
  /** The last visit's rows, until the first load has succeeded. */
  private copy: ReadonlyMap<K, V> | null = null
  /** Edits made on top of the copy. */
  private held: [K, E][] = []
  /** Why the copy could not be replaced yet. */
  copyError: string | null = null
  /** What the browser's copy holds. */
  private written: ReadonlyMap<K, V> | null = null
  private copyTimer: ReturnType<typeof setTimeout> | undefined
  /** The load under way, which ends with why it failed, or null. */
  private running: Promise<string | null> | null = null
  private startedAt = 0
  /** Edits the running load may have missed. */
  private sinceLoadBegan: [K, E][] | null = null
  private listeners = new Set<() => void>()

  constructor(
    private table: SyncedTable<K, V, E>,
    private userId: string,
  ) {
    if (!table.copyAs || userId === DEMO_USER) return
    const copy = readCopy<K, V>(userId, table.copyAs)
    if (!copy || (table.skipEmptyCopy && copy.size === 0)) return
    this.copy = this.written = copy
    this.state = { values: copy, loading: false, loadError: null }
  }

  get holding() {
    return this.held.length > 0
  }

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
    if (this.copy) return void this.load()
    this.set({ loading: true, loadError: null })
    void this.load()
  }

  /** Another device may have changed the rows, so read them again. */
  refresh = () => {
    // The demo's edits exist only here, and a second load would undo them.
    if (this.userId === DEMO_USER) return
    if (this.state.loading || this.running || document.visibilityState === 'hidden') return
    if (Date.now() - this.startedAt >= REFRESH_GAP) void this.load()
  }

  /**
   * The rows as the server has them now, with edits still being saved on top.
   * Rejects when they can't be read, whatever is on screen.
   */
  fresh = async (): Promise<ReadonlyMap<K, V>> => {
    if (this.userId !== DEMO_USER || !this.loaded) {
      // One already under way may have read the rows before another device's save.
      await this.running
      const error = await this.load()
      if (error !== null) throw new Error(error)
    }
    if (!this.inUse()) throw new Error('You are signed out.')
    return this.state.values
  }

  edit = (change: (current: ReadonlyMap<K, V>) => [K, E][]) => {
    if (!this.loaded && (!this.copy || this.copyError)) return
    const changes = change(this.state.values)
    if (this.loaded) this.sinceLoadBegan?.push(...changes)
    else this.held.push(...changes)
    this.set({ values: this.withEdits(this.state.values, changes) })
    if (!this.loaded) return
    if (this.userId !== DEMO_USER) this.table.queueFor(this.userId).put(changes)
  }

  /** Updates the browser's copy, a moment from now. */
  keepCopy() {
    if (!this.table.copyAs || this.copyTimer) return
    this.copyTimer = setTimeout(this.finishCopy, COPY_DELAY)
  }

  /** Writes a waiting copy now. It only ever holds what the server has too. */
  finishCopy = () => {
    if (!this.copyTimer) return
    clearTimeout(this.copyTimer)
    this.copyTimer = undefined
    const { copyAs, queueFor } = this.table
    const { values } = this.state
    if (!copyAs || !this.loaded || this.userId === DEMO_USER || !this.inUse()) return
    if (values === this.written || queueFor(this.userId).size > 0) return
    writeCopy(this.userId, copyAs, values)
    this.written = values
  }

  /** False once its user has signed out. */
  private inUse = () => stores.get(this.table) === this

  private load(): Promise<string | null> {
    return (this.running ??= this.loadNow())
  }

  private async loadNow(): Promise<string | null> {
    this.startedAt = Date.now()
    // A save still running now, or started during the load, may finish before
    // the load answers with the older row. So put all of them back on top.
    const edits = this.table.queueFor(this.userId).unsaved()
    this.sinceLoadBegan = edits
    const { data, error } = await this.read().catch((e: unknown) => ({
      data: null,
      error: { message: e instanceof Error ? e.message : String(e) },
    }))
    this.running = null
    this.sinceLoadBegan = null
    if (!error) {
      const held = this.held.filter(([k, e]) => sameWhereEdited(e, this.copy?.get(k), data!.get(k)))
      const values = this.withEdits(data!, [...edits, ...held])
      // Usually nothing changed. Keeping the same map then spares the page
      // from working everything out again.
      const unchanged = !this.state.loading && !this.state.loadError && sameRows(this.state.values, values)
      this.loaded = true
      this.copy = this.copyError = null
      this.held = []
      if (!unchanged) this.set({ values, loading: false, loadError: null })
      if (held.length > 0) this.table.queueFor(this.userId).put(held)
      this.keepCopy()
      copyListeners.forEach((l) => l())
    } else if (this.copy) {
      reportRefusal('load', error)
      this.copyError = error.message
      copyListeners.forEach((l) => l())
      this.retryLater()
    } else if (!this.loaded) {
      reportRefusal('load', error)
      this.set({ loading: false, loadError: `Failed to load ${this.table.label}: ${error.message}` })
      this.retryLater()
    }
    // A failed refresh keeps what is on screen. The next one may work.
    return error && error.message
  }

  /** In silence, so the message on screen doesn't come and go. */
  private retryLater() {
    setTimeout(() => this.inUse() && !this.loaded && this.refresh(), LOAD_RETRY)
  }

  private async read(): ReturnType<SyncedTable<K, V, E>['load']> {
    if (this.userId !== DEMO_USER) {
      // Without a valid sign-in supabase-js asks as a stranger, who may be told
      // "no rows" instead of "no access".
      const { data } = await supabase!.auth.getSession()
      if (data.session?.user.id === this.userId) return this.table.load()
      return { data: null, error: { message: 'Your sign-in could not be renewed.' } }
    }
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
const copyListeners = new Set<() => void>()

export function subscribeCopies(listener: () => void) {
  copyListeners.add(listener)
  return () => {
    copyListeners.delete(listener)
  }
}

/** Why the screen still shows the last visit's rows, or null when it doesn't. */
export function copyProblem(): string | null {
  const error = [...stores.values()].find((s) => s.copyError)?.copyError
  return error
    ? `Showing what you last saw on this device. Changes are paused until the server answers. (${error})`
    : null
}

export const retryCopies = () => stores.forEach((s) => s.copyError && s.open())

// A finished save is what makes an edit part of the copy.
subscribeSaves(() => stores.forEach((s) => s.keepCopy()))

if (typeof window !== 'undefined') {
  const finishCopies = () => stores.forEach((s) => s.finishCopy())
  window.addEventListener('online', () => stores.forEach((s) => s.refresh()))
  window.addEventListener('pagehide', finishCopies)
  // Phones often drop a background tab without any further event.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') finishCopies()
  })
  window.addEventListener('beforeunload', (e) => {
    if ([...stores.values()].some((s) => s.holding)) e.preventDefault()
  })
}

/**
 * Forgets loaded rows unless they belong to this user. A load still running
 * then ends in a store nobody reads. Unsaved edits are not touched: they stay
 * in the save queues until their own account is signed in again.
 */
export function keepRowsOf(userId: string | undefined) {
  if (userId === owner) return
  owner = userId
  stores.clear()
  copyListeners.forEach((l) => l())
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
