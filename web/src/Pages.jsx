import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { api, clock, rupees, statusOf } from './api'
import { ConfirmButton } from './Dialog'
import { Badge, Chips, download, ErrorText, FileName, Head, Totals, useAction } from './ui'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const BAYS = ['A1', 'B1', 'C1', 'A2', 'B2', 'C2']

/* ---------- trucks: every journey drawn on the same clock ---------- */

const GROUPS = {
  all: ['All', () => true],
  waiting: ['Not poured', (l) => !l.check && !l.rejected],
  action: ['Needs action', (l) => l.risk === 'over' || ['review', 'held', 'retest', 'warning'].includes(l.status)],
  cleared: ['Cleared', (l) => ['safe', 'released'].includes(l.status)],
}

function Track({ load, scale }) {
  const at = (iso) => iso ? Math.max(0, (new Date(iso) - new Date(load.batched_at)) / 60000) : null
  const end = load.checked_at ? at(load.checked_at) : load.rejected ? at(load.arrival_at) ?? load.age_min : load.age_min
  const exit = at(load.exit_at) ?? end, arrival = at(load.arrival_at) ?? end
  const parts = [['plant', 0, exit], ['road', exit, arrival], ['gate', arrival, end]]
  const limit = load.po.time_limit_min
  const over = Math.round(end) >= limit // at the limit counts as late, as on the server
  return (
    <span className="track" role="img" aria-label={`${Math.round(end)} minutes from mixing, limit ${limit}`}>
      {parts.map(([name, from, to]) => to > from && <i key={name} className={name} style={{ left: `${(from / scale) * 100}%`, width: `${((to - from) / scale) * 100}%` }} />)}
      <em style={{ left: `${(limit / scale) * 100}%` }} />
      <b className={over ? 'over' : ''}>{Math.round(end)} min{over && ', over limit'}</b>
    </span>
  )
}

export function Trucks({ loads, open, go, canImport }) {
  const [group, setGroup] = useState('all')
  const list = [...loads].reverse().filter(GROUPS[group][1])
  const scale = Math.max(...loads.map((l) => Math.max(l.age_min, l.po.time_limit_min) * 1.15), 1)
  const waiting = loads.filter(GROUPS.waiting[1]).length
  return (
    <>
      <Head title="Trucks" finding={waiting ? `${plural(waiting, 'truck')} not yet poured, out of ${loads.length}.` : `All ${loads.length} trucks have been through the gate.`}>
        {canImport && <button className="primary" onClick={() => go('orders')}>Import batches</button>}
      </Head>
      <Chips label="Filter trucks" value={group} onChange={setGroup} options={Object.entries(GROUPS).map(([k, [name, test]]) => [k, name, loads.filter(test).length])} />
      <p className="legend"><i className="plant" />At plant<i className="road" />On road<i className="gate" />At gate<em />Time limit</p>
      <ul className="runs">
        {list.map((l) => (
          <li key={l.id}>
            <button onClick={() => open(l.id)}>
              <span className="who"><strong className="code">{l.truck}</strong><small>{l.plant}{l.bay && ` · bay ${l.bay}`}</small></span>
              <Track load={l} scale={scale} />
              <span className="end"><Badge status={l.status} />{l.amount && <small>{rupees(l.amount.total)}{l.over_po && ' · over order'}</small>}</span>
            </button>
          </li>
        ))}
      </ul>
      {!list.length && <p className="muted">No trucks in this group. <button className="link" onClick={() => setGroup('all')}>Show all</button></p>}
    </>
  )
}

/* ---------- payments ---------- */

