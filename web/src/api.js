import { useCallback, useEffect, useState } from 'react'

export const session = {
  get: () => JSON.parse(localStorage.getItem('session') || 'null'),
  set: (s) => localStorage.setItem('session', JSON.stringify(s)),
  clear: () => { localStorage.removeItem('session'); localStorage.removeItem('state') },
}

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export async function api(path, { method = 'GET', body, raw } = {}) {
  const token = session.get()?.token
  const res = await fetch('/api' + path, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail
    if (res.status === 401 && token) window.dispatchEvent(new Event('signed-out'))
    throw new ApiError(res.status, typeof detail === 'string' ? detail : `Request failed (${res.status})`)
  }
  return raw ? res.blob() : res.json()
}

// Server state, refreshed on a websocket ping and every 15 s. Kept on the device for offline use.
export function useLive() {
  const [state, setState] = useState(() => JSON.parse(localStorage.getItem('state') || 'null'))
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const next = await api('/state')
      setState(next); setError(''); setOffline(false)
      try { localStorage.setItem('state', JSON.stringify(next)) } catch { /* storage full: keep the old copy */ }
    } catch (e) {
      if (e instanceof ApiError) setError(e.message)
      else setOffline(true)
    }
  }, [])

  useEffect(() => {
    let ws, retry, closed = false
    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
      ws.onmessage = refresh
      ws.onclose = () => { if (!closed) retry = setTimeout(connect, 3000) }
    }
    refresh(); connect()
    const poll = setInterval(refresh, 15000)
    window.addEventListener('online', refresh)
    return () => { closed = true; ws.close(); clearTimeout(retry); clearInterval(poll); window.removeEventListener('online', refresh) }
  }, [refresh])

  return { state, error, offline, refresh }
}

export const rupees = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100)

export const clock = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'

export const minutesSince = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000))

// label, colour and how urgent (the worst load decides a bay's colour)
export const STATUS = {
  batched: ['Batched', 'grey', 0], transit: ['On the way', 'grey', 0], arrived: ['At the gate', 'grey', 0],
  poured: ['Waiting for test', 'blue', 2], warning: ['Weak at 7 days', 'amber', 3], review: ['Needs checking', 'amber', 4],
  retest: ['Retest', 'amber', 3], rejected: ['Refused', 'grey', 0], safe: ['Safe to pay', 'green', 1],
  released: ['Released', 'green', 1], held: ['Payment held', 'red', 5],
}
