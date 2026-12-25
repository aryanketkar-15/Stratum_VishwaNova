import { useState } from 'react'
import { BAYS, clockText, CUSTOMERS, DEVELOPER, MATERIALS, MIX, need, orderValue, PROJECT, PUMP, SUPPLIERS, TRUCK_M3 } from '../store'
import Advisor from '../parts/advisor'

const M3 = TRUCK_M3 * BAYS.length
const rupees = (paise) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
const STATUS = { none: ['Not sent', 'grey'], sent: ['Waiting for RMC', 'amber'], accepted: ['Accepted', 'green'], declined: ['Declined', 'red'] }
const TONE = { Low: 'green', Medium: 'amber', High: 'red' }
const TERMS = { Low: { advance: 0, days: 30 }, Medium: { advance: 30, days: 15 }, High: { advance: 100, days: 0 } }

// the log also keeps the answers to earlier, withdrawn orders
const answerTo = (s) => (['accepted', 'declined'].includes(s.order) ? s.log.find((e) => e.stage === 'order' && e.who === 'RMC') : null)

// Fixed rules; each row shows the figure it used. Score 0-1 Low, 2-4 Medium, 5+ High.
function assess(c) {
  const late = c.payDays - c.termDays
  const perOrder = c.disputes / c.orders
  const rules = [
    ['Payment', `${c.payDays} days against ${c.termDays} day terms`, 'over 30 days late +2, any lateness +1', late > 30 ? 2 : late > 0 ? 1 : 0],
    ['Overdue', rupees(c.overdue), 'over ₹10,00,000 +2, any overdue +1', c.overdue > 100000000 ? 2 : c.overdue > 0 ? 1 : 0],
    ['Disputes', `${c.disputes} in ${c.orders} orders`, 'over 15% of orders +1', perOrder > 0.15 ? 1 : 0],
    ['Site waiting', `${c.siteWait} min per truck`, 'over 30 min +1', c.siteWait > 30 ? 1 : 0],
  ]
  const score = rules.reduce((sum, r) => sum + r[3], 0)
  return { rules, score, level: score >= 5 ? 'High' : score >= 2 ? 'Medium' : 'Low' }
}

// AI order answers and the terms each one fills into the form: [advance %, credit days]
const ANSWERS = { accept: [0, 30], 'accept with advance': [30, 15], decline: null }
const customerFacts = (name) => {
  const c = CUSTOMERS.find((x) => x.name === name)
  return { name, ordersWithUs: c.orders, volumeM3: c.volume, paysInDays: c.payDays, creditTermDays: c.termDays, daysPaidAfterTerm: Math.max(0, c.payDays - c.termDays), overdue: c.overdue / 100, disputes: c.disputes, siteWaitMinPerTruck: c.siteWait }
}

const Badge = ({ tone, children }) => <span className={`badge ${tone}`}>{children}</span>

