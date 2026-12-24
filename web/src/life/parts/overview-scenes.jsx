// The 12 drawings of the whole journey. Each entry: done(s), figures(s), draw(s, p, frame)
// where p runs 0..1 as the step opens and frame drives the small repeating motion.
import { age, BAYS, LIMIT, MATERIALS, money, need, PLANT_STOCK, remainingM3, shortfall, SUPPLIERS, total, TRUCK_M3, tripMinutes } from '../store'

const num = (n) => Math.round(n).toLocaleString('en-IN')
const rs = (paise) => `₹${num(paise / 100)}`
const picked = (s) => SUPPLIERS.find((x) => x.id === s.supplier)
const count = (s, f) => s.trucks.filter(f).length
const ORDER = { none: 'Not sent', sent: 'Awaiting RMC', accepted: 'Accepted', declined: 'Declined' }

const T = ({ x, y, children, muted, anchor = 'middle', fill }) => (
  <text x={x} y={y} textAnchor={anchor} fill={fill || (muted ? 'var(--muted)' : 'var(--ink)')} style={{ fontSize: muted ? 'var(--s2)' : 'var(--s3)', fontWeight: muted ? 500 : 700 }}>{children}</text>
)
const Ground = ({ y = 300 }) => <line x1="20" x2="620" y1={y} y2={y} stroke="var(--line)" strokeWidth="3" />
const Bar = ({ x, y, w, h, value, fill }) => (
  <g><rect x={x} y={y} width={w} height={h} rx="4" fill="var(--grey)" /><rect x={x} y={y} width={w * Math.max(0, Math.min(1, value))} height={h} rx="4" fill={fill} /></g>
)

function Silo({ x, y, w = 70, h = 150, level, fill, mark }) {
  const r = w / 2, fh = h * Math.max(0, Math.min(1, level))
  return (
    <g transform={`translate(${x} ${y})`} stroke="var(--muted)" strokeWidth="1.5">
      <path d={`M${r * 0.3} ${h + 30}V${h}M${w - r * 0.3} ${h + 30}V${h}`} fill="none" />
      <rect width={w} height={h} fill="var(--panel)" />
      <rect y={h - fh} width={w} height={fh} fill={fill} stroke="none" />
      <ellipse cx={r} cy={h} rx={r} ry="9" fill={fh > 0 ? fill : 'var(--panel)'} />
      {fh > 0 && <ellipse cx={r} cy={h - fh} rx={r} ry="9" fill={fill} />}
      <path d={`M0 0V${h}M${w} 0V${h}`} fill="none" />
      <ellipse cx={r} cy="0" rx={r} ry="9" fill="var(--grey)" />
      {mark != null && mark <= 1 && <line x1="-6" x2={w + 6} y1={h - h * mark} y2={h - h * mark} stroke="var(--ink)" strokeWidth="2.5" strokeDasharray="6 4" />}
    </g>
  )
}

function Truck({ x, y, frame, moving, label, tone = 'var(--accent)' }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-34" y="-8" width="62" height="7" fill="var(--muted)" />
      <path d="M-34 -30Q-28 -46 -6 -44L12 -36V-10H-26Z" fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.5" />
      {[0, 1, 2].map((i) => {
        const dx = -28 + ((i * 13 + (moving ? frame : 0)) % 36)
        return <line key={i} x1={dx} y1="-40" x2={dx + 6} y2="-12" stroke={tone} strokeWidth="4" />
      })}
      <path d="M16 -30H30L38 -18V-4H16Z" fill={tone} />
      {[-22, -4, 28].map((cx) => <circle key={cx} cx={cx} cy="0" r="7" fill="var(--ink)" />)}
      {label && <T x={0} y={-52}>{label}</T>}
    </g>
  )
}

const Plant = ({ x, y, fill = 'var(--tint)' }) => (
  <g transform={`translate(${x} ${y})`} stroke="var(--muted)" strokeWidth="1.5">
    <path d="M0 0V-50H34V0Z" fill={fill} /><path d="M34 0V-50L48 -60V-10Z" fill="var(--grey)" /><path d="M0 -50L14 -60H48L34 -50Z" fill="var(--panel)" />
    <rect x="8" y="-86" width="18" height="30" rx="4" fill="var(--panel)" />
  </g>
)

