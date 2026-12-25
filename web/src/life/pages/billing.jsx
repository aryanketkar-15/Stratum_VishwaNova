import { useEffect, useState } from 'react'
import { rupees } from '../../api'
import { ConfirmButton } from '../../Dialog'
import { age, amount, clockText, LIMIT, money, orderValue, PROJECT, SUPPLIERS, total, TRUCK_M3 } from '../store'
import { csv, materialCost, reconcile } from '../parts/billing-calc'
import './billing.css'

const STATE = { payable: ['Safe to pay', 'green'], held: ['Held', 'red'], pending: ['Pending', 'grey'] }

// the store keeps a decision note only in the log, so read the latest one from there
const lastNote = (s, t) => s.log.find((e) => e.stage === 'billing' && e.text.startsWith(`Truck ${t.id} payment `))?.text.split(': ').slice(1).join(': ') ?? ''

const why = (s, t) => {
  if (t.decision) return lastNote(s, t) || 'Decided by hand'
  if (t.cube28 == null) return 'No 28-day cube result yet'
  return `28-day cube ${t.cube28} MPa, ${t.cube28 >= 30 ? 'meets' : 'below'} 30`
}

function download(s, billed) {
  const rows = [['Truck', 'Registration', 'Bay', 'm3', 'Concrete INR', 'Pump INR', 'Waiting INR', 'Total INR', 'Status', 'Water added L', 'Minutes from mixing', '28-day MPa', 'Note'],
    ...billed.map((t) => {
      const a = amount(s, t)
      return [t.id, t.reg, t.bay, TRUCK_M3, a.concrete / 100, a.pump / 100, a.waiting / 100, total(s, t) / 100, STATE[money(s, t)][0], t.water, age(s, t), t.cube28, lastNote(s, t)]
    })]
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv(rows)], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: 'billing-reconciliation.csv' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Decide({ s, t, act, onClose }) {
  const [note, setNote] = useState('')
  // closing the form gives keyboard focus back to its row, unless it already moved on
  useEffect(() => () => { if (document.activeElement === document.body) document.getElementById(`decide-${t.id}`)?.focus() }, [])
  const send = (decision) => { act('decide', { id: t.id, decision, note: note.trim() }); onClose() }
  const what = `${rupees(total(s, t))} for truck ${t.id}`
  return (
    <section className="card" aria-label={`Decision for truck ${t.id}`}>
      <h3>Truck {t.id}, bay {t.bay}: {rupees(total(s, t))}</h3>
      <p className="muted">{TRUCK_M3} m³, {age(s, t)} min from mixing (limit {LIMIT}), {t.water} L water added, {t.cube28 == null ? 'no 28-day result' : `28-day ${t.cube28} MPa`}</p>
      <label>Note (required)<textarea autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="actions">
        <ConfirmButton className="primary" disabled={!note.trim()} question={`Release ${what}? This records approval only, no payment is made.`} yes="Release" onConfirm={() => send('release')}>Release</ConfirmButton>
        <ConfirmButton className="danger" disabled={!note.trim()} question={`Hold ${what}?`} yes="Hold" onConfirm={() => send('hold')}>Hold</ConfirmButton>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </section>
  )
}

function Margin({ s, r }) {
  const rows = materialCost(s, r.billed)
  const cost = rows.reduce((a, x) => a + x.cost, 0)
  const margin = r.concrete - cost
  return (
    <section className="card">
      <h3>Material cost against concrete revenue (estimate)</h3>
      <div className="scroll"><table>
        <thead><tr><th>Material</th><th className="billing-num">Used, kg</th><th className="billing-num">Price per kg</th><th>Price from</th><th className="billing-num">Cost</th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.material}><td>{x.material}</td><td className="billing-num">{x.kg.toLocaleString('en-IN')}</td><td className="billing-num">₹{(x.price / 100).toFixed(2)}</td><td>{x.source}</td><td className="billing-num">{rupees(x.cost)}</td></tr>)}</tbody>
      </table></div>
      <dl className="billing-sums">
        <div><dt>Concrete revenue</dt><dd>{rupees(r.concrete)}</dd></div>
        <div><dt>Material cost</dt><dd>{rupees(cost)}</dd></div>
        <div><dt>Material margin</dt><dd>{rupees(margin)} ({r.concrete ? Math.round((margin / r.concrete) * 100) : 0}%)</dd></div>
        <div><dt>Revenue held</dt><dd>{rupees(r.by.held)}</dd></div>
      </dl>
      <small>Excludes water, fuel, labour, plant and pump costs.</small>
    </section>
  )
}

