// Site and lab entries survive no signal: they wait on the phone and sync later.
import { api, ApiError, session } from './api.js'

const OK = {
  queue: (q) => q?.loadId && q.body?.client_id && q.body.type && q.body.data && typeof q.body.data === 'object',
  failed: (f) => !!f?.loadId,
}
// Damaged entries are never thrown away: the raw text moves to its own key and the user is told.
function read(key) {
  const raw = localStorage.getItem(key)
  if (!raw) return []
  let list = null
  try { list = JSON.parse(raw) } catch { /* handled below */ }
  const good = Array.isArray(list) ? list.filter(OK[key]) : []
  if (Array.isArray(list) && good.length === list.length) return list
  try {
    localStorage.removeItem(key) // first, so a full storage has room for the copy
    localStorage.setItem(`${key}-damaged`, [localStorage.getItem(`${key}-damaged`), raw].filter(Boolean).join('\n'))
    localStorage.removeItem('damaged-seen')
    if (good.length) write(key, good)
  } catch { localStorage.setItem(key, raw) }
  return good
}
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value))

export const queued = () => read('queue')
export const failed = () => read('failed')
export const damaged = () => ['queue-damaged', 'failed-damaged'].some((k) => localStorage.getItem(k)) && !localStorage.getItem('damaged-seen')
export const dismissDamaged = () => { localStorage.setItem('damaged-seen', '1'); window.dispatchEvent(new Event('queue')) }
export const dismissFailed = () => { write('failed', []); window.dispatchEvent(new Event('queue')) }

// crypto.randomUUID needs HTTPS; getRandomValues does not
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

// Errors worth retrying: no network, server trouble, expired sign-in, rate limit.
const retryable = (e) => !(e instanceof ApiError) || e.status >= 500 || e.status === 401 || e.status === 429

export async function submit(loadId, type, data) {
  const body = { type, data, client_id: newId() }
  const at = new Date().toISOString()
  const user = session.get()?.username // read now: an expired sign-in clears the session before the catch below
  try {
    await api(`/loads/${loadId}/events`, { method: 'POST', body })
    return 'sent'
  } catch (e) {
    if (!retryable(e)) throw e
    try { write('queue', [...queued(), { loadId, user, body: { ...body, offline: true, device_ts: at } }]) }
    catch { throw Object.assign(new Error('Storage is full'), { full: true }) } // the form stays open
    window.dispatchEvent(new Event('queue'))
    return 'queued'
  }
}

const senderOf = (type) => (type === 'cube' ? 'lab' : 'site')
// only its author may send an entry; one saved without a name goes with the next person in that role
const mine = (item, me) => (item.user ? item.user === me.username : senderOf(item.body.type) === me.role)

let busy = false
export async function flush() {
  if (busy) return
  busy = true
  try {
    for (const item of queued()) {
      const me = session.get()
      if (!me) break
      if (!mine(item, me)) continue
      try {
        await api(`/loads/${item.loadId}/events`, { method: 'POST', body: item.body })
      } catch (e) {
        if (retryable(e)) break
        const { photo, ...data } = item.body.data
        write('failed', [...failed(), { loadId: item.loadId, type: item.body.type, data, reason: e.message }])
      }
      write('queue', queued().filter((q) => q.body.client_id !== item.body.client_id))
      window.dispatchEvent(new Event('queue'))
    }
  } finally {
    busy = false
  }
}
