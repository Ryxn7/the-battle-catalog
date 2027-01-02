import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { DEMO_USER, loadSample, rememberDemo, wasInDemo } from './demo'
import { supabase } from './supabase'
import { keepRowsOf } from './tableStore'

interface AuthState {
  session: Session | null
  loading: boolean
  /** Looking around a made-up account. Never true while signed in. */
  demo: boolean
  setDemo: (on: boolean) => void
}

const AuthContext = createContext<AuthState>({
  session: null,
  loading: true,
  demo: false,
  setDemo: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [demoOn, setDemoOn] = useState(wasInDemo)

  const setDemo = useCallback((on: boolean) => {
    // Alongside the page's own code rather than after it.
    if (on) loadSample().catch(() => {})
    rememberDemo(on)
    setDemoOn(on)
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => subscription.unsubscribe()
  }, [])

  // Don't keep one account's rows in memory after it signs out.
  const demo = demoOn && !session
  const userId = session?.user.id ?? (demo ? DEMO_USER : undefined)
  useEffect(() => keepRowsOf(userId), [userId])

  // Signing in ends the demo, so signing out later shows the front door again.
  const signedIn = Boolean(session)
  useEffect(() => {
    if (signedIn) setDemo(false)
  }, [signedIn, setDemo])

  return (
    <AuthContext.Provider value={{ session, loading, demo, setDemo }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}

export async function signInWithProvider(provider: 'google' | 'discord') {
  if (!supabase) return
  await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: window.location.origin },
  })
}

export async function signOut() {
  if (!supabase) return
  await supabase.auth.signOut()
}
