import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { api, clock, rupees, STATUS, useLive } from './api'

const Badge = ({ status }) => <span className={`badge ${STATUS[status][1]}`}>{STATUS[status][0]}</span>

// run an action, show its error instead of losing it
function useAction(after) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn(); await after?.() } catch (e) { setError(e.message || 'No connection') }
    setBusy(false)
  }
  return { error, busy, run }
}

const ErrorText = ({ text }) => text ? <p className="error" role="alert">{text}</p> : null

function Table({ head, rows, empty }) {
  if (!rows.length) return <p className="muted">{empty}</p>
  return (
    <div className="scroll"><table>
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows}</tbody>
    </table></div>
  )
}

const timeCell = (l) => l.risk
  ? <span className={`badge ${l.risk === 'over' ? 'red' : l.risk === 'soon' ? 'amber' : 'grey'}`}>{l.age_min} / {l.po.time_limit_min} min</span>
  : `${l.age_min} min`

function Loads({ loads, open, money }) {
  return <Table empty="No trucks yet." head={['Truck', 'Load', 'Plant', 'Bay', 'Mixed to pour', 'Status', ...(money ? ['Amount'] : [])]}
    rows={[...loads].reverse().map((l) => (
      <tr key={l.id}>
        <td><button className="link" onClick={() => open(l.id)}>{l.truck}</button></td>
        <td>{l.id}</td><td>{l.plant}</td><td>{l.bay || '-'}</td><td>{timeCell(l)}</td><td><Badge status={l.status} /></td>
        {money && <td>{rupees(l.amount.total)}{l.over_po && <span className="badge amber">over order</span>}</td>}
      </tr>
    ))} />
}

function Totals({ totals }) {
  return (
    <div className="totals">
      {[['Safe to pay', totals.payable, 'green'], ['Held', totals.held, 'red'], ['Waiting for test', totals.pending, 'blue']].map(([label, v, c]) => (
        <div key={label} className={`card ${c}`}><div>{label}</div><strong>{rupees(v)}</strong></div>
      ))}
    </div>
  )
}

function PourMap({ state, open }) {
  // one map per floor: default to the floor of the newest truck
  const projects = [...new Set(state.loads.map((l) => l.po.project))]
  const [chosen, setChosen] = useState('')
  const project = projects.includes(chosen) ? chosen : projects.at(-1)
  const worst = (bay) => state.loads.filter((l) => l.bay === bay && l.po.project === project).sort((a, b) => STATUS[b.status][2] - STATUS[a.status][2])
  const coming = state.loads.filter((l) => !l.check && !l.rejected)
  return (
    <>
      {state.totals && <Totals totals={state.totals} />}
      <section className="card">
        <h2>{project || 'Pour zones'}</h2>
        {projects.length > 1 && <label>Floor<select value={project} onChange={(e) => setChosen(e.target.value)}>{projects.map((p) => <option key={p}>{p}</option>)}</select></label>}
        <div className="map">
          {state.bays.map((bay) => {
            const here = worst(bay), top = here[0]
            return (
              <button key={bay} className={`bay ${top ? STATUS[top.status][1] : 'grey'}`} disabled={!top} onClick={() => open(top.id)}>
                <strong>{bay}</strong>
                <span>{top ? STATUS[top.status][0] : 'Not poured'}</span>
                <small>{top ? `${top.truck}${here.length > 1 ? ` +${here.length - 1} more` : ''}` : ''}</small>
              </button>
            )
          })}
        </div>
      </section>
      <section className="card"><h2>Trucks not yet poured</h2><Loads loads={coming} open={open} /></section>
    </>
  )
}

