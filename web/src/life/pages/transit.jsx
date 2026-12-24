import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { age, clockText, LIMIT, skipTo, SUPPLIERS, tripMinutes } from '../store'
import './transit.css'

// schematic map, not surveyed geography
const W = 1000, H = 640
const ROUTE = [[890, 150], [780, 165], [720, 250], [600, 240], [545, 305], [520, 390], [420, 385], [340, 300], [250, 290], [215, 200], [130, 185]]
const LEG = ROUTE.slice(1).map((p, i) => Math.hypot(p[0] - ROUTE[i][0], p[1] - ROUTE[i][1]))
const LENGTH = LEG.reduce((a, b) => a + b, 0)
const along = (f) => {
  let d = Math.max(0, Math.min(1, f)) * LENGTH, i = 0
  while (i < LEG.length - 1 && d > LEG[i]) d -= LEG[i++]
  const [a, b] = [ROUTE[i], ROUTE[i + 1]]
  return [a[0] + (b[0] - a[0]) * (d / LEG[i]), a[1] + (b[1] - a[1]) * (d / LEG[i])]
}
const ROADS = ['M0 90H1000', 'M0 215L330 190L640 120L1000 90', 'M0 470L360 450L700 500L1000 470', 'M90 0L170 280L120 640', 'M370 0L340 300L400 640', 'M650 0L600 240L690 640', 'M860 0L890 150L800 640', 'M0 360L250 290L520 390L1000 330']
const AREAS = [['Wagholi', 895, 105], ['Kharadi', 745, 290], ['Yerawada', 605, 205], ['Shivajinagar', 455, 425], ['Aundh', 300, 255], ['Baner', 135, 145], ['Kothrud', 200, 500], ['Hadapsar', 800, 545], ['Mula-Mutha river', 660, 385]]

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
  if (s.pour === 'on' && s.trucks.length < 6 && (waiting.length > 0 || slow)) out.push({
    key: 'gap', tone: slow ? 'red' : 'amber', title: `Space the next trucks ${s.gap + 10} min apart`,
    why: `${waiting.length} waiting at gate, dispatch gap ${s.gap} min, next truck needs about ${next} min from batching to poured.`,
    button: `Set gap to ${s.gap + 10} min`, run: (act) => act('set', { values: { gap: s.gap + 10 } }),
  })
  else if (waiting.length > 1) out.push({ key: 'queue', tone: 'amber', title: `${waiting.length} trucks waiting at the gate`, why: 'Verify codes on the arrival screen so the pumps can start.', stage: 'arrival' })
  return out
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function RouteMap({ s, rows, follow, setFollow }) {
  const svg = useRef(null)
  const marks = useRef({})
  const view = useRef({ x: W / 2, y: H / 2, z: 1 })
  const motion = useRef({}) // id → {from, to, shown, start}
  const frame = useRef(0)
  const live = useRef({}) // latest props for the frame loop and native listeners
  const onRoad = rows.filter((r) => r.t.status !== 'done')
  live.current = { follow, rows: onRoad, duration: s.running && !reduced() ? 1000 / s.speed : 0 }

  const paint = (time) => {
    const { rows, duration, follow } = live.current
    const el = svg.current
    if (!el) return false
    const v = view.current
    const k = Math.max(1, 650 / (el.clientWidth || 650)) / Math.sqrt(v.z)
    let moving = false
    const stacked = {}
    for (const { t } of rows) {
      const m = motion.current[t.id]
      if (!m) continue
      const f = duration ? Math.min(1, (time - m.start) / duration) : 1
      m.shown = m.from + (m.to - m.from) * f
      if (f < 1) moving = true
      let [x, y] = along(m.shown)
      // trucks standing at the plant or the site sit side by side
      if (t.status !== 'transit') { const spot = m.to ? 'site' : 'plant'; const n = (stacked[spot] = (stacked[spot] ?? -1) + 1); x += n * 30 * k; y += 30 * k }
      marks.current[t.id]?.setAttribute('transform', `translate(${x} ${y}) scale(${k})`)
      if (follow === t.id) { v.x = x; v.y = y }
    }
    const w = W / v.z, h = H / v.z
    v.x = Math.max(w / 2, Math.min(W - w / 2, v.x))
    v.y = Math.max(h / 2, Math.min(H - h / 2, v.y))
    // following near an edge keeps the map filled
    el.setAttribute('viewBox', `${v.x - w / 2} ${v.y - h / 2} ${w} ${h}`)
    return moving
  }
  const draw = () => {
    cancelAnimationFrame(frame.current)
    const step = (time) => { if (paint(time)) frame.current = requestAnimationFrame(step) }
    step(performance.now())
  }

  useLayoutEffect(() => {
    const now = performance.now()
    for (const { t } of onRoad) {
      const to = t.status === 'batching' ? 0 : t.status === 'transit' ? t.progress : 1
      const m = motion.current[t.id]
      if (!m || to < m.to) motion.current[t.id] = { from: to, to, shown: to, start: now }
      else if (to !== m.to) Object.assign(m, { from: m.shown, to, start: now })
    }
    draw()
  })
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  useEffect(() => { if (follow != null) { view.current.z = Math.max(view.current.z, 2.2); draw() } }, [follow])

  const zoom = (by) => { view.current.z = Math.max(1, Math.min(5, view.current.z * by)); draw() }
  const pan = (dx, dy) => { setFollow(null); live.current.follow = null; view.current.x += dx; view.current.y += dy; draw() }
  const reset = () => { setFollow(null); live.current.follow = null; view.current = { x: W / 2, y: H / 2, z: 1 }; draw() }

  useEffect(() => {
    const el = svg.current
    // native listener: React's wheel handler cannot stop the page from scrolling
    const wheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15) }
    el.addEventListener('wheel', wheel, { passive: false })
    const size = new ResizeObserver(draw)
    size.observe(el)
    return () => { el.removeEventListener('wheel', wheel); size.disconnect() }
  }, [])

  const drag = useRef(null)
  const move = (e) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const unit = (W / view.current.z) / svg.current.clientWidth
    pan((d.x - e.clientX) * unit, (d.y - e.clientY) * unit)
    drag.current = { id: d.id, x: e.clientX, y: e.clientY }
  }
  const key = (e) => {
    const step = 60 / view.current.z
    const keys = { ArrowLeft: () => pan(-step, 0), ArrowRight: () => pan(step, 0), ArrowUp: () => pan(0, -step), ArrowDown: () => pan(0, step), '+': () => zoom(1.3), '=': () => zoom(1.3), '-': () => zoom(1 / 1.3), 0: reset }
    if (keys[e.key]) { e.preventDefault(); keys[e.key]() }
  }

  const path = 'M' + ROUTE.map((p) => p.join(' ')).join('L')
  return (
    <figure className="transit-map card">
      <div className="actions">
        <button onClick={() => zoom(1.3)} aria-label="Zoom in">+</button>
        <button onClick={() => zoom(1 / 1.3)} aria-label="Zoom out">−</button>
        <button onClick={reset}>Whole route</button>
        {follow != null && <button onClick={() => setFollow(null)}>Stop following truck {follow}</button>}
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="group" aria-label="Schematic map of the route from plant to Tower A. Arrow keys pan, plus and minus zoom, 0 shows the whole route."
        onKeyDown={key} onPointerDown={(e) => { drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <rect className="transit-land" x="0" y="0" width={W} height={H} />
        <path className="transit-park" d="M180 370L290 345L330 430L270 500L190 470ZM420 120L540 100L570 180L450 190ZM860 380L960 360L975 450L880 460Z" />
        <path className="transit-river" d="M0 420C160 380 230 330 380 340S520 350 620 345S800 300 1000 260" />
        {ROADS.map((d) => <path key={d} className="transit-road" d={d} />)}
        <path className="transit-case" d={path} />
        <path className={`transit-route ${s.traffic}`} d={path} />
        {AREAS.map(([name, x, y]) => <text key={name} className="transit-area" x={x} y={y}>{name}</text>)}
        <g transform={`translate(${ROUTE[0]})`}><rect className="transit-place" x="-14" y="-14" width="28" height="28" rx="4" /><text y="-24">RMC plant</text></g>
        <g transform={`translate(${ROUTE.at(-1)})`}><circle className="transit-place site" r="16" /><text y="-24">Tower A</text></g>
        {onRoad.map(({ t }) => (
          <g key={t.id} ref={(el) => { marks.current[t.id] = el }} className={`transit-truck ${t.status}${follow === t.id ? ' on' : ''}`} onClick={() => setFollow(t.id)}>
            <circle r="14" /><text y="1">{t.id}</text>
          </g>
        ))}
      </svg>
      <figcaption>Schematic map. Route shape and positions are simulated from trip progress. Route: {s.traffic} traffic.</figcaption>
    </figure>
  )
}

export default function Transit({ s, act, go }) {
  const [follow, setFollow] = useState(null)
  const supplier = SUPPLIERS.find((x) => x.id === s.supplier)
  const km = supplier?.km ?? 14
  const trip = tripMinutes(s)
  const rows = forecast(s)
  const notes = advice(s, rows)
  const followed = rows.some((r) => r.t.id === follow && r.t.status !== 'done') ? follow : null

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
        <RouteMap s={s} rows={rows} follow={followed} setFollow={setFollow} />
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
