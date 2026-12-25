// One simulated M30 slab pour, shared by every "Live process" page and by every open tab.
// Front end only: all names, prices and results are made up.

const RATE = 520000 // paise per m³
export const PUMP = 90000 // paise per truck
export const LIMIT = 120 // minutes from mixing to the end of pouring
export const TRUCK_M3 = 6
export const GAP_MAX = 40 // minutes between trucks
export const WATER_MAX = 200 // litres that can be added to one truck on site, in total
export const BAYS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
export const PROJECT = 'Tower A, 5th floor'
export const DEVELOPER = 'Nirman Homes' // the logged-in developer

// kg per m³ for the site's approved M30 design
export const MIX = { cement: 360, water: 160, sand: 730, aggregate: 1120, admixture: 3.6 }
export const MATERIALS = Object.keys(MIX)

export const SUPPLIERS = [
  { id: 'sahyadri', name: 'Sahyadri RMC', rate: 520000, km: 14, orders: 34, onTime: 92, pass: 97, waterCalls: 1, market: 4.3, cement: 'UltraTech OPC 53', note: 'Own fleet of 11 mixers, 2 pumps' },
  { id: 'mula', name: 'Mula Concrete', rate: 498000, km: 9, orders: 12, onTime: 68, pass: 81, waterCalls: 5, market: 3.6, cement: 'Local blended PPC', note: 'Cheapest quote, 6 mixers' },
  { id: 'deccan', name: 'Deccan ReadyMix', rate: 545000, km: 22, orders: 0, onTime: 90, pass: 96, waterCalls: 0, market: 4.6, cement: 'ACC OPC 53', note: 'Well known brand, no orders with us yet' },
]

// what the RMC knows about its customers before it accepts an order
export const CUSTOMERS = [
  { name: 'Nirman Homes', volume: 640, orders: 34, payDays: 18, termDays: 30, disputes: 2, overdue: 0, siteWait: 22 },
  { name: 'Apex Buildcon', volume: 2900, orders: 41, payDays: 74, termDays: 30, disputes: 9, overdue: 186000000, siteWait: 51 },
  { name: 'Kohinoor Infra', volume: 1100, orders: 19, payDays: 39, termDays: 30, disputes: 3, overdue: 24000000, siteWait: 34 },
]

export const PLANT_STOCK = { cement: 9000, water: 20000, sand: 31000, aggregate: 34000, admixture: 140 } // kg on hand

// kg each silo, bin and tank holds, used by every drawing
export const CAPACITY = { cement: 16000, water: 25000, sand: 45000, aggregate: 50000, admixture: 200 }

export const MOISTURE_LIMIT = { cement: 1, sand: 6, aggregate: 2 } // %, admixture is a liquid: not measured

// quotes per material: price is paise per kg, last is what we paid last time
export const VENDORS = {
  cement: [
    { id: 'ut', name: 'UltraTech dealer', price: 760, last: 745, days: 1, quality: 96, rejected: 0 },
    { id: 'acc', name: 'ACC stockist', price: 748, last: 750, days: 2, quality: 93, rejected: 1 },
    { id: 'loc', name: 'Shree Traders', price: 702, last: 735, days: 1, quality: 74, rejected: 4 },
  ],
  sand: [
    { id: 'bhima', name: 'Bhima M-Sand', price: 92, last: 90, days: 1, quality: 91, rejected: 1 },
    { id: 'river', name: 'Riverline Suppliers', price: 84, last: 88, days: 2, quality: 70, rejected: 5 },
  ],
  aggregate: [
    { id: 'stone', name: 'Wagholi Stone Works', price: 71, last: 70, days: 1, quality: 90, rejected: 1 },
    { id: 'quarry', name: 'Hill Quarry Co', price: 66, last: 72, days: 3, quality: 78, rejected: 3 },
  ],
  admixture: [
    { id: 'fosroc', name: 'Fosroc distributor', price: 6400, last: 6300, days: 2, quality: 95, rejected: 0 },
    { id: 'sika', name: 'Sika distributor', price: 6600, last: 6550, days: 1, quality: 96, rejected: 0 },
  ],
}

