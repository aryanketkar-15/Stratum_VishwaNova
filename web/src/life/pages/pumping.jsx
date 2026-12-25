import { useEffect, useRef, useState } from 'react'
import { BAYS, LIMIT, TRUCK_M3, WATER_MAX, age, skipTo, strength } from '../store'
import { createScene } from '../parts/pumping-scene'
import './pumping.css'

const pumpOf = (bay) => (bay.startsWith('C') ? 'P2' : 'P1')
const STATUS = { batching: 'Batching', transit: 'On road', gate: 'At gate', pumping: 'Pumping', done: 'Filled' }
const level = (t) => (t?.status === 'done' ? 1 : t?.status === 'pumping' ? t.progress : 0)
const m3 = (t) => (level(t) * TRUCK_M3).toFixed(1)
// estimate without the simulated lab scatter, which nobody on site can know
const estimate = (s, t, extra) => strength(s, { ...t, water: t.water + extra, scatter: 0 })
const ratio = (t, extra) => ((t.actual.water + t.water + extra) / t.actual.cement).toFixed(2)

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

function Water({ s, act, pumping }) {
  const [id, setId] = useState(null)
  const [litres, setLitres] = useState('10')
  const [asked, setAsked] = useState(null) // {id, litres} waiting for confirmation
  const t = pumping.find((x) => x.id === id) ?? pumping[0]
  if (!t) return <div className="card"><h3>Add water at pump</h3><p className="muted">No truck is being pumped right now.</p></div>

  const n = Number(litres)
  const left = WATER_MAX - t.water
  const valid = Number.isInteger(n) && n >= 1 && n <= left
  const confirming = asked && asked.id === t.id && asked.litres === n
  const after = valid ? estimate(s, t, n) : null
  return (
    <form className="card pumping-water" onSubmit={(e) => { e.preventDefault(); if (valid) setAsked({ id: t.id, litres: n }) }}>
      <h3>Add water at pump</h3>
      <label>Truck
        <select value={t.id} onChange={(e) => { setId(Number(e.target.value)); setAsked(null) }}>
          {pumping.map((x) => <option key={x.id} value={x.id}>Truck {x.id}, pump {x.pump}, bay {x.bay}</option>)}
        </select>
      </label>
      <label>Water to add (L)
        <input type="number" min="1" max={left} step="1" inputMode="numeric" value={litres} onChange={(e) => { setLitres(e.target.value); setAsked(null) }} />
      </label>
      {valid ? (
        <p aria-live="polite">
          Estimated 28-day strength: <b>{estimate(s, t, 0)} MPa</b> now, <b>{after} MPa</b> after. Target 30 MPa
          <span className={`badge ${after >= 30 ? 'green' : 'red'}`}>{after >= 30 ? 'Above target' : 'Below target'}</span>
          <br /><small>Water/cement ratio {ratio(t, 0)} to {ratio(t, n)}. Estimate only; cube tests decide.</small>
        </p>
      ) : <p className="error">{left < 1 ? `Truck ${t.id} already has the ${WATER_MAX} L maximum.` : `Enter whole litres from 1 to ${left}. The maximum for one truck is ${WATER_MAX} L in total.`}</p>}
      {confirming ? (
        <div className="actions" role="group" aria-label="Confirm water addition">
          <button type="button" className="danger" autoFocus onClick={() => { act('addWater', { id: t.id, litres: n }); setAsked(null) }}>Confirm: add {n} L to truck {t.id}</button>
          <button type="button" onClick={() => setAsked(null)}>Cancel</button>
        </div>
      ) : <button className="primary" disabled={!valid}>Add water</button>}
    </form>
  )
}

