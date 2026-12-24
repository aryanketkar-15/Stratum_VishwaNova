import { lazy, Suspense, useEffect, useState } from 'react'
import { api, clock, rupees, STATUS, useLive } from './api'
import { ConfirmButton, Modal } from './Dialog'
import Journey from './Journey'
import { Alerts, Disputes, Labels, Orders, Payments, Settings, Suppliers, Trucks } from './Pages'
import { Badge, ErrorText, Totals, useAction } from './ui'

const Life = lazy(() => import('./life/Life'))

const Skeleton = ({ label }) => (
  <div aria-busy="true" role="status">
    <span className="sr-only">{label}</span>
    {[1, 2, 3].map((n) => <div key={n} className="skeleton" />)}
  </div>
)

function Table({ head, rows, empty, action }) {
  if (!rows.length) return <div><p className="muted">{empty}</p>{action}</div>
  return (
    <div className="scroll"><table>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows}</tbody>
    </table></div>
  )
}

const timeCell = (l) => l.risk
  ? <span className={`badge ${l.risk === 'over' ? 'red' : l.risk === 'soon' ? 'amber' : 'grey'}`}>{l.age_min} / {l.po.time_limit_min} min</span>
  : `${l.age_min} min`

// the one thing that needs a person now, with the way to act on it
function Attention({ loads, open }) {
  const by = (...statuses) => loads.find((l) => statuses.includes(l.status))
  const failed = by('review'), held = by('held'), late = loads.find((l) => l.risk === 'over'), weak = by('retest', 'warning'), waiting = by('arrived')
  const [load, text, tone] =
    failed ? [failed, `${failed.truck} failed its 28-day test. Confirm or release the hold.`, 'red']
      : late ? [late, `${late.truck} is ${late.age_min} min old, past the ${late.po.time_limit_min} min limit.`, 'red']
        : weak ? [weak, `${weak.truck} has a weak or unclear cube result.`, 'amber']
          : held ? [held, `Payment for ${held.truck} is on hold.`, 'red']
            : waiting ? [waiting, `${waiting.truck} is waiting at the gate.`, 'blue'] : []
  if (!load) return <p className="attention green">Nothing needs you right now.</p>
  return <div className={`attention ${tone}`}><p>{text}</p><button onClick={() => open(load.id)}>Open truck record</button></div>
}

function PourMap({ state, open, go }) {
  // one map per floor: default to the floor of the newest truck
  const projects = [...new Set(state.loads.map((l) => l.po.project))]
  const [chosen, setChosen] = useState('')
  const project = projects.includes(chosen) ? chosen : projects.at(-1)
  const here = state.loads.filter((l) => l.po.project === project)
  const bays = state.bays.map((bay) => {
    const [top, ...rest] = here.filter((l) => l.bay === bay).sort((a, b) => STATUS[b.status][2] - STATUS[a.status][2])
    return { bay, load: top, more: rest.length, tone: top ? STATUS[top.status][1] : 'grey' }
  })
  const coming = state.loads.filter((l) => !l.check && !l.rejected)
  return (
    <>
      <Attention loads={state.loads} open={open} />
      {state.totals && <Totals totals={state.totals} />}
      <h2>{project || 'Pour zones'}</h2>
      {projects.length > 1 && <label>Floor<select value={project} onChange={(e) => setChosen(e.target.value)}>{projects.map((p) => <option key={p}>{p}</option>)}</select></label>}
      <Journey bays={bays} loads={here} totals={state.totals} open={open} />
      <section className="card"><h2>Trucks not yet poured</h2>
        {coming.length
          ? <ul className="coming">{coming.map((l) => <li key={l.id}><button className="link code" onClick={() => open(l.id)}>{l.truck}</button><span>{l.age_min} of {l.po.time_limit_min} min{l.risk === 'over' ? ', overdue' : l.risk === 'soon' ? ', due soon' : ''}</span><Badge status={l.status} /></li>)}</ul>
          : <p className="muted">Every truck has been checked at site.</p>}
        <button onClick={() => go('trucks')}>See all trucks</button>
      </section>
    </>
  )
}

