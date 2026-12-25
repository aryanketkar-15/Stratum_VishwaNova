// Shell for the live process: stage rail, clock controls, the page for the chosen stage, and the log.
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Guard } from '../ui'
import { act, BAYS, clearStuck, clockText, getLife, getStuck, logFor, money, over, shortfall, skipTo, stagesFor, subscribe, SUPPLIERS } from './store'
import './life.css'

// each file in pages/ is one screen, downloaded only when opened
const PAGES = Object.fromEntries(Object.entries(import.meta.glob('./pages/*.jsx'))
  .map(([path, load]) => [path.slice(8, -4), lazy(load)]))

const count = (s, f) => s.trucks.filter(f).length
// the one live figure under each stage name, so the rail shows where the pour is
const VALUE = {
  supplier: (s) => SUPPLIERS.find((x) => x.id === s.supplier)?.name.split(' ')[0],
  order: (s) => ({ sent: 'Awaiting RMC', accepted: 'Accepted', declined: 'Declined' })[s.order],
  materials: (s) => s.order === 'accepted' && (Object.values(shortfall(s)).some(Boolean) ? 'Short' : 'Covered'),
  procurement: (s) => s.purchases.length && `${s.purchases.filter((p) => p.received).length}/${s.purchases.length} received`,
  dispatch: (s) => ({ on: `Every ${s.gap} min`, done: 'Finished' })[s.pour],
  batching: (s) => s.trucks.length && `${s.trucks.length}/${BAYS.length} batched`,
  quality: (s) => s.trucks.length && `${count(s, (t) => t.water)} watered`,
  transit: (s) => s.trucks.length && `${count(s, (t) => t.status === 'transit')} on road`,
  arrival: (s) => s.trucks.length && `${count(s, (t) => t.status === 'gate')} at gate`,
  pumping: (s) => s.trucks.length && `${Math.round(s.trucks.reduce((n, t) => n + (t.status === 'done' ? 6 : t.status === 'pumping' ? t.progress * 6 : 0), 0) * 10) / 10} m³ placed`,
  lab: (s) => count(s, (t) => t.cube28 != null) && `${count(s, (t) => t.cube28 >= 30)}/${s.trucks.length} pass`,
  billing: (s) => s.pour === 'done' && `${count(s, (t) => money(s, t) === 'held')} held`,
}

const Page = ({ id, ...props }) => {
  const Screen = PAGES[id]
  if (!Screen) return <p className="muted card">This screen is not built yet.</p>
  return <Guard key={id}><Suspense fallback={<div className="skeleton" />}><Screen {...props} /></Suspense></Guard>
}

function Controls({ s }) {
  const stuck = useSyncExternalStore(subscribe, getStuck)
  return (
    <>
    <div className="life-controls" role="group" aria-label="Simulation clock">
      <span className="life-clock code">{clockText(s.now)}</span>
      <button className="primary" aria-pressed={s.running} disabled={over(s) && !s.running} onClick={() => act('set', { values: { running: !s.running } })}>{s.running ? 'Pause' : 'Run clock'}</button>
      <label className="check"><input type="checkbox" checked={s.auto} onChange={(e) => act('set', { values: { auto: e.target.checked, running: e.target.checked || s.running } })} /> Drive itself</label>
      <label>Speed<select value={s.speed} onChange={(e) => act('set', { values: { speed: Number(e.target.value) } })}>
        <option value={1}>1 min/s</option><option value={2}>2 min/s</option><option value={6}>6 min/s</option>
      </select></label>
      <button onClick={() => act('reset')}>Start over</button>
    </div>
    {stuck && <p className="banner amber" role="status">{stuck}</p>}
    </>
  )
}

function Log({ log }) {
  const [who, setWho] = useState('All')
  const actors = ['All', ...new Set(log.map((e) => e.who))]
  const shown = log.filter((e) => who === 'All' || e.who === who).slice(0, 60)
  return (
    <aside className="life-log" aria-label="Activity log">
      <div className="life-log-head"><h3>Activity log</h3><select aria-label="Show entries from" value={who} onChange={(e) => setWho(e.target.value)}>{actors.map((a) => <option key={a}>{a}</option>)}</select></div>
      {shown.length === 0 && <p className="muted">Nothing recorded yet.</p>}
      <ol>{shown.map((e) => <li key={e.n} className={e.tone}><time className="code">{clockText(e.at)}</time><b>{e.who}</b><p>{e.text}</p></li>)}</ol>
    </aside>
  )
}

// the open stage is in the address (#process/lab), so Back and Reload work
const go = (id) => { location.hash = `process/${id}` }

export default function Life({ view, role, stage: asked }) {
  const s = useSyncExternalStore(subscribe, getLife)
  const body = useRef(null)
  const shown = useRef(null)
  const stage = asked || sessionStorage.getItem('stage')
  const party = role === 'plant' ? 'rmc' : 'developer'
  const stages = stagesFor(party)
  const decider = ['builder', 'qa'].includes(role) // the same rule as the server
  // a stage saved by the other role may not exist for this one
  const current = stages.some(([id]) => id === stage) ? stage : 'overview'
  const index = stages.findIndex(([id]) => id === current)
  useEffect(() => {
    clearStuck()
    if (view === 'rmc') return
    if (!asked) location.replace(`#process/${current}`) // plain #process reopens the last stage
    sessionStorage.setItem('stage', current)
    window.scrollTo(0, 0)
    // the button that led here may be gone; keep the keyboard on the page
    if (shown.current && shown.current !== current && document.activeElement === document.body) body.current.focus({ preventScroll: true })
    shown.current = current
  }, [current, asked, view])

  if (view === 'rmc') return (
    <div className="life">
      <Controls s={s} />
      <Page id="rmc" s={s} act={act} party="rmc" go={go} />
    </div>
  )

  return (
    <div className="life">
      <Controls s={s} />
      {current !== 'overview' && <nav className="life-rail" aria-label="Process stages">
        <button aria-current={current === 'overview' ? 'step' : undefined} onClick={() => go('overview')}><b>0</b><span>Whole journey</span></button>
        {stages.map(([id, name, owner], i) => (
          <button key={id} aria-current={current === id ? 'step' : undefined} onClick={() => go(id)}><b>{i + 1}</b><span>{name}</span><small>{VALUE[id](s) || owner}</small></button>
        ))}
      </nav>}
      <div className="life-body">
        <div>
          <div key={`${current} ${s.run}`} className="view life-view" ref={body} tabIndex={-1}>
            <Page id={current} s={s} act={act} party={party} decider={decider} go={go} />
          </div>
          {current !== 'overview' && (
            <div className="life-next">
              <button disabled={index <= 0} onClick={() => go(stages[index - 1][0])}>Previous stage</button>
              <button onClick={() => skipTo(current)}>Fill in up to here</button>
              <button className="primary" disabled={index === stages.length - 1} onClick={() => go(stages[index + 1][0])}>Next stage</button>
            </div>
          )}
        </div>
        <Log key={s.run} log={logFor(party, s.log)} />
      </div>
    </div>
  )
}