export const STAGES = [
  ['supplier', 'Choose supplier', 'Developer'],
  ['order', 'Order and acceptance', 'Both'],
  ['materials', 'Material plan', 'RMC'],
  ['procurement', 'Buy and receive', 'RMC'],
  ['dispatch', 'Dispatch plan', 'RMC'],
  ['batching', 'Batching', 'RMC'],
  ['quality', 'Quality risk', 'Both'],
  ['transit', 'Live transport', 'Both'],
  ['arrival', 'Arrival check', 'Developer'],
  ['pumping', 'Pump to slab', 'Developer'],
  ['lab', 'Lab and investigation', 'Developer'],
  ['billing', 'Billing', 'Both'],
]

// the plant runs every stage; the developer sees only the ones that are theirs to act on or watch
export const stagesFor = (party) => (party === 'rmc' ? STAGES : STAGES.filter(([, , owner]) => owner !== 'RMC'))
const PLANT_ONLY = ['Plant', 'Purchase', 'Store'] // log authors the developer never sees
export const logFor = (party, log) => (party === 'rmc' ? log : log.filter((e) => !PLANT_ONLY.includes(e.who)))

export const fresh = () => ({
  v: 1, run: 0, now: 0, running: false, auto: false, speed: 2,
  supplier: null, order: 'none', // none → sent → accepted | declined
  stock: { ...PLANT_STOCK }, purchases: [], // {id, material, vendor, kg, price, at, due, received, measured, moisture}
  pour: 'idle', // idle → on → done
  siteReady: true, traffic: 'normal', gap: 20, nextAt: 0,
  trucks: [], log: [],
})

// bays already assigned decide the bay and pump of the next truck
const PUMPS = { A: 'P1', B: 'P1', C: 'P2' }

export const otp = (n) => String(4137 + n * 911).slice(-4)
export const tripMinutes = (s) => Math.round((SUPPLIERS.find((x) => x.id === s.supplier)?.km ?? 14) * { light: 1.8, normal: 2.5, jam: 4.2 }[s.traffic])
export const age = (s, t) => (t.batchedAt == null ? 0 : (t.pouredAt ?? s.now) - t.batchedAt)
export const need = (m3) => Object.fromEntries(MATERIALS.map((m) => [m, Math.round(MIX[m] * m3)]))
export const remainingM3 = (s) => TRUCK_M3 * (BAYS.length - s.trucks.length)
export const shortfall = (s) => {
  const n = need(remainingM3(s))
  return Object.fromEntries(MATERIALS.map((m) => [m, Math.max(0, n[m] - s.stock[m])]))
}
// kg that can still be ordered: what the silo holds, less stock and open orders
export const room = (s, m) => Math.round((CAPACITY[m] - s.stock[m] - s.purchases.reduce((a, p) => a + (p.material === m && !p.received ? p.kg : 0), 0)) * 10) / 10
// estimate only: about 1.5 MPa lost per 10 L of extra water per m³, and more once past 90 minutes
export const strength = (s, t) => Math.max(0, Math.round((38 - (t.water / TRUCK_M3) * 0.15 * 10 - Math.max(0, age(s, t) - 90) * 0.08 + t.scatter) * 10) / 10)
const rateOf = (s) => SUPPLIERS.find((x) => x.id === s.supplier)?.rate ?? RATE
// what a volume is worth before waiting charges: concrete plus pumping
export const orderValue = (s, m3 = TRUCK_M3 * BAYS.length) => rateOf(s) * m3 + (PUMP * m3) / TRUCK_M3
export const amount = (s, t) => ({
  concrete: rateOf(s) * TRUCK_M3,
  pump: PUMP,
  waiting: Math.max(0, age(s, t) - LIMIT) * 1000,
})
export const total = (s, t) => Object.values(amount(s, t)).reduce((a, b) => a + b, 0)
export const money = (s, t) => (t.decision === 'release' ? 'payable' : t.decision === 'hold' ? 'held' : t.cube28 == null ? 'pending' : t.cube28 >= 30 ? 'payable' : 'held')

export const clockText = (min) => {
  const t = 7 * 60 + min // the plant day starts at 07:00
  const day = Math.floor(t / 1440)
  return `${day ? `Day ${day + 1}, ` : ''}${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`
}

const note = (s, who, stage, text, tone = 'blue') => ({ ...s, log: [{ n: s.log.length + 1, at: s.now, who, stage, text, tone }, ...s.log] })
const patch = (s, id, change) => ({ ...s, trucks: s.trucks.map((t) => (t.id === id ? { ...t, ...change } : t)) })

