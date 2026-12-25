// Material requirement plan (RMC side): mix design x volume against stock, plus a hand-estimate what-if.
import { useState } from 'react'
import { BAYS, MATERIALS, MIX, remainingM3, TRUCK_M3, VENDORS } from '../store'
import './materials.css'

const NAME = { cement: 'Cement', water: 'Water', sand: 'Sand', aggregate: 'Aggregate', admixture: 'Admixture' }
const SHAPE = { cement: 'silo', water: 'tank', sand: 'pile', aggregate: 'pile', admixture: 'tank' }
const OUTLINE = {
  silo: 'M20 8 H80 V84 L58 108 H42 L20 84 Z',
  tank: 'M18 30 Q50 16 82 30 V108 H18 Z',
  pile: 'M2 108 L38 34 Q50 20 62 34 L98 108 Z',
}
const TOP = { silo: 8, tank: 23, pile: 27 } // highest point of each outline; the floor is 108

const kg = (n) => `${Math.round(n).toLocaleString('en-IN')} kg`
const rupees = (paise) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`

// water comes from the plant supply, so it is not priced
function plan(stock, m3, waste, hand) {
  const rows = MATERIALS.map((m) => {
    const required = Math.round(MIX[m] * m3 * (1 + waste / 100)) // whole kg, as on the buying page
    const short = Math.max(0, required - stock[m])
    // a hand estimate buys up to volume x mix and forgets wastage
    const bought = Math.max(0, MIX[m] * hand - stock[m])
    const excess = Math.max(0, bought - short)
    const trucks = Math.floor((stock[m] + bought) / (MIX[m] * TRUCK_M3 * (1 + waste / 100)) + 1e-9)
    return { m, required, have: stock[m], balance: stock[m] - required, short, excess, tied: excess * (VENDORS[m]?.[0].price ?? 0), trucks }
  })
  const trucks = Math.min(...rows.map((r) => r.trucks))
  return { rows, trucks, stopper: rows.filter((r) => r.trucks === trucks).map((r) => NAME[r.m]), tied: rows.reduce((a, r) => a + r.tied, 0) }
}

function Store({ row }) {
  const shape = SHAPE[row.m]
  const scale = Math.max(row.required, row.have) || 1
  const height = 108 - TOP[shape]
  const line = 108 - (row.required / scale) * height
  const short = row.short >= 0.5
  return (
    <figure>
      <svg viewBox="0 0 100 116" role="img" aria-label={`${NAME[row.m]} ${shape === 'pile' ? 'stockyard' : shape}: ${kg(row.have)} on hand, ${kg(row.required)} required`}>
        <clipPath id={`materials-${row.m}`}><path d={OUTLINE[shape]} /></clipPath>
        <path d={OUTLINE[shape]} className="materials-shell" />
        <g clipPath={`url(#materials-${row.m})`}>
          <rect x="0" y={TOP[shape]} width="100" height={height} className={short ? 'materials-fill materials-low' : 'materials-fill'} style={{ transform: `scaleY(${row.have / scale})` }} />
        </g>
        <path d={OUTLINE[shape]} className="materials-edge" />
        {row.required > 0 && <line x1="4" x2="96" y1={line} y2={line} className="materials-need" />}
        <line x1="0" x2="100" y1="109" y2="109" className="materials-edge" />
      </svg>
      <figcaption>
        <b>{NAME[row.m]}</b>
        <span>{kg(row.have)}</span>
        <span className={`badge ${short ? 'red' : 'green'}`}>{short ? `Short ${kg(row.short)}` : `Spare ${kg(row.balance)}`}</span>
      </figcaption>
    </figure>
  )
}

