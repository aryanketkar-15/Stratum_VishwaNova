// The 12 blueprint drawings of the whole journey. Each entry: done(s), figures(s), draw(s, p, frame)
// where p runs 0..1 as the step opens and frame drives the small repeating motion.
import { age, BAYS, LIMIT, MATERIALS, money, need, orderValue, PLANT_STOCK, remainingM3, shortfall, SUPPLIERS, total, TRUCK_M3, tripMinutes } from '../store'
import { reconcile } from './billing-calc'

const num = (n) => Math.round(n).toLocaleString('en-IN')
const rs = (paise) => `₹${num(paise / 100)}`
const picked = (s) => SUPPLIERS.find((x) => x.id === s.supplier)
const count = (s, f) => s.trucks.filter(f).length
const ORDER = { none: 'Not sent', sent: 'Awaiting RMC', accepted: 'Accepted', declined: 'Declined' }

const COBALT = 'var(--accent)'
const WIRE = 'var(--accent-wire)'

const T = ({ x, y, children, muted, mono, anchor = 'middle', fill }) => (
  <text
    x={x} y={y} textAnchor={anchor}
    fill={fill || (muted ? 'var(--muted)' : 'var(--ink)')}
    style={{
      fontFamily: mono || muted ? 'var(--font-mono)' : 'var(--font-sans)',
      fontVariantNumeric: 'tabular-nums',
      fontSize: muted ? '0.82rem' : '0.98rem',
      fontWeight: muted ? 500 : 700,
    }}
  >{children}</text>
)

const Ground = ({ y = 300 }) => (
  <g>
    <line x1="24" x2="616" y1={y} y2={y} stroke="var(--line-strong)" strokeWidth="1.5" />
    <line x1="24" x2="616" y1={y + 4} y2={y + 4} stroke={WIRE} strokeWidth="0.8" strokeDasharray="4 6" />
  </g>
)

const Bar = ({ x, y, w, h, value, fill }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="2" fill="var(--panel)" stroke="var(--line-strong)" strokeWidth="1" />
    <rect x={x + 1} y={y + 1} width={Math.max(0, (w - 2) * Math.max(0, Math.min(1, value)))} height={Math.max(0, h - 2)} rx="1" fill={fill} />
  </g>
)

function Silo({ x, y, w = 70, h = 150, level, fill, mark }) {
  const r = w / 2, fh = h * Math.max(0, Math.min(1, level))
  return (
    <g transform={`translate(${x} ${y})`} stroke={COBALT} strokeWidth="1.15">
      <path d={`M${r * 0.3} ${h + 30}V${h}M${w - r * 0.3} ${h + 30}V${h}`} fill="none" stroke="var(--line-strong)" />
      <rect width={w} height={h} fill="rgba(255,255,255,0.88)" stroke="none" />
      <rect y={h - fh} width={w} height={fh} fill={fill} fillOpacity="0.82" stroke="none" />
      <ellipse cx={r} cy={h} rx={r} ry="8.5" fill={fh > 0 ? fill : 'var(--panel)'} fillOpacity={fh > 0 ? 0.85 : 1} />
      {fh > 0 && <ellipse cx={r} cy={h - fh} rx={r} ry="8.5" fill={fill} fillOpacity="0.92" />}
      <path d={`M0 0V${h}M${w} 0V${h}`} fill="none" />
      <ellipse cx={r} cy="0" rx={r} ry="8.5" fill="var(--panel)" />
      {mark != null && mark <= 1 && (
        <line x1="-8" x2={w + 8} y1={h - h * mark} y2={h - h * mark} stroke="var(--ink)" strokeWidth="1.75" strokeDasharray="5 3" />
      )}
    </g>
  )
}

function Truck({ x, y, frame, moving, label, tone = COBALT }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-34" y="-8" width="62" height="6" fill="var(--ink)" />
      <path d="M-34 -30Q-28 -45 -6 -43L12 -35V-10H-26Z" fill="var(--panel)" stroke={COBALT} strokeWidth="1.35" />
      {[0, 1, 2].map((i) => {
        const dx = -28 + ((i * 13 + (moving ? frame : 0)) % 36)
        return <line key={i} x1={dx} y1="-39" x2={dx + 6} y2="-12" stroke={tone} strokeWidth="3.5" />
      })}
      <path d="M16 -30H30L38 -18V-4H16Z" fill={tone} stroke="var(--ink)" strokeWidth="1" />
      {[-22, -4, 28].map((cx) => <circle key={cx} cx={cx} cy="0" r="6.5" fill="var(--ink)" />)}
      {label && <T x={0} y={-52} mono>{label}</T>}
    </g>
  )
}