function mixTruck(s) {
  const n = s.trucks.length
  const target = need(TRUCK_M3)
  if (MATERIALS.some((m) => s.stock[m] < target[m])) {
    if (s.log[0]?.text.startsWith('Cannot batch')) return s
    return note(s, 'Plant', 'batching', `Cannot batch truck ${n + 1}: ${MATERIALS.filter((m) => s.stock[m] < target[m]).join(', ')} short`, 'red')
  }
  // small, repeatable batching drift; truck 4 gets a water overshoot
  const drift = { cement: -0.004, water: n === 3 ? 0.035 : 0.004, sand: 0.008, aggregate: -0.006, admixture: 0.01 }
  const actual = Object.fromEntries(MATERIALS.map((m) => [m, Math.round(target[m] * (1 + drift[m]) * (m === 'admixture' ? 10 : 1)) / (m === 'admixture' ? 10 : 1)]))
  const bay = BAYS[n]
  const t = {
    id: n + 1, reg: `MH12-AB-41${String(n + 1).padStart(2, '0')}`, bay, pump: PUMPS[bay[0]], status: 'batching',
    batchedAt: s.now, leftAt: null, arrivedAt: null, pumpAt: null, pouredAt: null, progress: 0,
    target, actual, water: 0, scatter: [0.6, -0.4, 0.9, -0.8, 0.2, -0.1][n], otpOk: false, cube7: null, cube28: null, decision: null,
  }
  const stock = Object.fromEntries(MATERIALS.map((m) => [m, Math.round((s.stock[m] - actual[m]) * 10) / 10]))
  return note({ ...s, stock, trucks: [...s.trucks, t], nextAt: s.now + s.gap }, 'Plant', 'batching', `Batching truck ${t.id} (${t.reg}) for bay ${bay}`)
}

function advance(s) {
  s = { ...s, now: s.now + 1 }
  for (const p of s.purchases) {
    if (!p.received && s.auto && s.now >= p.due) s = reduce(s, { type: 'receive', id: p.id })
  }
  for (const t of s.trucks) {
    if (t.status === 'batching' && s.now - t.batchedAt >= 8) {
      s = note(patch(s, t.id, { status: 'transit', leftAt: s.now }), 'GPS', 'transit', `Truck ${t.id} left the plant`)
    } else if (t.status === 'transit') {
      const progress = Math.min(1, t.progress + 1 / tripMinutes(s))
      s = patch(s, t.id, { progress })
      if (progress >= 1) s = note(patch(s, t.id, { status: 'gate', arrivedAt: s.now }), 'GPS', 'arrival', `Truck ${t.id} reached the site gate`)
    } else if (t.status === 'gate') {
      if (s.auto && s.siteReady && !t.otpOk && s.now - t.arrivedAt >= 4) s = reduce(s, { type: 'verify', id: t.id, code: otp(t.id) })
      const fresh = s.trucks.find((x) => x.id === t.id)
      const busy = s.trucks.some((x) => x.status === 'pumping' && x.pump === t.pump)
      if (fresh.otpOk && s.siteReady && !busy) {
        s = note(patch(s, t.id, { status: 'pumping', pumpAt: s.now, progress: 0 }), 'Site', 'pumping', `Pump ${t.pump} started truck ${t.id} into bay ${t.bay}`)
      }
    } else if (t.status === 'pumping') {
      // the self-driven story: someone thins truck 4 at the pump, which the lab later catches
      if (s.auto && t.id === 4 && !t.water) s = reduce(s, { type: 'addWater', id: 4, litres: 60 })
      const progress = Math.min(1, t.progress + 1 / 14)
      s = patch(s, t.id, { progress })
      if (progress >= 1) s = note(patch(s, t.id, { status: 'done', pouredAt: s.now }), 'Site', 'pumping', `Bay ${t.bay} filled, ${TRUCK_M3} m³ from truck ${t.id}`, 'green')
    }
    if (t.status !== 'done' && s.now - t.batchedAt === LIMIT + 1) s = note(s, 'System', 'quality', `Truck ${t.id} is past the ${LIMIT} minute limit`, 'red')
  }
  if (s.pour === 'on' && s.trucks.length < BAYS.length && s.now >= s.nextAt) {
    // hold the next batch while the site is closed or a queue is forming at the gate
    const queue = s.trucks.filter((t) => t.status === 'gate').length
    if (s.siteReady && queue < 2) s = mixTruck(s)
    else {
      s = note({ ...s, nextAt: s.now + 10 }, 'Planner', 'dispatch', s.siteReady ? `Next batch delayed 10 min: ${queue} trucks already waiting` : 'Next batch delayed 10 min: site is not ready', 'amber')
    }
  }
  if (s.pour === 'on' && s.trucks.length === BAYS.length && s.trucks.every((t) => t.status === 'done')) {
    s = note({ ...s, pour: 'done' }, 'System', 'pumping', 'Slab complete: 36 m³ placed', 'green')
  }
  return s
}

