// node src/life/store.test.mjs
import assert from 'node:assert/strict'
import { fresh, money, otp, reduce, runTo, shortfall, STAGES } from './store.js'

let s = fresh()
assert.equal(reduce(s, { type: 'startPour' }), s, 'no pour before an accepted order')
assert.ok(shortfall(s).cement > 0, 'demo starts short of cement')

for (const [stage] of STAGES) {
  const at = runTo(fresh(), stage)
  assert.notEqual(at.order, 'declined')
  if (stage === 'arrival') assert.ok(at.trucks.some((t) => t.status === 'gate' && !t.otpOk) || at.trucks.some((t) => t.status === 'gate'))
  if (stage === 'transit') assert.ok(at.trucks.some((t) => t.status === 'transit'))
  if (stage === 'pumping') assert.ok(at.trucks.some((t) => t.status === 'pumping'))
}

s = runTo(fresh(), 'billing')
assert.equal(s.trucks.length, 6)
assert.ok(s.trucks.every((t) => t.cube28 != null))
assert.ok(Object.values(s.stock).every((kg) => kg >= 0), 'stock never goes negative')

s = runTo(fresh(), 'arrival')
const t = s.trucks.find((x) => x.status === 'gate')
assert.equal(reduce(s, { type: 'verify', id: t.id, code: '0000' }).trucks[t.id - 1].otpOk, false)
assert.equal(reduce(s, { type: 'verify', id: t.id, code: otp(t.id) }).trucks[t.id - 1].otpOk, true)
s = reduce(s, { type: 'addWater', id: t.id, litres: 80 })
s = runTo(s, 'lab')
assert.equal(money(s, s.trucks[t.id - 1]), 'held', 'a watered truck fails and its payment is held')
console.log('store ok')
