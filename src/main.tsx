import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import App from './App'
import CrashGuard from './components/CrashGuard'
import { loadSample, wasInDemo } from './lib/demo'
import { watchForErrors } from './lib/errorReports'
import { preloadPage } from './lib/pages'
import './index.css'

if (import.meta.env.PROD) watchForErrors()

// A shared collection opens the same for everyone, signed in or not.
if (window.location.pathname.startsWith('/c/')) {
  preloadPage(window.location.pathname)
}
// A returning player will land on this page, so fetch its code alongside the
// sign-in check instead of after it. Signed-out visitors skip the download.
else if (Object.keys(localStorage).some((key) => /^sb-.*-auth-token$/.test(key))) {
  preloadPage(window.location.pathname)
} else if (wasInDemo()) {
  preloadPage(window.location.pathname)
  loadSample().catch(() => {})
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashGuard>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </CrashGuard>
  </StrictMode>,
)

// Production only, in dev a service worker would serve stale modules and fight HMR.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // A failed registration costs nothing but offline support; never block the app.
    })
  })
} else if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  // Evict any SW left behind by a production build previously served on this
  // origin/port. Its cached-shell fallback can resurrect an OLD build whenever
  // the dev server is down, which reads as "my changes disappeared".
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) void reg.unregister()
  })
  if ('caches' in window) {
    void caches.keys().then((keys) => {
      for (const key of keys) void caches.delete(key)
    })
  }
}
