// Dispatch plan: planned and actual timeline of the six trucks against the 120 minute limit.
import { BAYS, clockText, CUSTOMERS, DEVELOPER, GAP_MAX, LIMIT, MATERIALS, shortfall, tripMinutes, TRUCK_M3 } from '../store'
import Advisor from '../parts/advisor'
import './dispatch.css'

// the store's batch and pump minutes, plus the 4 minute code check at the gate
const BATCH = 8, PUMP_MIN = 14, CHECK = 4
const STEPS = [['batch', 'Batch'], ['travel', 'Travel'], ['wait', 'Wait at gate'], ['pour', 'Pump']]
const SPREAD = { light: 2, normal: 4, jam: 8 }
const GAPS = [14, 16, 18, 20, 22, 24, 28]
const HOLD = 'hold the next batch'
const pumpOf = (bay) => (bay[0] === 'C' ? 'P2' : 'P1')

function plan(s) {
  const trip = tripMinutes(s)
  const first = s.pour === 'on' ? Math.max(s.nextAt, s.now) : s.now + 1
  const free = { P1: 0, P2: 0 }
  return BAYS.map((bay, i) => {
    const b = s.trucks[i]?.batchedAt ?? first + (i - s.trucks.length) * s.gap
    const arrive = b + BATCH + trip
    const start = Math.max(arrive + CHECK, free[pumpOf(bay)])
    free[pumpOf(bay)] = start + PUMP_MIN
    return [b, b + BATCH, arrive, start, start + PUMP_MIN]
  })
}

// minute marks of what really happened; an unfinished step runs up to now
function actual(s, t) {
  const marks = [t.batchedAt]
  for (const at of [t.leftAt, t.arrivedAt, t.pumpAt, t.pouredAt]) {
    marks.push(at ?? s.now)
    if (at == null) break
  }
  return marks
}

// estimate: how long the next truck would stand at the gate if batched on schedule
function nextWait(s) {
  const trip = tripMinutes(s)
  const pump = pumpOf(BAYS[s.trucks.length])
  let free = s.now
  for (const t of s.trucks) {
    if (t.pump !== pump || t.status === 'done') continue
    if (t.status === 'pumping') free += (1 - t.progress) * PUMP_MIN
    else if (t.status === 'gate') free += PUMP_MIN
    else {
      const arrive = t.status === 'transit' ? s.now + (1 - t.progress) * trip : t.batchedAt + BATCH + trip
      free = Math.max(free, arrive + CHECK) + PUMP_MIN
    }
  }
  return Math.max(0, Math.round(free - (Math.max(s.nextAt, s.now) + BATCH + trip + CHECK)))
}

function Bar({ marks, from, span, label }) {
  return (
    <div className="dispatch-bar">
      <small>{label}</small>
      <span aria-hidden="true">
        {marks.slice(1).map((end, i) => <i key={i} className={`dispatch-${STEPS[i][0]}`} style={{ left: `${((marks[i] - from) / span) * 100}%`, width: `${((end - marks[i]) / span) * 100}%` }} />)}
        <em style={{ left: `${((marks[0] + LIMIT - from) / span) * 100}%` }} />
      </span>
    </div>
  )
}

const figures = (marks) => marks.slice(1).map((end, i) => `${STEPS[i][1].toLowerCase()} ${Math.round(end - marks[i])}`).join(', ')

