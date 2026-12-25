// Whole journey: the 12 stages drawn from the live state, stepped, paused and scrubbed with Remotion's Player.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Player } from '@remotion/player'
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion'
import { logFor, skipTo, stagesFor } from '../store'
import { SCENES } from '../parts/overview-scenes'
import './overview.css'

const FPS = 30
const SEG = 120 // frames per stage
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Journey({ s, stages }) {
  const frame = useCurrentFrame()
  const [id] = stages[Math.min(stages.length - 1, Math.floor(frame / SEG))]
  const p = interpolate(frame % SEG, [0, 30], [0, 1], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 640 360" width="100%" height="100%" aria-hidden="true">{SCENES[id].draw(s, p, frame)}</svg>
    </AbsoluteFill>
  )
}

export default function Overview({ s, party, go }) {
  const stages = stagesFor(party)
  const LAST = stages.length * SEG - 1
  const player = useRef(null)
  const [still] = useState(reducedMotion)
  const [frame, setFrame] = useState(still ? SEG - 1 : 0)
  const [playing, setPlaying] = useState(!still)
  const inputProps = useMemo(() => ({ s, stages: stagesFor(party) }), [s, party])
  const step = Math.floor(frame / SEG)
  const [id, name, owner] = stages[step]
  const scene = SCENES[id]
  const entry = logFor(party, s.log).find((e) => e.stage === id)

  useEffect(() => {
    const p = player.current
    const on = { frameupdate: (e) => setFrame(e.detail.frame), play: () => setPlaying(true), pause: () => setPlaying(false) }
    Object.entries(on).forEach(([k, f]) => p.addEventListener(k, f))
    return () => Object.entries(on).forEach(([k, f]) => p.removeEventListener(k, f))
  }, [])

  // with reduced motion a jump lands on the finished drawing; otherwise it replays the step
  const jump = (i) => {
    const to = i * SEG + (still ? SEG - 1 : 0)
    player.current.seekTo(to)
    setFrame(to)
  }

  return (
    <>
      <div className="head">
        <div><h2>Whole journey</h2><p>M30 slab, 36 m³, supplier to payment</p></div>
        <button className="primary" onClick={() => go(id)}>Open {name}</button>
      </div>

      <ol className="overview-steps" aria-label="Steps">
        {stages.map(([key, label], i) => (
          <li key={key}>
            <button aria-current={i === step ? 'step' : undefined} onClick={() => jump(i)}>
              <b>{String(i + 1).padStart(2, '0')}{SCENES[key].done(s) ? ' ✓' : ''}</b><span>{label}</span>
              {SCENES[key].done(s) && <span className="sr-only">, done</span>}
            </button>
          </li>
        ))}
      </ol>

      <div className="card overview-card">
        <div className="overview-title">
          <h3><span className="eyebrow">Step {String(step + 1).padStart(2, '0')} / {String(stages.length).padStart(2, '0')}</span>{name}<span className="badge grey">{owner}</span><span className={`badge ${scene.done(s) ? 'green' : 'amber'}`}>{scene.done(s) ? 'Done' : 'Not complete'}</span></h3>
          {!scene.done(s) && s.order !== 'declined' && <button onClick={() => skipTo(id)}>Fill in up to here</button>}
        </div>

        <div className="overview-stage blueprint-grid">
          <Player
            ref={player} component={Journey} inputProps={inputProps} durationInFrames={LAST + 1} fps={FPS}
            compositionWidth={640} compositionHeight={360} style={{ width: '100%', maxWidth: 'calc(48svh * 16 / 9)', margin: '0 auto' }}
            initialFrame={still ? SEG - 1 : 0} autoPlay={!still} loop clickToPlay={false} numberOfSharedAudioTags={0}
          />
        </div>

        <div className="overview-controls">
          <button disabled={step === 0} onClick={() => jump(step - 1)}>Back</button>
          <button className="primary" onClick={() => player.current.toggle()}>{playing ? 'Pause' : 'Play'}</button>
          <button disabled={step === stages.length - 1} onClick={() => jump(step + 1)}>Next</button>
          <input
            type="range" min="0" max={LAST} value={frame} aria-label="Scrub through the journey" aria-valuetext={`Step ${step + 1}, ${name}`}
            onChange={(e) => { player.current.pause(); player.current.seekTo(Number(e.target.value)); setFrame(Number(e.target.value)) }}
          />
        </div>

        <dl className="overview-figures">
          {scene.figures(s).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {entry && <p className="muted">Last entry, {entry.who}: {entry.text}</p>}
      </div>
    </>
  )
}
