import { Html5Qrcode } from 'html5-qrcode'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError, minutesSince, useLive } from './api'
import { ConfirmButton } from './Dialog'
import { LANGS, translator } from './i18n'
import { damaged, dismissDamaged, dismissFailed, failed, flush, queued, submit } from './offline'

const BAYS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

async function shrink(file) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 900 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = img.width * scale
  canvas.height = img.height * scale
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.6)
}

function Scanner({ t, onCode }) {
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const handler = useRef(onCode)
  handler.current = onCode

  useEffect(() => {
    if (!on) return
    const scanner = new Html5Qrcode('reader')
    let done = false
    const started = scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, (text) => {
      if (done) return
      done = true
      setOn(false)
      handler.current(text)
    }).catch(() => { setError(t('noCamera')); setOn(false) })
    return () => { started.then(() => scanner.isScanning && scanner.stop()).catch(() => {}) }
  }, [on])

  return (
    <>
      <button className="big" onClick={() => { setError(''); setOn(!on) }}>{t(on ? 'stopScan' : 'scan')}</button>
      {on && <div id="reader" />}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

function PhotoInput({ label, value, onChange }) {
  return (
    <label>{label}
      <input type="file" accept="image/*" capture="environment"
        onChange={async (e) => {
          if (!e.target.files[0]) return
          const url = await shrink(e.target.files[0]).catch(() => null)
          // decode first, so the old picture stays until the new one can be drawn
          if (url) await Object.assign(new Image(), { src: url }).decode().catch(() => {})
          onChange(url)
        }} />
      {value && <img className="preview" src={value} alt="" />}
    </label>
  )
}

function Elapsed({ t, load }) {
  const age = minutesSince(load.batched_at), limit = load.po.time_limit_min
  const level = age >= limit ? 'over' : age >= 0.75 * limit ? 'soon' : 'ok'
  return (
    <div className={`banner ${level === 'over' ? 'red' : level === 'soon' ? 'amber' : 'green'}`}>
      <strong>{age}</strong> {t('minutes')} ({t('limit')} {limit})
      {level !== 'ok' && <div>{t(level === 'over' ? 'late' : 'soon')}</div>}
    </div>
  )
}

function SiteForm({ t, load, done }) {
  const [f, setF] = useState({ slump: '', water: '0', bay: '', pump: '0', reason: '' })
  const [photo, setPhoto] = useState(null)
  const [refusing, setRefusing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  // the whole form follows the time, so the reason is asked for as soon as the limit is reached
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(id) }, [])
  const { slump_min, slump_max, time_limit_min } = load.po
  const badSlump = f.slump !== '' && (+f.slump < slump_min || +f.slump > slump_max)
  const needsReason = badSlump || minutesSince(load.batched_at) >= time_limit_min

  async function send(type, data) {
    setBusy(true); setError('')
    try { done(await submit(load.id, type, data)) } catch (e) { setError(e.full ? t('full') : e.message) }
    setBusy(false)
  }

  function accept(e) {
    e.preventDefault()
    if (!f.bay) { setError(t('chooseBay')); return document.querySelector('.bays button').focus() }
    send('site_check', { slump_mm: +f.slump, water_l: +f.water, bay: f.bay, pump_hours: +f.pump, photo,
      override_reason: needsReason ? f.reason.trim() : null })
  }

  if (refusing) {
    return (
      <form onSubmit={(e) => e.preventDefault()}>
        <label>{t('refuseReason')}<textarea required minLength={3} value={f.reason} onChange={set('reason')} aria-describedby="refuse-help" /></label>
        <p id="refuse-help" className="muted">{t('minReason')}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <ConfirmButton className="big danger" disabled={busy || f.reason.trim().length < 3} question={`${t('refuse')}: ${load.truck}?`} yes={t('refuse')} no={t('back')}
          onConfirm={() => send('rejected', { reason: f.reason.trim() })}>{t('refuse')}</ConfirmButton>
        <button type="button" onClick={() => setRefusing(false)}>{t('back')}</button>
      </form>
    )
  }
  return (
    <form onSubmit={accept}>
      <Elapsed t={t} load={load} />
      <label>{t('slump')}<input type="number" inputMode="numeric" min="0" max="300" required value={f.slump} onChange={set('slump')} aria-invalid={badSlump} aria-describedby={badSlump ? 'slump-error' : undefined} /></label>
      {badSlump && <p id="slump-error" className="error">{t('badSlump')} ({slump_min}-{slump_max})</p>}
      <label>{t('water')}<input type="number" inputMode="decimal" min="0" max="2000" step="any" required value={f.water} onChange={set('water')} /></label>
      <fieldset><legend>{t('bay')}</legend>
        <div className="bays">
          {BAYS.map((b) => <button type="button" aria-describedby={error && !f.bay ? 'form-error' : undefined} key={b} aria-pressed={f.bay === b} onClick={() => { setF({ ...f, bay: b }); setError('') }}>{b}</button>)}
        </div>
      </fieldset>
      <label>{t('pumpHours')}<input type="number" inputMode="decimal" min="0" max="24" step="any" required value={f.pump} onChange={set('pump')} /></label>
      <PhotoInput label={t('photo')} value={photo} onChange={setPhoto} />
      {needsReason && <label>{t('reason')}<textarea required minLength={3} value={f.reason} onChange={set('reason')} /></label>}
      {error && <p id="form-error" className="error" role="alert">{error}</p>}
      <button className="big primary" disabled={busy}>{t(busy ? 'working' : 'accept')}</button>
      <button type="button" className="danger" onClick={() => setRefusing(true)}>{t('refuse')}</button>
    </form>
  )
}