// isometric 3 x 2 slab; a bay rises and fills with the truck poured into it
function Slab({ s, p, ox = 250, oy = 70, size = 1 }) {
  const pt = (c, r, up = 0) => `${ox + (c - r) * 90 * size},${oy + (c + r) * 45 * size - up}`
  const quad = (c, r, k = 1, up = 0) => [pt(c, r, up), pt(c + k, r, up), pt(c + k, r + 1, up), pt(c, r + 1, up)].join(' ')
  return BAYS.map((bay, i) => {
    const c = Math.floor(i / 2), r = i % 2
    const t = s.trucks.find((x) => x.bay === bay)
    const f = !t ? 0 : t.status === 'done' ? 1 : t.status === 'pumping' ? t.progress : 0
    return (
      <g key={bay} stroke="var(--muted)" strokeWidth="1.5">
        <polygon points={quad(c, r)} fill="var(--panel)" />
        {f > 0 && <polygon points={quad(c, r, f * p, 8 * size)} fill={t.water > 0 ? 'var(--warn)' : 'var(--accent)'} fillOpacity=".75" />}
        <g stroke="none"><T x={ox + (c - r) * 90 * size} y={oy + (c + r + 1) * 45 * size + 5}>{bay}{f === 1 ? ' ✓' : f > 0 ? ` ${Math.round(f * 100)}%` : ''}</T></g>
      </g>
    )
  })
}

const supplier = {
  done: (s) => !!s.supplier,
  figures: (s) => picked(s)
    ? [['Supplier', picked(s).name], ['Rate', `${rs(picked(s).rate)} per m³`], ['Distance', `${picked(s).km} km`], ['On time', `${picked(s).onTime}%`]]
    : [['Supplier', 'Not chosen'], ['Quotes', `${SUPPLIERS.length}`]],
  draw: (s, p) => SUPPLIERS.map((x, i) => {
    const cx = 120 + i * 200, on = s.supplier === x.id
    return (
      <g key={x.id}>
        {on && <rect x={cx - 92} y="30" width="184" height="310" rx="10" fill="var(--tint)" stroke="var(--accent)" strokeWidth="3" />}
        <Plant x={cx - 24} y={160} fill={on ? 'var(--accent)' : 'var(--tint)'} />
        <T x={cx} y={195}>{x.name}</T>
        <T x={cx} y={222} muted>{rs(x.rate)}/m³ · {x.km} km</T>
        <Bar x={cx - 70} y={245} w={140} h={14} value={(x.onTime / 100) * p} fill="var(--accent)" />
        <T x={cx} y={285} muted>{x.onTime}% on time</T>
        <T x={cx} y={320} fill="var(--accent)">{on ? '✓ Chosen' : ''}</T>
      </g>
    )
  }),
}

const order = {
  done: (s) => s.order === 'accepted' || s.order === 'declined',
  figures: (s) => [['Grade', 'M30'], ['Volume', `${BAYS.length * TRUCK_M3} m³`], ['Value', picked(s) ? rs(picked(s).rate * BAYS.length * TRUCK_M3) : 'No supplier yet'], ['Status', ORDER[s.order]]],
  draw: (s, p) => {
    const x = s.order === 'none' ? 160 : 160 + 260 * p
    return (
      <g>
        <Ground />
        <g transform="translate(60 300)"><path d="M0 0V-90H60V0M0 -30H60M0 -60H60M20 0V-90M40 0V-90" fill="none" stroke="var(--muted)" strokeWidth="2" /></g>
        <Plant x={520} y={300} />
        <T x={90} y={330} muted>Developer</T><T x={545} y={330} muted>RMC plant</T>
        <g transform={`translate(${x} 110)`}>
          <rect width="70" height="90" rx="6" fill="var(--panel)" stroke="var(--ink)" strokeWidth="2" />
          {[24, 40, 56, 72].map((y) => <line key={y} x1="12" x2="58" y1={y} y2={y} stroke="var(--line)" strokeWidth="4" />)}
        </g>
        <T x={320} y={60}>{ORDER[s.order]}</T>
        <T x={320} y={260} muted>M30 · {BAYS.length * TRUCK_M3} m³</T>
      </g>
    )
  },
}