export default function Billing({ s, act, party, decider, go }) {
  const [open, setOpen] = useState(null)
  const r = reconcile(s)
  const rate = SUPPLIERS.find((x) => x.id === s.supplier)?.rate
  const ordered = r.stages[0][1]
  const sel = r.billed.find((t) => t.id === open)
  const next = s.order !== 'accepted' ? ['order', 'Open order']
    : s.pour !== 'done' ? ['pumping', 'Open pump to slab']
      : s.trucks.some((t) => t.cube28 == null) ? ['lab', 'Open lab results'] : null

  return (
    <div className="billing">
      <div className="head">
        <div><h2>Billing and reconciliation</h2><p>{PROJECT}, M30{rate ? `, ${rupees(rate)} per m³` : ''}</p></div>
        <button type="button" disabled={!r.billed.length} onClick={() => download(s, r.billed)}>Export CSV</button>
      </div>

      <section className="card">
        <h3>Quantity and money</h3>
        <div className="scroll"><table>
          <thead><tr><th>Stage</th><th className="billing-num">m³</th><th className="billing-num">Against order</th><th className="billing-num">Value</th></tr></thead>
          <tbody>{r.stages.map(([name, m3]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td className="billing-num">{m3}</td>
              <td className="billing-num">{!ordered ? '-' : m3 === ordered ? 'Matches' : `${m3 - ordered} m³`}</td>
              <td className="billing-num">{name === 'Billed' ? rupees(r.total) : rate ? rupees(orderValue(s, m3)) : '-'}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <small>Values include pumping. Billed also includes waiting charges.</small>
      </section>

      <dl className="billing-sums">
        {Object.entries(STATE).map(([key, [label, tone]]) => <div key={key} className={tone}><dt>{label}</dt><dd>{rupees(r.by[key])}</dd></div>)}
      </dl>

      {next && (
        <div className="card billing-empty">
          <p>{r.billed.length ? 'The pour or testing is not finished, so figures can still change.' : 'Nothing to bill yet. No truck has reached the site.'}</p>
          <button type="button" className="primary" onClick={() => go(next[0])}>{next[1]}</button>
        </div>
      )}

      {r.billed.length > 0 && (
        <section className="card">
          <h3>Truck lines</h3>
          <div className="scroll"><table>
            <thead><tr><th>Truck</th><th className="billing-num">Concrete</th><th className="billing-num">Pump</th><th className="billing-num">Waiting</th><th className="billing-num">Total</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{r.billed.map((t) => {
              const a = amount(s, t)
              const [label, tone] = STATE[money(s, t)]
              return (
                <tr key={t.id}>
                  <th scope="row">{t.id}, bay {t.bay}<br /><small>{t.reg}, {clockText(t.arrivedAt)}</small></th>
                  <td className="billing-num">{rupees(a.concrete)}</td>
                  <td className="billing-num">{rupees(a.pump)}</td>
                  <td className="billing-num">{rupees(a.waiting)}</td>
                  <td className="billing-num"><b>{rupees(total(s, t))}</b></td>
                  <td><span className={`badge ${tone}`}>{label}</span><br /><small>{why(s, t)}</small></td>
                  <td>{decider && <button type="button" id={`decide-${t.id}`} aria-label={`Release or hold truck ${t.id}`} aria-expanded={open === t.id} onClick={() => setOpen(t.id)}>Decide</button>}</td>
                </tr>
              )
            })}</tbody>
          </table></div>
          <small>No payment is made from this screen.</small>
        </section>
      )}

      {sel && decider && <Decide key={sel.id} s={s} t={sel} act={act} onClose={() => setOpen(null)} />}
      {party === 'rmc' && r.billed.length > 0 && <Margin s={s} r={r} />}
    </div>
  )
}
