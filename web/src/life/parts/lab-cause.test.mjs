import assert from 'node:assert/strict'
import { cause } from './lab-cause.js'

const t = { batchedAt: 0, pouredAt: 60, water: 0 }
assert.equal(cause({}, t).confidence, 'Low')
assert.deepEqual([cause({}, { ...t, water: 60 }).name, cause({}, { ...t, water: 60 }).confidence], ['Water added at site', 'High'])
assert.equal(cause({}, { ...t, pouredAt: 150 }).name, 'Concrete poured late')
assert.equal(cause({}, { ...t, water: 18, pouredAt: 140 }).confidence, 'Medium')
console.log('lab-cause ok')
