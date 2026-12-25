import { useState } from 'react'
import { age, BAYS, LIMIT, MATERIALS, skipTo, strength, tripMinutes } from '../store'
import Advisor from '../parts/advisor'
import './quality.css'

const TARGET = 30 // MPa, M30
const MIXING = 8 // minutes at the plant, as in store.js
const PUMPING = 14 // minutes to pump one truck, as in store.js
const HOT = 35 // °C
const limitFor = (temp) => (temp > HOT ? 90 : LIMIT)

// strength() from store.js without the per-truck scatter, at a chosen age
const estimate = (minutes, water) => strength({ now: minutes }, { batchedAt: 0, pouredAt: null, water, scatter: 0 })
const signed = (n) => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`

// minutes from mixing to the end of pouring, if nothing else holds the truck
function endAge(s, t) {
  const now = age(s, t)
  if (t.status === 'done') return now
  if (t.status === 'batching') return Math.max(MIXING, now) + tripMinutes(s) + PUMPING
  if (t.status === 'transit') return now + Math.ceil((1 - t.progress) * tripMinutes(s)) + PUMPING
  if (t.status === 'pumping') return now + Math.ceil((1 - t.progress) * PUMPING)
  const ahead = s.trucks.find((x) => x.status === 'pumping' && x.pump === t.pump)
  return now + (ahead ? Math.ceil((1 - ahead.progress) * PUMPING) : 0) + PUMPING
}

function assess(s, t, temp) {
  const limit = limitFor(temp)
  const done = t.status === 'done'
  const end = endAge(s, t)
  const mpa = estimate(end, t.water)
  const left = limit - end
  const off = MATERIALS.map((m) => [m, ((t.actual[m] - t.target[m]) / t.target[m]) * 100]).filter(([, p]) => Math.abs(p) > 1)
  const wet = off.some(([m, p]) => m === 'water' && p > 2)
  const reasons = [`Age ${age(s, t)} min, ${done ? 'poured' : 'pour ends'} at ${end} min of ${limit} allowed`]
  if (t.status === 'batching' || t.status === 'transit') reasons.push(`Trip about ${tripMinutes(s)} min in ${s.traffic} traffic (estimate)`)
  off.forEach(([m, p]) => reasons.push(`Batched ${m} ${signed(p)}%: ${t.actual[m]} kg against ${t.target[m]} kg`))
  if (t.water) reasons.push(`${t.water} L water added at site, about ${signed(estimate(0, t.water) - estimate(0, 0))} MPa`)
  if (temp > HOT) reasons.push(`Air ${temp} °C, limit cut from ${LIMIT} to ${limit} min`)
  if (!done && !s.siteReady) reasons.push('Site is not ready, waiting time is open-ended')

  const fail = left < 0 || mpa < TARGET
  const check = wet || t.water > 0
  const tight = left < 30 || !s.siteReady
  const level = fail || (wet && t.water) ? 'High' : check || (!done && tight) || off.length ? 'Medium' : 'Low'
  let action
  if (done) action = level === 'Low' ? 'Placed. No action' : `Placed in bay ${t.bay}. Take a separate cube set and check the result`
  else if (fail) action = `Reject. Do not pour into bay ${t.bay}`
  else if (wet) action = 'Hold. Check slump before pouring. Do not add water'
  else if (tight) action = 'Pour first. Do not add water'
  else if (t.water) action = 'Do not add more water'
  else action = 'Pour in turn. Do not add water'
  return { t, level, action, reasons, mpa, end, left }
}

const TONE = { High: 'red', Medium: 'amber', Low: 'green' }
const OPEN_OPTIONS = ['pour as normal', 'pour this truck first', 'hold and check slump', 'reject the truck']
const DONE_OPTIONS = ['no action', 'take a separate cube set', 'hold payment for this truck']

function truckFacts(s, { t, end, mpa }, temp) {
  return {
    truck: t.id, status: t.status === 'done' ? 'already poured' : t.status, ageMin: age(s, t), pourEndsAtAgeMin: end, timeLimitMin: limitFor(temp), minutesOverTimeLimitAtPourEnd: Math.max(0, end - limitFor(temp)),
    estimatedStrengthMPa: mpa, targetMPa: TARGET, belowTargetStrength: mpa < TARGET, waterAddedAtSiteLitres: t.water, airTemperatureC: temp, traffic: s.traffic, siteReady: s.siteReady,
    batchedDifferenceFromTargetPct: Object.fromEntries(MATERIALS.map((m) => [m, Math.round(((t.actual[m] - t.target[m]) / t.target[m]) * 1000) / 10])),
  }
}

export default function Quality({ s, act, party, decider, go }) {
  const [temp, setTemp] = useState(32)
  const [pick, setPick] = useState('All')
  const limit = limitFor(temp)
  const rows = s.trucks.map((t) => assess(s, t, temp))
  // open trucks first, least time left on top
  const sorted = [...rows].sort((a, b) => (a.t.status === 'done') - (b.t.status === 'done') || a.left - b.left)
  const shown = sorted.filter((r) => pick === 'All' || r.level === pick)
  const nextEnd = MIXING + tripMinutes(s) + PUMPING

  return (
    <div className="quality">
      <div className="head">
        <div>
          <h2>Quality risk</h2>
          <p>{s.trucks.length ? `${rows.filter((r) => r.level === 'High').length} high, ${rows.filter((r) => r.level === 'Medium').length} medium, ${rows.filter((r) => r.level === 'Low').length} low` : 'No truck batched yet'}</p>
        </div>
        <label className="quality-temp">Air temperature, °C
          <input type="number" min="0" max="55" value={temp} onChange={(e) => setTemp(Number(e.target.value))} />
        </label>
      </div>

      {party === 'rmc' && s.trucks.length < BAYS.length && (
        <section className="card" aria-label="Before the next truck">
          <h3>Before truck {s.trucks.length + 1} <span className={`badge ${nextEnd > limit || !s.siteReady ? 'red' : limit - nextEnd < 30 || temp > HOT ? 'amber' : 'green'}`}>{nextEnd > limit || !s.siteReady ? 'Do not batch' : limit - nextEnd < 30 || temp > HOT ? 'Batch with care' : 'Clear to batch'}</span></h3>
          <p>Mix {MIXING} + trip {tripMinutes(s)} + pump {PUMPING} = {nextEnd} min of {limit} allowed (estimate, {s.traffic} traffic). Site {s.siteReady ? 'ready' : 'not ready'}.</p>
        </section>
      )}

      {s.trucks.length === 0 ? (
        <div className="card empty">
          <p>Truck risk appears once batching starts.</p>
          {s.order === 'declined'
            ? <button className="primary" onClick={() => go('order')}>Order was declined, open it</button>
            : <button className="primary" onClick={() => skipTo('quality')}>Batch the first trucks</button>}
        </div>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Filter by risk">
            {['All', 'High', 'Medium', 'Low'].map((l) => <button key={l} aria-pressed={pick === l} onClick={() => setPick(l)}>{l}<b>{l === 'All' ? rows.length : rows.filter((r) => r.level === l).length}</b></button>)}
          </div>
          {shown.length === 0 && <p className="muted">No truck at this level.</p>}
          <div className="cases">
            {shown.map(({ t, level, action, reasons, mpa, end }) => (
              <article key={t.id} className={`case ${TONE[level]}-edge`}>
                <header>
                  <h3>Truck {t.id} <small className="code">{t.reg}</small></h3>
                  <span className={`badge ${TONE[level]}`}>{level} risk</span>
                </header>
                <p className="muted">Bay {t.bay}, {t.status}. Estimated {mpa} MPa (target {TARGET})</p>
                <ul>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p>Rule-based action: <b>{action}</b></p>
                <div className="actions">
                  {t.status === 'gate' && <button onClick={() => go('arrival')}>Open arrival check</button>}
                  {t.status === 'pumping' && <button onClick={() => go('pumping')}>Open pump</button>}
                  {t.status === 'done' && level !== 'Low' && (t.decision === 'hold'
                    ? <span className="badge red">Payment held</span>
                    : decider && <button className="danger" onClick={() => act('decide', { id: t.id, decision: 'hold', note: `quality risk ${level.toLowerCase()}` })}>Hold payment</button>)}
                </div>
                <Advisor topic="quality" question={`action for truck ${t.id}`} options={t.status === 'done' ? DONE_OPTIONS : OPEN_OPTIONS}
                  facts={truckFacts(s, { t, end, mpa }, temp)}
                  apply={(choice) => decider && choice === DONE_OPTIONS[2] && t.status === 'done' && t.decision !== 'hold' &&
                    { label: 'Hold payment', run: () => act('decide', { id: t.id, decision: 'hold', note: 'quality check, after AI advice' }) }} />
              </article>
            ))}
          </div>
        </>
      )}

      <WhatIf limit={limit} trucks={s.trucks} s={s} />
    </div>
  )
}

const END = 210
const W = 420
const x = (m) => 36 + (m / END) * (W - 48)
const y = (v) => 16 + ((40 - v) / 20) * 176 // 20 to 40 MPa

function WhatIf({ s, trucks, limit }) {
  const [minutes, setMinutes] = useState(60)
  const [water, setWater] = useState(0)
  const mpa = estimate(minutes, water)
  let under = 0
  while (under <= 600 && estimate(under, water) >= TARGET) under++
  const path = Array.from({ length: END / 5 + 1 }, (_, i) => `${i ? 'L' : 'M'}${x(i * 5)} ${y(Math.max(20, estimate(i * 5, water)))}`).join('')
  const load = (t) => { setMinutes(Math.min(END, age(s, t))); setWater(Math.min(60, t.water)) }

  return (
    <section className="card" aria-label="What if">
      <h3>What if <span className="badge grey">Estimate</span></h3>
      {trucks.length > 0 && (
        <div className="chips" role="group" aria-label="Start from a truck">
          {trucks.map((t) => <button key={t.id} onClick={() => load(t)}>Truck {t.id}</button>)}
        </div>
      )}
      <div className="grid">
        <label>Minutes since mixing: {minutes}
          <input type="range" min="0" max={END} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </label>
        <label>Water added: {water} L per truck
          <input type="range" min="0" max="60" value={water} onChange={(e) => setWater(Number(e.target.value))} />
        </label>
      </div>
      <p role="status">
        <b>{mpa} MPa</b> <span className={`badge ${mpa < TARGET || minutes > limit ? 'red' : 'green'}`}>{mpa < TARGET ? 'Below target' : minutes > limit ? 'Past time limit' : 'Within limits'}</span>
        <br />
        {minutes <= limit ? `${limit - minutes} min left to the ${limit} min limit` : `${minutes - limit} min over the ${limit} min limit`}.{' '}
        {under > 600 ? 'Stays above 30 MPa.' : under === 0 ? 'Below 30 MPa from the start.' : `Falls below 30 MPa at ${under} min.`}
      </p>
      <figure>
        <svg className="quality-chart" viewBox={`0 0 ${W} 224`} role="img" aria-label={`Estimated strength against minutes since mixing with ${water} litres added. ${mpa} MPa at ${minutes} minutes.`}>
          {[20, 25, 30, 35, 40].map((v) => (
            <g key={v}>
              <line className={v === TARGET ? 'quality-target' : 'quality-rule'} x1={x(0)} x2={x(END)} y1={y(v)} y2={y(v)} />
              <text x={x(0) - 6} y={y(v) + 4} textAnchor="end">{v}</text>
            </g>
          ))}
          {[0, 60, 120, 180].map((m) => <text key={m} x={x(m)} y="208" textAnchor="middle">{m}</text>)}
          <text x={x(END)} y="222" textAnchor="end">minutes</text>
          <text x="2" y="10">MPa</text>
          <text x={x(END)} y={y(TARGET) - 5} textAnchor="end">M30 target</text>
          <line className="quality-limit" x1={x(limit)} x2={x(limit)} y1={y(40)} y2={y(20)} />
          <text x={x(limit) + 4} y={y(20) - 6}>{limit} min limit</text>
          <path className="quality-curve" d={path} />
          <circle className="quality-dot" cx={x(minutes)} cy={y(Math.max(20, mpa))} r="5" />
        </svg>
        <figcaption>Estimate: about 1.5 MPa lost per 10 L of extra water per m³, plus 0.08 MPa per minute past 90. Cube tests decide.</figcaption>
      </figure>
    </section>
  )
}