// what a person would do next, used when the demo drives itself
function autopilot(s) {
  if (!s.supplier) return reduce(s, { type: 'pickSupplier', id: 'sahyadri' })
  if (s.order === 'none') return reduce(s, { type: 'sendOrder' })
  if (s.order === 'sent') return reduce(s, { type: 'answerOrder', accept: true })
  if (s.pour !== 'done') { // also during the pour: it may have been started short
    const short = shortfall(s)
    const missing = MATERIALS.find((m) => short[m] > 0 && !s.purchases.some((p) => p.material === m && !p.received))
    if (missing) return reduce(s, { type: 'buy', material: missing, vendor: VENDORS[missing][0].id, kg: Math.ceil((short[missing] * 1.15) / 100) * 100 })
    if (s.pour === 'idle' && MATERIALS.every((m) => !short[m])) return reduce(s, { type: 'startPour' })
  }
  if (s.pour === 'done') {
    if (s.trucks.some((t) => t.cube7 == null)) return reduce(s, { type: 'labTest', days: 7 })
    if (s.trucks.some((t) => t.cube28 == null)) return reduce(s, { type: 'labTest', days: 28 })
  }
  return s
}

// nothing left for the clock to change
export const over = (s) => s.order === 'declined' || (s.pour === 'done' && s.trucks.every((t) => t.cube28 != null) && s.purchases.every((p) => p.received))

