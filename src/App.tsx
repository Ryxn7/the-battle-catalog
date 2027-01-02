import { useEffect } from 'react'
import { Navigate, Route, Routes, useMatch } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { isSupabaseConfigured } from './lib/supabase'
import CrashGuard from './components/CrashGuard'
import Layout from './components/Layout'
import SetupNotice from './components/SetupNotice'
import SignIn from './pages/SignIn'
import Placeholder from './pages/Placeholder'
import { PAGE_PATHS, PageSlot, prefetchPages } from './lib/pages'
import { SHARED_PATH } from './lib/sharing'
import { TABS } from './lib/tabs'
import { TourProvider } from './lib/tour'

const built = new Set(PAGE_PATHS)

export default function App() {
  const { session, loading, demo } = useAuth()
  const inside = Boolean(session) || demo
  const shared = useMatch(SHARED_PATH)

  useEffect(() => {
    if (inside) return prefetchPages()
  }, [inside])

  if (!isSupabaseConfigured) return <SetupNotice />
  // Before the sign-in check: visitors don't need an account for this one.
  if (shared) {
    return (
      <Routes>
        <Route path={SHARED_PATH} element={<PageSlot path={SHARED_PATH} />} />
      </Routes>
    )
  }
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-zinc-500">
        Loading&hellip;
      </div>
    )
  }
  if (!inside) return <SignIn />

  return (
    <TourProvider>
      <Layout>
        <Routes>
          {PAGE_PATHS.map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <CrashGuard key={path}>
                  <PageSlot path={path} />
                </CrashGuard>
              }
            />
          ))}
          {TABS.filter((tab) => !built.has(tab.path)).map((tab) => (
            <Route key={tab.path} path={tab.path} element={<Placeholder tab={tab} />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </TourProvider>
  )
}