export default function Pumping({ s, act, go }) {
  const [picked, setPicked] = useState(null)
  const [labels, setLabels] = useState(null)
  const [failed, setFailed] = useState(false)
  const host = useRef(null)
  const scene = useRef(null)
  const reduced = useReducedMotion()

  const byBay = Object.fromEntries(s.trucks.map((t) => [t.bay, t]))
  const pumping = s.trucks.filter((t) => t.status === 'pumping')
  const selected = picked ?? pumping[0]?.bay ?? BAYS[0]
  const sel = byBay[selected]
  const placed = s.trucks.reduce((a, t) => a + level(t) * TRUCK_M3, 0)
  const gate = s.trucks.filter((t) => t.status === 'gate')

  useEffect(() => {
    try {
      scene.current = createScene(host.current, { onPick: setPicked, onLayout: setLabels })
    } catch {
      setFailed(true) // no WebGL: buttons and table below still work
    }
    return () => { scene.current?.dispose(); scene.current = null }
  }, [])
  useEffect(() => {
    scene.current?.update({
      levels: Object.fromEntries(BAYS.map((b) => [b, level(byBay[b])])),
      active: Object.fromEntries(['P1', 'P2'].map((p) => [p, pumping.find((t) => t.pump === p)?.bay ?? null])),
      selected, running: s.running, reduced,
    })
  })

  const place = (key) => (labels && !failed ? { left: labels[key][0], top: labels[key][1] } : { display: 'none' })
  return (
    <>
      <header className="head">
        <div><h2>Pump to slab</h2><p>{placed.toFixed(1)} of {BAYS.length * TRUCK_M3} m³ placed. {pumping.length ? pumping.map((t) => `${t.pump} filling ${t.bay}`).join(', ') : 'Pumps idle'}.</p></div>
        {s.pour !== 'done' && !pumping.length && (gate.length
          ? <button className="primary" onClick={() => go('arrival')}>{gate.length} at gate: check arrival</button>
          : <button className="primary" disabled={s.order === 'declined'} onClick={() => skipTo('pumping')}>Run up to pumping</button>)}
      </header>
      {!s.trucks.length && <p className="card muted">No truck has been batched yet. The floor is empty.</p>}

      <div className="card">
        <div className="pumping-view" ref={host}>
          {['P1', 'P2'].map((p) => <span key={p} className="pumping-label" style={place(p)}>{p}</span>)}
          {BAYS.map((b) => (
            <button key={b} type="button" className="pumping-label" style={place(b)} aria-pressed={selected === b} onClick={() => setPicked(b)}>
              {b} {Math.round(level(byBay[b]) * 100)}%
            </button>
          ))}
        </div>
        {failed && <p className="muted">3D view is not available on this device.</p>}
      </div>

      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="card" aria-live="polite">
          <h3>Bay {selected}</h3>
          <div className="metric"><span>Pump</span><b>{pumpOf(selected)}</b></div>
          <div className="metric"><span>Truck</span><b>{sel ? `${sel.id} (${sel.reg})` : 'Not batched'}</b></div>
          <div className="metric"><span>Status</span><b>{sel ? STATUS[sel.status] : 'Empty'}</b></div>
          <div className="metric"><span>Concrete placed</span><b>{m3(sel)} m³</b></div>
          <div className="metric">
            <span>Level</span><b>{Math.round(level(sel) * 100)}%</b>
            <span className="meter" aria-hidden="true"><i className="blue" style={{ width: `${level(sel) * 100}%`, animation: 'none' }} /></span>
          </div>
          <div className="metric"><span>Water added on site</span><b>{sel?.water ?? 0} L</b></div>
          {sel && <div className="metric"><span>Since mixing</span><b>{age(s, sel)} of {LIMIT} min{age(s, sel) > LIMIT && <span className="badge red">Over limit</span>}</b></div>}
        </div>
        <Water s={s} act={act} pumping={pumping} />
      </div>

      <div className="card">
        <div className="scroll">
          <table>
            <thead><tr><th>Bay</th><th>Pump</th><th>Truck</th><th>Status</th><th>Water added</th><th>Placed</th></tr></thead>
            <tbody>
              {BAYS.map((b) => {
                const t = byBay[b]
                return (
                  <tr key={b} className={selected === b ? 'pumping-on' : undefined}>
                    <td><button type="button" className="link" aria-label={`Show bay ${b}`} onClick={() => setPicked(b)}>{b}</button></td>
                    <td>{pumpOf(b)}</td><td>{t?.id ?? '-'}</td><td>{t ? STATUS[t.status] : 'Empty'}</td><td>{t?.water ?? 0} L</td><td>{m3(t)} m³</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
