/**
 * The rows a player last had on this device, kept in the browser so the next
 * visit can show them before the server has answered. It is only ever something
 * to look at: tableStore.ts decides what may be saved.
 */

/** Raise this when the shape of a stored row changes, so old copies are ignored. */
const VERSION = 1
const PREFIX = 'saved-copy:'
const keyOf = (userId: string, name: string) => `${PREFIX}${userId}:${name}`

export function readCopy<K, V>(userId: string, name: string): Map<K, V> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(userId, name)) ?? 'null')
    return kept?.version === VERSION && Array.isArray(kept.rows) ? new Map(kept.rows) : null
  } catch {
    return null // damaged, or storage is blocked
  }
}

export function writeCopy(userId: string, name: string, rows: ReadonlyMap<unknown, unknown>) {
  const key = keyOf(userId, name)
  try {
    localStorage.setItem(key, JSON.stringify({ version: VERSION, rows: [...rows] }))
  } catch {
    /* no room or no storage: the next visit waits for the server, as it used to */
  }
}

/** Deletes every copy that is not this user's. Without a user, all of them. */
export function keepCopiesOf(userId: string | undefined) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX)) continue
      if (!userId || !key.startsWith(keyOf(userId, ''))) localStorage.removeItem(key)
    }
  } catch {
    /* storage is blocked, so there are none */
  }
}