export default function Materials({ s, act, party, go }) {
  const remaining = remainingM3(s)
  const [typed, setHand] = useState(null) // null: follow the order
  const [waste, setWaste] = useState(0)
  const hand = typed ?? remaining
  const wastage = Math.min(20, Math.max(0, Number(waste) || 0))
  const { rows } = plan(s.stock, remaining, 0, 0) // the same need the buying page and the stage list use
  const check = plan(s.stock, remaining, wastage, Math.max(0, Number(hand) || 0)) // the what-if below
  const { trucks, stopper, tied } = check
  const left = BAYS.length - s.trucks.length
  const short = rows.filter((r) => r.short >= 0.5)
  const coming = (m) => s.purchases.filter((p) => p.material === m && !p.received).reduce((a, p) => a + p.kg, 0)

  return (
    <>
      <div className="head">
        <div>
          <h2>Material plan</h2>
          <p>M30, {remaining} m³ still to batch ({left} trucks)</p>
        </div>
        {short.length > 0
          ? <button className="primary" onClick={() => go('procurement')}>Buy {short.length} short {short.length === 1 ? 'item' : 'items'}</button>
          : <span className="badge green">{remaining ? 'Stock covers the pour' : 'All trucks batched'}</span>}
      </div>

      {s.order !== 'accepted' && (
        <div className="card setting">
          <p>{s.order === 'sent' ? 'Order not accepted yet.' : s.order === 'declined' ? 'Order was declined.' : 'No order sent yet.'} Figures below are a preview for 36 m³.</p>
          {s.order === 'sent' && party === 'rmc'
            ? <button onClick={() => act('answerOrder', { accept: true })}>Accept order</button>
            : <button onClick={() => go('order')}>Open the order</button>}
        </div>
      )}

      <section className="card">
        <h3>Silos and stockyard</h3>
        <div className="materials-yard">{rows.map((r) => <Store key={r.m} row={r} />)}</div>
        <p className="muted">Fill: stock on hand. Dashed line: required.</p>
      </section>

      <section className="card">
        <h3>Requirement</h3>
        <div className="scroll">
          <table>
            <thead><tr><th>Material</th><th>Mix, kg/m³</th><th>Required</th><th>On hand</th><th>On order</th><th>Balance</th><th>Action</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.m}>
                <td><b>{NAME[r.m]}</b></td>
                <td>{MIX[r.m]}</td>
                <td>{kg(r.required)}</td>
                <td>{kg(r.have)}</td>
                <td>{coming(r.m) ? kg(coming(r.m)) : '—'}</td>
                <td><span className={`badge ${r.short >= 0.5 ? 'red' : 'green'}`}>{r.short >= 0.5 ? `Short ${kg(r.short)}` : `Spare ${kg(r.balance)}`}</span></td>
                <td>{r.short >= 0.5 && VENDORS[r.m] ? <button onClick={() => go('procurement')} aria-label={`Buy ${NAME[r.m]}`}>Buy</button> : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      {remaining > 0 && (
        <section className="card">
          <h3>Hand estimate check</h3>
          <div className="grid">
            <label>Buy for, m³<input type="number" min="0" max="200" step="1" value={hand} onChange={(e) => setHand(e.target.value)} /></label>
            <label>Wastage, %<input type="number" min="0" max="20" step="0.5" value={waste} onChange={(e) => setWaste(e.target.value)} /></label>
          </div>
          <div className="chips">
            {[['10 m³ under', -10], ['Same as order', 0], ['10 m³ over', 10]].map(([label, d]) => (
              <button key={label} aria-pressed={Number(hand) === Math.max(0, remaining + d)} onClick={() => setHand(Math.max(0, remaining + d))}>{label}</button>
            ))}
          </div>
          <div className="materials-result" role="status">
            <div className={`banner ${trucks < left ? 'red' : 'green'}`}>
              <b>{trucks < left ? `Pour stops after ${trucks} of ${left} trucks` : `All ${left} trucks can be batched`}</b>
              <div>{trucks < left ? `${stopper.join(', ')} runs out. ${(left - trucks) * TRUCK_M3} m³ not placed.` : 'No shortage.'}</div>
            </div>
            <div className={`banner ${tied ? 'amber' : 'green'}`}>
              <b>{rupees(tied)} tied up in over-stock</b>
              <div>{check.rows.filter((r) => r.excess >= 0.5 && r.tied).map((r) => `${NAME[r.m]} ${kg(r.excess)}`).join(', ') || 'Nothing bought beyond need.'}</div>
            </div>
          </div>
          <div className="actions" aria-hidden="true">
            {Array.from({ length: left }, (_, i) => <span key={i} className={`badge ${i < trucks ? 'green' : 'red'}`}>Truck {s.trucks.length + i + 1} {i < trucks ? 'ok' : 'no material'}</span>)}
          </div>
          <p className="muted">Estimate: buys up to {Number(hand) || 0} m³ × mix, without wastage, on top of current stock. Priced at the first quote; water not priced.</p>
        </section>
      )}
    </>
  )
}