export default function Dispatch({ s, act, go }) {
  if (s.order !== 'accepted') return (
    <div className="card empty">
      <h2>Dispatch plan</h2>
      <p>{s.order === 'declined' ? 'The order was declined. Nothing to dispatch.' : 'No accepted order yet.'}</p>
      <button className="primary" onClick={() => go('order')}>Open order</button>
    </div>
  )

  const short = shortfall(s)
  const missing = MATERIALS.filter((m) => short[m])
  const trip = tripMinutes(s)
  const planned = plan(s)
  const real = s.trucks.map((t) => actual(s, t))
  const all = [...planned, ...real]
  const from = Math.min(...all.map((m) => m[0]))
  const span = Math.max(...all.map((m) => Math.max(m.at(-1), m[0] + LIMIT))) - from

  const gateWaits = s.trucks.filter((t) => t.arrivedAt != null).map((t) => ({ id: t.id, min: (t.pumpAt ?? s.now) - t.arrivedAt }))
  const worst = gateWaits.reduce((a, b) => (b.min > (a?.min ?? -1) ? b : a), null)
  const atGate = s.trucks.filter((t) => t.status === 'gate')
  const history = CUSTOMERS.find((c) => c.name === DEVELOPER).siteWait
  const gap = PUMP_MIN + SPREAD[s.traffic] + (history > 20 ? 2 : 0)
  const more = s.trucks.length < BAYS.length
  const hold = more && s.pour === 'on' ? nextWait(s) : 0

  return (
    <div className="dispatch">
      <div className="head">
        <div>
          <h2>Dispatch plan</h2>
          <p>{s.trucks.length} of {BAYS.length} trucks batched, {TRUCK_M3} m³ each. Travel {trip} min (estimate).</p>
        </div>
        {s.pour === 'idle'
          ? <button className="primary" onClick={() => { act('startPour'); act('set', { values: { running: true } }) }}>Start the pour</button>
          : <span className={`badge ${s.pour === 'done' ? 'green' : 'blue'}`}>{s.pour === 'done' ? 'Pour finished' : `Pour running${s.running ? '' : ', clock paused'}`}</span>}
      </div>
      {s.pour === 'idle' && missing.length > 0 && (
        <p className="banner amber" role="status">Short: {missing.map((m) => `${m} ${short[m].toLocaleString('en-IN')} kg`).join(', ')}. The pour can start, but trucks will wait until it is received. <button onClick={() => go('procurement')}>Buy material</button></p>
      )}

      <div className="card grid">
        <label>Dispatch gap: {s.gap} min
          <input type="range" min="10" max={GAP_MAX} step="2" value={s.gap} onChange={(e) => act('set', { values: { gap: Number(e.target.value) } })} />
        </label>
        <label className="check"><input type="checkbox" checked={s.siteReady} onChange={(e) => act('siteReady', { value: e.target.checked })} /> Site ready to receive</label>
        <div>
          <b id="dispatch-traffic">Traffic</b>
          <div className="chips" role="group" aria-labelledby="dispatch-traffic">
            {['light', 'normal', 'jam'].map((v) => <button key={v} aria-pressed={s.traffic === v} onClick={() => v !== s.traffic && act('traffic', { value: v })}>{v[0].toUpperCase() + v.slice(1)}</button>)}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Rule-based plan <span className="badge grey">Estimate</span></h3>
        {s.pour === 'done' ? <p>All trucks placed. No action.</p> : <>
          {!s.siteReady && <p><span className="badge amber">Hold</span> Hold the next batch: site is not ready.</p>}
          {s.siteReady && hold > 5 && (
            <p className="actions">
              <span><span className="badge amber">Hold</span> Truck {s.trucks.length + 1} would wait about {hold} min at pump {pumpOf(BAYS[s.trucks.length])}.</span>
              <button onClick={() => act('set', { values: { nextAt: Math.max(s.nextAt, s.now) + hold } })}>Hold next batch {hold} min</button>
            </p>
          )}
          <p className="actions">
            <span>Send one truck every <b>{gap} min</b> (now {s.gap} min).</span>
            <button className="primary" disabled={gap === s.gap} onClick={() => act('set', { values: { gap } })}>{gap === s.gap ? 'Applied' : `Apply ${gap} min gap`}</button>
          </p>
        </>}
        <div className="scroll"><table>
          <thead><tr><th>Evidence</th><th>Figure</th></tr></thead>
          <tbody>
            <tr><td>Past average wait at this site ({DEVELOPER})</td><td>{history} min{history > 20 ? ', adds 2 min to gap' : ''}</td></tr>
            <tr><td>Longest gate wait in this pour</td><td>{worst ? `Truck ${worst.id}: ${worst.min} min` : 'No arrivals yet'}</td></tr>
            <tr><td>Pump cycle per truck</td><td>{PUMP_MIN} min</td></tr>
            <tr><td>Travel, {s.traffic} traffic</td><td>{trip} min, adds {SPREAD[s.traffic]} min to gap</td></tr>
          </tbody>
        </table></div>
        {s.pour !== 'done' && more && (
          <Advisor topic="dispatch" question="truck gap or hold" options={[...GAPS.map((n) => `send a truck every ${n} min`), HOLD]}
            facts={{
              pour: s.pour === 'on' ? 'running' : 'not started', trucksBatched: s.trucks.length, trucksTotal: BAYS.length, currentGapMin: s.gap,
              pumpMinPerTruck: PUMP_MIN, pumps: 'two; trucks 1 to 4 use pump 1, trucks 5 and 6 use pump 2', travelMin: trip, traffic: s.traffic, siteReady: s.siteReady,
              timeLimitMin: LIMIT, pastAverageSiteWaitMin: history, trucksAtGate: atGate.length, longestGateWaitMin: worst?.min ?? null,
              estimatedGateWaitForNextTruckMin: hold,
            }}
            apply={(choice) => {
              if (choice === HOLD) {
                const min = hold || 10
                return s.pour === 'on' && { label: `Hold next batch ${min} min`, run: () => act('set', { values: { nextAt: Math.max(s.nextAt, s.now) + min } }) }
              }
              const n = Number(choice.match(/\d+/)[0])
              return n !== s.gap && { label: `Apply ${n} min gap`, run: () => act('set', { values: { gap: n } }) }
            }} />
        )}
        {atGate.some((t) => !t.otpOk) && <button onClick={() => go('arrival')}>Check codes at the gate ({atGate.filter((t) => !t.otpOk).length})</button>}
        {s.log[0]?.text.startsWith('Cannot batch') && <p role="alert"><span className="badge red">Stopped</span> {s.log[0].text}. <button onClick={() => go('procurement')}>Buy material</button></p>}
      </div>

      <div className="card">
        <h3>Trucks, {clockText(from)} to {clockText(from + span)}</h3>
        <div className="legend">
          {STEPS.map(([key, name]) => <span key={key} className="dispatch-key"><i className={`dispatch-${key}`} />{name}</span>)}
          <span className="dispatch-key"><em />{LIMIT} min limit</span>
        </div>
        <ol className="dispatch-rows">
          {BAYS.map((bay, i) => {
            const t = s.trucks[i]
            const p = planned[i]
            const took = t ? (t.pouredAt ?? s.now) - t.batchedAt : p[4] - p[0]
            const tone = took > LIMIT ? 'red' : took > LIMIT - 20 ? 'amber' : t?.status === 'done' ? 'green' : 'grey'
            return (
              <li key={bay}>
                <p><b>Truck {i + 1}</b> bay {bay}, pump {pumpOf(bay)}, batch {clockText(p[0])}
                  <span className={`badge ${tone}`}>{t ? (took > LIMIT ? 'Over limit: ' : '') : 'Plan: '}{took} of {LIMIT} min</span></p>
                <Bar marks={p} from={from} span={span} label="Plan" />
                {t && <Bar marks={real[i]} from={from} span={span} label="Actual" />}
                <small>Plan: {figures(p)} min{t && <><br />Actual: {figures(real[i])} min</>}</small>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
