import { useEffect, useState } from 'react'
import { rupees, statusOf } from './api'

// Original isometric blueprint drawing of one floor being poured. x runs right-down, y left-down, z up.
const iso = (x, y, z = 0) => [(x - y) * 0.866, (x + y) * 0.5 - z]
const pts = (list) => list.map((p) => iso(...p).join(',')).join(' ')

const COBALT = '#1f4fd8'
const WIRE = 'rgba(31, 79, 216, 0.32)'
const WIRE_SOFT = 'rgba(31, 79, 216, 0.16)'
const CONTEXT_STROKE = '#bdb7a9'

function Box({ x, y, z = 0, w, d, h, top, left, right, stroke, strokeWidth = 0.75, className, onClick }) {
  const s = stroke ? { stroke, strokeWidth, strokeLinejoin: 'round' } : {}
  return (
    <g className={className} onClick={onClick}>
      <polygon fill={left} points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} {...s} />
      <polygon fill={right} points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} {...s} />
      <polygon fill={top} points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} {...s} />
    </g>
  )
}

// crisp 14px inline vector icons (CSP-safe, zero external assets)
const ICONS = {
  bay: <path d="M2 7l5-3 5 3-5 3-5-3zm0 3.5L7 13l5-2.5" />,
  truck: <><path d="M1.5 4h7v6h-7zM8.5 6h2.8l1.7 2v2h-4.5z" /><circle cx="4" cy="11" r="1.2" /><circle cx="10.8" cy="11" r="1.2" /></>,
  cube: <path d="M7 1.5l5 2.8v5.4L7 12.5 2 9.7V4.3L7 1.5zm0 0v5.5m0 0l5-2.7M7 7L2 4.3" />,
  money: <><rect x="1.5" y="3.5" width="11" height="7" rx="1" /><circle cx="7" cy="7" r="1.6" /></>,
  alert: <><path d="M7 2L1.5 12h11L7 2z" /><path d="M7 6v2.8M7 10.6v.1" /></>,
  plant: <path d="M2 12V6l3.5 2V6L9 8V3h3v9H2z" />,
}

function Callout({ kind = 'bay', eyebrow, title, subtitle, className = '', onClick, active }) {
  const body = (
    <>
      <span className="callout-head">
        <span className="callout-icon" aria-hidden="true">
          <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            {ICONS[kind] ?? ICONS.bay}
          </svg>
        </span>
        <span className="eyebrow">{eyebrow}</span>
      </span>
      <strong>{title}</strong>
      {subtitle && <small>{subtitle}</small>}
    </>
  )
  const cls = `callout ${active ? 'callout-active' : ''} ${className}`.trim()
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{body}</button>
  return <div className={cls}>{body}</div>
}

const FILL = {
  green: { top: '#b7e3d4', left: '#98d1be', right: '#a7dac9', stroke: '#0b5c45' },
  red: { top: '#f4bec9', left: '#e69ead', right: '#eeadb9', stroke: '#9c1f3a' },
  amber: { top: '#f3ddb0', left: '#e5c98e', right: '#ecd29e', stroke: '#75500f' },
  blue: { top: '#c4d6f8', left: '#a6c0f2', right: '#b5cbf5', stroke: '#174199' },
}
const TRUCK_AT = [-150, -40, 120, 120, 120, 315] // along the site road per phase

export const PHASES = ['Mixed at plant', 'On the road', 'Gate check', 'Pour', 'Cube test', 'Payment']

// faint surrounding architectural site blocks so the cobalt wireframe tower reads as the clear focal point
const CONTEXT_BLOCKS = [
  [-300, -90, 56, 48, 22],
  [-110, -145, 72, 46, 36],
  [275, -105, 68, 62, 48],
  [290, 28, 52, 42, 18],
  [-290, 215, 64, 34, 14],
]

