import { reportRefusal } from './errorReports'
import { supabase } from './supabase'

export interface WriteError {
  message: string
  code?: string
}

/** Stores the entries on the server. Must be safe to repeat, since it is retried. */
type Write<K, V> = (
  userId: string,
  entries: [K, V][],
  signal: AbortSignal,
) => PromiseLike<{ error: WriteError | null }>

/** Batches quick edits (level typing, held steppers) into one request. */
const SAVE_DELAY = 400
const RETRY_MIN = 2_000
const RETRY_MAX = 60_000
/** A request that never answers would otherwise block every later save. */
const WRITE_TIMEOUT = 20_000

/** Combines an unsaved edit with a newer one to the same key. */
type Merge<V> = (older: V, newer: V) => V

/** SQLSTATE classes 22 and 23: the server rejected a value, not the request. */
const isBadValue = (error: WriteError) => /^2[23]/.test(error.code ?? '')

/**
 * Holds edits until the server confirms them. It lives outside React, so an
 * unsaved edit survives leaving the page it was made on.
 *
 * Only one request runs at a time, so an older value can never land on top of
 * a newer one, and a failed request keeps its entries and tries again.
 */
class SaveQueue<K, V> {
  private entries = new Map<K, { value: V }>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight = false
  private failures = 0
  error: string | null = null

  constructor(
    private userId: string,
    private write: Write<K, V>,
    private merge: Merge<V>,
  ) {}

  get size() {
    return this.entries.size
  }

  unsaved(): [K, V][] {
    return [...this.entries].map(([k, e]) => [k, e.value])
  }

  put(changes: Iterable<[K, V]>) {
    for (const [k, value] of changes) {
      const older = this.entries.get(k)
      this.entries.set(k, { value: older ? this.merge(older.value, value) : value })
    }
    // A waiting save picks this edit up. A waiting retry is brought forward.
    if (!this.timer || this.failures > 0) this.schedule(SAVE_DELAY)
    notify()
  }

  async flush() {
    if (this.inFlight || this.entries.size === 0) return
    this.cancelTimer()
    this.inFlight = true
    const error = await this.send([...this.entries])
    this.inFlight = false
    this.error = error?.message ?? null
    this.failures = error ? this.failures + 1 : 0
    if (error) reportRefusal('save', error)
    if (error) this.schedule(Math.min(RETRY_MAX, RETRY_MIN * 2 ** (this.failures - 1)))
    else if (this.entries.size > 0) this.schedule(SAVE_DELAY)
    else this.cancelTimer()
    notify()
  }

  private async send(batch: [K, { value: V }][]): Promise<WriteError | null> {
    const error = await this.attempt(batch.map(([k, e]) => [k, e.value]))
    if (!error) {
      // An entry edited again while this was in flight still has to be saved.
      for (const [k, e] of batch) if (this.entries.get(k) === e) this.entries.delete(k)
      return null
    }
    // One rejected value fails the whole batch. Split it so the rest get saved.
    if (batch.length > 1 && isBadValue(error)) {
      const mid = batch.length >> 1
      const first = await this.send(batch.slice(0, mid))
      const second = await this.send(batch.slice(mid))
      return first ?? second
    }
    return error
  }

  private async attempt(entries: [K, V][]): Promise<WriteError | null> {
    const abort = new AbortController()
    const timeout = setTimeout(() => abort.abort(), WRITE_TIMEOUT)
    try {
      // Never send one account's edits while another, or nobody, is signed in.
      const { data } = await supabase!.auth.getSession()
      if (data.session?.user.id !== this.userId) return { message: 'You are signed out.' }
      return (await this.write(this.userId, entries, abort.signal)).error
    } catch (e) {
      return { message: e instanceof Error ? e.message : String(e) }
    } finally {
      clearTimeout(timeout)
    }
  }

  private schedule(ms: number) {
    this.cancelTimer()
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, ms)
  }

  private cancelTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}

/* ── Every queue in the app, for the unsaved-changes notice ─────────────── */

const queues: { userId: string; queue: SaveQueue<any, any> }[] = []
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

/**
 * One queue per user for a table, created on first use. By default a newer
 * edit replaces an older one; a table that saves partial rows merges them.
 */
export function saveQueues<K, V>(write: Write<K, V>, merge: Merge<V> = (_, newer) => newer) {
  const byUser = new Map<string, SaveQueue<K, V>>()
  return (userId: string): SaveQueue<K, V> => {
    let queue = byUser.get(userId)
    if (!queue) {
      queue = new SaveQueue(userId, write, merge)
      byUser.set(userId, queue)
      queues.push({ userId, queue })
    }
    return queue
  }
}

/** Merge for tables that save only the columns that changed. */
export const mergePatch = <P extends object>(older: P, newer: P): P => ({ ...older, ...newer })

/**
 * Splits partial rows into groups with the same columns. One upsert writes the
 * same columns for all its rows, so mixing them would blank the missing ones.
 */
export function groupByColumns<R extends object>(rows: R[]): R[][] {
  const groups = new Map<string, R[]>()
  for (const row of rows) {
    const columns = Object.keys(row).sort().join()
    const group = groups.get(columns)
    if (group) group.push(row)
    else groups.set(columns, [row])
  }
  return [...groups.values()]
}

export function subscribeSaves(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const flushSaves = () => queues.forEach(({ queue }) => void queue.flush())

/** Whether anything of this user's still has to reach the server. */
export const savesPending = (userId: string | undefined) =>
  queues.some((q) => q.userId === userId && q.queue.size > 0)

/** "2 changes ..." while saves are failing for this user, otherwise null. */
export function saveProblem(userId: string | undefined): string | null {
  const failing = queues.filter((q) => q.userId === userId && q.queue.error)
  if (failing.length === 0) return null
  const n = failing.reduce((sum, q) => sum + q.queue.size, 0)
  return `${n} ${n === 1 ? 'change is' : 'changes are'} not saved yet. Trying again automatically. (${failing[0].queue.error})`
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', flushSaves)
  // Phones often drop a background tab without any further event.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSaves()
  })
  window.addEventListener('beforeunload', (e) => {
    if (!queues.some(({ queue }) => queue.size > 0)) return
    flushSaves()
    e.preventDefault()
  })
}
