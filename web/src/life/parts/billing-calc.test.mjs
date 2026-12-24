import assert from 'node:assert/strict'
import { fresh, runTo, total } from '../store.js'
import { csv, materialCost, reconcile } from './billing-calc.js'

const empty = reconcile(fresh())
assert.equal(empty.total, 0)
assert.deepEqual(empty.stages.map((x) => x[1]), [0, 0, 0, 0, 0])

const s = runTo(fresh(), 'billing')
const r = reconcile(s)
assert.deepEqual(r.stages.map((x) => x[1]), [36, 36, 36, 36, 36])
assert.equal(r.total, s.trucks.reduce((a, t) => a + total(s, t), 0))
assert.equal(r.by.payable + r.by.held + r.by.pending, r.total)
assert.ok(materialCost(s, r.billed).every((m) => m.cost > 0))
assert.equal(csv([['=1+1', 'a"b', -5]]), `"'=1+1","a""b","-5"`)
console.log('billing calc ok')