export function Scene({ phase, bays, open, hovered, onHover }) {
  const [tx, ty] = iso(TRUCK_AT[phase], 196)
  const [baseTx, baseTy] = iso(0, 196)
  const datumLeft = iso(-24, 140, 0)

  return (
    <svg viewBox="-365 -235 740 520" className={`scene phase-${phase + 1}`} aria-hidden="true">
      {/* faint plot perimeter and site grid reference lines */}
      <polygon fill="rgba(255,255,255,0.42)" stroke={CONTEXT_STROKE} strokeWidth="0.9" strokeDasharray="5 5" points={pts([[-245, -75], [375, -75], [375, 255], [-245, 255]])} />
      <polyline fill="none" stroke={WIRE_SOFT} strokeWidth="0.7" points={pts([[-245, 0], [375, 0]])} />
      <polyline fill="none" stroke={WIRE_SOFT} strokeWidth="0.7" points={pts([[0, -75], [0, 255]])} />
      <polyline fill="none" stroke={WIRE_SOFT} strokeWidth="0.7" points={pts([[210, -75], [210, 255]])} />

      {/* faint surrounding context buildings (outline only) */}
      <g className="context-mass">
        {CONTEXT_BLOCKS.map(([x, y, w, d, h], i) => (
          <Box key={i} x={x} y={y} w={w} d={d} h={h}
            top="rgba(247,245,240,0.6)" left="rgba(232,228,219,0.45)" right="rgba(240,236,229,0.45)"
            stroke={CONTEXT_STROKE} strokeWidth="0.7" />
        ))}
      </g>

      {/* site road and dashed cobalt route center-line */}
      <polygon fill="rgba(255,255,255,0.72)" stroke={CONTEXT_STROKE} strokeWidth="0.9" points={pts([[-245, 176], [375, 176], [375, 222], [-245, 222]])} />
      <polyline className="lane" points={pts([[-245, 199], [375, 199]])} />

      {/* light architectural trees */}
      {[[248, 8], [260, 58], [248, 110], [-42, -38], [28, -44]].map(([x, y]) => {
        const [cx, cy] = iso(x, y)
        return (
          <g key={`${x}.${y}`}>
            <line x1={cx} y1={cy} x2={cx} y2={cy - 13} stroke={CONTEXT_STROKE} strokeWidth="1.2" />
            <ellipse cx={cx} cy={cy - 22} rx="10" ry="14" fill="rgba(183,227,212,0.38)" stroke={CONTEXT_STROKE} strokeWidth="0.9" />
          </g>
        )
      })}

      {/* batching plant (drafted wireframe, highlighted on phase 01) */}
      <g className="plant">
        <Box x={-202} y={88} w={62} d={46} h={34} top="#ffffff" left="rgba(31,79,216,0.06)" right="rgba(31,79,216,0.03)" stroke={COBALT} strokeWidth="0.95" />
        <Box x={-190} y={56} w={20} d={20} h={88} top="#ffffff" left="rgba(31,79,216,0.09)" right="rgba(31,79,216,0.04)" stroke={COBALT} strokeWidth="0.95" />
        <Box x={-160} y={56} w={20} d={20} h={72} top="#ffffff" left="rgba(31,79,216,0.09)" right="rgba(31,79,216,0.04)" stroke={COBALT} strokeWidth="0.95" />
        <text className="scene-label" x={iso(-170, 146, 0)[0]} y={iso(-170, 146, 0)[1] + 10}>PLANT</text>
      </g>

      {/* elevation datum line on the left side of the building */}
      <g className="datum">
        <line x1={datumLeft[0]} y1={datumLeft[1]} x2={datumLeft[0]} y2={datumLeft[1] - 150} stroke={WIRE} strokeWidth="0.8" strokeDasharray="3 3" />
        {[0, 1, 2, 3, 4].map((floor) => {
          const [dx, dy] = iso(-24, 140, floor * 34 + 6)
          return (
            <g key={floor}>
              <line x1={dx - 6} y1={dy} x2={iso(0, 140, floor * 34 + 6)[0]} y2={dy} stroke={floor === 4 ? COBALT : WIRE} strokeWidth="0.8" />
              <text className={`datum-text ${floor === 4 ? 'datum-active' : ''}`} x={dx - 10} y={dy} textAnchor="end" dominantBaseline="middle">F{floor + 1}</text>
            </g>
          )
        })}
      </g>

      {/* structural building frame (cobalt wireframe floors 1-4) */}
      {[0, 1, 2, 3].map((floor) => (
        <g key={floor}>
          <Box x={0} y={0} z={floor * 34} w={210} d={140} h={6}
            top="rgba(255,255,255,0.82)" left="rgba(31,79,216,0.09)" right="rgba(31,79,216,0.05)"
            stroke={COBALT} strokeWidth="0.85" />
          {[0, 70, 140, 204].flatMap((x) => [0, 134].map((y) => (
            <Box key={`${x}.${y}`} x={x} y={y} z={floor * 34 + 6} w={6} d={6} h={28}
              top="#eef3fe" left="rgba(31,79,216,0.14)" right="rgba(31,79,216,0.08)"
              stroke={COBALT} strokeWidth="0.7" />
          )))}
          <polygon fill={COBALT} fillOpacity="0.04" stroke={WIRE} strokeWidth="0.6"
            points={pts([[0, 140, floor * 34 + 6], [210, 140, floor * 34 + 6], [210, 140, floor * 34 + 34], [0, 140, floor * 34 + 34]])} />
        </g>
      ))}
      <Box x={0} y={0} z={136} w={210} d={140} h={6} top="#ffffff" left="rgba(31,79,216,0.12)" right="rgba(31,79,216,0.07)" stroke={COBALT} strokeWidth="1.15" />

      {/* active 5th floor bays: letters run along x, numbers along y */}
      {bays.map((b, i) => {
        const x = Math.floor(i / 2) * 70, y = (i % 2) * 70
        const [lx, ly] = iso(x + 35, y + 35, 152)
        const palette = b.load ? (FILL[b.tone] ?? FILL.blue) : null
        const isHover = hovered === b.bay
        return (
          <g
            key={b.bay}
            className={`slab ${b.load ? 'filled' : ''} ${b.tone === 'red' ? 'alert' : ''} ${isHover ? 'is-hover' : ''}`}
            style={{ '--i': i }}
            onClick={() => b.load && open?.(b.load.id)}
            onMouseEnter={() => onHover?.(b.bay)}
            onMouseLeave={() => onHover?.(null)}
          >
            <Box x={x + 2} y={y + 2} z={142} w={66} d={66} h={b.load ? 10 : 2}
              top={palette ? palette.top : 'rgba(255,255,255,0.9)'}
              left={palette ? palette.left : 'rgba(31,79,216,0.08)'}
              right={palette ? palette.right : 'rgba(31,79,216,0.04)'}
              stroke={isHover ? COBALT : palette ? palette.stroke : WIRE}
              strokeWidth={isHover ? 2.2 : palette ? 1.1 : 0.8} />
            <text className="bay-label" x={lx} y={ly + (b.load ? 0 : 8)}>{b.bay}</text>
          </g>
        )
      })}

      {/* gate marker on road */}
      <g className="gate-mark">
        <line x1={iso(120, 174, 0)[0]} y1={iso(120, 174, 0)[1]} x2={iso(120, 174, 24)[0]} y2={iso(120, 174, 24)[1]} stroke={COBALT} strokeWidth="1.2" />
        <circle cx={iso(120, 174, 24)[0]} cy={iso(120, 174, 24)[1]} r="2.8" fill={COBALT} />
        <text className="scene-label" x={iso(120, 168, 30)[0]} y={iso(120, 168, 30)[1]}>GATE</text>
      </g>

      {/* articulated pump boom (phase 04 Pour) */}
      <polyline className="boom" points={pts([[120, 182, 34], [150, 190, 215], [105, 70, 232], [105, 70, 165]])} />

      {/* mixer truck moving smoothly along the site road */}
      <g className="truck" style={{ transform: `translate(${tx}px, ${ty}px)` }}>
        <g transform={`translate(${-baseTx}, ${-baseTy})`}>
          <Box x={-30} y={188} z={6} w={60} d={16} h={5} top="#474e59" left="#161d29" right="#2c3442" stroke="#161d29" strokeWidth="0.6" />
          <Box x={-28} y={187} z={11} w={38} d={18} h={22} top="#4b73e5" left={COBALT} right="#2f5cd8" stroke="#174199" strokeWidth="0.7" />
          <Box x={14} y={187} z={11} w={16} d={18} h={18} top="#ffffff" left="#e8e4db" right="#f2efe9" stroke={COBALT} strokeWidth="0.75" />
          {[-20, -4, 22].map((x) => { const [cx, cy] = iso(x, 206, 5); return <circle key={x} cx={cx} cy={cy} r="5.2" fill="#161d29" /> })}
        </g>
      </g>

      {/* cube test specimens (phase 05 Cube test) */}
      <g className="cubes">
        <Box x={255} y={150} w={16} d={16} h={16} top="#ffffff" left="rgba(31,79,216,0.1)" right="rgba(31,79,216,0.05)" stroke={COBALT} strokeWidth="0.9" />
        <Box x={278} y={150} w={16} d={16} h={16} top="#ffffff" left="rgba(31,79,216,0.1)" right="rgba(31,79,216,0.05)" stroke={COBALT} strokeWidth="0.9" />
        <Box x={266} y={172} w={16} d={16} h={16} top="#ffffff" left="rgba(31,79,216,0.1)" right="rgba(31,79,216,0.05)" stroke={COBALT} strokeWidth="0.9" />
        <text className="scene-label" x={iso(272, 198, 0)[0]} y={iso(272, 198, 0)[1] + 10}>CUBES</text>
      </g>
    </svg>
  )
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// the main finding of each step, with the figures behind it
export function phaseSummary(phase, loads, totals) {
  const has = (code) => loads.filter((l) => l.findings.some((f) => f.code === code)).length
  const is = (...statuses) => loads.filter((l) => statuses.includes(l.status)).length
  const volume = (list) => `${list.reduce((n, l) => n + l.volume_m3, 0)} m³`
  const waiting = loads.filter((l) => !l.check && !l.rejected)
  const poured = loads.filter((l) => l.check)
  const limit = loads[0]?.po.time_limit_min ?? '-'
  const bad = is('review', 'held', 'retest')
  return [
    [`${count(loads.length, 'truck')} mixed, ${volume(loads)}`, [['Batches off target by more than 2%', has('drift')]]],
    [`${count(is('transit', 'batched'), 'truck')} on the way`, [['Time limit, mixing to pour', `${limit} min`], ['Trucks past the limit', has('late')]]],
    [is('arrived') ? `${count(is('arrived'), 'truck')} waiting at the gate` : 'No truck waiting at the gate',
      [...(waiting.length ? [['Longest since mixing', `${Math.max(...waiting.map((l) => l.age_min))} min`]] : []), ['Trucks with water added', has('water')], ['Trucks refused', is('rejected')]]],
    [`${count(poured.length, 'truck')} poured, ${volume(poured)}`, [['Poured after the time limit', poured.filter((l) => l.findings.some((f) => f.code === 'late')).length]]],
    [bad ? `${count(bad, 'truck')} failed or unclear` : `${count(is('safe', 'released'), 'truck')} passed the 28-day test`,
      [['Passed', is('safe', 'released')], ['Waiting for a result', is('poured', 'warning')], ['Weak at 7 days', is('warning')]]],
    totals ? [`${rupees(totals.payable)} safe to pay`, [['Held', rupees(totals.held)], ['Waiting for a test', rupees(totals.pending)]]] : ['Payment', []],
  ][phase]
}

export function useJourneyState() {
  const [phase, setPhase] = useState(4)
  const [playing, setPlaying] = useState(false)
  const [hovered, setHovered] = useState(null)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setPhase((p) => (p + 1) % PHASES.length), 2800)
    return () => clearInterval(id)
  }, [playing])
  const pick = (i) => { setPlaying(false); setPhase(i) }
  return { phase, playing, setPlaying, hovered, setHovered, pick }
}

