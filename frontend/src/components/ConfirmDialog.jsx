import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { quietBtn } from './ui'

// A confirm step for actions that can't be undone, in place of the browser's
// own pop-up. `const confirm = useConfirm()` then
// `if (await confirm({ title, body, confirmLabel })) …`.

const ConfirmContext = createContext(null)

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm needs <ConfirmProvider> around the app')
  return ctx
}

export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null) // { title, body, confirmLabel, resolve }

  const confirm = useCallback(
    (opts) => new Promise((resolve) => setAsk({ confirmLabel: 'Delete', ...opts, resolve })),
    [],
  )

  function close(answer) {
    ask?.resolve(answer)
    setAsk(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {ask && <Dialog ask={ask} onClose={close} />}
    </ConfirmContext.Provider>
  )
}

function Dialog({ ask, onClose }) {
  const cancelRef = useRef(null)
  const okRef = useRef(null)

  useEffect(() => {
    const before = document.activeElement
    cancelRef.current?.focus() // start on the safe choice
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose(false)
      } else if (e.key === 'Tab') {
        // Keep focus on the two buttons while the dialog is open.
        const order = [cancelRef.current, okRef.current]
        const i = order.indexOf(document.activeElement)
        e.preventDefault()
        order[(i + (e.shiftKey ? -1 : 1) + order.length) % order.length]?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      if (before instanceof HTMLElement) before.focus()
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div className="absolute inset-0 bg-ink/45 motion-safe:animate-[fade_120ms_ease-out]" onClick={() => onClose(false)} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-[0_24px_60px_-20px_rgba(26,20,48,.45)] ring-1 ring-ink/[.07] motion-safe:animate-[rise_160ms_ease-out]"
      >
        <h2 id="confirm-title" className="text-[19px] font-bold tracking-[-0.02em] text-ink">{ask.title}</h2>
        <p id="confirm-body" className="mt-2 text-[15.5px] leading-relaxed text-ink-soft">{ask.body}</p>
        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={() => onClose(false)} className={quietBtn}>Cancel</button>
          <button
            ref={okRef}
            type="button"
            onClick={() => onClose(true)}
            className="inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-red-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-600/25"
          >
            {ask.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
