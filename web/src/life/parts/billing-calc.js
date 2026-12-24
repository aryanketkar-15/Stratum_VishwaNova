// Pure reconciliation figures for the billing screen. Money in paise.
import { amount, BAYS, MATERIALS, money, total, TRUCK_M3, VENDORS } from '../store.js'

const sum = (list, f) => list.reduce((a, x) => a + f(x), 0)

export function reconcile(s) {
  const billed = s.trucks.filter((t) => t.arrivedAt != null) // a truck is billed once it reaches the site
  const stages = [
    ['Ordered', s.order === 'none' || s.order === 'declined' ? 0 : BAYS.length * TRUCK_M3],
    ['Batched', s.trucks.length * TRUCK_M3],
    ['Delivered', billed.length * TRUCK_M3],
    ['Poured', s.trucks.filter((t) => t.status === 'done').length * TRUCK_M3],
    ['Billed', billed.length * TRUCK_M3],
  ]
  const by = { payable: 0, held: 0, pending: 0 }
  billed.forEach((t) => { by[money(s, t)] += total(s, t) })
  return { billed, stages, by, total: sum(billed, (t) => total(s, t)), concrete: sum(billed, (t) => amount(s, t).concrete) }
}

// latest price paid to any vendor, else the first quote; water is not bought so it is not costed
export function materialCost(s, trucks) {
  return MATERIALS.filter((m) => VENDORS[m]).map((m) => {
    const bought = s.purchases.findLast((p) => p.material === m)
    const price = bought?.price ?? VENDORS[m][0].price
    const kg = Math.round(sum(trucks, (t) => t.actual[m]) * 10) / 10
    return { material: m, kg, price, source: bought ? `${bought.id}, ${bought.vendor}` : `Quote, ${VENDORS[m][0].name}`, cost: Math.round(kg * price) }
  })
}

// quote every cell, and stop spreadsheets running a typed note as a formula
export const csv = (rows) => rows.map((r) => r.map((v) => {
  const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v ?? '')
  return `"${text.replaceAll('"', '""')}"`
}).join(',')).join('\r\n')
