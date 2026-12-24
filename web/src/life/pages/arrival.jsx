// Site gate handover: the driver shows a code, the site engineer types it in.
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { age, BAYS, clockText, LIMIT, MATERIALS, otp, PROJECT, skipTo, SUPPLIERS, TRUCK_M3, tripMinutes } from '../store'
import CityView from '../parts/city-view'
import './arrival.css'

const STATUS = { gate: ['At gate', 'blue'], pumping: ['On the pump', 'blue'], done: ['Poured', 'green'] }

export default function Arrival({ s, act, go }) {
  const [picked, setPicked] = useState(null)
  const [view, setView] = useState('gate')
  const gate = s.trucks.filter((t) => t.status === 'gate')
  // a verified truck stays on screen after it moves on to the pump
  const t = s.trucks.find((x) => x.id === picked && STATUS[x.status]) ?? gate.find((x) => !x.otpOk) ?? gate[0]
  const chips = s.trucks.filter((x) => x.status === 'gate' || x.id === t?.id)
  const marks = s.trucks.map((x) => ({
    ...x, on: x.id === t?.id, title: `Truck ${x.id}`,
    note: `${x.status === 'gate' ? (x.otpOk ? 'Checked in' : 'To check') : x.status === 'pumping' ? 'On the pump' : x.status === 'transit' ? `ETA ${clockText(s.now + Math.ceil((1 - x.progress) * tripMinutes(s)))}` : 'Mixing'} · ${age(s, x)} min old`,
  }))

  return (
    <>
      <div className="head">
        <div><h2>Arrival check</h2><p>Site gate, {PROJECT}</p></div>
        <div className="actions">
          <span className={`badge ${s.siteReady ? 'green' : 'amber'}`}>{s.siteReady ? 'Site ready' : 'Site not ready'}</span>
          <button onClick={() => act('siteReady', { value: !s.siteReady })}>Mark site {s.siteReady ? 'not ready' : 'ready'}</button>
        </div>
      </div>

      {chips.length > 1 && (
        <div className="chips" role="group" aria-label="Trucks at the gate">
          {chips.map((x) => <button key={x.id} aria-pressed={x.id === t.id} onClick={() => setPicked(x.id)}>Truck {x.id}<b>{x.otpOk ? 'verified' : 'to check'}</b></button>)}
        </div>
      )}

      <figure className="card arrival-view">
        <CityView s={s} trucks={marks} view={view} onView={setView} onPick={(id) => STATUS[s.trucks.find((x) => x.id === id)?.status] && setPicked(id)}
          label="3D view of the site gate" />
        <figcaption>Barrier {s.trucks.some((x) => x.status === 'gate' && x.otpOk) ? 'open: truck checked in' : gate.length ? 'closed: waiting for the code' : 'closed: no truck waiting'}. Simulated view.</figcaption>
      </figure>

      {t ? <Handover key={t.id} s={s} t={t} act={act} go={go} keep={() => setPicked(t.id)} /> : <Empty s={s} />}
      <Queue s={s} shown={t?.id} />
    </>
  )
}

function Empty({ s }) {
  const finished = s.trucks.length === BAYS.length && s.trucks.every((x) => x.status === 'done')
  return (
    <div className="card empty">
      <h3>{finished ? 'All trucks received and poured' : 'No truck at the gate'}</h3>
      {s.order === 'declined' ? <p className="muted">The RMC declined the order.</p>
        : !finished && <button className="primary" onClick={() => skipTo('arrival')}>Bring the next truck to the gate</button>}
    </div>
  )
}

