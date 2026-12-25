// "Ask AI" box: sends a screen's figures to the model the server uses (Gemini or Ollama). It never acts; Apply is pressed by a person.
import { useState } from 'react'
import { api, ApiError } from '../../api'
import './advisor.css'

// apply(choice) returns { label, run } when the choice is a real action on this screen, otherwise nothing
export default function Advisor({ topic, question, facts, options, apply }) {
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState(null) // the reply plus `key`, the figures it was based on
  const [error, setError] = useState('')
  const key = JSON.stringify([facts, options])
  const action = answer && apply?.(answer.choice)

  const ask = async () => {
    setBusy(true); setError(''); setAnswer(null)
    try {
      setAnswer({ ...await api('/advise', { method: 'POST', body: { topic, facts, options } }), key })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'AI is unavailable: the server cannot be reached.')
    }
    setBusy(false)
  }

  return (
    <div className="advisor">
      <button type="button" disabled={busy} onClick={ask}>{busy ? 'Asking the model, up to a minute…' : answer ? 'Ask AI again' : 'Ask AI'}<span className="advisor-sr">: {question}</span></button>
      <div aria-live="polite">
        {error && <p><span className="badge red">No AI answer</span> {error} The rule-based figures on this screen still apply.</p>}
        {answer && (
          <div className="advisor-answer">
            <p><span className="badge blue">AI</span> <b>{answer.choice}</b> <span className="badge grey">{answer.confidence} confidence</span>
              {answer.key !== key && <span className="badge amber">Figures changed since this answer</span>}</p>
            <p>{answer.reason}</p>
            <b>Evidence</b>
            <ul>{answer.evidence.map((x, i) => <li key={i}>{x}</li>)}</ul>
            {answer.risks.length > 0 && <><b>Risks</b><ul>{answer.risks.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
            {action && <button type="button" onClick={action.run}>{action.label}</button>}
            <p className="muted">AI suggestion, check before acting. Model: {answer.model}.</p>
          </div>
        )}
      </div>
    </div>
  )
}