const siloRow = (s, p, y, h) => MATERIALS.map((m, i) => {
  const cap = Math.max(PLANT_STOCK[m], s.stock[m], need(remainingM3(s))[m])
  const short = shortfall(s)[m]
  return (
    <g key={m}>
      <Silo x={40 + i * 120} y={y} h={h} level={(s.stock[m] / cap) * p} mark={need(remainingM3(s))[m] / cap} fill={short ? 'var(--bad)' : 'var(--accent)'} />
      <T x={75 + i * 120} y={y + h + 52} muted>{m}</T>
      <T x={75 + i * 120} y={y + h + 76}>{num(s.stock[m])} kg</T>
    </g>
  )
})

const materials = {
  done: (s) => s.order === 'accepted',
  figures: (s) => {
    const n = need(remainingM3(s)), short = shortfall(s)
    return MATERIALS.map((m) => [m, `${num(s.stock[m])} kg on hand, ${num(n[m])} kg needed${short[m] ? `, ${num(short[m])} kg short` : ''}`])
  },
  draw: (s, p) => (
    <g>
      <T x={320} y={32} muted>Dashed line: needed for {remainingM3(s)} m³ still to batch</T>
      {siloRow(s, p, 70, 180)}
    </g>
  ),
}

const procurement = {
  done: (s) => s.purchases.length > 0 && s.purchases.every((p) => p.received),
  figures: (s) => s.purchases.length
    ? s.purchases.map((x) => [x.id, `${num(x.kg)} kg ${x.material}, ${x.vendor}, ${rs(x.kg * x.price)}, ${x.received ? 'received' : 'on the way'}`])
    : [['Purchase orders', 'None raised']],
  draw: (s, p, frame) => (
    <g>
      {s.purchases.length === 0 && <T x={320} y={170} muted>No purchase orders</T>}
      {s.purchases.slice(-4).map((x, i) => {
        const way = x.received ? 1 : Math.min(0.92, (s.now - x.at) / Math.max(1, x.due - x.at))
        const y = 70 + i * 82
        return (
          <g key={x.id}>
            <line x1="40" x2="500" y1={y + 8} y2={y + 8} stroke="var(--line)" strokeWidth="3" />
            <Truck x={80 + 390 * way * p} y={y} frame={frame} moving={!x.received} tone={x.received ? 'var(--ok)' : 'var(--accent)'} />
            <T x={40} y={y + 32} anchor="start" muted>{x.id} · {num(x.kg)} kg {x.material}</T>
            <T x={620} y={y + 4} anchor="end">{x.received ? '✓ In store' : 'On way'}</T>
          </g>
        )
      })}
    </g>
  ),
}

const dispatch = {
  done: (s) => s.pour !== 'idle',
  figures: (s) => [['Pour', { idle: 'Not started', on: 'Running', done: 'Finished' }[s.pour]], ['Gap', `${s.gap} min`], ['Trip', `${tripMinutes(s)} min, ${s.traffic} traffic (estimate)`], ['Site', s.siteReady ? 'Ready' : 'Not ready']],
  draw: (s, p) => (
    <g>
      <T x={320} y={36}>{s.pour === 'idle' ? 'Plan' : s.pour === 'on' ? 'Running' : 'Finished'} · one truck every {s.gap} min</T>
      {BAYS.map((bay, i) => {
        const y = 62 + i * 42, t = s.trucks[i], x = 130 + i * 55
        return (
          <g key={bay}>
            <T x={20} y={y + 20} anchor="start" muted>Truck {i + 1}</T>
            <rect x={x} y={y} width={200 * p} height="28" rx="5" fill={t ? (t.status === 'done' ? 'var(--ok)' : 'var(--accent)') : 'var(--grey)'} />
            <T x={620} y={y + 20} anchor="end" muted>{bay}{t ? ` · ${t.status}` : ''}</T>
          </g>
        )
      })}
      <T x={320} y={340} fill={s.siteReady ? 'var(--ok)' : 'var(--bad)'}>{s.siteReady ? '✓ Site ready' : '✕ Site not ready'}</T>
    </g>
  ),
}

