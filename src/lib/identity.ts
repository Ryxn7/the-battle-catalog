import type { User } from '@supabase/supabase-js'

export interface Identity {
  /** What to call the user in full. */
  name: string
  /** What to call them in a greeting. */
  shortName: string
  avatarUrl: string | null
}

/** Trimmed text, or undefined for anything missing, blank or not a string. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/**
 * Who is signed in, from whatever their OAuth provider told Supabase.
 *
 * Google's `full_name` is a real name. Discord's is the account handle
 * ("catlord_99"), and the name people actually chose sits in
 * `custom_claims.global_name`, blank if they never set one. That chosen name is
 * a nickname, not first + last, so greetings use it whole.
 */
export function getIdentity(user: Pick<User, 'email' | 'user_metadata'> | undefined): Identity {
  const meta = user?.user_metadata ?? {}
  const nickname = text(meta.custom_claims?.global_name)
  const fullName = text(meta.full_name) ?? text(meta.name)

  return {
    name: nickname ?? fullName ?? text(user?.email) ?? 'Commander',
    shortName: nickname ?? fullName?.split(' ')[0] ?? 'Commander',
    avatarUrl: text(meta.avatar_url) ?? text(meta.picture) ?? null,
  }
}