const Plant = ({ x, y, fill = 'rgba(31,79,216,0.08)' }) => (
  <g transform={`translate(${x} ${y})`} stroke={COBALT} strokeWidth="1.2">
    <path d="M0 0V-50H34V0Z" fill={fill} />
    <path d="M34 0V-50L48 -60V-10Z" fill="rgba(31,79,216,0.04)" />
    <path d="M0 -50L14 -60H48L34 -50Z" fill="var(--panel)" />
    <rect x="8" y="-86" width="18" height="30" rx="2" fill="var(--panel)" />
    <line x1="8" y1="-64" x2="26" y2="-64" stroke={WIRE} strokeWidth="1" />
  </g>
)

// isometric 3 x 2 wireframe slab matching Journey.jsx
function Slab({ s, p, ox = 250, oy = 70, size = 1 }) {
  const pt = (c, r, up = 0) => `${ox + (c - r) * 90 * size},${oy + (c + r) * 45 * size - up}`
  const quad = (c, r, k = 1, up = 0) => [pt(c, r, up), pt(c + k, r, up), pt(c + k, r + 1, up), pt(c, r + 1, up)].join(' ')
  return BAYS.map((bay, i) => {
    const c = Math.floor(i / 2), r = i % 2
    const t = s.trucks.find((x) => x.bay === bay)
    const f = !t ? 0 : t.status === 'done' ? 1 : t.status === 'pumping' ? t.progress : 0
    return (
      <g key={bay} stroke={COBALT} strokeWidth="1.15">
        <polygon points={quad(c, r)} fill="rgba(255,255,255,0.88)" />
        {f > 0 && (
          <polygon
            points={quad(c, r, f * p, 8 * size)}
            fill={t.water > 0 ? 'var(--amber)' : 'var(--blue)'}
            stroke={t.water > 0 ? 'var(--warn)' : COBALT}
            strokeWidth="1.25"
          />
        )}
        <g stroke="none">
          <T x={ox + (c - r) * 90 * size} y={oy + (c + r + 1) * 45 * size + 5} mono>
            {bay}{f === 1 ? ' ✓' : f > 0 ? ` ${Math.round(f * 100)}%` : ''}
          </T>
        </g>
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
        <rect
          x={cx - 90} y="34" width="180" height="298" rx="4"
          fill={on ? 'var(--tint)' : 'rgba(255,255,255,0.88)'}
          stroke={on ? COBALT : 'var(--line)'}
          strokeWidth={on ? 2 : 1}
        />
        {on && <rect x={cx - 90} y="34" width="180" height="4" fill={COBALT} />}
        <Plant x={cx - 24} y={162} fill={on ? 'rgba(31,79,216,0.22)' : 'rgba(31,79,216,0.06)'} />
        <T x={cx} y={196}>{x.name}</T>
        <T x={cx} y={222} muted mono>{rs(x.rate)}/m³ · {x.km} km</T>
        <Bar x={cx - 68} y={244} w={136} h={12} value={(x.onTime / 100) * p} fill={on ? COBALT : 'var(--line-strong)'} />
        <T x={cx} y={282} muted mono>{x.onTime}% on time</T>
        <T x={cx} y={314} fill={COBALT} mono>{on ? 'SELECTED' : 'QUOTE'}</T>
      </g>
    )
  }),
}

const order = {
  done: (s) => s.order === 'accepted' || s.order === 'declined',
  figures: (s) => [['Grade', 'M30'], ['Volume', `${BAYS.length * TRUCK_M3} m³`], ['Value', picked(s) ? rs(orderValue(s)) : 'No supplier yet'], ['Status', ORDER[s.order]]],
  draw: (s, p) => {
    const x = s.order === 'none' ? 160 : 160 + 260 * p
    return (
      <g>
        <Ground />
        <line x1="125" x2="515" y1="155" y2="155" stroke={COBALT} strokeWidth="1.2" strokeDasharray="6 5" opacity="0.65" />
        {/* developer tower wireframe */}
        <g transform="translate(56 300)" stroke={COBALT} strokeWidth="1.2" fill="rgba(31,79,216,0.05)">
          <rect x="0" y="-96" width="62" height="96" />
          <path d="M0 -32H62M0 -64H62M21 0V-96M41 0V-96" fill="none" />
        </g>
        <Plant x={522} y={300} />
        <T x={87} y={328} muted mono>DEVELOPER</T>
        <T x={546} y={328} muted mono>RMC PLANT</T>
        <g transform={`translate(${x} 108)`}>
          <rect width="74" height="94" rx="3" fill="var(--panel)" stroke={COBALT} strokeWidth="1.6" />
          <rect width="74" height="14" rx="2" fill="var(--tint)" />
          {[30, 46, 62, 78].map((y) => <line key={y} x1="12" x2="62" y1={y} y2={y} stroke="var(--line-strong)" strokeWidth="2.5" />)}
        </g>
        <T x={320} y={58} mono>{ORDER[s.order].toUpperCase()}</T>
        <T x={320} y={258} muted mono>M30 · {BAYS.length * TRUCK_M3} m³</T>
      </g>
    )
  },
}