function Developer({ s, act, go }) {
  const supplier = SUPPLIERS.find((x) => x.id === s.supplier)
  const answer = answerTo(s)
  const sent = s.order !== 'none' && s.log.find((e) => e.stage === 'order' && e.who === 'Developer')
  const total = need(M3)
  return (
    <>
      <div className="card">
        <h2>Order<Badge tone={STATUS[s.order][1]}>{STATUS[s.order][0]}</Badge></h2>
        <div className="scroll"><table>
          <tbody>
            <tr><th scope="row">Project</th><td>{PROJECT}</td></tr>
            <tr><th scope="row">Supplier</th><td>{supplier ? supplier.name : 'Not chosen'}</td></tr>
            <tr><th scope="row">Concrete</th><td>M30, {M3} m³ in {BAYS.length} trucks of {TRUCK_M3} m³</td></tr>
            <tr><th scope="row">Slot</th><td>First truck when the pour starts, then one every {s.gap} min</td></tr>
            {supplier && <tr><th scope="row">Value</th><td>{rupees(orderValue(s))} ({rupees(supplier.rate)} per m³, plus pumping {rupees(PUMP)} per truck)</td></tr>}
          </tbody>
        </table></div>
        <div className="actions">
          {s.order === 'none' && !supplier && <button className="primary" onClick={() => go('supplier')}>Choose supplier</button>}
          {s.order === 'none' && supplier && <button className="primary" onClick={() => act('sendOrder')}>Send order</button>}
          {s.order === 'declined' && <button className="primary" onClick={() => { act('withdrawOrder'); go('supplier') }}>Withdraw and choose another supplier</button>}
          {s.order === 'accepted' && <button onClick={() => go('transit')}>Track trucks</button>}
        </div>
      </div>

      <div className="card">
        <h2>Status</h2>
        <ol className="timeline" aria-live="polite">
          <li>{supplier ? `Supplier chosen: ${supplier.name}` : 'Supplier not chosen'}</li>
          <li>{sent ? `Sent at ${clockText(sent.at)}` : 'Not sent'}</li>
          <li>{answer ? `${answer.text} at ${clockText(answer.at)}` : 'No answer from RMC yet'}</li>
          <li>{{ idle: 'Pour not started', on: `Pour in progress, ${s.trucks.length} of ${BAYS.length} trucks batched`, done: `Pour finished, ${M3} m³ placed` }[s.pour]}</li>
        </ol>
      </div>

      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2>M30 mix design</h2>
          <div className="scroll"><table>
            <thead><tr><th>Material</th><th>kg per m³</th><th>kg for {M3} m³</th></tr></thead>
            <tbody>{MATERIALS.map((m) => <tr key={m}><th scope="row">{m}</th><td>{MIX[m]}</td><td>{total[m].toLocaleString('en-IN')}</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h2>Pour zones</h2>
          <div className="scroll"><table>
            <thead><tr><th>Bay</th><th>Pump</th><th>Volume</th></tr></thead>
            <tbody>{BAYS.map((b) => <tr key={b}><th scope="row">{b}</th><td>{b[0] === 'C' ? 'P2' : 'P1'}</td><td>{TRUCK_M3} m³</td></tr>)}</tbody>
          </table></div>
        </div>
      </div>
    </>
  )
}

function Decision({ s, act, go }) {
  const risk = assess(CUSTOMERS.find((c) => c.name === DEVELOPER))
  const [advance, setAdvance] = useState(TERMS[risk.level].advance)
  const [days, setDays] = useState(TERMS[risk.level].days)
  const supplier = SUPPLIERS.find((x) => x.id === s.supplier)
  const answer = answerTo(s)

  if (s.order === 'none') return (
    <div className="card">
      <h2>No order waiting</h2>
      <p className="muted">{DEVELOPER} has not sent an order.</p>
      <button className="primary" onClick={() => (supplier ? act('sendOrder') : go('supplier'))}>{supplier ? `Send the order as ${DEVELOPER}` : 'Choose supplier first'}</button>
    </div>
  )

  const value = orderValue(s)
  const submit = (e) => {
    e.preventDefault()
    act('answerOrder', { accept: true, terms: `${Number(advance)}% advance, ${Number(days)} days credit` })
  }
  return (
    <div className="card">
      <h2>Order from {DEVELOPER}<Badge tone={STATUS[s.order][1]}>{s.order === 'sent' ? 'Needs answer' : STATUS[s.order][0]}</Badge></h2>
      <p>{PROJECT}: M30, {M3} m³, {rupees(value)}. Rule-based risk<Badge tone={TONE[risk.level]}>{risk.level}</Badge></p>
      {s.order === 'sent' ? (
        <form onSubmit={submit}>
          <div className="grid">
            <label>Advance (%)<input type="number" min="0" max="100" required value={advance} onChange={(e) => setAdvance(e.target.value)} /></label>
            <label>Credit period (days)<input type="number" min="0" max="90" required value={days} onChange={(e) => setDays(e.target.value)} /></label>
          </div>
          <p className="muted">Rule-based terms for {risk.level.toLowerCase()} risk: {TERMS[risk.level].advance}% advance, {TERMS[risk.level].days} days credit. Advance now: {rupees(value * advance / 100)}.</p>
          <div className="actions">
            <button type="submit" className="primary">Accept with these terms</button>
            <button type="button" className="danger" onClick={() => act('answerOrder', { accept: false })}>Decline</button>
          </div>
          <Advisor topic="order" question="accept this order" options={Object.keys(ANSWERS)} facts={{ orderValue: value / 100, volumeM3: M3, customer: customerFacts(DEVELOPER) }}
            apply={(choice) => {
              if (choice === 'decline') return { label: 'Decline the order', run: () => act('answerOrder', { accept: false }) }
              const [a, d] = ANSWERS[choice]
              return { label: `Fill in ${a}% advance, ${d} days credit`, run: () => { setAdvance(a); setDays(d) } }
            }} />
        </form>
      ) : (
        <>
          <p role="status">{answer ? `${answer.text} at ${clockText(answer.at)}` : STATUS[s.order][0]}</p>
          {s.order === 'accepted' && <button onClick={() => go('materials')}>Open material plan</button>}
        </>
      )}
    </div>
  )
}

function Rmc({ s, act, go }) {
  const [name, setName] = useState(DEVELOPER)
  const c = CUSTOMERS.find((x) => x.name === name)
  const risk = assess(c)
  return (
    <>
      {/* remount on a new order cycle so the terms fields start from the suggestion again */}
      <Decision key={s.order === 'none' ? 'none' : 'open'} s={s} act={act} go={go} />

      <div className="card">
        <h2>Customer history</h2>
        <div className="scroll"><table>
          <thead><tr><th>Customer</th><th>Volume (m³)</th><th>Orders</th><th>Pays in (days)</th><th>Overdue</th><th>Disputes</th><th>Site wait (min)</th><th>Risk</th></tr></thead>
          <tbody>{CUSTOMERS.map((x) => {
            const { level } = assess(x)
            return (
              <tr key={x.name}>
                <th scope="row"><button className="link" aria-pressed={x.name === name} onClick={() => setName(x.name)}>{x.name}</button></th>
                <td>{x.volume.toLocaleString('en-IN')}</td><td>{x.orders}</td><td>{x.payDays}</td><td>{rupees(x.overdue)}</td><td>{x.disputes}</td><td>{x.siteWait}</td>
                <td><Badge tone={TONE[level]}>{level}</Badge></td>
              </tr>
            )
          })}</tbody>
        </table></div>
      </div>

      <div className="card" aria-live="polite">
        <h2>{c.name}: why {risk.level.toLowerCase()} risk<Badge tone={TONE[risk.level]}>{risk.score} points</Badge></h2>
        <div className="scroll"><table>
          <thead><tr><th>Check</th><th>Record</th><th>Rule</th><th>Points</th></tr></thead>
          <tbody>{risk.rules.map(([check, record, rule, points]) => <tr key={check}><th scope="row">{check}</th><td>{record}</td><td>{rule}</td><td>{points}</td></tr>)}</tbody>
        </table></div>
        <p className="muted">0 to 1 points low, 2 to 4 medium, 5 or more high. Suggested terms: {TERMS[risk.level].advance}% advance, {TERMS[risk.level].days} days credit{c.overdue > 0 ? `, after ${rupees(c.overdue)} overdue is cleared` : ''}.</p>
      </div>
    </>
  )
}

export default function Order({ s, act, party, go }) {
  const [side, setSide] = useState(party)
  // the developer never sees the plant's view of customers
  const View = side === 'rmc' ? Rmc : Developer
  return (
    <>
      <div className="head"><h2>Order and acceptance</h2></div>
      {party === 'rmc' && <div className="chips" role="group" aria-label="Show side">
        <button aria-pressed={side === 'developer'} onClick={() => setSide('developer')}>Developer</button>
        <button aria-pressed={side === 'rmc'} onClick={() => setSide('rmc')}>RMC</button>
      </div>}
      <View s={s} act={act} go={go} />
    </>
  )
}