const batching = {
  done: (s) => s.trucks.length > 0,
  figures: (s) => {
    const t = s.trucks.at(-1)
    return t ? [['Truck', `${t.id}, ${t.reg}`], ...MATERIALS.map((m) => [m, `${num(t.actual[m])} kg batched, ${num(t.target[m])} kg target`])] : [['Batches', 'None yet']]
  },
  draw: (s, p, frame) => {
    const t = s.trucks.at(-1), mixing = t?.status === 'batching'
    return (
      <g>
        {MATERIALS.map((m, i) => {
          const x = 40 + i * 120
          return (
            <g key={m}>
              <Silo x={x + 10} y={50} w={50} h={70} level={s.stock[m] / Math.max(PLANT_STOCK[m], s.stock[m])} fill="var(--accent)" />
              <T x={x + 35} y={32} muted>{m}</T>
              <path d={`M${x + 35} 150Q${x + 35} 185 320 195`} fill="none" stroke={mixing ? 'var(--accent)' : 'var(--line)'} strokeWidth="4" strokeDasharray="10 8" strokeDashoffset={mixing ? -frame * 2 : 0} />
              <T x={x + 35} y={170}>{t ? `${num(t.actual[m])} kg` : '—'}</T>
            </g>
          )
        })}
        <circle cx="320" cy="235" r="42" fill="var(--panel)" stroke="var(--ink)" strokeWidth="2" />
        <g transform={`rotate(${mixing ? frame * 6 : 0} 320 235)`}><path d="M320 200V270M285 235H355" stroke="var(--accent)" strokeWidth="7" /></g>
        <Truck x={320} y={320} frame={frame} moving={mixing} />
        <T x={600} y={300} anchor="end">{t ? `Truck ${t.id} of ${BAYS.length}` : 'No batch yet'}</T>
        {t && <rect x="420" y="318" width={180 * p} height="6" rx="3" fill="var(--accent)" />}
      </g>
    )
  },
}

const quality = {
  done: (s) => s.trucks.length > 1,
  figures: (s) => s.trucks.length
    ? s.trucks.map((t) => [`Truck ${t.id}`, `${age(s, t)} of ${LIMIT} min, ${t.water} L water added`])
    : [['Trucks to check', 'None yet']],
  draw: (s, p) => (
    <g>
      <T x={320} y={32} muted>Age since mixing against the {LIMIT} min limit</T>
      {s.trucks.length === 0 && <T x={320} y={180} muted>No concrete mixed yet</T>}
      {s.trucks.map((t, i) => {
        const a = age(s, t), y = 58 + i * 44
        return (
          <g key={t.id}>
            <T x={20} y={y + 18} anchor="start" muted>Truck {t.id}</T>
            <Bar x={110} y={y} w={360} h={26} value={(a / 150) * p} fill={a > LIMIT ? 'var(--bad)' : a > 90 ? 'var(--warn)' : 'var(--ok)'} />
            <T x={620} y={y + 19} anchor="end">{a} min{t.water ? ` +${t.water} L` : ''}</T>
          </g>
        )
      })}
      <line x1={110 + 360 * (LIMIT / 150)} x2={110 + 360 * (LIMIT / 150)} y1="48" y2="325" stroke="var(--ink)" strokeWidth="2.5" strokeDasharray="6 5" />
      <T x={110 + 360 * (LIMIT / 150)} y={348} muted>{LIMIT} min</T>
    </g>
  ),
}

const ROUTE = [[70, 290], [200, 290], [290, 150], [440, 150], [560, 250]]
function along(f) {
  const legs = ROUTE.slice(1).map((b, i) => [ROUTE[i], b, Math.hypot(b[0] - ROUTE[i][0], b[1] - ROUTE[i][1])])
  let d = f * legs.reduce((a, l) => a + l[2], 0)
  for (const [a, b, len] of legs) {
    if (d <= len) return [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len]
    d -= len
  }
  return ROUTE.at(-1)
}

