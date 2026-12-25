import { useState } from 'react'
import CityView from '../parts/city-view'
import { age, clockText, GAP_MAX, LIMIT, skipTo, SUPPLIERS, tripMinutes } from '../store'
import './transit.css'

const POUR = 14 // minutes to pump one truck, as in the store
const LOAD = 8 // minutes from batching to leaving the plant
const STATUS = { batching: ['Loading', 'grey'], transit: ['On road', 'blue'], gate: ['At gate', 'amber'], pumping: ['Pouring', 'blue'], done: ['Poured', 'green'] }
const DRUM = { batching: 14, transit: 3, gate: 2, pumping: 8, done: 0 }

// estimate: arrival from trip time, then each pump serves its trucks in batch order
function forecast(s) {
  const trip = tripMinutes(s)
  const free = {}
  for (const t of s.trucks) if (t.status === 'pumping') free[t.pump] = s.now + Math.ceil((1 - t.progress) * POUR)
  return s.trucks.map((t) => {
    if (t.status === 'done') return { t, trip, age: age(s, t), eta: t.arrivedAt, end: t.pouredAt, wait: 0 }
    const eta = t.arrivedAt ?? (t.status === 'transit' ? s.now + Math.ceil((1 - t.progress) * trip) : Math.max(s.now, t.batchedAt + LOAD) + trip)
    let end = free[t.pump], wait = 0
    if (t.status !== 'pumping') {
      const ready = Math.max(eta, s.now)
      const start = Math.max(ready, free[t.pump] ?? 0)
      wait = start - ready
      end = free[t.pump] = start + POUR
    }
    return { t, trip, age: age(s, t), eta, end, wait, endAge: end - t.batchedAt }
  })
}

function advice(s, rows) {
  const out = []
  const open = rows.filter((r) => r.t.status !== 'done')
  const waiting = s.trucks.filter((t) => t.status === 'gate')
  if (!s.siteReady && s.pour === 'on') out.push({
    key: 'site', tone: 'amber', title: 'Site is marked not ready',
    why: `${waiting.length} at gate, ${s.trucks.filter((t) => t.status === 'transit').length} on road. Next batch is on hold.`,
    button: 'Mark site ready', run: (act) => act('siteReady', { value: true }),
  })
  for (const r of open.filter((r) => r.endAge > LIMIT)) out.push({
    key: `late${r.t.id}`, tone: 'red', title: `Truck ${r.t.id} is expected to finish at ${r.endAge} min, limit ${LIMIT} min`,
    why: `Batched ${clockText(r.t.batchedAt)}, trip ${r.trip} min (${s.traffic} traffic), pump ${r.t.pump} wait ${r.wait} min, pour ${POUR} min. Check the slump before pouring.`,
  })
  const next = LOAD + tripMinutes(s) + POUR
  const slow = next > LIMIT || open.some((r) => r.endAge > LIMIT)
  const wider = Math.min(GAP_MAX, s.gap + 10)
  if (s.pour === 'on' && s.trucks.length < 6 && (waiting.length > 0 || slow)) out.push({
    key: 'gap', tone: slow ? 'red' : 'amber', title: wider > s.gap ? `Space the next trucks ${wider} min apart` : `The dispatch gap is already at its ${GAP_MAX} min maximum`,
    why: `${waiting.length} waiting at gate, dispatch gap ${s.gap} min, next truck needs about ${next} min from batching to poured.`,
    ...(wider > s.gap && { button: `Set gap to ${wider} min`, run: (act) => act('set', { values: { gap: wider } }) }),
  })
  else if (waiting.length > 1) out.push({ key: 'queue', tone: 'amber', title: `${waiting.length} trucks waiting at the gate`, why: 'Verify codes on the arrival screen so the pumps can start.', stage: 'arrival' })
  return out
}

// the truck the ETA card talks about: the followed one, else the nearest still to arrive
function Eta({ s, rows, followed, km }) {
  const r = rows.find((x) => x.t.id === followed) ?? rows.filter((x) => ['transit', 'batching'].includes(x.t.status)).sort((a, b) => a.eta - b.eta)[0]
  if (!r) return null
  const here = r.t.arrivedAt != null
  const left = r.t.status === 'batching' ? km : km * (1 - r.t.progress)
  return (
    <p className="transit-eta">
      <b>{here ? STATUS[r.t.status][0] : `${Math.max(0, r.eta - s.now)} min`}</b>
      <span>Truck {r.t.id} · {here ? `arrived ${clockText(r.eta)}` : `${left.toFixed(1)} km to the gate, estimate`}</span>
    </p>
  )
}