function Chart({ forensics }) {
  const max = Math.max(forensics.fck, ...forensics.cohort.map((c) => c.avg)) * 1.1
  return (
    <figure>
      <div className="chart" role="img" aria-label={`Strength in MPa, target ${forensics.fck}: ${forensics.cohort.map((c) => `truck ${c.truck}, ${c.avg}`).join('; ')}`}>
        <div className="target" style={{ bottom: `${(forensics.fck / max) * 100}%` }}><span>target {forensics.fck}</span></div>
        {forensics.cohort.map((c) => (
          <div key={c.id} className="bar">
            <span>{c.avg}</span>
            <div className={c.avg >= forensics.fck ? 'green' : 'red'} style={{ height: `${(c.avg / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="labels" aria-hidden="true">{forensics.cohort.map((c) => <span key={c.id}>{c.truck.slice(-4)}</span>)}</div>
      <figcaption>28-day strength (MPa) against comparable trucks</figcaption>
    </figure>
  )
}

const EVENT_NAMES = {
  batched: 'Mixed at plant', plant_exit: 'Left plant', site_arrival: 'Reached site gate', site_check: 'Accepted and poured',
  rejected: 'Refused at site', cube: 'Cube result', confirm_hold: 'Hold confirmed', plant_reply: 'Plant replied', resolve: 'Dispute closed',
}

function detail(e) {
  const d = e.data
  if (e.type === 'site_check') return `bay ${d.bay}, slump ${d.slump_mm} mm, water ${d.water_l} L`
  if (e.type === 'cube') return `${d.age} days: ${d.readings.join(', ')} MPa${d.sample_of ? ` (sample from ${d.sample_of})` : ''}`
  if (e.type === 'resolve') return `${d.release ? 'Released' : 'Kept on hold'}: ${d.note}`
  return d.note || d.reason || ''
}

function Drawer({ id, role, version, close, refresh }) {
  const [load, setLoad] = useState(null)
  const [note, setNote] = useState('')
  const [tamper, setTamper] = useState(null)
  const [loadError, setLoadError] = useState('')
  const fetchLoad = () => api(`/loads/${id}`).then((l) => { setLoad(l); setLoadError('') }).catch((e) => setLoadError(e.message))
  const { error, busy, run } = useAction(async () => { setNote(''); await fetchLoad(); await refresh() })
  useEffect(() => { fetchLoad() }, [id, version])
  const act = (type, data) => run(() => api(`/loads/${id}/events`, { method: 'POST', body: { type, data } }))
  const decider = role === 'qa' || role === 'builder'
  const canConfirm = load && decider && ['review', 'held'].includes(load.status) && !load.confirmed && !load.resolution
  const canResolve = load && decider && (['review', 'held'].includes(load.status) || (load.over_po && load.status === 'safe'))
  const canReply = load && role === 'plant' && ['review', 'held'].includes(load.status)

  return (
    <Modal className="drawer" aria-label="Truck record" onClose={close}>
      <button className="close" onClick={(e) => e.currentTarget.closest('dialog').close()}>Close</button>
      <ErrorText text={loadError} />
      {!load ? !loadError && <Skeleton label="Loading truck record" /> : (
        <>
          <h2><span className="code">{load.truck}</span> <Badge status={load.status} /></h2>
          <p className="muted"><span className="code">{load.id}</span> · {load.plant} · {load.grade} · {load.volume_m3} m³ · lot {load.lot}{load.bay && ` · bay ${load.bay}`}</p>
          {load.amount && <p><strong>{rupees(load.amount.total)}</strong> <span className="muted">concrete {rupees(load.amount.concrete)}, pump {rupees(load.amount.pump)}, waiting {rupees(load.amount.waiting)}</span></p>}

          {load.forensics && (
            <section className="card">
              <h3>Suspected cause <span className="badge grey">confidence: {load.forensics.confidence}</span></h3>
              <p>{load.forensics.text}</p>
              <Chart forensics={load.forensics} />
              <p><strong>Next step:</strong> {load.forensics.next_step}</p>
              <p className="muted">This is evidence for a person to judge, not proof.</p>
            </section>
          )}
          {load.findings.length > 0 && (
            <section className="card"><h3>What was recorded</h3>
              <ul>{load.findings.map((f, i) => <li key={i}>{f.text} <span className="badge grey">{f.source === 'machine' ? 'machine' : 'declared'}</span></li>)}</ul>
            </section>
          )}
          {(canConfirm || canResolve || canReply) && (
            <section className="card">
              <h3>{canReply ? 'Reply with evidence' : 'Decide'}</h3>
              <label>Note<textarea value={note} onChange={(e) => setNote(e.target.value)} aria-describedby="note-help" /></label>
              <p id="note-help" className="muted">Write at least 3 characters to enable the buttons.</p>
              <div className="actions">
                {canReply && <button disabled={busy || note.trim().length < 3} onClick={() => act('plant_reply', { note })}>Send reply</button>}
                {canConfirm && <ConfirmButton className="danger" disabled={busy || note.trim().length < 3} question={`Hold ${rupees(load.amount.total)} for truck ${load.truck}?`} yes="Confirm hold" onConfirm={() => act('confirm_hold', { note })}>Confirm hold</ConfirmButton>}
                {canResolve && <ConfirmButton className="primary" disabled={busy || note.trim().length < 3} question={`Release ${rupees(load.amount.total)} for truck ${load.truck}? This closes the dispute.`} yes="Release payment" onConfirm={() => act('resolve', { release: true, note })}>Release payment</ConfirmButton>}
                {canResolve && load.confirmed && <button disabled={busy || note.trim().length < 3} onClick={() => act('resolve', { release: false, note })}>Close, keep held</button>}
              </div>
              <ErrorText text={error} />
            </section>
          )}

          <section className="card">
            <h3>History</h3>
            <p className={load.ledger.ok ? 'ok' : 'error'}>{load.ledger.ok ? 'Record verified: no changes since entry' : `COMPROMISED: ${load.ledger.reason}`}</p>
            <ol className="timeline">
              {load.timeline.map((e) => (
                <li key={e.hash}>
                  <strong>{EVENT_NAMES[e.type]}</strong> <span className="muted">{clock(e.device_ts || e.ts)} · {e.actor}{e.source === 'machine' ? ' (machine)' : ''}{e.device_ts && e.source === 'human' ? ' · saved offline' : ''}</span>
                  <div>{detail(e)}</div>
                  {e.data.photo && <img className="preview" src={e.data.photo} alt={`Photo for ${EVENT_NAMES[e.type]}`} />}
                  <code title={e.hash}>{e.hash.slice(0, 16)}</code>
                </li>
              ))}
            </ol>
            {decider && <button disabled={busy} onClick={() => run(async () => setTamper(await api(`/loads/${id}/tamper-test`, { method: 'POST' })))}>Test tamper protection</button>}
            {tamper && (
              <div className={`banner ${tamper.tampered.ok ? 'amber' : 'red'}`} role="status">
                On a copy, changed {tamper.field} from {tamper.from} to {tamper.to}: {tamper.tampered.ok ? 'not detected' : `COMPROMISED, ${tamper.tampered.reason}`}. The real record is untouched.
              </div>
            )}
          </section>
        </>
      )}
    </Modal>
  )
}

export default function Dashboard({ role, signOut }) {
  const { state, error, offline, refresh } = useLive()
  const [tab, setTab] = useState(location.hash.slice(1) || 'map')
  const [selected, setSelected] = useState(null)
  const tabs = {
    map: 'Pour map', process: 'Live process', ...(role === 'plant' && { rmcdesk: 'RMC desk' }), trucks: 'Trucks', payments: 'Payments', disputes: 'Disputes', suppliers: 'Suppliers',
    ...(['builder', 'plant'].includes(role) && { orders: 'Orders' }), labels: 'QR labels', alerts: 'Alerts', settings: 'Settings',
  }
  const go = (t) => { setTab(t); location.hash = t }
  const current = tabs[tab] ? tab : 'map'
  useEffect(() => {
    const sync = () => setTab(location.hash.slice(1) || 'map')
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => { document.title = `${tabs[current]} · Stratum` }, [current])

  if (!state?.totals) {
    return <main>{error || offline ? <p role="alert">{error || 'No connection. Retrying...'}</p> : <Skeleton label="Loading dashboard" />}<button onClick={signOut}>Sign out</button></main>
  }
  return (
    <>
      <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content').focus() }}>Skip to content</a>
      <header className="top">
        <strong>Stratum</strong>
        <nav aria-label="Sections">{Object.entries(tabs).map(([k, v]) => <button key={k} aria-current={current === k ? 'page' : undefined} onClick={() => go(k)}>{v}</button>)}</nav>
        <span>{state.me.username}{state.demo && <span className="badge amber">demo data</span>}</span>
        <button onClick={signOut}>Sign out</button>
      </header>
      {(offline || error) && <div className="banner amber">{error || 'No connection. Showing the last data received.'}</div>}
      <main id="content" tabIndex={-1}>
        <h1 className="sr-only">{tabs[current]}</h1>
        <div key={current} className="view">
        {current === 'map' && <PourMap state={state} open={setSelected} go={go} />}
        {(current === 'process' || current === 'rmcdesk') && <Suspense fallback={<Skeleton label="Loading" />}><Life view={current === 'rmcdesk' ? 'rmc' : 'process'} role={role} /></Suspense>}
        {current === 'trucks' && <Trucks loads={state.loads} open={setSelected} go={go} canImport={['builder', 'plant'].includes(role)} />}
        {current === 'payments' && <Payments state={state} open={setSelected} role={role} />}
        {current === 'disputes' && <Disputes state={state} open={setSelected} go={go} />}
        {current === 'suppliers' && <Suppliers rows={state.scorecard} />}
        {current === 'orders' && <Orders state={state} role={role} refresh={refresh} />}
        {current === 'labels' && <Labels loads={state.loads} />}
        {current === 'alerts' && <Alerts state={state} open={setSelected} />}
        {current === 'settings' && <Settings state={state} role={role} refresh={refresh} />}
        </div>
      </main>
      {selected && <Drawer key={selected} id={selected} role={role} version={state.server_time} close={() => setSelected(null)} refresh={refresh} />}
    </>
  )
}
