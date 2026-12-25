// node src/offline.test.mjs : sign-in changes and damaged storage must not lose site or lab entries
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (full && k === 'queue') throw new Error('quota'); store.set(k, String(v)) }, removeItem: (k) => store.delete(k) }
globalThis.window = new EventTarget()
let full = false
let answer = () => [201, {}]
const sent = []
globalThis.fetch = async (url, o) => {
  sent.push({ url, auth: o.headers.Authorization })
  const [status, body] = answer()
  return { ok: status < 400, status, json: async () => body }
}
const { api, session, statusOf } = await import('./api.js')
const { damaged, failed, flush, queued, submit } = await import('./offline.js')
window.addEventListener('signed-out', () => session.clear())
const signIn = (username, role) => session.set({ token: `t-${username}`, username, role })

// an expired sign-in keeps the author's name on the entry
signIn('site', 'site')
answer = () => [401, { detail: 'Please sign in' }]
assert.equal(await submit('L1', 'site_check', { bay: 'A1' }), 'queued')
assert.equal(session.get(), null)
assert.equal(queued()[0].user, 'site')

// only the author sends it
answer = () => [201, {}]
signIn('lab', 'lab'); await flush(); assert.equal(queued().length, 1)
signIn('site', 'site'); await flush(); assert.equal(queued().length, 0)

// one saved without a name goes with the next person who may send that type
store.set('queue', JSON.stringify([{ loadId: 'L2', body: { client_id: 'c1', type: 'cube', data: {} } }]))
await flush(); assert.equal(queued().length, 1, 'site cannot send a cube result')
signIn('lab', 'lab'); await flush(); assert.equal(queued().length, 0)

// a refusal lands in the visible list
for (const status of [409, 422]) {
  store.set('queue', JSON.stringify([{ loadId: 'L3', user: 'lab', body: { client_id: 'c2', type: 'cube', data: { photo: 'x' } } }]))
  answer = () => [status, { detail: 'Already recorded' }]
  await flush()
  assert.deepEqual([queued().length, failed().at(-1).reason], [0, 'Already recorded'])
}

// damaged text is kept and reported, good entries stay
const good = { loadId: 'L4', user: 'lab', body: { client_id: 'c3', type: 'cube', data: {} } }
store.set('queue', JSON.stringify([good, { broken: 1 }]))
assert.deepEqual(queued(), [good])
assert.ok(damaged() && store.get('queue-damaged').includes('broken'))
store.set('queue', '{'); assert.deepEqual(queued(), [])
assert.ok(store.get('queue-damaged').includes('broken') && store.get('queue-damaged').endsWith('{'))
store.set('session', '"x"'); assert.equal(session.get(), null)

// full storage: the caller is told, so the form stays
signIn('site', 'site'); full = true
globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
await assert.rejects(submit('L5', 'site_check', {}), (e) => e.full === true)
await assert.rejects(api('/state'), /No connection to the server/)

// a late 401 for an earlier sign-in leaves the current one alone
let release
globalThis.fetch = () => new Promise((r) => { release = () => r({ ok: false, status: 401, json: async () => ({}) }) })
const late = api('/state').catch(() => {})
signIn('plant', 'plant'); release(); await late
assert.equal(session.get().username, 'plant')

assert.equal(statusOf('safe')[0], 'Safe to pay')
for (const odd of ['record_broken', 'constructor', undefined]) assert.equal(statusOf(odd).length, 3)
console.log('offline ok')