function Chart({ forensics }) {
  const max = Math.max(forensics.fck, ...forensics.cohort.map((c) => c.avg)) * 1.1
  return (
    <figure>
      <div className="chart">
        <div className="target" style={{ bottom: `${(forensics.fck / max) * 100}%` }}><span>target {forensics.fck}</span></div>
        {forensics.cohort.map((c) => (
          <div key={c.id} className="bar">
            <span>{c.avg}</span>
            <div className={c.avg >= forensics.fck ? 'green' : 'red'} style={{ height: `${(c.avg / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="labels">{forensics.cohort.map((c) => <span key={c.id}>{c.truck.slice(-4)}</span>)}</div>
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
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  const act = (type, data) => run(() => api(`/loads/${id}/events`, { method: 'POST', body: { type, data } }))
  const decider = role === 'qa' || role === 'builder'
  const canConfirm = load && decider && ['review', 'held'].includes(load.status) && !load.confirmed && !load.resolution
  const canResolve = load && decider && (['review', 'held'].includes(load.status) || (load.over_po && load.status === 'safe'))
  const canReply = load && role === 'plant' && ['review', 'held'].includes(load.status)

  return (
    <aside className="drawer" role="dialog" aria-label="Truck record">
      <button className="close" onClick={close}>Close</button>
      <ErrorText text={loadError} />
      {!load ? <p>Loading...</p> : (
        <>
          <h2>{load.truck} <Badge status={load.status} /></h2>
          <p className="muted">{load.id} · {load.plant} · {load.grade} · {load.volume_m3} m³ · lot {load.lot}{load.bay && ` · bay ${load.bay}`}</p>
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
              <label>Note<textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="At least 3 characters" /></label>
              <div className="actions">
                {canReply && <button disabled={busy || note.trim().length < 3} onClick={() => act('plant_reply', { note })}>Send reply</button>}
                {canConfirm && <button className="danger" disabled={busy || note.trim().length < 3} onClick={() => act('confirm_hold', { note })}>Confirm hold</button>}
                {canResolve && <button className="primary" disabled={busy || note.trim().length < 3} onClick={() => act('resolve', { release: true, note })}>Release payment</button>}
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
    </aside>
  )
}

function Payments({ state, open, role }) {
  const { error, busy, run } = useAction()
  const download = () => run(async () => {
    const url = URL.createObjectURL(await api('/tally.xml', { raw: true }))
    Object.assign(document.createElement('a'), { href: url, download: 'pour-to-payment-tally.xml' }).click()
    URL.revokeObjectURL(url)
  })
  return (
    <>
      <Totals totals={state.totals} />
      <section className="card">
        <h2>Bill by truck</h2>
        {['builder', 'accounts'].includes(role) && <button className="primary" disabled={busy} onClick={download}>Export safe payments to Tally</button>}
        <ErrorText text={error} />
        <Table empty="Nothing delivered yet." head={['Truck', 'Load', 'Status', 'Safe to pay', 'Held', 'Waiting']}
          rows={state.loads.filter((l) => l.check).map((l) => (
            <tr key={l.id}>
              <td><button className="link" onClick={() => open(l.id)}>{l.truck}</button></td><td>{l.id}</td><td><Badge status={l.status} /></td>
              <td>{rupees(l.split.payable)}</td><td>{rupees(l.split.held)}</td><td>{rupees(l.split.pending)}</td>
            </tr>
          ))} />
      </section>
    </>
  )
}

function Disputes({ state, open }) {
  const list = state.loads.filter((l) => ['review', 'held', 'retest', 'warning'].includes(l.status) || l.resolution || l.over_po)
  return (
    <section className="card">
      <h2>Disputes and warnings</h2>
      <Table empty="No disputes. Every tested load passed." head={['Truck', 'Bay', 'Status', 'Plant reply', 'Outcome']}
        rows={list.map((l) => (
          <tr key={l.id}>
            <td><button className="link" onClick={() => open(l.id)}>{l.truck}</button></td><td>{l.bay || '-'}</td><td><Badge status={l.status} /></td>
            <td>{l.replies.at(-1) || '-'}</td><td>{l.resolution ? l.resolution.note : l.over_po ? 'Over ordered volume' : 'Open'}</td>
          </tr>
        ))} />
    </section>
  )
}

function Suppliers({ rows }) {
  return (
    <section className="card">
      <h2>Supplier scorecard</h2>
      <Table empty="No deliveries yet." head={['Plant', 'Loads', 'Samples tested', 'Pass rate', 'Average gate wait', 'Late loads', 'Held']}
        rows={rows.map((r) => (
          <tr key={r.plant}>
            <td>{r.plant}</td><td>{r.loads}</td><td>{r.tested}</td><td>{r.pass_rate == null ? '-' : `${r.pass_rate}%`}</td>
            <td>{r.avg_wait_min == null ? '-' : `${r.avg_wait_min} min`}</td><td>{r.late}</td><td>{r.held}</td>
          </tr>
        ))} />
    </section>
  )
}

// [field, label, type, multiplier to stored unit]
const PO_FIELDS = [
  ['plant', 'Plant', 'text'], ['project', 'Project and floor', 'text'], ['grade', 'Grade', 'text'], ['fck', 'Target strength (MPa)', 'number'],
  ['rate_paise', 'Rate per m³ (₹)', 'number', 100], ['pump_rate_paise', 'Pump rate per hour (₹)', 'number', 100],
  ['wait_free_min', 'Free waiting (min)', 'number'], ['wait_rate_paise_per_hr', 'Waiting rate per hour (₹)', 'number', 100],
  ['time_limit_min', 'Time limit, mixing to pour (min)', 'number'], ['slump_min', 'Slump minimum (mm)', 'number'], ['slump_max', 'Slump maximum (mm)', 'number'],
  ['advance_pct', 'Advance at delivery (%)', 'number'], ['early_frac', '7-day warning below this fraction of target', 'number'], ['ordered_m3', 'Ordered volume (m³)', 'number'],
]
const PO_DEFAULT = { plant: '', project: '', grade: 'M30', fck: 30, rate_paise: 520000, pump_rate_paise: 150000, wait_free_min: 120,
  wait_rate_paise_per_hr: 60000, time_limit_min: 120, slump_min: 100, slump_max: 160, sampling: 'every', advance_pct: 0, early_frac: 0.65, ordered_m3: 100, archived: false }

function Orders({ state, role, refresh }) {
  const [id, setId] = useState('')
  const [po, setPo] = useState(PO_DEFAULT)
  const [csvPo, setCsvPo] = useState('')
  const [done, setDone] = useState('')
  const { error, busy, run } = useAction(refresh)
  const open = state.purchase_orders.filter((p) => !p.archived)

  function pick(value) {
    setId(value)
    const found = state.purchase_orders.find((p) => p.id === value)
    if (found) { const { id: _, ...rest } = found; setPo(rest) }
  }
  const save = (e) => {
    e.preventDefault()
    setDone('')
    run(async () => {
      const body = { ...po }
      for (const [k, , type, times = 1] of PO_FIELDS) if (type === 'number') body[k] = times === 1 ? Number(po[k]) : Math.round(Number(po[k]) * times)
      await api(`/po/${encodeURIComponent(id)}`, { method: 'PUT', body })
      setPo(body); setDone(`Saved ${id}`)
    })
  }
  const upload = (file) => run(async () => {
    const res = await api('/import-csv', { method: 'POST', body: { po_id: csvPo || open[0]?.id, csv: await file.text() } })
    setDone(`Imported ${res.ids.length} loads`)
  })

  return (
    <>
      <section className="card">
        <h2>Import batches from the plant (CSV)</h2>
        <p className="muted">Columns: truck, volume_m3, lot, critical, batched_at (optional), target_ and actual_ for cement, sand, aggregate, water, admixture.</p>
        <label>Purchase order<select value={csvPo || open[0]?.id || ''} onChange={(e) => setCsvPo(e.target.value)}>
          {open.map((p) => <option key={p.id} value={p.id}>{p.id}: {p.plant}, {p.grade}</option>)}
        </select></label>
        <label>CSV file<input type="file" accept=".csv,text/csv" disabled={busy || !open.length} onChange={(e) => { if (e.target.files[0]) upload(e.target.files[0]); e.target.value = '' }} /></label>
      </section>
      {role === 'builder' && (
        <form className="card" onSubmit={save}>
          <h2>Purchase order terms</h2>
          <p className="muted">Changes apply to trucks mixed from now on. Trucks already mixed keep their terms.</p>
          <label>Order number<input required pattern="[A-Za-z0-9\-]{1,40}" list="pos" value={id} onChange={(e) => pick(e.target.value)} /></label>
          <datalist id="pos">{state.purchase_orders.map((p) => <option key={p.id} value={p.id} />)}</datalist>
          <div className="grid">
            {PO_FIELDS.map(([k, label, type, times = 1]) => (
              <label key={k}>{label}
                <input type={type} step="any" required value={type === 'number' && times !== 1 && typeof po[k] === 'number' ? po[k] / times : po[k]}
                  onChange={(e) => setPo({ ...po, [k]: times === 1 ? e.target.value : e.target.value === '' ? '' : Number(e.target.value) * times })} />
              </label>
            ))}
            <label>Cube sampling<select value={po.sampling} onChange={(e) => setPo({ ...po, sampling: e.target.value })}>
              <option value="every">Every truck</option><option value="critical">Every truck on critical pours</option><option value="standard">Standard (one per 50 m³)</option>
            </select></label>
          </div>
          <label className="check"><input type="checkbox" checked={po.archived} onChange={(e) => setPo({ ...po, archived: e.target.checked })} /> Closed order (no new trucks)</label>
          <button className="primary" disabled={busy}>Save order</button>
        </form>
      )}
      {done && <div className="banner green" role="status">{done}</div>}
      <ErrorText text={error} />
    </>
  )
}

function Labels({ loads }) {
  const [codes, setCodes] = useState({})
  const waiting = loads.filter((l) => !l.rejected && !l.cube28)
  useEffect(() => {
    Promise.all(waiting.map(async (l) => [l.id, await QRCode.toDataURL(l.id, { width: 220, margin: 1 })])).then((c) => setCodes(Object.fromEntries(c)))
  }, [waiting.map((l) => l.id).join()])
  return (
    <section className="card">
      <h2>QR labels</h2>
      <button className="noprint" onClick={() => window.print()}>Print</button>
      {!waiting.length && <p className="muted">No trucks are waiting for a label or a test.</p>}
      <div className="labels-grid">
        {waiting.map((l) => <figure key={l.id}>{codes[l.id] && <img src={codes[l.id]} alt={`QR code for ${l.id}`} />}<figcaption><strong>{l.truck}</strong><br />{l.id}</figcaption></figure>)}
      </div>
    </section>
  )
}

function Tools({ state, role, refresh }) {
  const [result, setResult] = useState('')
  const { error, busy, run } = useAction(refresh)
  return (
    <section className="card">
      <h2>Settings</h2>
      {['builder', 'qa', 'plant'].includes(role) && (
        <>
          <p>A checkpoint is the latest code of every truck record. Keep a copy outside this system: if anyone later rewrites history, verification fails.</p>
          <button disabled={busy} onClick={() => run(async () => {
            const c = await api('/checkpoint', { method: 'POST' })
            const url = URL.createObjectURL(new Blob([JSON.stringify(c, null, 2)], { type: 'application/json' }))
            Object.assign(document.createElement('a'), { href: url, download: `checkpoint-${c.ts.slice(0, 10)}.json` }).click()
            URL.revokeObjectURL(url)
            setResult(`Checkpoint saved for ${c.loads} trucks`)
          })}>Save checkpoint</button>
        </>
      )}
      <p>Telegram alerts: {state.me.telegram ? 'linked' : 'not linked'}</p>
      <button disabled={busy} onClick={() => run(async () => setResult(`Send this to your Telegram bot: ${(await api('/telegram/link-code', { method: 'POST' })).command}`))}>Link Telegram</button>
      {state.demo && role === 'builder' && (
        <p><button className="danger" disabled={busy} onClick={() => confirm('Erase all records and reload the demo data?') && run(async () => { await api('/demo/reset', { method: 'POST' }); setResult('Demo data reloaded') })}>Reset demo data</button></p>
      )}
      {result && <div className="banner blue" role="status">{result}</div>}
      <ErrorText text={error} />
    </section>
  )
}

export default function Dashboard({ role, signOut }) {
  const { state, error, offline, refresh } = useLive()
  const [tab, setTab] = useState(location.hash.slice(1) || 'map')
  const [selected, setSelected] = useState(null)
  const tabs = {
    map: 'Pour map', trucks: 'Trucks', payments: 'Payments', disputes: 'Disputes', suppliers: 'Suppliers',
    ...(['builder', 'plant'].includes(role) && { orders: 'Orders' }), labels: 'QR labels', alerts: 'Alerts', settings: 'Settings',
  }
  const go = (t) => { setTab(t); location.hash = t }

  if (!state?.totals) return <main><p>{error || (offline ? 'No connection. Retrying...' : 'Loading...')}</p><button onClick={signOut}>Sign out</button></main>

  const current = tabs[tab] ? tab : 'map'
  return (
    <>
      <header className="top">
        <strong>Pour-to-Payment</strong>
        <nav>{Object.entries(tabs).map(([k, v]) => <button key={k} aria-current={current === k ? 'page' : undefined} onClick={() => go(k)}>{v}</button>)}</nav>
        <span>{state.me.username}{state.demo && <span className="badge amber">demo data</span>}</span>
        <button onClick={signOut}>Sign out</button>
      </header>
      {(offline || error) && <div className="banner amber">{error || 'No connection. Showing the last data received.'}</div>}
      <main>
        {current === 'map' && <PourMap state={state} open={setSelected} />}
        {current === 'trucks' && <section className="card"><h2>All trucks</h2><Loads loads={state.loads} open={setSelected} money /></section>}
        {current === 'payments' && <Payments state={state} open={setSelected} role={role} />}
        {current === 'disputes' && <Disputes state={state} open={setSelected} />}
        {current === 'suppliers' && <Suppliers rows={state.scorecard} />}
        {current === 'orders' && <Orders state={state} role={role} refresh={refresh} />}
        {current === 'labels' && <Labels loads={state.loads} />}
        {current === 'alerts' && (
          <section className="card"><h2>Alerts</h2>
            {!state.messages.length && <p className="muted">Nothing to report.</p>}
            <ul>{state.messages.map((m, i) => <li key={i}><button className="link" onClick={() => setSelected(m.load_id)}>{m.text}</button> <span className="muted">for {m.role}, {clock(m.ts)}</span></li>)}</ul>
          </section>
        )}
        {current === 'settings' && <Tools state={state} role={role} refresh={refresh} />}
      </main>
      {selected && <Drawer key={selected} id={selected} role={role} version={state.server_time} close={() => setSelected(null)} refresh={refresh} />}
    </>
  )
}