export function Payments({ state, open, role }) {
  const { error, busy, run } = useAction()
  const delivered = state.loads.filter((l) => l.check)
  const kind = (l) => l.split.held ? ['red', 'Held'] : l.split.pending ? ['blue', 'Waiting'] : ['green', 'Safe to pay']
  const held = delivered.filter((l) => l.split.held).length
  return (
    <>
      <Head title="Payments" finding={held ? `${plural(held, 'truck')} held. Every other truck is billed on its own.` : 'No truck is held.'}>
        {['builder', 'accounts'].includes(role) && <button className="primary" disabled={busy} onClick={() => run(async () => download(await api('/tally.xml', { raw: true }), 'stratum-tally.xml'))}>Export safe payments to Tally</button>}
      </Head>
      <ErrorText text={error} />
      <Totals totals={state.totals} />
      {delivered.length > 0 && (
        <section className="card">
          <h3>The bill, truck by truck</h3>
          <p className="muted">Each block is as wide as that truck's value. Select one to see why it is paid or held.</p>
          <div className="strip">
            {delivered.map((l) => (
              <button key={l.id} className={kind(l)[0]} style={{ flexGrow: l.amount.total }} onClick={() => open(l.id)}>
                <strong className="code">{l.truck.slice(-4)}</strong><span>{rupees(l.amount.total)}</span><small>{kind(l)[1]}</small>
              </button>
            ))}
          </div>
          <div className="scroll"><table>
            <thead><tr>{['Truck', 'Status', 'Safe to pay', 'Held', 'Waiting'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{delivered.map((l) => (
              <tr key={l.id}>
                <td><button className="link code" onClick={() => open(l.id)}>{l.truck}</button></td><td><Badge status={l.status} /></td>
                <td>{rupees(l.split.payable)}</td><td>{rupees(l.split.held)}</td><td>{rupees(l.split.pending)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {!delivered.length && <p className="muted">Nothing delivered yet.</p>}
    </>
  )
}

/* ---------- disputes: a case file per truck ---------- */

function MiniMap({ bay }) {
  return (
    <span className="minimap" role="img" aria-label={bay ? `Poured in bay ${bay}` : 'Not poured'}>
      {BAYS.map((b) => <i key={b} className={b === bay ? 'on' : ''}>{b}</i>)}
    </span>
  )
}

function Case({ load, open }) {
  const result = load.cube28 || load.cube7
  const target = load.po.fck
  const max = Math.max(target, result?.avg || 0) * 1.25
  return (
    <article className={`case ${statusOf(load.status)[1]}-edge`}>
      <header><div><h3 className="code">{load.truck}</h3><small>{load.plant}</small></div><Badge status={load.status} /></header>
      <div className="evidence">
        {result ? (
          <div className="gauge">
            <p><strong>{result.avg}</strong> MPa at {result.age} days</p>
            <span className="meter" aria-hidden="true"><i className={result.avg >= target ? 'green' : 'red'} style={{ width: `${(result.avg / max) * 100}%` }} /><em style={{ left: `${(target / max) * 100}%` }} /></span>
            <small>Target {target} MPa{result.age === 28 && result.avg < target && `, ${Number((target - result.avg).toFixed(4))} short`}</small>
          </div>
        ) : <p className="muted">No cube result yet.</p>}
        <MiniMap bay={load.bay} />
      </div>
      {load.replies.length > 0 && <blockquote><p>{load.replies.at(-1)}</p><small>Plant reply</small></blockquote>}
      <footer>
        <span>{load.compromised ? 'Record was changed: payment on hold' : load.resolution ? load.resolution.note : load.over_po ? 'Over the ordered volume' : load.amount && `${rupees(load.amount.total)} at stake`}</span>
        <button onClick={() => open(load.id)}>Open truck record</button>
      </footer>
    </article>
  )
}

export function Disputes({ state, open, go }) {
  const list = state.loads.filter((l) => ['review', 'held', 'retest', 'warning'].includes(l.status) || l.resolution || l.over_po)
  const openCases = list.filter((l) => !l.resolution).length
  const passed = state.loads.filter((l) => l.status === 'safe').length
  return (
    <>
      <Head title="Disputes" finding={openCases ? `${plural(openCases, 'case')} open.` : 'No open cases.'} />
      {list.length
        ? <div className="cases">{list.map((l) => <Case key={l.id} load={l} open={open} />)}</div>
        : (
          <section className="empty card">
            <MiniMap />
            <h3>Nothing to argue about</h3>
            <p>{plural(passed, 'tested truck')} passed. A case opens here when a cube result is weak or fails.</p>
            <button onClick={() => go('payments')}>See payments</button>
          </section>
        )}
    </>
  )
}

/* ---------- suppliers ---------- */

const Meter = ({ label, value, max, text, tone }) => (
  <div className="metric">
    <span>{label}</span><b>{text}</b>
    <span className="meter" aria-hidden="true"><i className={tone} style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></span>
  </div>
)

export function Suppliers({ rows }) {
  const ranked = [...rows].sort((a, b) => (b.pass_rate ?? -1) - (a.pass_rate ?? -1))
  const maxWait = Math.max(...rows.map((r) => r.avg_wait_min || 0))
  const best = ranked[0]
  return (
    <>
      <Head title="Suppliers" finding={!best ? 'No deliveries yet.' : ranked.length > 1 ? `${best.plant} has the highest pass rate, ${best.pass_rate}%.` : `${best.plant}: ${best.pass_rate ?? '-'}% of tested samples passed.`} />
      <div className="suppliers">
        {ranked.map((r) => (
          <section key={r.plant} className="card">
            <h3>{r.plant}</h3>
            <p className="big-number"><strong>{r.pass_rate == null ? '-' : `${r.pass_rate}%`}</strong> passed, {plural(r.tested, 'sample')} tested</p>
            <Meter label="Pass rate" value={r.pass_rate || 0} max={100} text={`${r.pass_rate ?? '-'}%`} tone="green" />
            <Meter label="Average wait at gate" value={r.avg_wait_min || 0} max={maxWait} text={`${r.avg_wait_min ?? '-'} min`} tone="blue" />
            <Meter label="Late trucks" value={r.late} max={r.loads} text={`${r.late} of ${r.loads}`} tone="amber" />
            <Meter label="Held" value={r.held} max={r.loads} text={`${r.held} of ${r.loads}`} tone="red" />
          </section>
        ))}
      </div>
    </>
  )
}

/* ---------- orders ---------- */

// [field, label, type, multiplier to stored unit]
const PO_GROUPS = [
  ['Supplier and job', [['plant', 'Plant', 'text'], ['project', 'Project and floor', 'text'], ['grade', 'Grade', 'text'], ['ordered_m3', 'Ordered volume (m³)', 'number']]],
  ['Price', [['rate_paise', 'Rate per m³ (₹)', 'number', 100], ['pump_rate_paise', 'Pump rate per hour (₹)', 'number', 100],
    ['wait_free_min', 'Free waiting (min)', 'number'], ['wait_rate_paise_per_hr', 'Waiting rate per hour (₹)', 'number', 100], ['advance_pct', 'Advance at delivery (%)', 'number']]],
  ['Acceptance limits', [['fck', 'Target strength (MPa)', 'number'], ['time_limit_min', 'Mixing to pour limit (min)', 'number'],
    ['slump_min', 'Slump minimum (mm)', 'number'], ['slump_max', 'Slump maximum (mm)', 'number'], ['early_frac', '7-day warning below this fraction of target', 'number']]],
]
const PO_FIELDS = PO_GROUPS.flatMap(([, fields]) => fields)
const PO_DEFAULT = { plant: '', project: '', grade: 'M30', fck: 30, rate_paise: 520000, pump_rate_paise: 150000, wait_free_min: 120,
  wait_rate_paise_per_hr: 60000, time_limit_min: 120, slump_min: 100, slump_max: 160, sampling: 'every', advance_pct: 0, early_frac: 0.65, ordered_m3: 100, archived: false }

const CSV_COLUMNS = ['truck', 'volume_m3', 'lot', 'critical', ...['target', 'actual'].flatMap((k) => ['cement', 'sand', 'aggregate', 'water', 'admixture'].map((m) => `${k}_${m}`))]
const CSV_EXAMPLE = `${CSV_COLUMNS.join(',')}\nMH12-CD-2201,6,LOT-C18,false,2160,4380,6720,960,21.6,2158,4391,6712,962,21.6\n`

export function Orders({ state, role, refresh }) {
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
    setDone(<>Imported {plural(res.ids.length, 'load')} from <FileName name={file.name} /></>)
  })

  return (
    <>
      <Head title="Orders" finding={`${plural(open.length, 'open order')}. New terms apply to trucks mixed from now on.`} />
      {done && <div className="banner green" role="status">{done}</div>}
      <ErrorText text={error} />
      <section className="card">
        <h3>Import batches from the plant</h3>
        <div className="import">
          <label>Purchase order<select value={csvPo || open[0]?.id || ''} onChange={(e) => setCsvPo(e.target.value)}>
            {open.map((p) => <option key={p.id} value={p.id}>{p.id}: {p.plant}, {p.grade}</option>)}
          </select></label>
          <label className="drop">CSV file from the batching computer
            <input type="file" accept=".csv,text/csv" disabled={busy || !open.length} onChange={(e) => { if (e.target.files[0]) upload(e.target.files[0]); e.target.value = '' }} />
          </label>
          <button onClick={() => download(new Blob([CSV_EXAMPLE], { type: 'text/csv' }), 'batch-example.csv')}>Download example CSV</button>
        </div>
      </section>
      {role === 'builder' && (
        <form className="order" onSubmit={save}>
          <div>
            <section className="card">
              <h3>Order</h3>
              <label>Order number<input className="code" required pattern="[A-Za-z0-9\-]{1,40}" list="pos" value={id} onChange={(e) => pick(e.target.value)} /></label>
              <datalist id="pos">{state.purchase_orders.map((p) => <option key={p.id} value={p.id} />)}</datalist>
              <label className="check"><input type="checkbox" checked={po.archived} onChange={(e) => setPo({ ...po, archived: e.target.checked })} /> Closed order (no new trucks)</label>
            </section>
            {PO_GROUPS.map(([title, fields]) => (
              <fieldset key={title} className="card">
                <legend>{title}</legend>
                <div className="grid">
                  {fields.map(([k, label, type, times = 1]) => (
                    <label key={k}>{label}
                      <input type={type} step="any" required value={type === 'number' && times !== 1 && typeof po[k] === 'number' ? po[k] / times : po[k]}
                        onChange={(e) => setPo({ ...po, [k]: times === 1 ? e.target.value : e.target.value === '' ? '' : Number(e.target.value) * times })} />
                    </label>
                  ))}
                  {title === 'Acceptance limits' && (
                    <label>Cube sampling<select value={po.sampling} onChange={(e) => setPo({ ...po, sampling: e.target.value })}>
                      <option value="every">Every truck</option><option value="critical">Every truck on critical pours</option><option value="standard">Standard (one per 50 m³)</option>
                    </select></label>
                  )}
                </div>
              </fieldset>
            ))}
          </div>
          <aside className="quote" aria-label="Price check">
            <span className="eyebrow">Price check</span>
            <span className="muted">One 6 m³ truck with 1 pump hour</span>
            <strong className="mono-num">{rupees(6 * (Number(po.rate_paise) || 0) + (Number(po.pump_rate_paise) || 0))}</strong>
            <span className="muted mono-num">Warns after {po.time_limit_min || '-'} min · target {po.fck || '-'} MPa</span>
            <button className="primary" disabled={busy}>Save order</button>
          </aside>
        </form>
      )}
    </>
  )
}

/* ---------- QR labels ---------- */

export function Labels({ loads }) {
  const [codes, setCodes] = useState({})
  const waiting = loads.filter((l) => !l.rejected && !l.cube28)
  useEffect(() => {
    Promise.all(waiting.map(async (l) => [l.id, await QRCode.toDataURL(l.id, { width: 220, margin: 1 })])).then((c) => setCodes(Object.fromEntries(c)))
  }, [waiting.map((l) => l.id).join()])
  return (
    <>
      <Head title="QR labels" finding={waiting.length ? `${plural(waiting.length, 'label')} to print. One for the truck, the same for its cubes.` : 'No truck is waiting for a label or a test.'}>
        {waiting.length > 0 && <button className="primary noprint" onClick={() => window.print()}>Print labels</button>}
      </Head>
      <div className="tickets">
        {waiting.map((l) => (
          <figure key={l.id}>
            <span>{l.po.project}</span>
            {codes[l.id] && <img src={codes[l.id]} alt={`QR code for ${l.id}`} />}
            <figcaption><strong className="code">{l.truck}</strong><span className="code">{l.id}</span> · {l.grade} · {l.volume_m3} m³</figcaption>
          </figure>
        ))}
      </div>
    </>
  )
}

/* ---------- alerts ---------- */

const ROLE_NAMES = { site: 'Site', qa: 'QA', plant: 'Plant', accounts: 'Accounts', builder: 'Builder' }

export function Alerts({ state, open }) {
  const [who, setWho] = useState('all')
  const list = state.messages.filter((m) => who === 'all' || m.role === who)
  const roles = [...new Set(state.messages.map((m) => m.role))]
  const days = [...new Set(list.map((m) => new Date(m.ts).toDateString()))]
  const tone = (m) => !m.load_id ? 'red' : statusOf(state.loads.find((l) => l.id === m.load_id)?.status || 'batched')[1]
  return (
    <>
      <Head title="Alerts" finding={state.messages.length ? `${plural(state.messages.length, 'recent alert')}, newest first.` : 'Nothing to report.'} />
      {roles.length > 1 && <Chips label="Who it is for" value={who} onChange={setWho} options={[['all', 'Everyone'], ...roles.map((r) => [r, ROLE_NAMES[r], state.messages.filter((m) => m.role === r).length])]} />}
      {days.map((day) => (
        <section key={day}>
          <h3>{new Date(day).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          <ol className="feed">
            {list.filter((m) => new Date(m.ts).toDateString() === day).map((m, i) => (
              <li key={i} className={tone(m)}>
                {m.load_id ? <button className="link" onClick={() => open(m.load_id)}>{m.text}</button> : m.text}
                <small>For {ROLE_NAMES[m.role]} · {clock(m.ts)}</small>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  )
}

/* ---------- settings ---------- */

const Setting = ({ title, about, children }) => (
  <section className="card setting"><div><h3>{title}</h3><p>{about}</p></div><div>{children}</div></section>
)

export function Settings({ state, role, refresh }) {
  const [result, setResult] = useState('')
  const { error, busy, run } = useAction(refresh)
  return (
    <>
      <Head title="Settings" finding={`Signed in as ${state.me.username}.`} />
      {result && <div className="banner blue" role="status">{result}</div>}
      <ErrorText text={error} />
      {['builder', 'qa', 'plant'].includes(role) && (
        <Setting title="Tamper checkpoint" about="Saves the latest code of every truck record. Keep the file outside this system. If anyone rewrites history later, verification fails.">
          <button disabled={busy} onClick={() => run(async () => {
            const c = await api('/checkpoint', { method: 'POST' })
            download(new Blob([JSON.stringify(c, null, 2)], { type: 'application/json' }), `checkpoint-${c.ts.slice(0, 10)}.json`)
            setResult(`Checkpoint saved for ${plural(c.loads, 'truck')}`)
          })}>Save checkpoint</button>
        </Setting>
      )}
      <Setting title="Telegram alerts" about={state.me.telegram ? 'This account receives alerts on Telegram.' : 'Not linked. Get a code, then send it to your bot.'}>
        <button disabled={busy} onClick={() => run(async () => setResult(`Send this to your Telegram bot: ${(await api('/telegram/link-code', { method: 'POST' })).command}`))}>Link Telegram</button>
      </Setting>
      {state.demo && role === 'builder' && (
        <Setting title="Demo data" about="Erases every record and loads the sample trucks again. Do this just before presenting.">
          <ConfirmButton className="danger" disabled={busy} question="Erase all records and reload the demo data?" yes="Erase and reload" onConfirm={() => run(async () => { await api('/demo/reset', { method: 'POST' }); setResult('Demo data reloaded') })}>Reset demo data</ConfirmButton>
        </Setting>
      )}
    </>
  )
}
