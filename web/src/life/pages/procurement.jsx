// Buy and receive: quotations, rule-based pick with AI advice, one-step negotiation, weighbridge receipt and GRN.
import { useState } from 'react'
import { clockText, MOISTURE_LIMIT, room, shortfall, VENDORS } from '../store'
import Advisor from '../parts/advisor'

const NAMES = Object.keys(VENDORS)
const WEIGH_TOLERANCE = 0.005

const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const kgs = (n) => `${n.toLocaleString('en-IN')} kg`
const title = (m) => m[0].toUpperCase() + m.slice(1)

// price plus what a poor, rejected or slow lot tends to cost, all in paise per kg
const cost = (v) => {
  const quality = (v.price * (100 - v.quality)) / 100
  const rejects = v.price * 0.02 * v.rejected
  const wait = v.price * 0.01 * (v.days - 1)
  return { quality, rejects, wait, total: v.price + quality + rejects + wait }
}
const best = (list) => list.reduce((a, b) => (cost(b).total < cost(a).total ? b : a))
// the vendor gives up to 3% off; a lower offer is met halfway, never below that floor
const answer = (v, offer) => {
  const floor = Math.ceil(v.price * 0.97)
  return offer >= floor
    ? { agreed: true, price: Math.min(offer, v.price) }
    : { agreed: false, price: Math.max(floor, Math.round((v.price + offer) / 2)) }
}

