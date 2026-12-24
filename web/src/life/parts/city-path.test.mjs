// node src/life/parts/city-path.test.mjs
import assert from 'node:assert/strict'
import { END, GATE_D, GATE_X, frameAt, targets } from './city-path.js'

const t = (id, status, extra) => ({ id, status, progress: 0, pump: 'P1', arrivedAt: id, ...extra })
const at = targets([t(1, 'gate'), t(2, 'gate'), t(3, 'transit', { progress: 1 }), t(4, 'batching'), t(5, 'done'), t(6, 'pumping', { pump: 'P2' })])
assert.equal(at[1].d, GATE_D)
assert.ok(at[2].d < at[1].d && at[3].d < at[2].d, 'queue lines up, arriving truck stays behind it')
assert.equal(at[4].d, 0)
assert.equal(at[5], undefined)
assert.ok(at[6].d === END && at[6].side < 0)
assert.ok(frameAt(GATE_D).x > GATE_X && frameAt(END).x < GATE_X, 'gate stop outside the fence, pump inside')
assert.equal(Math.round(frameAt(0).tx), -1)
assert.ok(Math.abs(frameAt(END).z - 16) < 0.01)
console.log('city-path ok')
