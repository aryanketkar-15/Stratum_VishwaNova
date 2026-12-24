// RMC desk: the plant manager's working view. Everything is derived from the shared state.
import { CAPACITY, age, amount, BAYS, clockText, CUSTOMERS, DEVELOPER, LIMIT, MATERIALS, money, PROJECT, shortfall, need, remainingM3,
  SUPPLIERS, total, tripMinutes, TRUCK_M3, VENDORS, } from '../store'
import './rmc.css'

// shortcut: storage sizes and fleet size live here, move to store.js if another screen needs them
const STORE = { cement: 'Silo', water: 'Tank', sand: 'Bin', aggregate: 'Bin', admixture: 'Tank' }
const FLEET = 11

const rupees = (paise) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
const kg = (n) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })} kg`
const cap = (w) => w[0].toUpperCase() + w.slice(1)

// payment rule; the evidence sits in the same table row
const advice = (c) => (c.overdue > 100000000 || c.payDays > 2 * c.termDays ? ['red', 'Ask for advance']
  : c.payDays > c.termDays ? ['amber', 'Cap credit'] : ['green', `${c.termDays}-day credit`])

function truckLine(s, t) {
  if (t.status === 'batching') return ['blue', 'Batching', `leaves in ${Math.max(0, 8 - (s.now - t.batchedAt))} min`, 'batching']
  if (t.status === 'transit') return ['blue', 'On road', `about ${Math.ceil((1 - t.progress) * tripMinutes(s))} min to site (est.)`, 'transit']
  if (t.status === 'gate') {
    const wait = s.now - t.arrivedAt
    return [wait > 15 || age(s, t) > LIMIT ? 'red' : 'amber', 'At gate', `waiting ${wait} min`, 'arrival']
  }
  if (t.status === 'pumping') return ['blue', 'Pumping', `pump ${t.pump}, ${Math.round(t.progress * 100)}%`, 'pumping']
  return ['green', 'Poured', `at ${clockText(t.pouredAt)}`, 'pumping']
}

function decisions(s, act, go) {
  const list = []
  const add = (tone, tag, text, ...actions) => list.push({ tone, tag, text, actions })
  const me = CUSTOMERS.find((c) => c.name === DEVELOPER)

  if (s.order === 'sent') add('amber', 'Order', `${DEVELOPER}: M30, ${TRUCK_M3 * BAYS.length} m³ for ${PROJECT}. Pays in ${me.payDays} days on ${me.termDays}-day terms, ${rupees(me.overdue)} overdue.`,
    ['Accept', () => act('answerOrder', { accept: true }), 'primary'],
    ['Decline', () => act('answerOrder', { accept: false }), 'danger'],
    ['Details', () => go('order')])

  if (s.order === 'sent' || s.order === 'accepted') {
    const short = shortfall(s)
    for (const m of MATERIALS) {
      if (!short[m] || s.purchases.some((p) => p.material === m && !p.received)) continue
      const v = VENDORS[m]?.[0]
      if (!v) { add('red', 'Short', `${cap(m)} short by ${kg(short[m])}.`, ['Material plan', () => go('materials')]); continue }
      const qty = Math.ceil((short[m] * 1.15) / 100) * 100
      add('red', 'Short', `${cap(m)} short by ${kg(short[m])}. ${v.name}: quality ${v.quality}/100, ${v.rejected} rejected loads.`,
        [`Buy ${kg(qty)}, ${rupees(qty * v.price)}`, () => act('buy', { material: m, vendor: v.id, kg: qty }), 'primary'],
        ['Compare quotes', () => go('procurement')])
    }
  }

  for (const p of s.purchases) {
    if (p.received) continue
    const due = s.now >= p.due
    add(due ? 'amber' : 'blue', 'Delivery', `${p.id}: ${kg(p.kg)} ${p.material} from ${p.vendor}, ${due ? 'due now' : `due ${clockText(p.due)}`}.`,
      ...(due ? [['Receive in full', () => act('receive', { id: p.id }), 'primary']] : []),
      ['Weigh and record', () => go('procurement')])
  }

  if (s.order === 'accepted' && s.pour === 'idle' && !Object.values(shortfall(s)).some(Boolean)) {
    add('green', 'Ready', `Stock covers the order. First truck can be batched.`,
      ['Start pour', () => act('startPour'), 'primary'], ['Dispatch plan', () => go('dispatch')])
  }
  if (s.pour === 'on' && !s.siteReady) add('amber', 'Site', 'Site is not ready. Batching is on hold.', ['Dispatch plan', () => go('dispatch')])

  for (const t of s.trucks) {
    if (t.status === 'done' || t.status === 'batching') continue
    const wait = t.status === 'gate' ? s.now - t.arrivedAt : 0
    if (wait <= 15 && age(s, t) <= LIMIT) continue
    add('red', 'Truck', `Truck ${t.id} (${t.reg}): ${wait ? `${wait} min at the gate, ` : ''}${age(s, t)} of ${LIMIT} min since mixing.`,
      [wait ? 'Open gate check' : 'Track truck', () => go(wait ? 'arrival' : 'transit'), 'primary'])
  }

  const held = s.trucks.filter((t) => money(s, t) === 'held')
  if (held.length) add('red', 'Money', `${rupees(held.reduce((a, t) => a + total(s, t), 0))} held by ${DEVELOPER} on truck ${held.map((t) => t.id).join(', ')}.`,
    ['Open billing', () => go('billing'), 'primary'], ['Lab results', () => go('lab')])

  return list
}

function qualityFlags(s) {
  return s.trucks.flatMap((t) => {
    const flags = []
    const flag = (tone, text, stage) => flags.push({ tone, text: `Truck ${t.id}, bay ${t.bay}: ${text}`, stage })
    for (const m of MATERIALS) {
      const off = ((t.actual[m] - t.target[m]) / t.target[m]) * 100
      if (Math.abs(off) > 2) flag('amber', `${m} batched ${off > 0 ? '+' : ''}${off.toFixed(1)}% against target`, 'batching')
    }
    if (t.water) flag('amber', `${t.water} L water added on site`, 'pumping')
    if (age(s, t) > LIMIT) flag('red', `${age(s, t)} min from mixing, limit ${LIMIT}`, 'quality')
    if (t.cube28 != null && t.cube28 < 30) flag('red', `28-day cube ${t.cube28} MPa, needs 30`, 'lab')
    return flags
  })
}

export default function Screen({ s, act, go }) {
  const plant = SUPPLIERS.find((x) => x.id === s.supplier) ?? SUPPLIERS[0]
  const todo = decisions(s, act, go)
  const flags = qualityFlags(s)
  const needed = need(remainingM3(s))
  const short = shortfall(s)
  const out = s.trucks.filter((t) => t.status !== 'done').length

  const target = TRUCK_M3 * BAYS.length
  const batched = TRUCK_M3 * s.trucks.length
  const placed = TRUCK_M3 * s.trucks.filter((t) => t.status === 'done').length
  const started = s.log.find((e) => e.text.startsWith('Pour started'))?.at
  const planned = s.pour === 'done' ? target : started == null ? 0 : Math.min(target, TRUCK_M3 * (Math.floor((s.now - started) / s.gap) + 1))

  const bill = { payable: 0, held: 0, pending: 0 }
  let waiting = 0
  for (const t of s.trucks) { bill[money(s, t)] += total(s, t); waiting += amount(s, t).waiting }

  return (
    <div className="rmc">
      <div className="head">
        <div>
          <h2>RMC desk</h2>
          <p>{plant.name}, {clockText(s.now)}</p>
        </div>
        <p>{batched} of {target} m³ batched · {out} truck{out === 1 ? '' : 's'} out · {todo.length} to act on</p>
      </div>

      <section className="card" aria-labelledby="rmc-todo">
        <h3 id="rmc-todo">Needs a decision</h3>
        {todo.length === 0 && (
          <div className="rmc-row">
            <p className="muted">{s.order === 'none' ? 'No order waiting.' : s.order === 'declined' ? 'Order declined. No work booked.' : 'Nothing waiting on you.'}</p>
            {s.order !== 'accepted' && <span className="actions"><button onClick={() => go(s.supplier ? 'order' : 'supplier')}>{s.supplier ? 'Open order' : 'Developer picks a supplier first'}</button></span>}
          </div>
        )}
        <ul className="rmc-list">
          {todo.map((d) => (
            <li key={d.text.split(/[:.]/)[0] + d.tag} className="rmc-row">
              <span className={`badge rmc-tag ${d.tone}`}>{d.tag}</span>
              <p>{d.text}</p>
              <span className="actions">{d.actions.map(([label, run, cls]) => <button key={label} className={cls} onClick={run}>{label}</button>)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="rmc-cols">
        <section className="card" aria-labelledby="rmc-stock">
          <h3 id="rmc-stock">Silos and stock</h3>
          <ul className="rmc-silos">
            {MATERIALS.map((m) => (
              <li key={m}>
                <span className="rmc-tank" aria-hidden="true">
                  <i className={short[m] ? 'rmc-low' : ''} style={{ transform: `scaleY(${Math.min(1, s.stock[m] / CAPACITY[m])})` }} />
                  {needed[m] > 0 && <em style={{ bottom: `${Math.min(100, (needed[m] / CAPACITY[m]) * 100)}%` }} />}
                </span>
                <b>{cap(m)}</b>
                <span>{kg(s.stock[m])}</span>
                <small>{STORE[m]}, {Math.round((s.stock[m] / CAPACITY[m]) * 100)}% full</small>
                {short[m] ? <span className="badge red">Short {kg(short[m])}</span> : <small>Order needs {kg(needed[m])}</small>}
              </li>
            ))}
          </ul>
          <small>Line on each gauge: quantity still to be batched for this order.</small>
        </section>

        <section className="card" aria-labelledby="rmc-prod">
          <h3 id="rmc-prod">Production today</h3>
          {[['Planned by now', planned], ['Batched', batched], ['Placed on slab', placed]].map(([label, v]) => (
            <div className="metric" key={label}>
              <span>{label}</span><b>{v} / {target} m³</b>
              <span className="meter"><i className="blue" style={{ width: `${(v / target) * 100}%` }} /></span>
            </div>
          ))}
          {s.trucks.length === 0 ? <p className="muted">Nothing batched yet.</p> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Material</th><th>Target</th><th>Actual</th><th>Difference</th></tr></thead>
                <tbody>
                  {MATERIALS.map((m) => {
                    const want = s.trucks.reduce((a, t) => a + t.target[m], 0)
                    const got = s.trucks.reduce((a, t) => a + t.actual[m], 0)
                    const off = ((got - want) / want) * 100
                    return <tr key={m}><td>{cap(m)}</td><td>{kg(want)}</td><td>{kg(got)}</td><td>{off > 0 ? '+' : ''}{off.toFixed(1)}%</td></tr>
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="rmc-fleet">
          <h3 id="rmc-fleet">Fleet <small>{out} on this job, {FLEET - out} of {FLEET} free</small></h3>
          {s.trucks.length === 0 ? <><p className="muted">No truck dispatched yet.</p><button onClick={() => go('dispatch')}>Dispatch plan</button></> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Truck</th><th>Status</th><th>Bay</th><th>Since mixing</th><th><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {s.trucks.map((t) => {
                    const [tone, status, detail, stage] = truckLine(s, t)
                    return (
                      <tr key={t.id}>
                        <td><b>{t.id}</b> <span className="code">{t.reg}</span></td>
                        <td><span className={`badge rmc-tag ${tone}`}>{status}</span><small className="rmc-block">{detail}</small></td>
                        <td>{t.bay}</td>
                        <td>{age(s, t)} min{age(s, t) > LIMIT && <span className="badge red">Over</span>}</td>
                        <td><button onClick={() => go(stage)} aria-label={`Open truck ${t.id}`}>Open</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="rmc-flags">
          <h3 id="rmc-flags">Quality flags</h3>
          {flags.length === 0 && <p className="muted">{s.trucks.length ? 'No flags on batched trucks.' : 'No batches to check yet.'}</p>}
          <ul className="rmc-list">
            {flags.map((f) => (
              <li key={f.text} className="rmc-row">
                <span className={`badge rmc-tag ${f.tone}`}>{f.tone === 'red' ? 'Fail' : 'Watch'}</span>
                <p>{f.text}</p>
                <span className="actions"><button onClick={() => go(f.stage)} aria-label={`Open: ${f.text}`}>Open</button></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card" aria-labelledby="rmc-money">
        <h3 id="rmc-money">Customers and receivables</h3>
        <p>
          This pour: <b>{rupees(bill.payable)}</b> payable, <b>{rupees(bill.held)}</b> held, <b>{rupees(bill.pending)}</b> awaiting cube results
          {waiting > 0 && `, including ${rupees(waiting)} waiting charges`}. Overdue across customers: <b>{rupees(CUSTOMERS.reduce((a, c) => a + c.overdue, 0))}</b>.
        </p>
        <div className="scroll">
          <table>
            <thead><tr><th>Customer</th><th>Volume</th><th>Orders</th><th>Pays in</th><th>Overdue</th><th>Disputes</th><th>Truck wait at site</th><th>Suggested terms</th></tr></thead>
            <tbody>
              {[...CUSTOMERS].sort((a, b) => b.overdue - a.overdue).map((c) => {
                const [tone, text] = advice(c)
                return (
                  <tr key={c.name}>
                    <td><b>{c.name}</b></td>
                    <td>{c.volume.toLocaleString('en-IN')} m³</td>
                    <td>{c.orders}</td>
                    <td>{c.payDays} days <small className="rmc-block">terms {c.termDays}</small></td>
                    <td>{rupees(c.overdue)}</td>
                    <td>{c.disputes}</td>
                    <td>{c.siteWait} min avg</td>
                    <td><span className={`badge rmc-tag ${tone}`}>{text}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
