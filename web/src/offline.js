// Site and lab entries survive no signal: they wait on the phone and sync later.
import { api, ApiError, session } from './api'

const read = (key) => JSON.parse(localStorage.getItem(key) || '[]')
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value))

export const queued = () => read('queue')
export const failed = () => read('failed')
export const dismissFailed = () => { write('failed', []); window.dispatchEvent(new Event('queue')) }

// crypto.randomUUID needs HTTPS; getRandomValues does not
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

// Errors worth retrying: no network, server trouble, expired sign-in, rate limit.
const retryable = (e) => !(e instanceof ApiError) || e.status >= 500 || e.status === 401 || e.status === 429

export async function submit(loadId, type, data) {
  const body = { type, data, client_id: newId() }
  const at = new Date().toISOString()
  try {
    await api(`/loads/${loadId}/events`, { method: 'POST', body })
    return 'sent'
  } catch (e) {
    if (!retryable(e)) throw e
    write('queue', [...queued(), { loadId, user: session.get()?.username, body: { ...body, offline: true, device_ts: at } }])
    window.dispatchEvent(new Event('queue'))
    return 'queued'
  }
}

let busy = false
export async function flush() {
  if (busy) return
  busy = true
  try {
    for (const item of queued()) {
      if (item.user !== session.get()?.username) continue // only its author may send it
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