export function reduce(s, a) {
  switch (a.type) {
    case 'reset': return { ...fresh(), run: (s.run ?? 0) + 1 } // a new run also clears what the screens had open
    case 'set': return { ...s, ...a.values } // running, auto, speed, gap
    case 'tick':
      if (over(s)) return s.running ? { ...s, running: false, auto: false } : s
      return advance(s.auto ? autopilot(s) : s)
    case 'pickSupplier': {
      const sup = SUPPLIERS.find((x) => x.id === a.id)
      return sup && s.order === 'none' ? note({ ...s, supplier: a.id }, 'Developer', 'supplier', `Picked ${sup.name}`) : s
    }
    case 'sendOrder': return s.supplier && s.order === 'none' ? note({ ...s, order: 'sent' }, 'Developer', 'order', `Sent order: M30, 36 m³ for ${PROJECT}`) : s
    case 'answerOrder': return s.order === 'sent'
      ? note({ ...s, order: a.accept ? 'accepted' : 'declined' }, 'RMC', 'order', a.accept ? `Accepted the order${a.terms ? `: ${a.terms}` : ''}` : 'Declined the order', a.accept ? 'green' : 'red')
      : s
    case 'withdrawOrder': return s.order === 'declined' ? { ...s, order: 'none', supplier: null } : s
    case 'buy': {
      const v = VENDORS[a.material]?.find((x) => x.id === a.vendor)
      if (!v || !(a.kg > 0 && a.kg <= room(s, a.material))) return s
      const id = `PR-${101 + s.purchases.length}`
      return note({ ...s, purchases: [...s.purchases, { id, material: a.material, vendor: v.name, kg: a.kg, price: a.price ?? v.price, at: s.now, due: s.now + v.days * 10, received: false }] },
        'Purchase', 'procurement', `${id}: ${a.kg} kg ${a.material} from ${v.name}`)
    }
    case 'receive': {
      const p = s.purchases.find((x) => x.id === a.id && !x.received)
      if (!p) return s
      const measured = a.measured ?? p.kg
      if (a.measured > room(s, p.material) + p.kg + 0.05) return s // more than the silo holds
      const wet = a.moisture > MOISTURE_LIMIT[p.material]
      return note({
        ...s,
        stock: { ...s.stock, [p.material]: s.stock[p.material] + measured },
        purchases: s.purchases.map((x) => (x.id === p.id ? { ...x, received: true, measured, moisture: a.moisture ?? null, receivedAt: s.now } : x)),
      }, 'Store', 'procurement', `Receipt for ${p.id}: ${measured} kg ${p.material}${measured < p.kg ? `, ${p.kg - measured} kg short` : ''}${wet ? `, moisture ${a.moisture}% above the ${MOISTURE_LIMIT[p.material]}% limit` : ''}`, measured < p.kg || wet ? 'amber' : 'green')
    }
    case 'startPour':
      if (s.order !== 'accepted' || s.pour !== 'idle') return s
      return note({ ...s, pour: 'on', nextAt: s.now + 1 }, 'Planner', 'dispatch', `Pour started, one truck every ${s.gap} minutes`, 'green')
    case 'siteReady': return note({ ...s, siteReady: a.value }, 'Site', 'dispatch', a.value ? 'Site marked ready' : 'Site marked not ready', a.value ? 'green' : 'amber')
    case 'traffic': return note({ ...s, traffic: a.value }, 'GPS', 'transit', `Traffic on route: ${a.value}`, a.value === 'jam' ? 'amber' : 'blue')
    case 'verify': {
      const t = s.trucks.find((x) => x.id === a.id && x.status === 'gate' && !x.otpOk)
      if (!t) return s
      if (a.code !== otp(t.id)) return note(s, 'Site', 'arrival', `Wrong code for truck ${t.id}`, 'red')
      return note(patch(s, t.id, { otpOk: true }), 'Site', 'arrival', `Truck ${t.id} verified by code at the gate`, 'green')
    }
    case 'addWater': {
      const t = s.trucks.find((x) => x.id === a.id && ['gate', 'pumping'].includes(x.status))
      if (!t || !(a.litres > 0 && t.water + a.litres <= WATER_MAX)) return s
      return note(patch(s, t.id, { water: t.water + a.litres }), 'Site', 'pumping', `${a.litres} L water added to truck ${t.id} at pump ${t.pump}`, 'amber')
    }
    case 'labTest': {
      if (s.pour !== 'done') return s
      const key = a.days === 7 ? 'cube7' : 'cube28'
      if (s.trucks.every((t) => t[key] != null)) return s
      s = { ...s, now: s.now + (a.days === 7 ? 7 : 21) * 1440 }
      s = { ...s, trucks: s.trucks.map((t) => ({ ...t, [key]: a.days === 7 ? Math.round(strength(s, t) * 0.72 * 10) / 10 : strength(s, t) })) }
      const weak = s.trucks.filter((t) => t[key] < (a.days === 7 ? 21 : 30))
      return note(s, 'Lab', 'lab', `${a.days}-day cube results in${weak.length ? `: truck ${weak.map((t) => t.id).join(', ')} below target` : ': all pass'}`, weak.length ? 'red' : 'green')
    }
    case 'decide': {
      const t = s.trucks.find((x) => x.id === a.id)
      if (!t || !['release', 'hold'].includes(a.decision)) return s
      return note(patch(s, t.id, { decision: a.decision }), 'Developer', 'billing', `Truck ${t.id} payment ${a.decision === 'hold' ? 'held' : 'released'}${a.note ? `: ${a.note}` : ''}`, a.decision === 'hold' ? 'red' : 'green')
    }
    default: return s
  }
}

// run the simulation by itself until the given stage has something to show; a finished pour has passed every truck stage
const REACHED = {
  supplier: () => true,
  order: (s) => !!s.supplier,
  materials: (s) => s.order === 'accepted',
  procurement: (s) => s.order === 'accepted',
  dispatch: (s) => s.order === 'accepted' && MATERIALS.every((m) => !shortfall(s)[m]),
  batching: (s) => s.trucks.length > 0,
  quality: (s) => s.trucks.length > 1,
  transit: (s) => s.pour === 'done' || s.trucks.some((t) => t.status === 'transit' && t.progress > 0.3),
  arrival: (s) => s.pour === 'done' || s.trucks.some((t) => t.status === 'gate'),
  pumping: (s) => s.pour === 'done' || s.trucks.some((t) => t.status === 'pumping' && t.progress > 0.4),
  lab: (s) => s.pour === 'done' && s.trucks.every((t) => t.cube28 != null),
  billing: (s) => s.pour === 'done' && s.trucks.every((t) => t.cube28 != null),
}