function Handover({ s, t, act, go, keep }) {
  const [code, setCode] = useState('')
  const [refused, setRefused] = useState(false)
  const [qr, setQr] = useState('')
  useEffect(() => {
    QRCode.toDataURL(`DT-${t.id}|${t.reg}`, { width: 220, margin: 1 }).then(setQr, () => setQr(''))
  }, [t.id, t.reg])

  const supplier = SUPPLIERS.find((x) => x.id === s.supplier)?.name
  const mins = age(s, t)
  const tone = mins > LIMIT ? 'red' : mins > 90 ? 'amber' : 'green'
  const wrong = s.log.filter((e) => e.text === `Wrong code for truck ${t.id}`)

  const submit = (e) => {
    e.preventDefault()
    keep()
    setRefused(code !== otp(t.id))
    setCode('')
    act('verify', { id: t.id, code })
  }

  return (
    <>
      <div className="arrival-phones">
        <figure className="arrival-phone">
          <figcaption>Driver's phone</figcaption>
          <h3>Truck {t.id} <span className="code">{t.reg}</span></h3>
          <p className="muted">{supplier}, {TRUCK_M3} m³ M30, bay {t.bay}</p>
          {qr && <img src={qr} width="180" height="180" alt={`QR code of delivery ticket DT-${t.id}, truck ${t.reg}`} />}
          <p className="muted">Gate code</p>
          <p className="arrival-code code">{otp(t.id)}</p>
        </figure>

        <figure className="arrival-phone">
          <figcaption>Site engineer's phone</figcaption>
          <h3>Truck {t.id} <span className="code">{t.reg}</span></h3>
          {t.otpOk ? <Verified s={s} t={t} act={act} go={go} /> : (
            <form onSubmit={submit}>
              <label>Code shown by the driver
                <input className="arrival-code code" value={code} inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}" required title="4 digits"
                  aria-invalid={refused} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setRefused(false) }} />
              </label>
              <button className="primary big">Verify truck</button>
              <p className="error" role="alert">{refused && 'Wrong code. Truck not accepted.'}</p>
            </form>
          )}
          {wrong.length > 0 && (
            <ul className="arrival-wrong">{wrong.map((e) => <li key={e.n}><span className="badge red">Refused</span> <span className="code">{clockText(e.at)}</span> wrong code</li>)}</ul>
          )}
        </figure>
      </div>

      <section className="card" aria-label="Delivery ticket">
        <h3>Delivery ticket DT-{t.id} <span className={`badge ${STATUS[t.status][1]}`}>{STATUS[t.status][0]}</span></h3>
        <div className="metric">
          <span>Age since mixing</span><b>{mins} of {LIMIT} min <span className={`badge ${tone}`}>{tone === 'red' ? 'Over limit' : tone === 'amber' ? 'Pour soon' : 'Within limit'}</span></b>
          <span className="meter" aria-hidden="true"><i className={tone} style={{ width: `${Math.min(100, (mins / LIMIT) * 100)}%`, animation: 'none' }} /></span>
        </div>
        <dl className="arrival-facts">
          <div><dt>Supplier</dt><dd>{supplier}</dd></div>
          <div><dt>Grade and volume</dt><dd>M30, {TRUCK_M3} m³</dd></div>
          <div><dt>Goes to</dt><dd>Bay {t.bay}, pump {t.pump}</dd></div>
          <div><dt>Mixed</dt><dd>{clockText(t.batchedAt)}</dd></div>
          <div><dt>Left plant</dt><dd>{clockText(t.leftAt)}</dd></div>
          <div><dt>Reached gate</dt><dd>{clockText(t.arrivedAt)}</dd></div>
          <div><dt>Water added on site</dt><dd>{t.water} L</dd></div>
          {MATERIALS.map((m) => <div key={m}><dt>Batched {m}</dt><dd>{t.actual[m]} kg</dd></div>)}
        </dl>
      </section>
    </>
  )
}

function Verified({ s, t, act, go }) {
  const ahead = s.trucks.find((x) => x.status === 'pumping' && x.pump === t.pump && x.id !== t.id)
  return (
    <div role="status">
      <p><span className="badge green">Verified</span></p>
      {t.status === 'gate' ? (
        <>
          <h3>Waiting for pump {t.pump}</h3>
          <p className="muted">
            {!s.siteReady ? 'Site is not ready.'
              : ahead ? `Truck ${ahead.id} is pumping, about ${Math.ceil((1 - ahead.progress) * 14)} min left (estimate).`
                : s.running ? 'Pump is free, starting now.' : 'Pump is free. Run the clock to start.'}
          </p>
          {!s.siteReady && <button onClick={() => act('siteReady', { value: true })}>Mark site ready</button>}
        </>
      ) : <h3>{t.status === 'done' ? `Poured into bay ${t.bay}` : `Pumping into bay ${t.bay}`}</h3>}
      <button className="big" onClick={() => go('pumping')}>Open Pump to slab</button>
    </div>
  )
}

function Queue({ s, shown }) {
  const trip = tripMinutes(s)
  const next = s.trucks
    .filter((x) => x.id !== shown && ['transit', 'batching'].includes(x.status))
    .map((x) => ({ ...x, eta: Math.ceil(x.status === 'transit' ? (1 - x.progress) * trip : Math.max(0, 8 - (s.now - x.batchedAt)) + trip) }))
    .sort((a, b) => a.eta - b.eta)
  return (
    <section className="card" aria-label="Arriving next">
      <h3>Arriving next</h3>
      {next.length === 0 ? <p className="muted">No truck on the way.</p> : (
        <div className="scroll"><table>
          <thead><tr><th>Truck</th><th>Bay</th><th>Status</th><th>Due in (estimate)</th><th>Age now</th></tr></thead>
          <tbody>{next.map((x) => (
            <tr key={x.id}><td>{x.id} <span className="code">{x.reg}</span></td><td>{x.bay}</td><td>{x.status === 'transit' ? 'On road' : 'Mixing'}</td><td>{x.eta} min</td><td>{age(s, x)} min</td></tr>
          ))}</tbody>
        </table></div>
      )}
      <p className="muted">{BAYS.length - s.trucks.length} of {BAYS.length} loads not yet mixed. Traffic: {s.traffic}.</p>
    </section>
  )
}