const transit = {
  done: (s) => s.trucks.some((t) => t.arrivedAt != null),
  figures: (s) => {
    const road = s.trucks.filter((t) => t.status === 'transit')
    return [['Trip', `${tripMinutes(s)} min, ${s.traffic} traffic (estimate)`], ['On road', `${road.length}`], ...road.map((t) => [`Truck ${t.id}`, `${Math.round(t.progress * 100)}% of the way`]), ['Reached site', `${count(s, (t) => t.arrivedAt != null)}`]]
  },
  draw: (s, p, frame) => (
    <g>
      <polyline points={ROUTE.join(' ')} fill="none" stroke={s.traffic === 'jam' ? 'var(--warn)' : 'var(--grey)'} strokeWidth="24" strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={ROUTE.join(' ')} fill="none" stroke="var(--panel)" strokeWidth="2" strokeDasharray="12 10" />
      <Plant x={20} y={260} /><T x={55} y={335} muted>Plant</T>
      <g transform="translate(565 225)"><path d="M0 0V-80H45V0M0 -27H45M0 -54H45" fill="none" stroke="var(--muted)" strokeWidth="2.5" /></g><T x={590} y={300} muted>Site</T>
      {s.trucks.filter((t) => t.status === 'transit').map((t) => {
        const [x, y] = along(t.progress * p)
        return <Truck key={t.id} x={x} y={y - 4} frame={frame} moving label={`${t.id} · ${Math.round(t.progress * 100)}%`} />
      })}
      <T x={320} y={40}>{count(s, (t) => t.status === 'transit')} on road · {tripMinutes(s)} min trip (est.)</T>
      <T x={320} y={68} muted>Traffic: {s.traffic}</T>
    </g>
  ),
}

const arrival = {
  done: (s) => s.trucks.some((t) => t.otpOk),
  figures: (s) => {
    const gate = s.trucks.filter((t) => t.status === 'gate')
    return [['At gate', `${gate.length}`], ...gate.map((t) => [`Truck ${t.id}`, `${t.reg}, ${t.otpOk ? 'code verified' : 'waiting for code'}, ${s.now - t.arrivedAt} min`]), ['Verified so far', `${count(s, (t) => t.otpOk)} of ${s.trucks.length}`]]
  },
  draw: (s, p, frame) => {
    const gate = s.trucks.filter((t) => t.status === 'gate')
    const open = gate.some((t) => t.otpOk)
    return (
      <g>
        <Ground />
        <rect x="490" y="200" width="14" height="100" fill="var(--muted)" />
        <g transform={`rotate(${open ? 70 * p : 0} 497 220)`}><rect x="497" y="213" width="120" height="14" rx="4" fill={open ? 'var(--ok)' : 'var(--bad)'} /></g>
        {gate.slice(0, 4).map((t, i) => (
          <g key={t.id}>
            <Truck x={430 - i * 115 - 60 * (1 - p)} y={292} frame={frame} />
            <T x={430 - i * 115} y={230}>Truck {t.id}</T>
            <T x={430 - i * 115} y={336} fill={t.otpOk ? 'var(--ok)' : 'var(--warn)'}>{t.otpOk ? '✓ Verified' : 'Code?'}</T>
          </g>
        ))}
        {gate.length === 0 && <T x={250} y={270} muted>No truck at the gate</T>}
        <T x={320} y={60}>{count(s, (t) => t.otpOk)} of {s.trucks.length} trucks verified</T>
      </g>
    )
  },
}

const pumping = {
  done: (s) => s.pour === 'done',
  figures: (s) => [['Placed', `${count(s, (t) => t.status === 'done') * TRUCK_M3} of ${BAYS.length * TRUCK_M3} m³`], ...s.trucks.filter((t) => t.status === 'pumping').map((t) => [`Pump ${t.pump}`, `truck ${t.id} into ${t.bay}, ${Math.round(t.progress * 100)}%`]), ['Water added at site', `${s.trucks.reduce((a, t) => a + t.water, 0)} L`]],
  draw: (s, p, frame) => {
    const live = s.trucks.filter((t) => t.status === 'pumping')
    return (
      <g>
        <Slab s={s} p={p} ox={320} oy={70} />
        {live.map((t) => {
          const i = BAYS.indexOf(t.bay), c = Math.floor(i / 2), r = i % 2
          const x = t.pump === 'P1' ? 60 : 580
          return (
            <g key={t.id}>
              <path d={`M${x} 280Q${x} 20 ${320 + (c - r) * 90} ${70 + (c + r + 1) * 45 - 22}`} fill="none" stroke="var(--ink)" strokeWidth="5" strokeDasharray="14 4" strokeDashoffset={-frame * 2} />
              <Truck x={x} y={305} frame={frame} moving />
              <T x={x} y={340}>{t.pump} · truck {t.id}</T>
            </g>
          )
        })}
        <T x={320} y={40}>{count(s, (t) => t.status === 'done') * TRUCK_M3} of {BAYS.length * TRUCK_M3} m³ placed</T>
      </g>
    )
  },
}

