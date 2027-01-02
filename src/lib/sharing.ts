import { loadSample } from './demo'
import { isMissingTable } from './missing'
import { supabase } from './supabase'

/** Where shared collections live. Not a tab: visitors open it without an account. */
export const SHARED_PATH = '/c/:code'

/** The link the demo hands out. It shows the sample account and, like the demo, never asks the database. */
export const SAMPLE_CODE = 'sample'

export const shareUrl = (code: string) => `${window.location.origin}/c/${code}`

// 32 letters and digits, without the ones that look alike (0/o, 1/l).
export const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'

export const randomCode = (length: number) =>
  [...crypto.getRandomValues(new Uint8Array(length))].map((n) => LETTERS[n % LETTERS.length]).join('')

/** 80 random bits: the code is all that keeps an unlisted collection unlisted. */
export const newCode = () => randomCode(16)

export interface SharedCollection {
  /** Typed by the player. Empty when they left it out. */
  name: string
  /** [cat id, form, level, plus level], all owned. */
  cats: [number, number, number, number][]
}

/** Null when nobody shares a collection under this code (any more). Throws when the server can't be reached. */
export async function loadShared(code: string): Promise<SharedCollection | null> {
  if (code === SAMPLE_CODE) return { name: 'Sample player', cats: (await loadSample()).cats }
  const { data, error } = await supabase!.rpc('shared_collection', { share_code: code })
  if (!error) return data as SharedCollection | null
  if (isMissingTable(error)) return null
  throw new Error(error.message)
}
