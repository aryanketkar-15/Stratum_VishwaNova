// Developer picks an RMC plant: rule-based score over our own order history plus market rating, and an AI second opinion.
import { useLayoutEffect, useRef, useState } from 'react'
import { BAYS, SUPPLIERS, TRUCK_M3 } from '../store'
import Advisor from '../parts/advisor'
import './supplier.css'

const M3 = BAYS.length * TRUCK_M3
const rs = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
const CHEAPEST = Math.min(...SUPPLIERS.map((x) => x.rate))
const UNKNOWN = 50 // no orders with us: scored as neutral, never as good or bad

// [key, label, default weight, figure, points 0..100 (null = unknown), where it comes from]
const ours = (x) => `${x.orders} of our orders`
const FACTORS = [
  ['price', 'Price', 3, (x) => `${rs(x.rate / 100)} per m³`, (x) => Math.max(0, 100 - ((x.rate - CHEAPEST) / CHEAPEST) * 1000), () => 'Current quote'],
  ['onTime', 'On time', 4, (x) => `${x.onTime}% of trucks`, (x) => (x.orders ? x.onTime : null), ours],
  ['pass', 'Cube pass rate', 5, (x) => `${x.pass}% pass`, (x) => (x.orders ? x.pass : null), ours],
  ['water', 'Water added incidents', 3, (x) => `${x.waterCalls} incidents`, (x) => (x.orders ? 100 * (1 - x.waterCalls / x.orders) : null), ours],
  ['km', 'Distance', 2, (x) => `${x.km} km`, (x) => Math.max(0, 100 - x.km * 3), () => 'Plant to site'],
  ['market', 'Market reputation', 1, (x) => `${x.market} of 5`, (x) => x.market * 20, () => 'Market rating, not our data'],
]
const DEFAULTS = Object.fromEntries(FACTORS.map(([k, , w]) => [k, w]))

const rank = (weights) => {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0)
  return SUPPLIERS.map((x) => ({ ...x, score: sum ? Math.round(FACTORS.reduce((a, [k, , , , points]) => a + (points(x) ?? UNKNOWN) * weights[k], 0) / sum) : 0 }))
    .sort((a, b) => b.score - a.score)
}

// estimate: quote for the pour plus expected cost of late and failed trucks; null without our history
const landed = (x, late, fail) => (x.orders ? (x.rate / 100) * M3 + BAYS.length * ((1 - x.onTime / 100) * late + (1 - x.pass / 100) * fail) : null)

if (import.meta.env.DEV) console.assert(rank(DEFAULTS)[0].id === 'sahyadri' && landed(SUPPLIERS[1], 4000, 25000) > landed(SUPPLIERS[0], 4000, 25000), 'supplier ranking self-check')

// rows slide to their new place when the order changes
function useSlide(key) {
  const list = useRef(null)
  const tops = useRef({})
  useLayoutEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    for (const el of list.current.children) {
      const was = tops.current[el.dataset.id]
      if (!still && was != null && was !== el.offsetTop) el.animate([{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: 'none' }], { duration: 300, easing: 'ease-out' })
      tops.current[el.dataset.id] = el.offsetTop
    }
  }, [key])
  return list
}

