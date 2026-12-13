import { useEffect, useState } from 'react'

// The app's loader: a small open handbook. A page turns, then a highlighter
// marks the line it found, the way answers cite a handbook section.
// Styles live in index.css (.hb-*).

function Lines({ count = 4 }) {
  return Array.from({ length: count }, (_, i) => <span key={i} className="hb-line" />)
}

export function HandbookMark({ size = 'md' }) {
  return (
    <span className={`hb-book hb-${size}`} aria-hidden="true">
      <span className="hb-page hb-left"><Lines /></span>
      <span className="hb-page hb-right"><Lines /></span>
      <span className="hb-turn">
        <span className="hb-face hb-front"><Lines /></span>
        <span className="hb-face hb-back"><Lines /></span>
      </span>
      <span className="hb-ribbon" />
    </span>
  )
}

// A section or page that is loading. `full` fills the screen (first load).
export default function HandbookLoader({ label = 'Opening the handbook', full = false }) {
  return (
    <div role="status" aria-live="polite" className={`hb-wrap flex flex-col items-center justify-center gap-5 text-center ${full ? 'min-h-screen' : 'min-h-[42vh] py-16'}`}>
      <HandbookMark />
      <p className="font-display text-[16px] font-semibold tracking-[-0.01em] text-ink-soft">{label}…</p>
    </div>
  )
}

// The chat's "working on it" line: a small book plus what the bot is doing,
// in the order it does it.
const CHAT_STEPS = [
  [0, 'Searching the handbook'],
  [2500, 'Checking the sources'],
  [5500, 'Writing the answer'],
  [16000, 'Still working, this one is taking a little longer'],
]

export function ChatThinking() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const timers = CHAT_STEPS.slice(1).map(([at], i) => setTimeout(() => setStep(i + 1), at))
    return () => timers.forEach(clearTimeout)
  }, [])
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 text-[14.5px] text-ink-faint">
      <HandbookMark size="sm" />
      <span key={step} className="hb-step">{CHAT_STEPS[step][1]}…</span>
    </div>
  )
}
