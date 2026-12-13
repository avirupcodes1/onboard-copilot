import { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import { ArrowUp, Loader2 } from 'lucide-react'
import { api } from '../api'
import CitationChip from './CitationChip'

const SAMPLES = [
  'How do I set up MFA and the VPN?',
  'What is the pull request review policy?',
  'How much PTO do I get and how do I request it?',
  'What is the parental leave policy for employees in Germany?',
]

// The steps the answer went through (rewrite → search → check → answer/ask).
function HowAnswered({ trace, confidence }) {
  const [open, setOpen] = useState(false)
  if (!trace?.length) return null
  return (
    <div className="mt-3">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-[13px] font-medium text-ink-faint underline decoration-doc-deep underline-offset-4 hover:text-ink-soft"
      >
        {open ? 'Hide' : 'How this was answered'}
        {typeof confidence === 'number' && ` · sources matched ${Math.round(confidence * 100)}%`}
      </button>
      {open && (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-snug text-ink-soft marker:text-ink-faint">
          {trace.map((t, i) => <li key={i}>{t}</li>)}
        </ol>
      )}
    </div>
  )
}

// Swap inline source ids ([doc#3] or 【doc#3】) for superscript numbers that
// match the numbered source chips under the answer.
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const sup = (n) => String(n).split('').map((d) => SUP[d]).join('')
function numberSources(text, citations = []) {
  const order = citations.map((c) => c.chunk_id)
  return (text || '')
    .replace(/[\[【]\s*([a-z0-9-]+#\d+)\s*[\]】]/gi, (_, id) => {
      const i = order.indexOf(id)
      return i === -1 ? '' : sup(i + 1)
    })
    .replace(/[^\S\n]+([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, '$1')
    // A line holding only source markers adds nothing the chips below don't show.
    .replace(/^[\s⁰¹²³⁴⁵⁶⁷⁸⁹,.;]+$/gm, '')
    .trim()
}

// How many earlier messages go with each question, so follow-ups make sense.
const HISTORY_MESSAGES = 8

// The handbook can't answer: the bot offers to send the question to the
// mentor, and nothing is sent until the new hire says yes.
function ForwardOffer({ m, mentorName, onChange, onSent }) {
  const name = m.routed_to || mentorName || 'your mentor'
  const first = name.split(' ')[0]
  const state = m.forward_state

  async function send() {
    onChange({ forward_state: 'sending', forward_error: '' })
    try {
      await api.chatForward(m.forward_token)
      onChange({ forward_state: 'sent' })
      onSent?.()
    } catch (e) {
      onChange({ forward_state: undefined, forward_error: e.message || 'Couldn’t send it. Try again.' })
    }
  }

  if (state === 'sent') {
    return (
      <div className="max-w-[92%] rounded-2xl bg-handoff-wash px-4 py-3.5 ring-1 ring-handoff/40">
        <div className="text-[15px] font-semibold text-handoff-ink">Sent to {name}</div>
        <p className="mt-1 text-[15px] leading-relaxed text-handoff-ink/90">
          “{m.forward_question}” You’ll see {first}’s reply under My mentor.
        </p>
      </div>
    )
  }
  return (
    <div className="max-w-[92%] rounded-2xl bg-handoff-wash px-4 py-3.5 ring-1 ring-handoff/40">
      <div className="text-[15px] font-semibold text-handoff-ink">Not in the handbook</div>
      <p className="mt-1 text-[15px] leading-relaxed text-handoff-ink/90">{m.answer}</p>
      <blockquote className="mt-2.5 rounded-xl bg-white/70 px-3.5 py-2.5 text-[14.5px] leading-snug text-ink ring-1 ring-handoff/30">
        {m.forward_question}
      </blockquote>
      {state === 'declined' ? (
        <p className="mt-3 text-[14.5px] text-handoff-ink/80">Not sent. You can still ask {first} directly.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={send}
            disabled={state === 'sending'}
            className="inline-flex items-center gap-2 rounded-xl bg-handoff-ink px-3.5 py-2 text-[14.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
          >
            {state === 'sending' && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {state === 'sending' ? 'Sending…' : `Send to ${first}`}
          </button>
          <button
            type="button"
            onClick={() => onChange({ forward_state: 'declined' })}
            disabled={state === 'sending'}
            className="rounded-xl px-3.5 py-2 text-[14.5px] font-semibold text-handoff-ink/80 hover:text-handoff-ink"
          >
            No, thanks
          </button>
          {m.forward_error && <span role="alert" className="text-[14px] text-red-700">{m.forward_error}</span>}
        </div>
      )}
      <HowAnswered trace={m.trace} confidence={m.confidence} />
    </div>
  )
}

function BotMessage({ m, mentorName, onChange, onSent }) {
  if (m.forward_token) return <ForwardOffer m={m} mentorName={mentorName} onChange={onChange} onSent={onSent} />
  if (m.declined) {
    return (
      <div className="max-w-[92%] rounded-2xl bg-paper px-4 py-3.5 ring-1 ring-doc-deep">
        <div className="text-[15px] font-semibold text-ink">{m.declined === 'injection' ? 'I can’t do that' : 'Outside what I can help with'}</div>
        <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">{m.answer}</p>
      </div>
    )
  }
  return (
    <div className="max-w-[92%]">
      <div className={`prose-bot text-[15.5px] leading-relaxed ${m.error ? 'text-ink-soft' : 'text-ink'}`}>
        <ReactMarkdown>{numberSources(m.answer, m.citations)}</ReactMarkdown>
      </div>
      {m.citations?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {m.citations.map((c, i) => <CitationChip key={c.chunk_id} citation={c} number={i + 1} />)}
        </div>
      )}
      {!m.error && <HowAnswered trace={m.trace} confidence={m.confidence} />}
    </div>
  )
}

export default function ChatWidget({ onEscalate, mentorName, heading = true, className = 'h-[640px]' }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const scrollRef = useRef(null)

  // Keep the newest message in view without scrolling the whole page.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  // The recent conversation, so the bot understands follow-ups like “is that right?”.
  function history() {
    return messages
      .filter((m) => m.role === 'user' || (m.answer && !m.error))
      .slice(-HISTORY_MESSAGES)
      .map((m) => (m.role === 'user' ? { role: 'user', content: m.text } : { role: 'assistant', content: m.answer }))
  }

  const update = (i) => (patch) => setMessages((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)))

  async function ask(question) {
    if (!question.trim() || busy) return
    const past = history()
    setInput('')
    setMessages((m) => [...m, { role: 'user', text: question }])
    setBusy(true)
    try {
      const res = await api.chat(question, past)
      setMessages((m) => [...m, { role: 'bot', ...res }])
    } catch (e) {
      setMessages((m) => [...m, { role: 'bot', answer: e.message || 'The question couldn’t be sent. Check your connection and try again.', citations: [], error: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`flex ${className} flex-col overflow-hidden rounded-3xl bg-white ring-1 ring-ink/[.07] shadow-[0_30px_60px_-40px_rgba(26,20,48,.35)]`}>
      {heading && (
        <div className="border-b border-doc px-6 pb-4 pt-5">
          <h2 className="text-[19px] font-bold tracking-[-0.02em]">Ask the handbook</h2>
          <p className="mt-0.5 text-[14.5px] text-ink-soft">
            Answers link to the section they came from. If the handbook doesn’t cover it, you can send the question to {mentorName || 'your mentor'}.
          </p>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 space-y-6 overflow-y-auto px-6 py-6" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="text-[14px] font-semibold text-ink-soft">Try one of these</p>
            <ul className="mt-2 divide-y divide-doc border-y border-doc">
              {SAMPLES.map((s) => (
                <li key={s}>
                  <button
                    onClick={() => ask(s)}
                    className="w-full py-3 text-left text-[15.5px] text-ink transition hover:text-indigo-700"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-[15px] leading-snug text-white">{m.text}</div>
            </div>
          ) : (
            <BotMessage key={i} m={m} mentorName={mentorName} onChange={update(i)} onSent={onEscalate} />
          ),
        )}

        {busy && (
          <div className="flex items-center gap-2 text-[14.5px] text-ink-faint">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-600" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-600 [animation-delay:150ms]" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-600 [animation-delay:300ms]" />
            </span>
            Searching the handbook…
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(input)
        }}
        className="border-t border-doc p-4"
      >
        <div className="flex items-center gap-2 rounded-2xl bg-paper py-1.5 pl-4 pr-1.5 ring-1 ring-doc-deep transition focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-600/50">
          <label htmlFor="chat-input" className="sr-only">Your question</label>
          <input
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about tools, policies or benefits"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2 text-[15.5px] text-ink outline-none placeholder:text-ink-faint"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Ask"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:bg-doc-deep disabled:text-white"
          >
            <ArrowUp size={19} aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  )
}