export default function Screen({ s, act, go }) {
  const short = shortfall(s)
  const [material, setMaterial] = useState(() => NAMES.find((m) => short[m] > 0) ?? NAMES[0])
  const [picked, setPicked] = useState({}) // material → vendor id
  const [qty, setQty] = useState({}) // material → typed kg
  const [offer, setOffer] = useState('')
  const [deal, setDeal] = useState(null) // { vendor, offered, agreed, price }
  const [receiving, setReceiving] = useState(null)
  const [viewing, setViewing] = useState(null)

  if (s.order !== 'accepted' && !s.purchases.length) {
    return (
      <>
        <div className="head"><h2>Buy and receive</h2></div>
        <div className="card empty">
          <p>No accepted order yet, so there is nothing to buy for.</p>
          <button className="primary" onClick={() => go('order')}>Open order and acceptance</button>
        </div>
      </>
    )
  }

  const list = VENDORS[material]
  const pick = best(list)
  const lowest = list.reduce((a, b) => (b.price < a.price ? b : a))
  const vendor = list.find((v) => v.id === picked[material]) ?? pick
  const talk = deal?.vendor === vendor.id ? deal : null
  const price = talk ? talk.price : vendor.price
  const open = s.purchases.filter((p) => p.material === material && !p.received).reduce((n, p) => n + p.kg, 0)
  const toBuy = Math.max(0, short[material] - open)
  const typed = qty[material] ?? (toBuy ? String(Math.ceil((toBuy * 1.15) / 100) * 100) : '')
  const kg = Number(typed)
  const most = Math.max(0, room(s, material))
  const arriving = s.purchases.find((p) => p.id === receiving && !p.received)
  const history = s.purchases.filter((p) => p.material === material)

  const reset = () => { setOffer(''); setDeal(null) }
  const negotiate = (e) => {
    e.preventDefault()
    const offered = Math.round(Number(offer) * 100)
    if (offered > 0) setDeal({ vendor: vendor.id, offered, ...answer(vendor, offered) })
  }
  const buy = () => {
    act('buy', { material, vendor: vendor.id, kg, price })
    setQty({ ...qty, [material]: undefined })
    reset()
  }

  return (
    <>
      <div className="head">
        <div>
          <h2>Buy and receive</h2>
          <p>{NAMES.filter((m) => short[m] > 0).length ? `Short for this pour: ${NAMES.filter((m) => short[m] > 0).map((m) => `${m} ${kgs(short[m])}`).join(', ')}` : 'Bought materials cover the rest of this pour'}</p>
        </div>
      </div>

      <div className="chips" role="group" aria-label="Material">
        {NAMES.map((m) => (
          <button key={m} aria-pressed={m === material} onClick={() => { setMaterial(m); reset() }}>
            {title(m)}<b>{short[m] ? 'short' : kgs(Math.round(s.stock[m]))}</b>
          </button>
        ))}
      </div>

      <section className="card">
        <h3>Current quotations: {material}</h3>
        <div className="scroll">
          <table>
            <thead><tr><th>Vendor</th><th>Quote /kg</th><th>Last paid /kg</th><th>Quality score</th><th>Rejected lots</th><th>Delivery</th></tr></thead>
            <tbody>
              {list.map((v) => (
                <tr key={v.id}>
                  <td>{v.name}{v === pick && <span className="badge green">Rule-based pick</span>}{v === lowest && <span className="badge grey">Lowest quote</span>}</td>
                  <td>{inr(v.price)}</td>
                  <td>{inr(v.last)}<br /><small>{v.price === v.last ? 'same' : `quote ${v.price > v.last ? 'up' : 'down'} ${inr(Math.abs(v.price - v.last))}`}</small></td>
                  <td>{v.quality} / 100</td>
                  <td>{v.rejected}</td>
                  <td>{v.days} {v.days === 1 ? 'day' : 'days'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h3>Rule-based comparison: {pick.name}</h3>
        <p className="muted">
          {pick === lowest
            ? 'It is the lowest quote and also the lowest after risk.'
            : `${lowest.name} quotes ${inr(pick.price - lowest.price)}/kg less, but costs ${inr(cost(lowest).total - cost(pick).total)}/kg more after risk (quality ${lowest.quality} vs ${pick.quality}, rejected lots ${lowest.rejected} vs ${pick.rejected}).`}
        </p>
        <div className="scroll">
          <table>
            <thead><tr><th>Estimate, per kg</th><th>Quote</th><th>+ Quality gap</th><th>+ Rejections (2% each)</th><th>+ Extra days (1% each)</th><th>Cost after risk</th></tr></thead>
            <tbody>
              {[...list].sort((a, b) => cost(a).total - cost(b).total).map((v) => {
                const c = cost(v)
                return <tr key={v.id}><td>{v.name}</td><td>{inr(v.price)}</td><td>{inr(c.quality)}</td><td>{inr(c.rejects)}</td><td>{inr(c.wait)}</td><td><b>{inr(c.total)}</b></td></tr>
              })}
            </tbody>
          </table>
        </div>
        <p className="muted">
          {history.length
            ? `Orders this run: ${history.map((p) => `${p.id} ${p.vendor} at ${inr(p.price)}${p.received ? `, ${kgs(p.measured)} of ${kgs(p.kg)} received` : ', not received'}`).join('; ')}.`
            : `No ${material} orders in this run yet.`}
        </p>
      </section>

      <section className="card">
        <h3>Which vendor for {material}?</h3>
        <Advisor key={material} topic="procurement" question={`which ${material} vendor`} options={list.map((v) => v.name)}
          facts={{
            material, shortForThisPourKg: short[material], alreadyOnOrderKg: open,
            vendors: list.map((v) => ({ name: v.name, pricePerKg: v.price / 100, lastPaidPerKg: v.last / 100, qualityScoreOf100: v.quality, rejectedLots: v.rejected, deliveryDays: v.days })),
          }}
          apply={(choice) => {
            const v = list.find((x) => x.name === choice)
            return v && v !== vendor && { label: `Use ${v.name} in the order form`, run: () => { setPicked({ ...picked, [material]: v.id }); reset() } }
          }} />
      </section>

      <section className="card">
        <h3>Negotiate and order</h3>
        <div className="chips" role="group" aria-label="Vendor">
          {list.map((v) => <button key={v.id} aria-pressed={v === vendor} onClick={() => { setPicked({ ...picked, [material]: v.id }); reset() }}>{v.name}</button>)}
        </div>
        <form className="grid" onSubmit={negotiate}>
          <label>Your offer (₹ per kg)
            <input type="number" min="0.01" step="0.01" required value={offer} onChange={(e) => setOffer(e.target.value)} placeholder={(vendor.price / 100).toFixed(2)} />
          </label>
          <label><button type="submit">Send offer</button></label>
        </form>
        <p role="status">
          {talk
            ? talk.agreed
              ? `${vendor.name} accepted ${inr(talk.price)}/kg.`
              : `${vendor.name} counters ${inr(talk.price)}/kg to your ${inr(talk.offered)}. Order at the counter, or send a new offer.`
            : `Quoted ${inr(vendor.price)}/kg. No offer sent.`}
        </p>
        <div className="grid">
          <label>Quantity (kg)
            <input type="number" min="1" max={most} step="1" value={typed} onChange={(e) => setQty({ ...qty, [material]: e.target.value })} />
          </label>
          <label><button type="button" className="primary" disabled={!(kg > 0 && kg <= most)} onClick={buy}>{kg > most ? `Store has room for ${kgs(most)}` : kg > 0 ? `Order for ${inr(kg * price)} at ${inr(price)}/kg` : 'Enter a quantity'}</button></label>
        </div>
        <small>{open ? `${kgs(open)} of ${material} already on order. ` : ''}{toBuy ? `Suggested quantity is the shortfall plus 15%.` : ''}</small>
      </section>

      <section className="card">
        <h3>Deliveries and receipts</h3>
        {!s.purchases.length ? <p className="muted">No purchase orders yet.</p> : (
          <div className="scroll">
            <table>
              <thead><tr><th>Order</th><th>Material</th><th>Vendor</th><th>Ordered</th><th>Due</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {s.purchases.map((p) => (
                  <tr key={p.id}>
                    <td className="code">{p.id}</td>
                    <td>{title(p.material)}</td>
                    <td>{p.vendor}</td>
                    <td>{kgs(p.kg)}<br /><small>{inr(p.price)}/kg</small></td>
                    <td>{clockText(p.due)}</td>
                    <td>{p.received ? <span className="badge green">Received</span> : s.now >= p.due ? <span className="badge amber">At plant gate</span> : <span className="badge blue">On the way</span>}</td>
                    <td>
                      {p.received
                        ? <button onClick={() => setViewing(p.id)} aria-label={`View receipt for ${p.id}`}>View receipt</button>
                        : <button disabled={s.now < p.due} onClick={() => setReceiving(p.id)} aria-label={`Receive ${p.id}`}>Receive</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {s.purchases.some((p) => !p.received && s.now < p.due) && !s.running && <button onClick={() => act('set', { values: { running: true } })}>Run clock until delivery</button>}
      </section>

      {arriving && (
        <Receive key={receiving} p={arriving} most={Math.round((room(s, arriving.material) + arriving.kg) * 10) / 10} cancel={() => setReceiving(null)}
          save={(data) => { act('receive', { id: receiving, ...data }); setViewing(receiving); setReceiving(null) }} />
      )}
      {s.purchases.some((p) => p.id === viewing && p.received) && <Receipt p={s.purchases.find((p) => p.id === viewing)} close={() => setViewing(null)} />}
    </>
  )
}

function Receive({ p, most, save, cancel }) {
  const [measured, setMeasured] = useState('')
  const [moisture, setMoisture] = useState('')
  const limit = MOISTURE_LIMIT[p.material]
  const gap = Number(measured) - p.kg
  const submit = (e) => {
    e.preventDefault()
    if (Number(measured) > 0) save({ measured: Number(measured), moisture: limit ? Number(moisture) : null })
  }
  return (
    <form className="card" onSubmit={submit}>
      <h3>Weighbridge and quality check: {p.id}, {p.material} from {p.vendor}</h3>
      <div className="grid">
        <label>Measured weight (kg)
          <input type="number" min="0.1" max={most} step="0.1" required autoFocus value={measured} onChange={(e) => setMeasured(e.target.value)} placeholder={String(p.kg)} />
        </label>
        {limit && (
          <label>Moisture (%), limit {limit}%
            <input type="number" min="0" max="100" step="0.1" required value={moisture} onChange={(e) => setMoisture(e.target.value)} />
          </label>
        )}
      </div>
      <p role="status">
        {measured && Math.abs(gap) > p.kg * WEIGH_TOLERANCE && <span className="badge amber">{kgs(Math.round(Math.abs(gap) * 10) / 10)} {gap < 0 ? 'short' : 'over'}</span>}
        {limit && Number(moisture) > limit && <span className="badge red">Moisture above limit</span>}
      </p>
      <div className="actions">
        <button type="submit" className="primary">Accept into stock</button>
        <button type="button" onClick={cancel}>Cancel</button>
      </div>
    </form>
  )
}

function Receipt({ p, close }) {
  const limit = MOISTURE_LIMIT[p.material]
  const gap = Math.round((p.measured - p.kg) * 10) / 10
  const rows = [
    ['Purchase order', p.id],
    ['Vendor', p.vendor],
    ['Material', title(p.material)],
    ['Ordered', `${kgs(p.kg)} at ${clockText(p.at)}`],
    ['Received', `${kgs(p.measured)} at ${clockText(p.receivedAt)}`],
    ['Difference', gap ? `${kgs(Math.abs(gap))} ${gap < 0 ? 'short' : 'over'}` : 'None'],
    ['Moisture', !limit ? 'Not measured (liquid)' : p.moisture == null ? 'Not recorded' : `${p.moisture}% (${p.moisture > limit ? 'above' : 'within'} ${limit}% limit)`],
    ['Rate', `${inr(p.price)}/kg`],
    ['Value of received weight', inr(p.measured * p.price)],
  ]
  return (
    <section className="card" aria-live="polite">
      <button className="close" onClick={close}>Close</button>
      <h3>Goods receipt note <span className="code">GRN-{p.id.slice(3)}</span></h3>
      <div className="scroll">
        <table><tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
      </div>
    </section>
  )
}
