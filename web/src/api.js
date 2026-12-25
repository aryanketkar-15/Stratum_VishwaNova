import { useCallback, useEffect, useState } from 'react'

// saved data can be damaged; anything that is not what the screens need counts as missing
function saved(key, ok) {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return ok(value) ? value : null
  } catch { return null }
}

export const session = {
  get: () => saved('session', (s) => typeof s?.token === 'string' && typeof s.role === 'string'),
  set: (s) => localStorage.setItem('session', JSON.stringify(s)),
  clear: () => { localStorage.removeItem('session'); localStorage.removeItem('state') },
}

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export async function api(path, { method = 'GET', body, raw } = {}) {
  const token = session.get()?.token
  // the browser's own wording ("Failed to fetch") means nothing to a user
  const res = await fetch('/api' + path, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error('No connection to the server') })
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail
    // a late refusal of an earlier sign-in must not end the current one
    if (res.status === 401 && token && token === session.get()?.token) window.dispatchEvent(new Event('signed-out'))
    throw new ApiError(res.status, typeof detail === 'string' ? detail : `Request failed (${res.status})`)
  }
  return raw ? res.blob() : res.json()
}

const usable = (s) => ['loads', 'bays', 'messages', 'purchase_orders'].every((k) => Array.isArray(s?.[k])) && !!s.me && s.me.username === session.get()?.username

// Server state, refreshed on a websocket ping and every 15 s. Kept on the device for offline use.
export function useLive() {
  const [state, setState] = useState(() => saved('state', usable))
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)

  const refresh = useCallback(async () => {
    const token = session.get()?.token
    const stale = () => token !== session.get()?.token // someone else signed in meanwhile
    try {
      const next = await api('/state')
      if (stale()) return
      setState(next); setError(''); setOffline(false)
      try { localStorage.setItem('state', JSON.stringify(next)) } catch { /* storage full: keep the old copy */ }
    } catch (e) {
      if (stale()) return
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

// a newer server may send a status this screen does not know yet
export const statusOf = (status) => Object.hasOwn(STATUS, status) ? STATUS[status] : [String(status ?? 'Unknown').replaceAll('_', ' '), 'amber', 4]
