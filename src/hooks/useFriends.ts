import { useCallback, useMemo } from 'react'
import { useAuth } from '../lib/auth'
import { askFriend, newFriendCode, type Friend } from '../lib/friends'
import { isMissingTable } from '../lib/missing'
import { saveQueues, type WriteError } from '../lib/saveQueue'
import { supabase } from '../lib/supabase'
import { replace, useSyncedMap, type SyncedTable } from './useSyncedMap'

/** There is only one row, so it is a map with one key. */
const ROW = 'row'

/** `null` stands for a database without migration 0010: there are no friends yet. */
const codeTable: SyncedTable<typeof ROW, string | null, string> = {
  label: 'your friend code',
  load: async () => {
    const { data, error } = await supabase!.from('user_friend_codes').select('code').maybeSingle()
    if (error) {
      return isMissingTable(error) ? { data: new Map([[ROW, null]]), error: null } : { data: null, error }
    }
    return { data: new Map(data ? [[ROW, data.code as string]] : []), error: null }
  },
  sample: () => new Map(),
  apply: replace,
  queueFor: saveQueues((userId, entries, signal) =>
    supabase!
      .from('user_friend_codes')
      .upsert(entries.map(([, code]) => ({ user_id: userId, code })))
      .abortSignal(signal),
  ),
}

/** `listed` is an entry the server has already stored, so there is nothing to save. */
type Change = { do: 'accept' } | { do: 'remove' } | { do: 'listed'; friend: Friend }

const CALL = { accept: 'accept_friend', remove: 'remove_friend' } as const

/**
 * The list, by friendship id. Not a table this player can read: it comes from
 * functions, since an entry holds the other player's name. `null` is an entry
 * removed here, until the next load leaves it out.
 */
const friendsTable: SyncedTable<string, Friend | null, Change> = {
  label: 'your friends',
  load: async () => {
    const { data, error } = await supabase!.rpc('my_friends')
    if (error) return isMissingTable(error) ? { data: new Map(), error: null } : { data: null, error }
    return {
      data: new Map((data as (Friend & { id: string })[]).map(({ id, name, status }) => [id, { name, status }])),
      error: null,
    }
  },
  sample: ({ friends }) => new Map(friends.map(({ id, name, status }) => [id, { name, status }])),
  apply: (current, change) => {
    // Put back on top of a later load, where they may have accepted meanwhile.
    if (change.do === 'listed') return current?.status === 'friend' ? current : change.friend
    return change.do === 'accept' && current ? { ...current, status: 'friend' } : null
  },
  queueFor: saveQueues(async (_userId, entries, signal) => {
    let failed: WriteError | null = null
    for (const [id, change] of entries) {
      if (change.do === 'listed') continue
      const { error } = await supabase!.rpc(CALL[change.do], { friendship: id }).abortSignal(signal)
      failed ??= error
    }
    return { error: failed }
  }),
}

/** This player's friend code, their friends, and the requests in both directions. */
export function useFriends() {
  const { demo } = useAuth()
  const { values: codes, edit: editCode, ...codeState } = useSyncedMap(codeTable)
  const { values, edit, ...listState } = useSyncedMap(friendsTable)
  const code = codes.get(ROW)

  const friends = useMemo(
    () =>
      [...values]
        .flatMap(([id, friend]) => (friend ? [{ id, ...friend }] : []))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [values],
  )

  /** Replacing a code stops the old one from working. Friends stay. */
  const makeCode = useCallback(
    () => editCode((rows) => (rows.get(ROW) === null ? [] : [[ROW, newFriendCode()]])),
    [editCode],
  )
  const accept = useCallback((id: string) => edit(() => [[id, { do: 'accept' }]]), [edit])
  const remove = useCallback((id: string) => edit(() => [[id, { do: 'remove' }]]), [edit])
  const ask = useCallback(
    async (typed: string) => {
      if (demo) return { result: 'demo' as const }
      const answer = await askFriend(typed)
      if (answer.result === 'ok') {
        const { id, name, status } = answer.friend
        edit(() => [[id, { do: 'listed', friend: { name, status } }]])
      }
      return answer
    },
    [demo, edit],
  )

  return {
    code: code ?? null,
    available: code !== null,
    friends,
    makeCode,
    ask,
    accept,
    remove,
    loading: codeState.loading || listState.loading,
    sources: [codeState, listState],
  }
}
