import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { api } from '../api'
import { useSection, TASKS_CHANGED } from '../sections'
import TaskBoard from '../components/TaskBoard'
import { useConfirm } from '../components/ConfirmDialog'
import HandbookLoader from '../components/HandbookLoader'
import { titleProblem, answerProblem, reasonProblem, DISMISS_REASONS, dismissLabel } from '../qualityRules'
import { field, primaryBtn, quietBtn, panel, PageHead, Empty, TaskSegments } from '../components/ui'

// Mentor workspace: Questions (the inbox of questions the handbook couldn't
// answer) and Mentees (each new hire's plan), as tabs in the top bar.

const CATEGORIES = ['Learning', 'Tools', 'Security', 'Compliance', 'People', 'Benefits', 'General']

// ─── Questions ────────────────────────────────────────────────────────────────
// Close a question that isn't a real work question. The new hire sees the
// reason and the note, so the note starts from a template the mentor can edit.
function DismissForm({ q, first, onCancel, onDone }) {
  const [reason, setReason] = useState(DISMISS_REASONS[0].key)
  const [note, setNote] = useState(DISMISS_REASONS[0].template)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isTemplate = DISMISS_REASONS.some((r) => r.template === note)

  function pick(key) {
    setReason(key)
    // Swap the note only while it is still an untouched template.
    if (isTemplate || !note.trim()) setNote(DISMISS_REASONS.find((r) => r.key === key).template)
    setError('')
  }

  async function submit(e) {
    e.preventDefault()
    const problem = reasonProblem(note)
    if (problem) {
      setError(problem)
      document.getElementById(`dismiss-note-${q.id}`)?.focus()
      return
    }
    setBusy(true)
    try {
      await api.dismissQuestion(q.id, reason, note.trim())
      onDone()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-xl bg-white p-4 ring-1 ring-doc-deep sm:p-5">
      <fieldset>
        <legend className="text-[15px] font-bold text-ink">Why isn’t this a question to answer?</legend>
        <div className="mt-2.5 flex flex-wrap gap-2" role="radiogroup">
          {DISMISS_REASONS.map((r) => (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={reason === r.key}
              onClick={() => pick(r.key)}
              className={`rounded-full px-3.5 py-1.5 text-[14px] font-semibold ring-1 transition ${
                reason === r.key ? 'bg-ink text-white ring-ink' : 'bg-white text-ink-soft ring-doc-deep hover:text-ink hover:ring-ink-faint'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`dismiss-note-${q.id}`} className="mt-4 block text-[14.5px] font-semibold text-ink">Note to {first}</label>
      <textarea
        id={`dismiss-note-${q.id}`}
        value={note}
        onChange={(e) => { setNote(e.target.value); if (error) setError('') }}
        rows={3}
        maxLength={500}
        aria-invalid={!!error}
        aria-describedby={`dismiss-help-${q.id}`}
        className={`${field} resize-y ${error ? '!border-red-500' : ''}`}
      />
      <p id={`dismiss-help-${q.id}`} className="mt-1.5 text-[14px]" aria-live="polite">
        {error ? <span className="text-red-700">{error}</span> : <span className="text-ink-faint">{first} sees this note and the reason. It isn’t logged as a gap in the handbook.</span>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-ink-soft disabled:opacity-60">
          {busy && <Loader2 size={17} className="animate-spin" aria-hidden="true" />} Close as not relevant
        </button>
        <button type="button" onClick={onCancel} className={quietBtn}>Cancel</button>
      </div>
    </form>
  )
}

function QuestionsPage({ questions, reload }) {
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState({})
  const [suggest, setSuggest] = useState({})
  const open = questions.filter((q) => q.status === 'open')
  const closed = questions.filter((q) => q.status !== 'open')
  const [dismissing, setDismissing] = useState(null)
  const patch = (setter, id, value) => setter((s) => ({ ...s, [id]: value }))

  async function send(q) {
    const answer = (drafts[q.id] || '').trim()
    const problem = answerProblem(answer, q.question)
    patch(setSuggest, q.id, '')
    if (problem) {
      patch(setErr, q.id, problem)
      document.getElementById(`answer-${q.id}`)?.focus()
      return
    }
    setBusy(q.id)
    patch(setErr, q.id, '')
    try {
      await api.answerQuestion(q.id, answer)
      patch(setDrafts, q.id, '')
      await reload()
    } catch (e) {
      patch(setErr, q.id, e.message)
      if (e.field === 'answer' && e.suggestion) patch(setSuggest, q.id, e.suggestion)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHead
        title="Questions"
        lede={
          open.length
            ? `${open.length} ${open.length === 1 ? 'question needs' : 'questions need'} your answer. These are questions the handbook couldn’t answer, so the chat sent them to you.`
            : 'You’re all caught up. When the handbook can’t answer one of your mentees’ questions, it lands here.'
        }
      />

      {open.length > 0 && (
        <ul className="space-y-4">
          {open.map((q) => {
            const first = (q.mentee_name || 'the new hire').split(' ')[0]
            return (
              <li key={q.id} className="rounded-2xl bg-handoff-wash p-5 ring-1 ring-handoff/40 sm:p-6">
                <div className="text-[14px] font-semibold text-handoff-ink/75">{q.mentee_name || 'A mentee'} asked</div>
                <div className="mt-1 text-[18px] font-semibold leading-snug text-handoff-ink">{q.question}</div>
                <label htmlFor={`answer-${q.id}`} className="mt-4 block text-[14.5px] font-semibold text-handoff-ink">Your answer</label>
                <textarea
                  id={`answer-${q.id}`}
                  value={drafts[q.id] || ''}
                  onChange={(e) => {
                    patch(setDrafts, q.id, e.target.value)
                    if (err[q.id]) patch(setErr, q.id, '')
                  }}
                  rows={4}
                  maxLength={2000}
                  aria-invalid={!!err[q.id]}
                  aria-describedby={`answer-help-${q.id}`}
                  className={`${field} !bg-white resize-y ${err[q.id] ? '!border-red-500 focus:!ring-red-500/15' : ''}`}
                />
                <div id={`answer-help-${q.id}`} className="mt-1.5 text-[14px]" aria-live="polite">
                  {err[q.id] ? (
                    <span className="text-red-700">{err[q.id]}</span>
                  ) : (
                    <span className="text-handoff-ink/70">Answer the question directly, in full sentences. {first} sees it exactly as you write it.</span>
                  )}
                </div>

                {suggest[q.id] && (
                  <div className="mt-3 rounded-xl bg-white p-4 ring-1 ring-doc-deep">
                    <div className="text-[14px] font-semibold text-ink-soft">Suggested wording, using only what you wrote</div>
                    <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-ink">{suggest[q.id]}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          patch(setDrafts, q.id, suggest[q.id])
                          patch(setSuggest, q.id, '')
                          patch(setErr, q.id, '')
                          document.getElementById(`answer-${q.id}`)?.focus()
                        }}
                        className={`${quietBtn} !py-2 text-[14.5px]`}
                      >
                        Use this wording
                      </button>
                      <button type="button" onClick={() => patch(setSuggest, q.id, '')} className="px-2 text-[14.5px] font-semibold text-ink-faint hover:text-ink">
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                <button onClick={() => send(q)} disabled={busy === q.id} className={`${primaryBtn} mt-4`}>
                  {busy === q.id && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
                  {busy === q.id ? 'Checking your answer…' : `Send answer to ${first}`}
                </button>
                {dismissing !== q.id && (
                  <button
                    type="button"
                    onClick={() => setDismissing(q.id)}
                    className="ml-1 mt-4 rounded-lg px-3 py-2.5 text-[15px] font-semibold text-handoff-ink/80 underline decoration-handoff/50 underline-offset-4 hover:text-handoff-ink"
                  >
                    Mark as not relevant
                  </button>
                )}
                {dismissing === q.id && (
                  <DismissForm q={q} first={first} onCancel={() => setDismissing(null)} onDone={() => { setDismissing(null); reload() }} />
                )}
              </li>
            )
          })}
        </ul>
      )}

      {closed.length > 0 && (
        <section className={open.length ? 'mt-12' : ''}>
          <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Closed <span className="text-ink-faint">{closed.length}</span></h2>
          <ul className={`${panel} divide-y divide-doc`}>
            {closed.map((q) => (
              <li key={q.id} className="px-5 py-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <div className="text-[15.5px] font-semibold leading-snug">{q.question}</div>
                  <span className="shrink-0 text-[14px] font-semibold text-ink-faint">{q.status === 'dismissed' ? 'Not relevant' : 'Answered'}</span>
                </div>
                <div className="mt-0.5 text-[14px] text-ink-faint">
                  Asked by {q.mentee_name || 'a mentee'}{q.status === 'dismissed' ? `. ${dismissLabel(q.dismiss_reason)}` : ''}
                </div>
                {(q.answer || q.dismiss_note) && (
                  <p className="mt-2.5 rounded-xl bg-paper px-4 py-3 text-[14.5px] leading-snug text-ink-soft">{q.answer || q.dismiss_note}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {questions.length === 0 && <Empty>No questions yet.</Empty>}
    </>
  )
}

// ─── Mentees ──────────────────────────────────────────────────────────────────
function MenteePlan({ m, reload }) {
  const first = m.name.split(' ')[0]
  const confirm = useConfirm()
  const tasks = m.tasks || []
  const blank = { title: '', description: '', category: 'Learning', estimated_time: '30 min' }
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [titleErr, setTitleErr] = useState('')
  const [suggestion, setSuggestion] = useState('')
  const [touched, setTouched] = useState(false)
  const titleRef = useRef(null)
  const existingTitles = tasks.map((t) => t.title)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const onTitle = (e) => {
    setForm({ ...form, title: e.target.value })
    setSuggestion('')
    if (touched) setTitleErr(titleProblem(e.target.value, existingTitles) || '')
  }

  async function generate() {
    setBusy('generate')
    setMsg('')
    try {
      const r = await api.generateTasks(m.id)
      setMsg(r.message)
      await reload()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy('')
    }
  }

  async function assign(e) {
    e.preventDefault()
    setTouched(true)
    const problem = titleProblem(form.title, existingTitles)
    setTitleErr(problem || '')
    setSuggestion('')
    if (problem) {
      titleRef.current?.focus()
      return
    }
    setBusy('assign')
    setMsg('')
    try {
      await api.assignTask({ mentee_id: m.id, ...form })
      setForm(blank)
      setAdding(false)
      setTouched(false)
      setMsg(`Task added to ${first}’s plan.`)
      await reload()
    } catch (e2) {
      if (e2.field === 'title') {
        setTitleErr(e2.message)
        setSuggestion(e2.suggestion || '')
        titleRef.current?.focus()
      } else {
        setMsg(e2.message)
      }
    } finally {
      setBusy('')
    }
  }

  function closeForm() {
    setAdding(false)
    setMsg('')
    setTitleErr('')
    setSuggestion('')
    setTouched(false)
    setForm(blank)
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-[24px] font-bold leading-tight tracking-[-0.025em]">{m.name}</h2>
          <p className="mt-1 text-[15.5px] text-ink-soft">
            {[m.role, m.team].filter(Boolean).join(', ')}. {m.tasks_done} of {m.tasks_total} tasks completed
            {m.open_questions > 0 && <span className="font-semibold text-handoff-ink">, {m.open_questions} {m.open_questions === 1 ? 'question' : 'questions'} waiting for you</span>}.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button onClick={generate} disabled={!!busy} className={primaryBtn}>
            {busy === 'generate' ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}
            {busy === 'generate' ? 'Drafting tasks…' : 'Draft tasks from the handbook'}
          </button>
          {!adding && <button onClick={() => setAdding(true)} className={quietBtn}>Add a task</button>}
        </div>
      </div>
      <TaskSegments tasks={tasks} className="mt-5" />
      {msg && <p role="status" className="mt-4 text-[15px] text-ink-soft">{msg}</p>}

      {adding && (
        <form onSubmit={assign} noValidate className={`${panel} mt-6 p-5`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="task-title" className="text-[14.5px] font-semibold">Task</label>
              <input
                id="task-title"
                ref={titleRef}
                value={form.title}
                onChange={onTitle}
                onBlur={() => { if (form.title) { setTouched(true); setTitleErr(titleProblem(form.title, existingTitles) || '') } }}
                placeholder="Pair on your first code review"
                maxLength={80}
                aria-invalid={!!titleErr}
                aria-describedby="task-title-help"
                className={`${field} ${titleErr ? '!border-red-500 focus:!ring-red-500/15' : ''}`}
              />
              <div id="task-title-help" className="mt-1.5 text-[14px]" aria-live="polite">
                {titleErr ? (
                  <span className="text-red-700">{titleErr}</span>
                ) : (
                  <span className="text-ink-faint">Start with an action, like “Set up”, “Read” or “Shadow”.</span>
                )}
                {suggestion && (
                  <button
                    type="button"
                    onClick={() => { setForm({ ...form, title: suggestion }); setTitleErr(''); setSuggestion(''); titleRef.current?.focus() }}
                    className="ml-2 font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 hover:decoration-indigo-600"
                  >
                    Use “{suggestion}”
                  </button>
                )}
              </div>
            </div>
            <label className="text-[14.5px] font-semibold sm:col-span-2">Details <span className="font-normal text-ink-faint">(optional)</span><input value={form.description} onChange={set('description')} className={field} /></label>
            <label className="text-[14.5px] font-semibold">Type
              <select value={form.category} onChange={set('category')} className={field}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="text-[14.5px] font-semibold">Time it takes<input value={form.estimated_time} onChange={set('estimated_time')} className={field} /></label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button disabled={!!busy} className={primaryBtn}>
              {busy === 'assign' && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
              {busy === 'assign' ? 'Checking the task…' : `Add to ${first}’s plan`}
            </button>
            <button type="button" onClick={closeForm} className={quietBtn}>Cancel</button>
          </div>
        </form>
      )}

      <div className="mt-6">
        <TaskBoard
          tasks={tasks}
          onStatusChange={async (id, status) => { await api.mentorSetTaskStatus(id, status); reload() }}
          onDelete={async (id) => {
            const t = tasks.find((x) => x.id === id)
            const ok = await confirm({
              title: 'Remove this task?',
              body: `“${t?.title}” will be removed from ${first}’s plan, with its messages and files. This can’t be undone.`,
              confirmLabel: 'Remove task',
            })
            if (!ok) return
            await api.mentorDeleteTask(id)
            reload()
          }}
        />
      </div>
    </div>
  )
}

function MenteesPage({ mentees, reload }) {
  const [selected, setSelected] = useState(null)
  const current = mentees.find((m) => m.id === selected) || mentees[0]
  if (!mentees.length) {
    return <><PageHead title="Mentees" /><Empty>No new hires are paired with you yet.</Empty></>
  }
  return (
    <>
      <PageHead title="Mentees" lede={`${mentees.length} ${mentees.length === 1 ? 'new hire is' : 'new hires are'} paired with you. Pick one to see and change their first-week plan.`} />
      <div className="min-w-0 space-y-8">
        <ul className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" aria-label="Your mentees">
          {mentees.map((m) => {
            const on = m.id === current?.id
            return (
              <li key={m.id} className="shrink-0">
                <button
                  onClick={() => setSelected(m.id)}
                  aria-current={on ? 'true' : undefined}
                  className={`flex w-full min-w-[220px] items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition ${on ? 'bg-white ring-2 ring-indigo-600' : 'bg-white/50 ring-ink/[.07] hover:bg-white'}`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-indigo-50 text-[13px] font-bold text-indigo-700">{m.initials}</span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[15.5px] font-semibold">{m.name}</span>
                    <span className="block text-[14px] text-ink-faint">
                      {m.tasks_done} of {m.tasks_total} done{m.open_questions > 0 && <span className="font-semibold text-handoff-ink">, {m.open_questions} waiting</span>}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {current && <MenteePlan key={current.id} m={current} reload={reload} />}
      </div>
    </>
  )
}

export default function MentorDashboard() {
  const { active } = useSection('mentor')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(
    () => api.mentorOverview().then((d) => { setData(d); setError('') }).catch((e) => setError(e.message || 'Couldn’t load your workspace.')),
    [],
  )
  useEffect(() => {
    load()
    addEventListener(TASKS_CHANGED, load)
    return () => removeEventListener(TASKS_CHANGED, load)
  }, [load])

  if (error && !data) return <Empty>{error} Refresh the page to try again.</Empty>
  if (!data) return <HandbookLoader label="Gathering your new hires" />
  return active === 'mentees'
    ? <MenteesPage mentees={data.mentees} reload={load} />
    : <QuestionsPage questions={data.questions} reload={load} />
}
