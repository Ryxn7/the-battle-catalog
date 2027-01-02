import { DEMO_USER, loadSample } from './demo'
import { LETTERS, randomCode, type SharedCollection } from './sharing'
import { supabase } from './supabase'

export interface Friend {
  /** Typed by them. Empty when they have cleared it since. */
  name: string
  /** `sent`: waiting for them. `received`: waiting for this player. */
  status: 'friend' | 'sent' | 'received'
}

const LENGTH = 8

export const newFriendCode = () => randomCode(LENGTH)

/** ABCD-EFGH: easier to read out and type than one run of letters. */
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`.toUpperCase()

/** The code in whatever was typed or pasted, or null when it can't be one. */
export function parseCode(typed: string): string | null {
  const code = typed.toLowerCase().replace(/[\s-]/g, '')
  return code.length === LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null
}

type Answer =
  | { result: 'ok'; friend: Friend & { id: string } }
  | { result: 'not_found' | 'yourself' | 'no_name' | 'full' }

/** Asks the player with this code to be friends. Throws when the server can't be reached. */
export async function askFriend(code: string): Promise<Answer> {
  const { data, error } = await supabase!.rpc('send_friend_request', { friend_code: code })
  if (error) throw new Error(error.message)
  return data as Answer
}

/** Null when the two are not friends (any more). Throws when the server can't be reached. */
export async function loadFriendCollection(userId: string, id: string): Promise<SharedCollection | null> {
  if (userId === DEMO_USER) {
    // The demo's friend owns two thirds of the sample account's cats.
    const { friends, cats } = await loadSample()
    const friend = friends.find((f) => f.id === id)
    return friend ? { name: friend.name, cats: cats.filter((_, i) => i % 3 > 0) } : null
  }
  const { data, error } = await supabase!.rpc('friend_collection', { friendship: id })
  if (error) throw new Error(error.message)
  return data as SharedCollection | null
}
