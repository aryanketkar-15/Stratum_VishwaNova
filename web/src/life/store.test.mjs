// node src/life/store.test.mjs
import assert from 'node:assert/strict'
import { age, blocked, CAPACITY, fresh, money, otp, parseLife, reduce, room, runTo, shortfall, STAGES, strength } from './store.js'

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

// ---- found by attack, keep fixed ----
const run = (x, n, on = {}) => { x = { ...x, ...on }; for (let i = 0; i < n; i++) x = reduce(x, { type: 'tick' }); return x }

// a pour started short of material still finishes, by Drive itself and by Fill in
s = reduce(runTo(fresh(), 'procurement'), { type: 'startPour' })
assert.ok(shortfall(s).cement > 0 && s.pour === 'on')
assert.equal(run(s, 1500, { auto: true }).pour, 'done')
assert.equal(runTo(s, 'billing').trucks.length, 6)

// Fill in never burns hours on a stage it cannot reach, nor on one already passed
s = reduce(runTo(fresh(), 'arrival'), { type: 'siteReady', value: false })
assert.equal(runTo(s, 'pumping'), s)
assert.match(blocked(s, 'pumping'), /site is not ready/)
s = fresh()
while (s.pour !== 'done') s = reduce({ ...s, auto: true }, { type: 'tick' })
for (const stage of ['transit', 'arrival', 'pumping']) assert.equal(runTo(s, stage), s, 'no lab tests for a stage before the lab')

// the clock stops when nothing is left to do
s = runTo(fresh(), 'billing')
assert.deepEqual([run(s, 50, { auto: true, running: true }).now, run(s, 1, { running: true }).running], [s.now, false])
s = reduce(reduce(reduce(fresh(), { type: 'pickSupplier', id: 'mula' }), { type: 'sendOrder' }), { type: 'answerOrder', accept: false })
s = run(s, 5, { auto: true, running: true })
assert.deepEqual([s.running, s.auto], [false, false], 'Drive itself unticks when it stops')

// the limit is logged once, also when it is crossed on the pump
s = runTo(fresh(), 'arrival')
s = { ...s, siteReady: false }
while (age(s, s.trucks[0]) < 110) s = reduce(s, { type: 'tick' })
s = reduce({ ...s, siteReady: true }, { type: 'verify', id: 1, code: otp(1) })
while (s.trucks[0].status !== 'done') s = reduce(s, { type: 'tick' })
assert.equal(s.log.filter((e) => e.text.startsWith('Truck 1 is past')).length, 1)

// water: capped per truck, and strength never below 0
s = runTo(fresh(), 'pumping')
const wet = s.trucks.find((x) => x.status === 'pumping').id
for (let i = 0; i < 10; i++) s = reduce(s, { type: 'addWater', id: wet, litres: 90 })
assert.equal(s.trucks[wet - 1].water, 180)
assert.equal(strength(s, { ...s.trucks[0], water: 2000 }), 0)

// buying stops at what the silo holds; a wet load is amber
s = runTo(fresh(), 'procurement')
assert.equal(reduce(s, { type: 'buy', material: 'cement', vendor: 'ut', kg: 1e15 }), s)
s = reduce(s, { type: 'buy', material: 'cement', vendor: 'ut', kg: room(s, 'cement') })
assert.equal(room(s, 'cement'), 0)
assert.equal(reduce(s, { type: 'receive', id: 'PR-101', measured: 1e6 }), s)
s = reduce(s, { type: 'receive', id: 'PR-101', moisture: 99 })
assert.deepEqual([s.log[0].tone, s.stock.cement], ['amber', CAPACITY.cement])

// damaged saved state starts fresh; a good one survives, also without the newer keys
for (const bad of ['{', 'null', '"x"', '{"v":1,"now":5,"trucks":null}', '{"v":1,"trucks":[{}]}', '{"v":1,"order":"accepted"}']) assert.deepEqual(parseLife(bad), fresh(), bad)
s = runTo(fresh(), 'billing')
assert.deepEqual(parseLife(JSON.stringify(s)), s)
assert.equal(parseLife(JSON.stringify({ ...s, run: undefined })).trucks.length, 6)
assert.equal(reduce(s, { type: 'reset' }).run, s.run + 1)
console.log('store attacks ok')
