import { age, LIMIT, TRUCK_M3 } from '../store.js'

export const TARGET = { 7: 21, 28: 30 } // MPa
const one = (n) => Math.round(n * 10) / 10

// Rule-based reading of the records, using the same estimates as strength() in the store.
export function cause(s, t) {
  const litres = one(t.water / TRUCK_M3)
  const factors = [
    { loss: one(litres * 1.5), name: 'Water added at site', evidence: `${t.water} L added (${litres} L/m³)`, check: 'Confirm who added the water and why' },
    { loss: one(Math.max(0, age(s, t) - 90) * 0.08), name: 'Concrete poured late', evidence: `${age(s, t)} min from batching to end of pour (limit ${LIMIT} min)`, check: 'Check gate wait and traffic records' },
  ].sort((a, b) => b.loss - a.loss)
  const [top, next] = factors
  if (top.loss < 1.5) return { name: 'Not explained by transport or water records', confidence: 'Low', evidence: 'No large water addition or delay recorded', check: 'Check cube casting, curing and plant material test certificates', loss: top.loss }
  return { ...top, confidence: top.loss >= 3 && top.loss >= 2 * next.loss ? 'High' : 'Medium' }
}
