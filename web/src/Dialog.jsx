import { useEffect, useId, useRef, useState } from 'react'

// Native modal dialog: the browser traps focus, handles Escape and returns focus to the trigger.
export function Modal({ onClose, children, ...props }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} onClose={(e) => e.target === ref.current && onClose()} {...props}>{children}</dialog>
}

// A button that asks before doing something that moves money or cannot be undone.
export function ConfirmButton({ children, question, yes, no = 'Cancel', onConfirm, ...props }) {
  const [asking, setAsking] = useState(false)
  const id = useId()
  return (
    <>
      <button type="button" {...props} onClick={() => setAsking(true)}>{children}</button>
      {asking && (
        <Modal className="confirm" role="alertdialog" aria-labelledby={id} onClose={() => setAsking(false)}>
          <p id={id}>{question}</p>
          <div className="actions">
            <button type="button" autoFocus onClick={() => setAsking(false)}>{no}</button>
            <button type="button" className="primary" onClick={() => { setAsking(false); onConfirm() }}>{yes}</button>
          </div>
        </Modal>
      )}
    </>
  )
}
