import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, session } from './api'
import './styles.css'

// split so phones do not download the dashboard, and the reverse
const Dashboard = lazy(() => import('./Dashboard'))
const Phone = lazy(() => import('./Phone'))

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
    <main className="phone">
      <h1>Pour-to-Payment</h1>
      <form onSubmit={submit}>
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
    window.addEventListener('signed-out', out)
    return () => window.removeEventListener('signed-out', out)
  }, [])

  if (!user) return <Login done={(s) => { session.set(s); setUser(s) }} />
  // signing out keeps unsent phone entries; they are sent when the same user returns
  const signOut = () => { session.clear(); setUser(null) }
  return (
    <Suspense fallback={<main><p>Loading...</p></main>}>
      {['site', 'lab'].includes(user.role) ? <Phone role={user.role} signOut={signOut} /> : <Dashboard role={user.role} signOut={signOut} />}
    </Suspense>
  )
}

createRoot(document.getElementById('root')).render(<App />)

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