export function runTo(from, stage) {
  let s = from
  if (s.order === 'declined' || REACHED[stage](s)) return s
  const keep = { running: s.running, auto: s.auto }
  // the arrival and pumping stages must stop before autopilot verifies the truck away
  for (let i = 0; i < 3000 && !REACHED[stage](s); i++) s = advance(autopilot({ ...s, auto: true }))
  return REACHED[stage](s) ? { ...s, ...keep } : from // never burn hours on a stage that cannot be reached
}

// why Fill in changed nothing, or '' when it had nothing to do
export const blocked = (s, stage) => (REACHED[stage](s) ? ''
  : s.order === 'declined' ? 'the order was declined.'
    : !s.siteReady ? 'the site is not ready. Mark it ready first.' : 'this stage cannot be reached from here.')

// ---- browser store: one state, saved and shared between tabs ----
let raw = null // the saved text this tab last read or wrote
let stuck = '' // why the last Fill in could not proceed
let state = fresh()
const listeners = new Set()

const like = (v, model) => model === null || (Array.isArray(model) ? Array.isArray(v)
  : typeof model === 'object' ? !!v && Object.keys(model).every((k) => like(v[k], model[k])) : typeof v === typeof model)

// damaged saved text gives a fresh pour instead of a broken screen
export function parseLife(text) {
  try {
    const saved = JSON.parse(text)
    const s = { ...fresh(), ...saved }
    const ok = saved?.v === 1 && like(s, fresh())
      && ['none', 'sent', 'accepted', 'declined'].includes(s.order) && ['idle', 'on', 'done'].includes(s.pour) && ['light', 'normal', 'jam'].includes(s.traffic)
      && (s.supplier === null ? s.order === 'none' : SUPPLIERS.some((x) => x.id === s.supplier))
      && s.trucks.every((t, i) => t?.id === i + 1 && t.bay === BAYS[i] && ['batching', 'transit', 'gate', 'pumping', 'done'].includes(t.status) && like(t.target, MIX) && like(t.actual, MIX) && [t.batchedAt, t.progress, t.water, t.scatter].every(Number.isFinite))
      && s.purchases.every((p) => VENDORS[p?.material] && Number.isFinite(p.kg) && Number.isFinite(p.price) && typeof p.id === 'string')
      && s.log.every((e) => typeof e?.text === 'string' && Number.isFinite(e.at))
    return ok ? s : fresh()
  } catch { return fresh() }
}

// another tab may have written since this one last looked, before its storage event got here
function sync() {
  let now = raw
  try { now = globalThis.localStorage?.getItem('life') ?? null } catch { /* storage blocked: this tab only */ }
  if (now === raw) return
  raw = now
  state = parseLife(raw)
}
sync()

function publish(next, why = '') {
  if (next === state && why === stuck) return
  stuck = why
  if (next !== state) {
    state = next
    const text = JSON.stringify(state)
    try { localStorage.setItem('life', text); raw = text } catch { /* storage full: keep running */ }
  }
  listeners.forEach((f) => f())
}

export const getLife = () => state
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f) }
export const act = (type, data) => { sync(); publish(reduce(state, { type, ...data })) }
export const getStuck = () => stuck
export const clearStuck = () => publish(state)
export const skipTo = (stage) => {
  sync()
  const next = runTo(state, stage)
  const why = next === state && blocked(state, stage)
  publish(next, why ? `Cannot fill in up to ${STAGES.find(([id]) => id === stage)[1]}: ${why}` : '')
}

if (globalThis.window) {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'life') return
    sync(); listeners.forEach((f) => f())
  })
  // one tab drives the clock, so two open windows do not run it twice as fast
  const drive = () => {
    let last = Date.now(), due = 0
    setInterval(() => {
      const now = Date.now()
      // carry the remainder so 6 min/s really is 6; at most one second is caught up after a sleep
      due = state.running ? Math.min(state.speed, due + ((now - last) * state.speed) / 1000) : 0
      last = now
      for (; due >= 1 && state.running; due--) act('tick')
    }, 100)
    return new Promise(() => {})
  }
  if (navigator.locks) navigator.locks.request('life-clock', drive)
  else drive()
}