export default function Supplier({ s, act, party, go }) {
  const [weights, setWeights] = useState(DEFAULTS)
  const [late, setLate] = useState(4000)
  const [fail, setFail] = useState(25000)
  const [open, setOpen] = useState(null)

  const ranked = rank(weights)
  const scored = Object.values(weights).some(Boolean)
  const list = useSlide(ranked.map((x) => x.id).join())
  const known = ranked.filter((x) => x.orders)
  const best = known.reduce((a, b) => (landed(b, late, fail) < landed(a, late, fail) ? b : a))
  const locked = s.order !== 'none' || party === 'rmc'
  const chosen = SUPPLIERS.find((x) => x.id === s.supplier)

  return (
    <div className="supplier">
      <div className="head">
        <div>
          <h2>Choose supplier</h2>
          <p>M30, {M3} m³. {chosen ? `Selected: ${chosen.name}` : 'No supplier selected'}</p>
        </div>
        <div className="actions">
          {s.order === 'declined' && party !== 'rmc' && <button className="primary" onClick={() => act('withdrawOrder')}>Order declined: choose again</button>}
          {chosen && <button onClick={() => go('order')}>Go to order</button>}
        </div>
      </div>
      {party === 'rmc' && <p className="muted">Developer view. The plant cannot change this choice.</p>}
      {party !== 'rmc' && s.order !== 'none' && s.order !== 'declined' && <p className="muted">Order already sent, so the supplier is fixed.</p>}

      <fieldset className="card">
        <legend>What matters for this pour (0 to 10)</legend>
        <div className="grid">
          {FACTORS.map(([k, label]) => (
            <label key={k}><span className="supplier-weight">{label}<span>{weights[k]}</span></span>
              <input type="range" min="0" max="10" value={weights[k]} onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <button type="button" onClick={() => setWeights(DEFAULTS)}>Reset weights</button>
      </fieldset>

      {party !== 'rmc' && (
        <section className="card" aria-label="AI advice">
          <h3>Which supplier?</h3>
          <Advisor topic="supplier" question="which supplier" options={SUPPLIERS.map((x) => x.name)}
            facts={{
              pourM3: M3, weights0to10: Object.fromEntries(FACTORS.map(([k, label]) => [label, weights[k]])),
              assumedCostOfOneLateTruck: late, assumedCostOfOneFailedTruck: fail,
              suppliers: SUPPLIERS.map((x) => ({
                name: x.name, quotePerM3: x.rate / 100, distanceKm: x.km, marketRatingOf5: x.market, ...(party === 'rmc' && { cement: x.cement, note: x.note }),
                ...(x.orders
                  ? { ourOrders: x.orders, onTimePct: x.onTime, cubePassPct: x.pass, waterAddedIncidents: x.waterCalls, estimatedCostWithLateAndFailedTrucks: Math.round(landed(x, late, fail)), estimatedCostAboveTheCheapestOverall: Math.round(landed(x, late, fail) - landed(best, late, fail)) }
                  : { historyWithUs: 'none' }),
              })),
            }}
            apply={(choice) => {
              const x = SUPPLIERS.find((y) => y.name === choice)
              return !locked && x && { label: `Select ${x.name}`, run: () => { act('pickSupplier', { id: x.id }); go('order') } }
            }} />
        </section>
      )}

      {!scored && <p className="banner amber" role="status">All weights are 0. Raise at least one to get a ranking.</p>}
      <ol className="supplier-list" ref={list}>
        {ranked.map((x, i) => {
          const cost = landed(x, late, fail)
          const extra = cost == null ? 0 : cost - landed(best, late, fail)
          const shown = open ? open === x.id : i === 0
          return (
            <li key={x.id} data-id={x.id} className="card">
              <div className="supplier-top">
                <h3>{i + 1}. {x.name}
                  {scored && i === 0 && <span className="badge blue">Top rule-based score</span>}
                  {s.supplier === x.id && <span className="badge green">Selected</span>}
                  {!x.orders && <span className="badge amber">No history with us</span>}
                </h3>
                <button className={i === 0 ? 'primary' : ''} disabled={locked} aria-label={`Select ${x.name}`}
                  onClick={() => { act('pickSupplier', { id: x.id }); go('order') }}>Select</button>
              </div>
              <div className="metric">
                <span>Score</span><strong>{scored ? `${x.score} / 100` : 'none'}</strong>
                <span className="meter" aria-hidden="true"><i className="blue" style={{ width: `${x.score}%` }} /></span>
              </div>
              <dl className="supplier-facts">
                <div><dt>Quote</dt><dd>{rs(x.rate / 100)} per m³<small>{rs((x.rate / 100) * M3)} for {M3} m³</small></dd></div>
                <div><dt>With late and failed trucks (estimate)</dt><dd>{cost == null ? 'Unknown' : rs(cost)}<small>{cost == null ? 'No orders with us' : x.id === best.id ? 'Lowest of those with history' : `${rs(extra)} more than ${best.name}`}</small></dd></div>
                {party === 'rmc' && <div><dt>Cement in plant silos</dt><dd>{x.cement}<small>{x.note}</small></dd></div>}
              </dl>
              {x.rate === CHEAPEST && x.id !== best.id && (
                <p className="banner amber">Cheapest quote, not the best value: saves {rs(((best.rate - x.rate) / 100) * M3)} on the quote, but costs an estimated {rs(extra)} more than {best.name} overall.</p>
              )}
              <button className="link" aria-expanded={shown} onClick={() => setOpen(shown ? 'none' : x.id)}>{shown ? 'Hide evidence' : 'Show evidence'}</button>
              {shown && (
                <div className="scroll">
                  <table>
                    <thead><tr><th>Factor</th><th>Figure</th><th>Source</th><th>Points</th><th>Weight</th></tr></thead>
                    <tbody>
                      {FACTORS.map(([k, label, , figure, points, source]) => {
                        const p = points(x)
                        return (
                          <tr key={k}>
                            <td>{label}</td>
                            <td>{p == null ? 'Unknown' : figure(x)}</td>
                            <td>{p == null ? '0 of our orders' : source(x)}</td>
                            <td>{p == null ? `${UNKNOWN} (neutral)` : Math.round(p)}</td>
                            <td>{weights[k]}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <fieldset className="card">
        <legend>Cost assumptions for the estimate</legend>
        <div className="grid">
          <label>One late truck (₹)<input type="number" min="0" step="500" value={late} onChange={(e) => setLate(Math.max(0, Number(e.target.value) || 0))} /></label>
          <label>One failed truck (₹)<input type="number" min="0" step="1000" value={fail} onChange={(e) => setFail(Math.max(0, Number(e.target.value) || 0))} /></label>
        </div>
        <small>Estimate = quote for {M3} m³ + {BAYS.length} trucks × (late share × late cost + cube fail share × failed cost). Shares come from our past orders.</small>
      </fieldset>
    </div>
  )
}