const lab = {
  done: (s) => s.trucks.length > 0 && s.trucks.every((t) => t.cube28 != null),
  figures: (s) => s.trucks.length
    ? s.trucks.map((t) => [`Truck ${t.id}, bay ${t.bay}`, t.cube28 != null ? `28-day ${t.cube28} MPa, ${t.cube28 >= 30 ? 'pass' : 'fail'}` : t.cube7 != null ? `7-day ${t.cube7} MPa` : 'cubes not tested'])
    : [['Cube samples', 'None yet']],
  draw: (s, p) => (
    <g>
      <T x={320} y={36} muted>Cube strength, 28-day target 30 MPa</T>
      {s.trucks.length === 0 && <T x={320} y={180} muted>No samples yet</T>}
      {s.trucks.map((t, i) => {
        const v = t.cube28 ?? t.cube7, x = 60 + i * 94
        const bad = v != null && v < (t.cube28 != null ? 30 : 21)
        const h = v == null ? 0 : v * 4 * p
        return (
          <g key={t.id}>
            <rect x={x} y={270 - h} width="44" height={h} fill={bad ? 'var(--bad)' : 'var(--ok)'} />
            <path d={`M${x + 44} ${270 - h}l14 -9v${h}l-14 9zM${x} ${270 - h}l14 -9h44l-14 9z`} fill="var(--grey)" stroke="var(--muted)" />
            <T x={x + 22} y={252 - h}>{v ?? '—'}</T>
            <T x={x + 22} y={300} muted>{t.bay}</T>
            <T x={x + 22} y={328} fill={bad ? 'var(--bad)' : undefined}>{v == null ? '' : bad ? '✕ low' : t.cube28 != null ? '✓ pass' : '7-day'}</T>
          </g>
        )
      })}
      <line x1="30" x2="610" y1="150" y2="150" stroke="var(--ink)" strokeWidth="2.5" strokeDasharray="6 5" />
      <line x1="30" x2="610" y1="270" y2="270" stroke="var(--line)" strokeWidth="3" />
    </g>
  ),
}

const sum = (s, kind) => s.trucks.filter((t) => money(s, t) === kind).reduce((a, t) => a + total(s, t), 0)
const billing = {
  done: (s) => s.pour === 'done' && s.trucks.every((t) => money(s, t) !== 'pending'),
  figures: (s) => [['Payable', rs(sum(s, 'payable'))], ['Held', rs(sum(s, 'held'))], ['Pending lab result', rs(sum(s, 'pending'))]],
  draw: (s, p) => (
    <g>
      {s.trucks.length === 0 && <T x={320} y={150} muted>Nothing to bill yet</T>}
      {s.trucks.map((t, i) => {
        const kind = money(s, t), y = 30 + i * 40
        return (
          <g key={t.id}>
            <T x={20} y={y + 20} anchor="start" muted>Truck {t.id}</T>
            <rect x="115" y={y} width={290 * p} height="28" rx="5" fill={kind === 'payable' ? 'var(--ok)' : kind === 'held' ? 'var(--bad)' : 'var(--grey)'} />
            <T x={620} y={y + 20} anchor="end">{rs(total(s, t))} {kind}</T>
          </g>
        )
      })}
      {[['Payable', 'payable', 'var(--ok)'], ['Held', 'held', 'var(--bad)'], ['Pending', 'pending', 'var(--muted)']].map(([label, kind, fill], i) => (
        <g key={kind}><T x={110 + i * 210} y={310} muted>{label}</T><T x={110 + i * 210} y={342} fill={fill}>{rs(sum(s, kind))}</T></g>
      ))}
    </g>
  ),
}

export const SCENES = { supplier, order, materials, procurement, dispatch, batching, quality, transit, arrival, pumping, lab, billing }
