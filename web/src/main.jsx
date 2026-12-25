import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, session } from './api'
import '@fontsource/dm-sans/latin-500.css'
import '@fontsource/dm-sans/latin-700.css'
import { Scene } from './Journey'
import { Guard } from './ui'
import './styles.css'

// split so phones do not download the dashboard, and the reverse
const Dashboard = lazy(() => import('./Dashboard'))
const Phone = lazy(() => import('./Phone'))

// an unpoured floor for the sign-in drawing
const EMPTY_BAYS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((bay) => ({ bay, tone: 'grey' }))

function Login({ done }) {
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  async function submit(e) {
    e.preventDefault()
    setError('')
    try { done(await api('/login', { method: 'POST', body: form })) }
    catch (err) { setError(err.status ? err.message : 'No connection to the server') }
  }
  return (
    <main className="signin">
      <div className="art">
        <p>Every truck, from plant to payment.</p>
        <Scene phase={2} bays={EMPTY_BAYS} />
      </div>
      <form onSubmit={submit}>
        <h1>Stratum</h1>
        <label>Username<input autoComplete="username" autoCapitalize="none" required value={form.username} onChange={set('username')} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="big primary">Sign in</button>
      </form>
    </main>
  )
}

function App() {
  const [user, setUser] = useState(session.get)
  useEffect(() => {
    const out = () => { session.clear(); setUser(null) }
    // another tab signed in or out: all tabs share one account
    const follow = (e) => { if (e.key === 'session' || e.key === null) setUser(session.get()) }
    window.addEventListener('signed-out', out)
    window.addEventListener('storage', follow)
    return () => { window.removeEventListener('signed-out', out); window.removeEventListener('storage', follow) }
  }, [])

  if (!user) return <Login done={(s) => { session.set(s); setUser(s) }} />
  // signing out keeps unsent phone entries; they are sent when the same user returns
  const signOut = () => { session.clear(); setUser(null) }
  return (
    <Suspense key={user.username} fallback={<main><p>Loading...</p></main>}>
      {['site', 'lab'].includes(user.role) ? <Phone role={user.role} signOut={signOut} /> : <Dashboard role={user.role} signOut={signOut} />}
    </Suspense>
  )
}

window.addEventListener('vite:preloadError', (e) => {
  if (Date.now() - Number(sessionStorage.getItem('reloaded')) < 10000) return // still failing: show the error
  e.preventDefault()
  sessionStorage.setItem('reloaded', Date.now())
  location.reload()
})

createRoot(document.getElementById('root')).render(<Guard><App /></Guard>)

// keep the app opening without signal (needs HTTPS or localhost; not used on the dev server)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
  navigator.serviceWorker.ready.then(async () => {
    const assets = performance.getEntriesByType('resource').map((r) => r.name)
      .filter((u) => u.startsWith(location.origin) && !u.includes('/api/'))
    const cache = await caches.open('pour')
    await cache.addAll(['/', ...new Set(assets)]).catch(() => {})
  })
}
