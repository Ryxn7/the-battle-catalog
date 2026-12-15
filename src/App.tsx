import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { isSupabaseConfigured } from './lib/supabase'
import Layout from './components/Layout'
import SetupNotice from './components/SetupNotice'
import SignIn from './pages/SignIn'
import Placeholder from './pages/Placeholder'
import Dashboard from './pages/Dashboard'
import Collection from './pages/Collection'
import Talents from './pages/Talents'
import Optimizer from './pages/Optimizer'
import Materials from './pages/Materials'
import Combos from './pages/Combos'
import Stages from './pages/Stages'
import SeedTracker from './pages/SeedTracker'
import RollPlan from './pages/RollPlan'
import TierList from './pages/TierList'
import { TABS } from './lib/tabs'

export default function App() {
  const { session, loading } = useAuth()

  if (!isSupabaseConfigured) return <SetupNotice />
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-zinc-500">
        Loading&hellip;
      </div>
    )
  }
  if (!session) return <SignIn />

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/collection" element={<Collection />} />
        <Route path="/talents" element={<Talents />} />
        <Route path="/optimizer" element={<Optimizer />} />
        <Route path="/materials" element={<Materials />} />
        <Route path="/combos" element={<Combos />} />
        <Route path="/stages" element={<Stages />} />
        <Route path="/seed" element={<SeedTracker />} />
        <Route path="/plan" element={<RollPlan />} />
        <Route path="/tiers" element={<TierList />} />
        {TABS.filter(
          (tab) =>
            tab.path !== '/' &&
            tab.path !== '/talents' &&
            tab.path !== '/optimizer' &&
            tab.path !== '/materials' &&
            tab.path !== '/combos' &&
            tab.path !== '/stages' &&
            tab.path !== '/seed' &&
            tab.path !== '/plan' &&
            tab.path !== '/tiers',
        ).map((tab) => (
          <Route key={tab.path} path={tab.path} element={<Placeholder tab={tab} />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
