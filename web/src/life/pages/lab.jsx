import { useState } from 'react'
import { age, BAYS, clockText, LIMIT, MATERIALS, PROJECT, SUPPLIERS, TRUCK_M3 } from '../store'
import Advisor from '../parts/advisor'
import { cause, TARGET } from '../parts/lab-cause'
import './lab.css'

const verdict = (v, days) => (v == null ? ['grey', 'Not tested'] : v >= TARGET[days] ? ['green', 'Pass'] : ['red', `Below ${TARGET[days]}`])
const result = (t) => (t.cube28 != null ? verdict(t.cube28, 28) : verdict(t.cube7, 7))
const mpa = (v) => (v == null ? '-' : `${v.toFixed(1)} MPa`)
const minutes = (from, to) => (from == null || to == null ? '-' : `${to - from} min`)
const kg = (t, m) => {
  const diff = ((t.actual[m] - t.target[m]) / t.target[m]) * 100
  return [`${t.target[m]} kg`, `${t.actual[m]} kg`, `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%`]
}

function chain(s, t) {
  const peers = s.trucks.filter((x) => x.pump === t.pump && x.id !== t.id && x.cube28 != null)
  return [
    ['Batched', `${clockText(t.batchedAt)}, water ${kg(t, 'water')[2]} and cement ${kg(t, 'cement')[2]} against target`],
    ['Travel', `${minutes(t.leftAt, t.arrivedAt)} plant to gate`],
    ['Gate wait', `${minutes(t.arrivedAt, t.pumpAt)}${t.otpOk ? ', code verified' : ''}`],
    ['Age at end of pour', `${age(s, t)} min (limit ${LIMIT} min)`],
    ['Water added', t.water ? `${t.water} L on ${TRUCK_M3} m³` : 'None recorded'],
    ['Pump', peers.length ? `${t.pump}; ${peers.filter((x) => x.cube28 >= TARGET[28]).length} of ${peers.length} other trucks on it pass at 28 days` : t.pump],
    ['Bay', `${t.bay}, filled ${clockText(t.pouredAt)}`],
  ]
}

const nextStep = (t, c) => (t.cube28 == null
  ? `Mark bay ${t.bay} and wait for the 28-day result. ${c.check}.`
  : `Rebound hammer and ultrasonic pulse test on bay ${t.bay}. If low, take core samples. ${c.check}.`)

const CAUSES = ['water added at site', 'concrete poured late', 'batch weights off at the plant', 'cube casting, curing or plant materials']

