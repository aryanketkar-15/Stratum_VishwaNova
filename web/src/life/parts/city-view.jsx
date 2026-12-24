// React holder for the 3D city, shared by live transport and arrival check.
import { useEffect, useRef, useState } from 'react'
import { createCity } from './city3d.js'
import './city.css'

// view: 'route' | 'gate' | 'follow' (with follow = truck id)
export default function CityView({ s, trucks, view, follow = null, onView, onPick, label, children }) {
  const host = useRef(null)
  const city = useRef(null)
  const pick = useRef(onPick)
  const [failed, setFailed] = useState(false)
  pick.current = onPick

  useEffect(() => {
    try { city.current = createCity(host.current, { view: view === 'gate' ? 'gate' : 'route', onPick: (id) => pick.current?.(id) }) }
    catch { setFailed(true) }
    return () => { city.current?.dispose(); city.current = null }
  }, [])
  useEffect(() => { city.current?.update({ trucks, traffic: s.traffic, tickMs: s.running ? 1000 / s.speed : 0 }) })
  useEffect(() => { city.current?.view(view, follow) }, [view, follow])

  if (failed) return <p className="muted" role="status">The 3D view needs WebGL, which is not available here. Truck figures are shown as text on this screen.</p>

  const key = (e) => {
    const c = city.current
    const keys = { ArrowLeft: () => c.orbit(-20, 0), ArrowRight: () => c.orbit(20, 0), ArrowUp: () => c.orbit(0, -20), ArrowDown: () => c.orbit(0, 20), '+': () => c.zoom(1.3), '=': () => c.zoom(1.3), '-': () => c.zoom(1 / 1.3) }
    if (c && e.target === e.currentTarget && keys[e.key]) { e.preventDefault(); keys[e.key]() }
  }
  const press = (name) => { city.current?.view(name); onView?.(name) }

  return (
    <>
      <div className="actions city-controls">
        <button aria-pressed={view === 'route'} onClick={() => press('route')}>Whole route</button>
        <button aria-pressed={view === 'gate'} onClick={() => press('gate')}>Site gate</button>
        {view === 'follow' && <button aria-pressed="true" onClick={() => press('route')}>Stop following truck {follow}</button>}
        <button onClick={() => city.current?.zoom(1.3)} aria-label="Zoom in">+</button>
        <button onClick={() => city.current?.zoom(1 / 1.3)} aria-label="Zoom out">−</button>
      </div>
      <div className="city-stage">
        <div ref={host} className="city-canvas" tabIndex={0} role="group" onKeyDown={key}
          aria-label={`${label}. Drag or use arrow keys to turn, plus and minus to zoom.`} />
        {children}
      </div>
    </>
  )
}
