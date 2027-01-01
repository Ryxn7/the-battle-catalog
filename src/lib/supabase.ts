import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { fetchWithEarlyRows } from './earlyRows'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && publishableKey)

/**
 * Null when env vars are missing so the app can render a setup notice
 * instead of crashing. Only the publishable (sb_publishable_...) key is
 * ever used here, it is safe to ship to the browser because Row Level
 * Security in Postgres is what actually protects user data.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, publishableKey!, { global: { fetch: fetchWithEarlyRows } })
  : null
