// Pieces shared by the dashboard pages.
import { Component, useEffect, useRef, useState } from 'react'
import { rupees, statusOf } from './api'

export const Badge = ({ status }) => <span className={`badge ${statusOf(status)[1]}`}>{statusOf(status)[0]}</span>

// A crash or a failed download shows a message, not a white page. React remembers a failed download, so only a reload recovers.
export class Guard extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  reload = () => {
    if (navigator.onLine) localStorage.removeItem('state') // the saved server copy may be the cause; it is fetched again
    location.reload()
  }
  render() {
    return this.state.error
      ? <div className="card" role="alert"><p>This screen hit an error: {this.state.error.message}</p><button onClick={this.reload}>Reload</button></div>
      : this.props.children
  }
}

// run an action, show its error instead of losing it
export function useAction(after) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn(); await after?.() } catch (e) { setError(e.message || 'No connection') }
    setBusy(false)
  }
  return { error, busy, run }
}

export const ErrorText = ({ text }) => text ? <p className="error" role="alert">{text}</p> : null

export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  URL.revokeObjectURL(url)
}

// page title, the main finding in one sentence, and the page's action
export const Head = ({ title, finding, children }) => (
  <div className="head">
    <div><h2>{title}</h2><p>{finding}</p></div>
    {children}
  </div>
)

export const Chips = ({ label, options, value, onChange }) => (
  <div className="chips" role="group" aria-label={label}>
    {options.map(([key, name, n]) => <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{name}{n != null && <b>{n}</b>}</button>)}
  </div>
)

// money counts up to its new value; screen readers get only the final figure
function Money({ value }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { from.current = value; setShown(value); return }
    const start = performance.now(), begin = from.current
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 600))
      from.current = begin + (value - begin) * (1 - (1 - t) ** 3)
      setShown(from.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <strong className="mono-num"><span aria-hidden="true">{rupees(shown)}</span><span className="sr-only">{rupees(value)}</span></strong>
}

// one dominant figure, then how the delivered value splits
export function Totals({ totals }) {
  const all = totals.payable + totals.held + totals.pending
  const parts = [['payable', 'Safe to pay', 'green'], ['held', 'Held', 'red'], ['pending', 'Waiting for test', 'blue']]
  return (
    <section className="money" aria-label="Payment totals">
      <div className="lead">
        <span className="eyebrow">Safe to pay</span>
        <Money value={totals.payable} />
        <small className="mono-num">of {rupees(all)} delivered</small>
      </div>
      <div className="money-split">
        <div className="bar-h" aria-hidden="true">
          {parts.map(([key, , colour]) => totals[key] > 0 && <span key={key} className={colour} style={{ flexGrow: totals[key] }} />)}
        </div>
        <dl>
          {parts.slice(1).map(([key, label, colour]) => (
            <div key={key} className={colour}>
              <dt><i aria-hidden="true" />{label}</dt>
              <dd><Money value={totals[key]} /></dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

export const FileName = ({ name }) => <span className="filename" title={name}><span>{name.slice(0, -12)}</span><span>{name.slice(-12)}</span></span>