function Report({ s, close }) {
  const weak = s.trucks.filter((t) => result(t)[0] === 'red')
  return (
    <article className="card lab-report">
      <div className="actions noprint"><button className="primary" onClick={() => window.print()}>Print report</button><button onClick={close}>Back to results</button></div>
      <h2>Cube test report, M30</h2>
      <p>{PROJECT}<br />Supplier: {SUPPLIERS.find((x) => x.id === s.supplier)?.name ?? '-'}<br />Issued: {clockText(s.now)}</p>
      <div className="scroll"><table>
        <thead><tr><th>Truck</th><th>Registration</th><th>Bay</th><th>Batched</th><th>7 days</th><th>28 days</th><th>Result</th></tr></thead>
        <tbody>{s.trucks.map((t) => <tr key={t.id}><td>{t.id}</td><td className="code">{t.reg}</td><td>{t.bay}</td><td>{clockText(t.batchedAt)}</td><td>{mpa(t.cube7)}</td><td>{mpa(t.cube28)}</td><td>{result(t)[1]}</td></tr>)}</tbody>
      </table></div>
      {weak.map((t) => {
        const c = cause(s, t)
        return (
          <section key={t.id}>
            <h3>Truck {t.id}, bay {t.bay}</h3>
            <ul>{chain(s, t).map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
            <p>Likely cause, rule-based: {c.name} ({c.confidence.toLowerCase()} confidence, estimate).<br />Next step: {nextStep(t, c)}</p>
          </section>
        )
      })}
      <p className="muted">Targets: {TARGET[7]} MPa at 7 days, {TARGET[28]} MPa at 28 days, compared truck by truck. Formal acceptance under IS 456 uses groups of samples. Causes are evidence for review, not proof.</p>
      <p className="lab-sign">Checked by ______________ &nbsp; Date ______________</p>
    </article>
  )
}

function Investigation({ s, t, act, decider, go }) {
  const c = cause(s, t)
  const weak = result(t)[0] === 'red'
  return (
    <section className="card" aria-live="polite">
      <h3>Truck {t.id}, bay {t.bay} <span className={`badge ${result(t)[0]}`}>{result(t)[1]}</span></h3>
      <ol className="timeline">{chain(s, t).map(([k, v]) => <li key={k}><b>{k}</b><br />{v}</li>)}</ol>
      <div className="scroll"><table>
        <thead><tr><th>Material</th><th>Target</th><th>Actual</th><th>Difference</th></tr></thead>
        <tbody>{MATERIALS.map((m) => <tr key={m}><td>{m}</td>{kg(t, m).map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      {weak ? (
        <>
          <h3>Rule-based cause: {c.name} <span className={`badge ${c.confidence === 'High' ? 'red' : c.confidence === 'Medium' ? 'amber' : 'grey'}`}>{c.confidence} confidence</span></h3>
          <p>{c.evidence}{c.confidence !== 'Low' && `, about ${c.loss} MPa lost (estimate)`}.</p>
          <p><b>Next step:</b> {nextStep(t, c)}</p>
          <p className="muted">Evidence for an engineer to judge, not proof.</p>
          <Advisor key={t.id} topic="lab" question={`likely cause for truck ${t.id}`} options={CAUSES}
            facts={{
              truck: t.id, cube7DayMPa: t.cube7, min7Day: TARGET[7], cube28DayMPa: t.cube28, min28Day: TARGET[28],
              records: Object.fromEntries(chain(s, t)), waterAddedAtSiteLitres: t.water, ageAtEndOfPourMin: age(s, t), timeLimitMin: LIMIT,
              batchedDifferenceFromTargetPct: Object.fromEntries(MATERIALS.map((m) => [m, kg(t, m)[2]])),
              otherTrucks: s.trucks.filter((x) => x.id !== t.id).map((x) => ({ truck: x.id, waterAddedLitres: x.water, ageAtPourMin: age(s, x), cube7: x.cube7, cube28: x.cube28 })),
            }} />
          <div className="actions">
            {t.decision === 'hold' ? <span className="badge red">Payment held</span>
              : decider && <button className="danger" onClick={() => act('decide', { id: t.id, decision: 'hold', note: `NDT on bay ${t.bay} pending` })}>Hold payment for this truck</button>}
            <button onClick={() => go('billing')}>Open billing</button>
          </div>
        </>
      ) : <p>No core or NDT test needed on these results.</p>}
    </section>
  )
}

export default function Lab({ s, act, decider, go }) {
  const [picked, setPicked] = useState(null)
  const [report, setReport] = useState(false)

  if (s.pour !== 'done') return (
    <>
      <div className="head"><h2>Lab and investigation</h2></div>
      <div className="card empty">
        <p>Cube tests open when the slab is complete. {s.trucks.filter((t) => t.status === 'done').length} of {BAYS.length} bays filled.</p>
        <button className="primary" onClick={() => go('pumping')}>Go to pumping</button>
      </div>
    </>
  )

  const has7 = s.trucks.every((t) => t.cube7 != null)
  const has28 = s.trucks.every((t) => t.cube28 != null)
  if (report && has7) return <Report s={s} close={() => setReport(false)} />

  const score = (t) => t.cube28 ?? t.cube7
  // until someone picks, show the weakest truck
  const truck = s.trucks.find((t) => t.id === picked) ?? [...s.trucks].sort((a, b) => score(a) - score(b))[0]
  const weak = s.trucks.filter((t) => result(t)[0] === 'red').length

  return (
    <>
      <div className="head">
        <div><h2>Lab and investigation</h2><p>{!has7 ? 'No cubes tested yet' : `${has28 ? '28' : '7'}-day results: ${s.trucks.length - weak} of ${s.trucks.length} trucks pass`}</p></div>
        <div className="actions">
          {!has28 && <button className="primary" onClick={() => act('labTest', { days: has7 ? 28 : 7 })}>Record {has7 ? 28 : 7}-day cube test</button>}
          {has7 && <button onClick={() => setReport(true)}>Lab report</button>}
        </div>
      </div>

      <section className="card">
        <h3>Floor plan</h3>
        <div className="lab-plan">
          {BAYS.map((bay) => {
            const t = s.trucks.find((x) => x.bay === bay)
            if (!t) return null
            const [tone, label] = result(t)
            return (
              <button key={bay} className={tone} aria-pressed={has7 && truck.id === t.id} disabled={!has7} onClick={() => setPicked(t.id)}>
                <b>{bay}</b><span>Truck {t.id}</span><span>{mpa(score(t))}</span><strong>{label}</strong>
              </button>
            )
          })}
        </div>
      </section>

      <section className="card">
        <h3>Results by truck</h3>
        <div className="scroll"><table>
          <thead><tr><th>Truck</th><th>Bay</th><th>7 days (min {TARGET[7]})</th><th>28 days (min {TARGET[28]})</th><th>Result</th></tr></thead>
          <tbody>{s.trucks.map((t) => (
            <tr key={t.id}>
              <td><button className="link" disabled={!has7} onClick={() => setPicked(t.id)}>Truck {t.id}</button></td>
              <td>{t.bay}</td><td>{mpa(t.cube7)}</td><td>{mpa(t.cube28)}</td>
              <td><span className={`badge ${result(t)[0]}`}>{result(t)[1]}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      {has7 && <Investigation s={s} t={truck} act={act} decider={decider} go={go} />}
    </>
  )
}
