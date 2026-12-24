import { useEffect, useRef, useState } from 'react'
import { clockText, MATERIALS, skipTo } from '../store'
import { createScene, VIEW_NAMES } from '../parts/batching-scene'
import './batching.css'

const LIMIT_PCT = 2
const PARTS = { cement: 'Cement silos', sand: 'Sand bin', aggregate: 'Aggregate bin', water: 'Water tank', admixture: 'Admixture tank', conveyor: 'Conveyor', mixer: 'Mixer', truck: 'Truck' }
const NAME = { cement: 'Cement', water: 'Water', sand: 'Sand', aggregate: 'Aggregate', admixture: 'Admixture' }
const kg = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 })
const dev = (target, actual) => ((actual - target) / target) * 100
const off = (t) => MATERIALS.filter((m) => Math.abs(dev(t.target[m], t.actual[m])) > LIMIT_PCT)
const sum = (trucks, key, m) => trucks.reduce((a, t) => a + t[key][m], 0)

function Deviation({ target, actual }) {
  const d = dev(target, actual)
  const over = Math.abs(d) > LIMIT_PCT
  return <span className={over ? 'badge red' : 'muted'}>{d > 0 ? '+' : ''}{d.toFixed(1)}%{over ? ' over limit' : ''}</span>
}

export default function Batching({ s }) {
  const host = useRef(null)
  const scene = useRef(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState(null)
  const [truckId, setTruckId] = useState(null) // null follows the latest truck

  const current = s.trucks.find((t) => t.status === 'batching')
  const last = s.trucks.at(-1)
  const shown = s.trucks.find((t) => t.id === truckId) ?? last

  useEffect(() => {
    try { scene.current = createScene(host.current, setPicked) } catch { setFailed(true) }
    return () => { scene.current?.dispose(); scene.current = null }
  }, [])
  useEffect(() => {
    scene.current?.update({ stock: s.stock, batching: !!current, waiting: s.trucks.length === 0, clock: s.running })
  }, [s.stock, s.running, s.trucks.length, current])
  useEffect(() => { scene.current?.select(picked) }, [picked])

  const figures = (id) => {
    if (MATERIALS.includes(id)) return [
      ['In store', `${kg(s.stock[id])} kg`],
      ['Used today', `${kg(sum(s.trucks, 'actual', id))} kg`],
      ['Target per truck', last ? `${kg(last.target[id])} kg` : 'No truck yet'],
    ]
    if (id === 'truck') return last ? [['Truck', `${last.id}, ${last.reg}`], ['Status', last.status], ['Bay', last.bay], ['Batched at', clockText(last.batchedAt)]] : [['Status', 'Waiting for first batch']]
    const load = current ?? last
    if (!load) return [['Status', 'Idle']]
    const total = (key) => `${kg(MATERIALS.reduce((a, m) => a + load[key][m], 0))} kg`
    if (id === 'conveyor') return [['Sand, truck ' + load.id, `${kg(load.actual.sand)} kg`], ['Aggregate, truck ' + load.id, `${kg(load.actual.aggregate)} kg`], ['Status', current ? 'Feeding' : 'Idle']]
    return [['Status', current ? `Mixing truck ${current.id}` : 'Idle'], ['Target mass', total('target')], ['Actual mass', total('actual')]]
  }

  return (
    <>
      <div className="head">
        <div>
          <h2>Batching</h2>
          <p role="status">{current ? `Loading truck ${current.id} (${current.reg})${s.running ? '' : ', clock paused'}` : last ? `${s.trucks.length} batched, plant idle` : 'No truck batched yet'}</p>
        </div>
        {!last && <button className="primary" disabled={s.order === 'declined'} onClick={() => skipTo('batching')}>{s.order === 'declined' ? 'Order declined' : 'Batch first truck'}</button>}
      </div>

      <div className="batching-layout">
        <div>
          <div className="card batching-view">
            {failed
              ? <p role="alert">3D view needs WebGL, which this browser has turned off. All figures are listed here.</p>
              : (
                <div className="chips" role="group" aria-label="Camera">
                  {VIEW_NAMES.map((n) => <button key={n} onClick={() => scene.current?.view(n)}>{n}</button>)}
                </div>
              )}
            <div ref={host} className="batching-canvas" hidden={failed} />
            {!failed && <p className="muted">Drag to turn. Click a part for its figures.</p>}
          </div>
          <div className="card">
            <div className="chips" role="group" aria-label="Plant parts">
              {Object.entries(PARTS).map(([id, name]) => <button key={id} aria-pressed={picked === id} onClick={() => setPicked(picked === id ? null : id)}>{name}</button>)}
            </div>
            {picked
              ? <dl className="batching-figures" aria-live="polite">{figures(picked).map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
              : <p className="muted">No part selected.</p>}
          </div>
        </div>

        <div>
          <div className="card">
            <h3>Target and actual per truck</h3>
            {!shown ? <p className="muted">Appears when the first truck is batched.</p> : (
              <>
                <div className="chips" role="group" aria-label="Truck">
                  {s.trucks.map((t) => (
                    <button key={t.id} aria-pressed={t === shown} onClick={() => setTruckId(t === last ? null : t.id)}>
                      Truck {t.id}{off(t).length > 0 && <span className="badge red">{off(t).length} off</span>}
                    </button>
                  ))}
                </div>
                <p className="muted">{shown.reg}, bay {shown.bay}, batched {clockText(shown.batchedAt)}. Limit ±{LIMIT_PCT}%.</p>
                <div className="scroll">
                  <table>
                    <thead><tr><th>Material</th><th>Target kg</th><th>Actual kg</th><th>Deviation</th></tr></thead>
                    <tbody>{MATERIALS.map((m) => (
                      <tr key={m}><td>{NAME[m]}</td><td>{kg(shown.target[m])}</td><td>{kg(shown.actual[m])}</td><td><Deviation target={shown.target[m]} actual={shown.actual[m]} /></td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </div>
          <div className="card">
            <h3>Totals used, {s.trucks.length} {s.trucks.length === 1 ? 'truck' : 'trucks'}</h3>
            <div className="scroll">
              <table>
                <thead><tr><th>Material</th><th>Used kg</th><th>Against target</th><th>Left kg</th></tr></thead>
                <tbody>{MATERIALS.map((m) => (
                  <tr key={m}>
                    <td>{NAME[m]}</td><td>{kg(sum(s.trucks, 'actual', m))}</td>
                    <td>{s.trucks.length ? <Deviation target={sum(s.trucks, 'target', m)} actual={sum(s.trucks, 'actual', m)} /> : <span className="muted">none yet</span>}</td>
                    <td>{kg(s.stock[m])}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