// a final 28-day result ends testing; only a suspect one is repeated
const ages = (load) => load.cube28
  ? (load.cube28.outcome === 'suspect' ? [28] : [])
  : [...(load.cube7 ? [] : [7]), 28]

function LabForm({ t, load, done }) {
  const [age, setAge] = useState(ages(load).at(-1))
  const [readings, setReadings] = useState(['', '', ''])
  const [photo, setPhoto] = useState(null)
  const [place, setPlace] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition((p) => setPlace({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { timeout: 8000 })
  }, [])

  async function send(e) {
    e.preventDefault()
    if (!photo) return setError(t('photoNeeded'))
    setBusy(true); setError('')
    try {
      done(await submit(load.id, 'cube', { age, readings: readings.map(Number), photo, lat: place?.lat ?? null, lng: place?.lng ?? null }))
    } catch (err) { setError(err.full ? t('full') : err.message) }
    setBusy(false)
  }

  return (
    <form onSubmit={send}>
      <fieldset><legend>{t('age')}</legend>
        <div className="bays">
          {ages(load).map((a) => <button type="button" key={a} aria-pressed={age === a} onClick={() => setAge(a)}>{a} {t('days')}</button>)}
        </div>
      </fieldset>
      {readings.map((r, i) => (
        <label key={i}>{t('cube')} {i + 1} (MPa)
          <input type="number" inputMode="decimal" step="any" min="0.1" max="200" required value={r}
            onChange={(e) => setReadings(readings.map((x, j) => j === i ? e.target.value : x))} />
        </label>
      ))}
      <PhotoInput label={t('photoNeeded')} value={photo} onChange={setPhoto} />
      <p className="muted">{t(place ? 'location' : 'noLocation')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="big primary" disabled={busy}>{t(busy ? 'working' : 'submit')}</button>
    </form>
  )
}

export default function Phone({ role, signOut }) {
  const { state, offline, refresh } = useLive()
  const [lang, setLang] = useState(localStorage.getItem('lang') || 'en')
  const [selected, setSelected] = useState(null)
  const [message, setMessage] = useState('')
  const [, setQueueVersion] = useState(0)
  const t = translator(lang)

  // screen readers pronounce Hindi and Marathi correctly only if the page says so
  useEffect(() => { document.documentElement.lang = lang }, [lang])

  useEffect(() => {
    const changed = () => setQueueVersion((n) => n + 1)
    const sync = () => flush().then(refresh)
    window.addEventListener('queue', changed)
    window.addEventListener('online', sync)
    flush()
    const id = setInterval(flush, 10000)
    return () => { window.removeEventListener('queue', changed); window.removeEventListener('online', sync); clearInterval(id) }
  }, [])

  const waiting = queued()
  const sentFromHere = (load) => waiting.some((q) => q.loadId === load.id && (role === 'site' || q.body.type === 'cube'))
  const list = (state?.loads || []).filter((l) =>
    !sentFromHere(l) && (role === 'site' ? !l.check && !l.rejected : l.check && ages(l).length))
  const load = list.find((l) => l.id === selected)

  function choose(code) {
    setMessage('')
    if (list.some((l) => l.id === code.trim())) setSelected(code.trim())
    else setMessage(t('unknown'))
  }

  function done(result) {
    setSelected(null)
    setMessage(t(result === 'sent' ? 'sent' : 'queuedMsg'))
    refresh()
  }

  return (
    <main className="phone">
      <header>
        <h1>{t(role === 'site' ? 'siteTitle' : 'labTitle')}</h1>
        <select aria-label="Language" value={lang} onChange={(e) => { setLang(e.target.value); localStorage.setItem('lang', e.target.value) }}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button onClick={signOut}>{t('signOut')}</button>
      </header>
      {state && !state.me.telegram && (
        <button className="link" onClick={async () => {
          try { setMessage(`${t('telegramSend')} ${(await api('/telegram/link-code', { method: 'POST' })).command}`) }
          catch (e) { setMessage(e instanceof ApiError ? e.message : t('offline')) }
        }}>{t('telegram')}</button>
      )}
      {offline && <div className="banner amber">{t('offline')}</div>}
      {waiting.length > 0 && <div className="banner amber">{t('waiting')}: {waiting.length}</div>}
      {failed().length > 0 && (
        <div className="banner red" role="alert">{t('failedMsg')}
          <ul>{failed().map((f, i) => <li key={i}>{f.loadId}: {f.reason}</li>)}</ul>
          <button onClick={dismissFailed}>{t('dismiss')}</button>
        </div>
      )}
      {damaged() && <div className="banner red" role="alert">{t('damaged')} <button onClick={dismissDamaged}>{t('dismiss')}</button></div>}
      {message && <div className="banner blue" role="status">{message}</div>}

      {load ? (
        <>
          <button onClick={() => setSelected(null)}>{t('back')}</button>
          <h2><span className="code">{load.truck}</span> <small>{load.id} · {load.grade} · {load.volume_m3} m³{load.bay && ` · ${load.bay}`}</small></h2>
          {role === 'site' ? <SiteForm key={load.id} t={t} load={load} done={done} /> : <LabForm key={load.id} t={t} load={load} done={done} />}
        </>
      ) : (
        <>
          <Scanner t={t} onCode={choose} />
          <h2>{t('pick')}</h2>
          {!list.length && <p className="muted" role="status">{t(state ? 'none' : 'working')}</p>}
          {state && !list.length && <button onClick={refresh}>{t('refresh')}</button>}
          {list.map((l) => (
            <button className="big row" key={l.id} onClick={() => { setMessage(''); setSelected(l.id) }}>
              <span className="code">{l.truck}</span><small className="code">{l.id}{l.bay && ` · ${l.bay}`}</small>
            </button>
          ))}
        </>
      )}
    </main>
  )
}
