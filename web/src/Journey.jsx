import { useEffect, useState } from 'react'
import { rupees, STATUS } from './api'

// Original isometric drawing of one floor being poured. x runs right-down, y left-down, z up.
const iso = (x, y, z = 0) => [(x - y) * 0.866, (x + y) * 0.5 - z]
const pts = (list) => list.map((p) => iso(...p).join(',')).join(' ')

function Box({ x, y, z = 0, w, d, h, top, left, right, className }) {
  return (
    <g className={className}>
      <polygon fill={left} points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon fill={right} points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} />
      <polygon fill={top} points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} />
    </g>
  )
}

const FILL = { green: '#a3d9ca', red: '#eea6b4', amber: '#ecd096', blue: '#aec2f4' }
const CONCRETE = { top: '#eceef2', left: '#c9ced8', right: '#dbdfe7' }
const TRUCK_AT = [-150, -40, 120, 120, 120, 320] // where the truck is along the road in each phase

export const PHASES = ['Mixed at plant', 'On the road', 'Gate check', 'Pour', 'Cube test', 'Payment']

export function Scene({ phase, bays, open }) {
  const [tx, ty] = iso(TRUCK_AT[phase], 196)
  return (
    <svg viewBox="-350 -215 640 505" className={`scene phase-${phase + 1}`} aria-hidden="true">
      <polygon fill="#eef0f4" points={pts([[-230, -60], [370, -60], [370, 260], [-230, 260]])} />
      <polygon fill="#d3d7df" points={pts([[-230, 178], [370, 178], [370, 222], [-230, 222]])} />
      <polyline className="lane" points={pts([[-230, 200], [370, 200]])} />
      {[[250, 10], [262, 60], [250, 112], [-40, -40], [30, -45]].map(([x, y]) => {
        const [cx, cy] = iso(x, y)
        return <g key={`${x}.${y}`}><line x1={cx} y1={cy} x2={cx} y2={cy - 14} stroke="#8d97a8" strokeWidth="2" /><ellipse cx={cx} cy={cy - 24} rx="11" ry="15" fill="#c3ddcb" /></g>
      })}

      <g className="plant">
        <Box x={-200} y={90} w={60} d={44} h={34} {...CONCRETE} />
        <Box x={-188} y={58} w={20} d={20} h={88} {...CONCRETE} />
        <Box x={-158} y={58} w={20} d={20} h={72} {...CONCRETE} />
      </g>

      {[0, 1, 2, 3].map((floor) => (
        <g key={floor}>
          <Box x={0} y={0} z={floor * 34} w={210} d={140} h={6} {...CONCRETE} />
          {[0, 70, 140, 204].flatMap((x) => [0, 134].map((y) => <Box key={`${x}.${y}`} x={x} y={y} z={floor * 34 + 6} w={6} d={6} h={28} {...CONCRETE} />))}
          <polygon fill="#2f56d6" opacity=".12" points={pts([[0, 140, floor * 34 + 6], [210, 140, floor * 34 + 6], [210, 140, floor * 34 + 34], [0, 140, floor * 34 + 34]])} />
        </g>
      ))}
      <Box x={0} y={0} z={136} w={210} d={140} h={6} {...CONCRETE} />

      {/* the floor being poured: letters run along x, numbers along y */}
      {bays.map((b, i) => {
        const x = Math.floor(i / 2) * 70, y = (i % 2) * 70
        const [lx, ly] = iso(x + 35, y + 35, 152)
        return (
          <g key={b.bay} className={`slab ${b.load ? 'filled' : ''} ${b.tone === 'red' ? 'alert' : ''}`} style={{ '--i': i }} onClick={() => b.load && open(b.load.id)}>
            <Box x={x + 2} y={y + 2} z={142} w={66} d={66} h={b.load ? 10 : 2}
              top={b.load ? FILL[b.tone] : '#fff'} left={b.load ? FILL[b.tone] : '#e3e7ee'} right={b.load ? FILL[b.tone] : '#eef1f6'} />
            <text x={lx} y={ly + (b.load ? 0 : 8)}>{b.bay}</text>
          </g>
        )
      })}

      <polyline className="boom" points={pts([[120, 182, 34], [150, 190, 215], [105, 70, 232], [105, 70, 165]])} />

      <g className="truck" style={{ transform: `translate(${tx}px, ${ty}px)` }}>
        <g transform={`translate(${-iso(0, 196)[0]}, ${-iso(0, 196)[1]})`}>
          <Box x={-30} y={188} z={6} w={60} d={16} h={5} top="#5b6475" left="#3d4453" right="#4a5263" />
          <Box x={-28} y={187} z={11} w={38} d={18} h={22} top="#5f82ea" left="#2f56d6" right="#4369df" />
          <Box x={14} y={187} z={11} w={16} d={18} h={18} top="#fff" left="#dfe3ec" right="#c9cfdb" />
          {[-20, -4, 22].map((x) => { const [cx, cy] = iso(x, 206, 5); return <circle key={x} cx={cx} cy={cy} r="5.5" fill="#1d2433" /> })}
        </g>
      </g>

      <g className="cubes">
        <Box x={255} y={150} w={16} d={16} h={16} {...CONCRETE} />
        <Box x={278} y={150} w={16} d={16} h={16} {...CONCRETE} />
        <Box x={266} y={172} w={16} d={16} h={16} {...CONCRETE} />
      </g>
    </svg>
  )
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// the main finding of each step, with the figures behind it
function summary(phase, loads, totals) {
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

export default function Journey({ bays, loads, totals, open }) {
  const [phase, setPhase] = useState(4)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setPhase((p) => (p + 1) % PHASES.length), 2800)
    return () => clearInterval(id)
  }, [playing])

  const [headline, rows] = summary(phase, loads, totals)

  return (
    <div className="journey">
      <div className="phases">
        {PHASES.map((name, i) => (
          <button key={name} aria-pressed={phase === i} onClick={() => { setPlaying(false); setPhase(i) }}>
            <b>{i + 1}</b><span>{name}</span>
          </button>
        ))}
      </div>
      <div className="stage">
        <div className="stage-title">
          <h3>{PHASES[phase]}</h3>
          <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play all steps'}</button>
        </div>
        <Scene phase={phase} bays={bays} open={open} />
        <div className="finding" key={phase}>
          <p>{headline}</p>
          <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      </div>
      {/* the same bays as real buttons, for keyboard and screen reader users */}
      <div className="baylist">
        {bays.map((b) => (
          <button key={b.bay} className={b.tone} disabled={!b.load} onClick={() => open(b.load.id)}>
            <b>{b.bay}</b><span>{b.load ? STATUS[b.load.status][0] : 'Not poured'}</span><small className="code">{b.load ? `${b.load.truck}${b.more ? ` +${b.more} more` : ''}` : ''}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