export default function Transit({ s, act, party, go }) {
  const [follow, setFollow] = useState(null)
  const [view, setView] = useState('route')
  const supplier = SUPPLIERS.find((x) => x.id === s.supplier)
  const km = supplier?.km ?? 14
  const trip = tripMinutes(s)
  const rows = forecast(s)
  const notes = advice(s, rows).filter((n) => party === 'rmc' || n.key !== 'gap')
  const followed = rows.some((r) => r.t.id === follow && r.t.status !== 'done') ? follow : null
  const marks = rows.map(({ t, eta, age: mins }) => ({
    ...t, on: t.id === followed, title: `Truck ${t.id}`,
    note: t.status === 'transit' || t.status === 'batching' ? `ETA ${clockText(eta)} · ${mins} min old` : `${STATUS[t.status][0]} · ${mins} min old`,
  }))

  const head = (
    <div className="head">
      <div><h2>Live transport</h2><p>{supplier?.name ?? 'No supplier yet'} · {km} km · trip about {trip} min (estimate)</p></div>
      <div className="chips" role="group" aria-label="Traffic on route">
        {['light', 'normal', 'jam'].map((v) => <button key={v} aria-pressed={s.traffic === v} onClick={() => s.traffic !== v && act('traffic', { value: v })}>{{ light: 'Light', normal: 'Normal', jam: 'Jam' }[v]}</button>)}
      </div>
    </div>
  )

  if (!s.trucks.length) return (
    <>
      {head}
      <div className="card empty">
        <h3>No trucks yet</h3>
        {s.order === 'declined'
          ? <><p className="muted">The order was declined.</p><button className="primary" onClick={() => go('order')}>Open order</button></>
          : <button className="primary" onClick={() => skipTo('transit')}>Fill in until a truck is on the road</button>}
      </div>
    </>
  )

  return (
    <>
      {head}
      {notes.length > 0 && (
        <ul className="transit-notes" aria-label="Recommendations">
          {notes.map((n) => (
            <li key={n.key} className={n.tone}>
              <div><b>{n.title}</b><span>{n.why}</span></div>
              {n.button && <button onClick={() => n.run(act)}>{n.button}</button>}
              {n.stage && <button onClick={() => go(n.stage)}>Open arrival check</button>}
            </li>
          ))}
        </ul>
      )}
      <div className="transit-layout">
        <figure className="transit-map card">
          <CityView s={s} trucks={marks} view={followed ? 'follow' : view} follow={followed} onPick={setFollow}
            onView={(v) => { setFollow(null); setView(v) }} label="3D view of the route from the RMC plant to Tower A">
            <Eta s={s} rows={rows} followed={followed} km={km} />
          </CityView>
          <figcaption>Simulated city. Positions come from trip progress. Route: {s.traffic} traffic.</figcaption>
        </figure>
        <ul className="transit-list" aria-label="Trucks">
          {rows.map((r) => {
            const { t } = r
            const [label, tone] = STATUS[t.status]
            const late = (r.endAge ?? r.age) > LIMIT
            const speed = t.status === 'transit' ? Math.round((km / trip) * 60 + ((s.now * 7 + t.id * 5) % 9) - 4) : 0
            return (
              <li key={t.id} className="card">
                <div className="transit-title">
                  <h3>Truck {t.id} <span className="code muted">{t.reg}</span></h3>
                  <span className={`badge ${tone}`}>{label}</span>
                </div>
                <dl>
                  <div><dt>{t.arrivedAt == null ? 'ETA (estimate)' : 'Arrived'}</dt><dd>{clockText(r.eta)}</dd></div>
                  <div><dt>Age</dt><dd>{r.age} of {LIMIT} min</dd></div>
                  <div><dt>Speed (simulated)</dt><dd>{speed} km/h</dd></div>
                  <div><dt>Drum (simulated)</dt><dd>{DRUM[t.status]} rpm</dd></div>
                </dl>
                <span className="meter" role="img" aria-label={`Age ${r.age} of ${LIMIT} minutes`}><i className={r.age > LIMIT ? 'red' : r.age > 90 ? 'amber' : 'blue'} style={{ width: `${Math.min(100, (r.age / LIMIT) * 100)}%` }} /></span>
                <div className="transit-title">
                  <small>{t.status === 'done' ? `Poured at ${r.age} min` : `Poured by about ${r.endAge} min of age`}{late && <span className="badge red">Over limit</span>}</small>
                  {t.status !== 'done' && <button aria-pressed={followed === t.id} onClick={() => setFollow(followed === t.id ? null : t.id)}>{followed === t.id ? 'Following' : 'Follow'}<span className="sr-only"> truck {t.id}</span></button>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