const siloRow = (s, p, y, h) => MATERIALS.map((m, i) => {
  const cap = Math.max(PLANT_STOCK[m], s.stock[m], need(remainingM3(s))[m])
  const short = shortfall(s)[m]
  return (
    <g key={m}>
      <Silo x={40 + i * 120} y={y} h={h} level={(s.stock[m] / cap) * p} mark={need(remainingM3(s))[m] / cap} fill={short ? 'var(--bad)' : COBALT} />
      <T x={75 + i * 120} y={y + h + 52} muted mono>{m.toUpperCase()}</T>
      <T x={75 + i * 120} y={y + h + 74} mono>{num(s.stock[m])} kg</T>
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
      <T x={320} y={32} muted mono>DASHED LINE: NEEDED FOR {remainingM3(s)} m³</T>
      {siloRow(s, p, 70, 178)}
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
      {s.purchases.length === 0 && <T x={320} y={175} muted mono>NO PURCHASE ORDERS</T>}
      {s.purchases.slice(-4).map((x, i) => {
        const way = x.received ? 1 : Math.min(0.92, (s.now - x.at) / Math.max(1, x.due - x.at))
        const y = 70 + i * 82
        return (
          <g key={x.id}>
            <line x1="40" x2="500" y1={y + 8} y2={y + 8} stroke="var(--line-strong)" strokeWidth="1.5" strokeDasharray="6 4" />
            <Truck x={80 + 390 * way * p} y={y} frame={frame} moving={!x.received} tone={x.received ? 'var(--ok)' : COBALT} />
            <T x={40} y={y + 32} anchor="start" muted mono>{x.id} · {num(x.kg)} kg {x.material}</T>
            <T x={614} y={y + 4} anchor="end" mono fill={x.received ? 'var(--ok)' : COBALT}>{x.received ? '✓ IN STORE' : 'ON WAY'}</T>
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
      <T x={320} y={36} mono>{(s.pour === 'idle' ? 'PLAN' : s.pour === 'on' ? 'RUNNING' : 'FINISHED')} · GAP {s.gap} MIN</T>
      {BAYS.map((bay, i) => {
        const y = 62 + i * 42, t = s.trucks[i], x = 128 + i * 54
        return (
          <g key={bay}>
            <T x={22} y={y + 19} anchor="start" muted mono>T{i + 1}</T>
            <rect x={x} y={y} width={200 * p} height="26" rx="2" fill={t ? (t.status === 'done' ? 'var(--green)' : 'var(--tint)') : 'var(--panel)'} stroke={t ? (t.status === 'done' ? 'var(--ok)' : COBALT) : 'var(--line-strong)'} strokeWidth="1.2" />
            <T x={616} y={y + 19} anchor="end" muted mono>{bay}{t ? ` · ${t.status}` : ''}</T>
          </g>
        )
      })}
      <T x={320} y={338} mono fill={s.siteReady ? 'var(--ok)' : 'var(--bad)'}>{s.siteReady ? '✓ SITE READY' : '✕ SITE NOT READY'}</T>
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
              <Silo x={x + 10} y={50} w={50} h={68} level={s.stock[m] / Math.max(PLANT_STOCK[m], s.stock[m])} fill={COBALT} />
              <T x={x + 35} y={32} muted mono>{m.toUpperCase()}</T>
              <path d={`M${x + 35} 148Q${x + 35} 184 320 194`} fill="none" stroke={mixing ? COBALT : 'var(--line-strong)'} strokeWidth="2.5" strokeDasharray="8 6" strokeDashoffset={mixing ? -frame * 2 : 0} />
              <T x={x + 35} y={168} mono>{t ? `${num(t.actual[m])} kg` : '—'}</T>
            </g>
          )
        })}
        <circle cx="320" cy="235" r="40" fill="var(--panel)" stroke={COBALT} strokeWidth="1.6" />
        <g transform={`rotate(${mixing ? frame * 6 : 0} 320 235)`}><path d="M320 202V268M287 235H353" stroke={COBALT} strokeWidth="5" strokeLinecap="round" /></g>
        <Truck x={320} y={320} frame={frame} moving={mixing} />
        <T x={604} y={300} anchor="end" mono>{t ? `TRUCK ${t.id} / ${BAYS.length}` : 'IDLE'}</T>
        {t && <rect x="424" y="316" width={180 * p} height="5" rx="1" fill={COBALT} />}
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
      <T x={320} y={30} muted mono>AGE SINCE MIXING VS {LIMIT} MIN LIMIT</T>
      {s.trucks.length === 0 && <T x={320} y={180} muted mono>NO CONCRETE MIXED YET</T>}
      {s.trucks.map((t, i) => {
        const a = age(s, t), y = 58 + i * 44
        return (
          <g key={t.id}>
            <T x={22} y={y + 18} anchor="start" muted mono>TRUCK {t.id}</T>
            <Bar x={118} y={y} w={354} h={24} value={(a / 150) * p} fill={a > LIMIT ? 'var(--bad)' : a > 90 ? 'var(--warn)' : 'var(--ok)'} />
            <T x={616} y={y + 18} anchor="end" mono>{a} min{t.water ? ` +${t.water}L` : ''}</T>
          </g>
        )
      })}
      <line x1={118 + 354 * (LIMIT / 150)} x2={118 + 354 * (LIMIT / 150)} y1="46" y2="322" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="5 4" />
      <T x={118 + 354 * (LIMIT / 150)} y={346} muted mono>{LIMIT} MIN</T>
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
      <polyline points={ROUTE.join(' ')} fill="none" stroke="var(--line-strong)" strokeWidth="26" strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={ROUTE.join(' ')} fill="none" stroke={s.traffic === 'jam' ? 'var(--amber)' : 'var(--panel)'} strokeWidth="23" strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={ROUTE.join(' ')} fill="none" stroke={COBALT} strokeWidth="1.8" strokeDasharray="10 8" opacity="0.8" />
      <Plant x={20} y={260} /><T x={55} y={332} muted mono>PLANT</T>
      <g transform="translate(565 225)" stroke={COBALT} strokeWidth="1.3" fill="rgba(31,79,216,0.06)">
        <rect x="0" y="-80" width="46" height="80" />
        <path d="M0 -27H46M0 -54H46M15 0V-80M31 0V-80" fill="none" />
      </g>
      <T x={588} y={298} muted mono>SITE</T>
      {s.trucks.filter((t) => t.status === 'transit').map((t) => {
        const [x, y] = along(t.progress * p)
        return <Truck key={t.id} x={x} y={y - 4} frame={frame} moving label={`T${t.id} · ${Math.round(t.progress * 100)}%`} />
      })}
      <T x={320} y={38} mono>{count(s, (t) => t.status === 'transit')} ON ROAD · {tripMinutes(s)} MIN EST.</T>
      <T x={320} y={64} muted mono>TRAFFIC: {s.traffic.toUpperCase()}</T>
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
        <rect x="490" y="198" width="14" height="102" fill="var(--panel)" stroke={COBALT} strokeWidth="1.4" />
        <g transform={`rotate(${open ? 70 * p : 0} 497 218)`}>
          <rect x="497" y="212" width="116" height="12" rx="2" fill={open ? 'var(--ok)' : 'var(--bad)'} />
        </g>
        {gate.slice(0, 4).map((t, i) => (
          <g key={t.id}>
            <Truck x={430 - i * 115 - 60 * (1 - p)} y={292} frame={frame} />
            <T x={430 - i * 115} y={230} mono>T{t.id}</T>
            <T x={430 - i * 115} y={334} mono fill={t.otpOk ? 'var(--ok)' : 'var(--warn)'}>{t.otpOk ? '✓ VERIFIED' : 'CODE?'}</T>
          </g>
        ))}
        {gate.length === 0 && <T x={250} y={266} muted mono>NO TRUCK AT THE GATE</T>}
        <T x={320} y={56} mono>{count(s, (t) => t.otpOk)} / {s.trucks.length} VERIFIED</T>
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
        <Slab s={s} p={p} ox={320} oy={74} />
        {live.map((t) => {
          const i = BAYS.indexOf(t.bay), c = Math.floor(i / 2), r = i % 2
          const x = t.pump === 'P1' ? 66 : 574
          return (
            <g key={t.id}>
              <path d={`M${x} 280Q${x} 24 ${320 + (c - r) * 90} ${74 + (c + r + 1) * 45 - 22}`} fill="none" stroke={COBALT} strokeWidth="3.5" strokeDasharray="10 5" strokeDashoffset={-frame * 2} />
              <Truck x={x} y={304} frame={frame} moving />
              <T x={x} y={338} mono>{t.pump} · T{t.id}</T>
            </g>
          )
        })}
        <T x={320} y={40} mono>{count(s, (t) => t.status === 'done') * TRUCK_M3} / {BAYS.length * TRUCK_M3} m³ PLACED</T>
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
      <T x={320} y={34} muted mono>CUBE STRENGTH · TARGET 30 MPa</T>
      {s.trucks.length === 0 && <T x={320} y={180} muted mono>NO SAMPLES YET</T>}
      {s.trucks.map((t, i) => {
        const v = t.cube28 ?? t.cube7, x = 60 + i * 94
        const bad = v != null && v < (t.cube28 != null ? 30 : 21)
        const h = v == null ? 0 : v * 4 * p
        return (
          <g key={t.id}>
            <rect x={x} y={270 - h} width="44" height={h} fill={bad ? 'var(--red)' : 'var(--green)'} stroke={bad ? 'var(--bad)' : 'var(--ok)'} strokeWidth="1.2" />
            <path d={`M${x + 44} ${270 - h}l14 -9v${h}l-14 9zM${x} ${270 - h}l14 -9h44l-14 9z`} fill="rgba(255,255,255,0.88)" stroke={bad ? 'var(--bad)' : COBALT} strokeWidth="1" />
            <T x={x + 22} y={248 - h} mono>{v ?? '—'}</T>
            <T x={x + 22} y={300} muted mono>{t.bay}</T>
            <T x={x + 22} y={326} mono fill={bad ? 'var(--bad)' : 'var(--ok)'}>{v == null ? '' : bad ? '✕ LOW' : t.cube28 != null ? '✓ PASS' : '7-DAY'}</T>
          </g>
        )
      })}
      <line x1="28" x2="612" y1="150" y2="150" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="6 4" />
      <line x1="28" x2="612" y1="270" y2="270" stroke="var(--line-strong)" strokeWidth="1.5" />
    </g>
  ),
}

const billing = {
  done: (s) => s.pour === 'done' && s.trucks.every((t) => money(s, t) !== 'pending'),
  figures: (s) => {
    const { by } = reconcile(s)
    return [['Payable', rs(by.payable)], ['Held', rs(by.held)], ['Pending lab result', rs(by.pending)]]
  },
  draw: (s, p) => (
    <g>
      {reconcile(s).billed.length === 0 && <T x={320} y={145} muted mono>NOTHING TO BILL YET</T>}
      {reconcile(s).billed.map((t, i) => {
        const kind = money(s, t), y = 30 + i * 39
        const bg = kind === 'payable' ? 'var(--green)' : kind === 'held' ? 'var(--red)' : 'var(--tint)'
        const stroke = kind === 'payable' ? 'var(--ok)' : kind === 'held' ? 'var(--bad)' : COBALT
        return (
          <g key={t.id}>
            <T x={22} y={y + 19} anchor="start" muted mono>T{t.id}</T>
            <rect x="92" y={y} width="320" height="26" rx="2" fill="var(--panel)" stroke="var(--line)" strokeWidth="1" />
            <rect x="93" y={y + 1} width={Math.max(0, 318 * p)} height="24" rx="1" fill={bg} stroke={stroke} strokeWidth="1.2" />
            <T x={616} y={y + 19} anchor="end" mono>{rs(total(s, t))} {kind.toUpperCase()}</T>
          </g>
        )
      })}
      <rect x="28" y="280" width="584" height="68" rx="3" fill="var(--tint)" stroke="var(--accent-line)" strokeWidth="1" />
      <rect x="28" y="280" width="4" height="68" fill={COBALT} />
      {[['PAYABLE', 'payable', 'var(--ok)'], ['HELD', 'held', 'var(--bad)'], ['PENDING', 'pending', COBALT]].map(([label, kind, fill], i) => (
        <g key={kind}>
          <T x={130 + i * 195} y={306} muted mono>{label}</T>
          <T x={130 + i * 195} y={334} fill={fill} mono>{rs(reconcile(s).by[kind])}</T>
        </g>
      ))}
    </g>
  ),
}

export const SCENES = { supplier, order, materials, procurement, dispatch, batching, quality, transit, arrival, pumping, lab, billing }