// Left-rail controls: active phase summary, KPI rows, Play/Pause, and keyboard-accessible bay selector
export function JourneyRail({ phase, playing, setPlaying, bays, loads, totals, open, hovered, setHovered }) {
  const [headline, rows] = phaseSummary(phase, loads, totals)
  return (
    <div className="journey-rail">
      <div className="phase-head">
        <div>
          <span className="eyebrow">Phase {String(phase + 1).padStart(2, '0')} / 0{PHASES.length}</span>
          <h3>{PHASES[phase]}</h3>
        </div>
        <button className="phase-play" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play steps'}</button>
      </div>
      <div className="finding" key={phase}>
        <p>{headline}</p>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>
      <div className="baylist-wrap">
        <span className="eyebrow">Pour bays (A1–C2)</span>
        <div className="baylist">
          {bays.map((b) => (
            <button
              key={b.bay}
              className={`${b.tone} ${hovered === b.bay ? 'is-hover' : ''}`.trim()}
              disabled={!b.load}
              onClick={() => open(b.load.id)}
              onMouseEnter={() => setHovered(b.bay)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(b.bay)}
              onBlur={() => setHovered(null)}
            >
              <b>{b.bay}</b>
              <span>{b.load ? statusOf(b.load.status)[0] : 'Not poured'}</span>
              <small className="code">{b.load ? `${b.load.truck}${b.more ? ` +${b.more}` : ''}` : ''}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// choose up to 3 calm, high-signal floating callout cards positioned outside the building footprint
function calloutsFor(phase, bays, loads, totals, hovered) {
  const cards = []
  const focusedBay = (hovered && bays.find((b) => b.bay === hovered && b.load))
    || bays.find((b) => b.load && ['held', 'review', 'retest', 'warning'].includes(b.load.status))
    || bays.find((b) => b.load)

  if (focusedBay) {
    const l = focusedBay.load
    const [label] = statusOf(l.status)
    const isBad = ['held', 'review', 'retest'].includes(l.status)
    const cube = l.cube28 ? `${l.cube28.avg} / ${l.po.fck} MPa` : l.cube7 ? `7d ${l.cube7.avg} MPa` : `${l.volume_m3} m³ poured`
    cards.push({
      id: 'bay',
      slot: 'tr',
      kind: isBad ? 'alert' : 'bay',
      eyebrow: `Bay ${focusedBay.bay} · ${label}`,
      title: l.truck,
      subtitle: `${cube}${l.amount ? ` · ${rupees(l.amount.total)}` : ''}`,
      loadId: l.id,
      active: hovered === focusedBay.bay || isBad,
    })
  }

  const waiting = loads.find((l) => l.risk === 'over' && !l.check && !l.rejected)
    || loads.find((l) => l.status === 'arrived')
  if (waiting) {
    cards.push({
      id: 'gate',
      slot: 'bl',
      kind: waiting.risk === 'over' ? 'alert' : 'truck',
      eyebrow: waiting.risk === 'over' ? 'Gate check · Over limit' : 'Gate check · Waiting',
      title: waiting.truck,
      subtitle: `${waiting.age_min} / ${waiting.po.time_limit_min} min since mixing · tap to review`,
      loadId: waiting.id,
      active: waiting.risk === 'over',
    })
  }

  const [headline] = phaseSummary(phase, loads, totals)
  const phaseKind = ['plant', 'truck', 'truck', 'bay', 'cube', 'money'][phase]
  cards.push({
    id: 'phase',
    slot: 'br',
    kind: phaseKind,
    eyebrow: `0${phase + 1} · ${PHASES[phase]}`,
    title: headline,
    subtitle: totals && phase === 5
      ? `${rupees(totals.held)} held · ${rupees(totals.pending)} waiting`
      : 'Click any coloured bay to inspect record',
  })

  return cards
}

// Right architectural blueprint canvas: flush segmented 01-06 phase bar + wireframe SVG + pinned callouts
export function JourneyCanvas({ phase, pick, bays, loads, totals, open, hovered, setHovered }) {
  const cards = calloutsFor(phase, bays, loads, totals, hovered)
  return (
    <div className="journey-canvas blueprint-grid">
      <div className="phases phases-flush" role="group" aria-label="Concrete journey phases">
        {PHASES.map((name, i) => (
          <button key={name} aria-pressed={phase === i} onClick={() => pick(i)}>
            <b>0{i + 1}</b><span>{name}</span>
          </button>
        ))}
      </div>
      <div className="canvas-stage">
        <Scene phase={phase} bays={bays} open={open} hovered={hovered} onHover={setHovered} />
        <div className="canvas-callouts">
          {cards.map((c) => (
            <Callout
              key={c.id}
              kind={c.kind}
              eyebrow={c.eyebrow}
              title={c.title}
              subtitle={c.subtitle}
              active={c.active}
              className={`callout-${c.slot}`}
              onClick={c.loadId ? () => open(c.loadId) : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// Standalone fallback export (preserves original API if used elsewhere)
export default function Journey({ bays, loads, totals, open }) {
  const j = useJourneyState()
  return (
    <div className="journey">
      <JourneyCanvas {...j} bays={bays} loads={loads} totals={totals} open={open} />
      <JourneyRail {...j} bays={bays} loads={loads} totals={totals} open={open} />
    </div>
  )
}
