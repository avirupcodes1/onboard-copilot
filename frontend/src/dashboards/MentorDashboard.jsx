import { useCallback, useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { api } from '../api'
import { useSection } from '../sections'
import TaskBoard from '../components/TaskBoard'
import { field, primaryBtn, quietBtn, panel, PageHead, Empty, TaskSegments } from '../components/ui'

// Mentor workspace: Questions (the inbox of questions the handbook couldn't
// answer) and Mentees (each new hire's plan), as tabs in the top bar.

const CATEGORIES = ['Learning', 'Tools', 'Security', 'Compliance', 'People', 'Benefits', 'General']

// ─── Questions ────────────────────────────────────────────────────────────────
function QuestionsPage({ questions, reload }) {
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState({})
  const open = questions.filter((q) => q.status === 'open')
  const answered = questions.filter((q) => q.status === 'answered')

  async function send(q) {
    const answer = (drafts[q.id] || '').trim()
    if (!answer) {
      setErr({ ...err, [q.id]: 'Write an answer before sending.' })
      return
    }
    setBusy(q.id)
    setErr({ ...err, [q.id]: '' })
    try {
      await api.answerQuestion(q.id, answer)
      setDrafts({ ...drafts, [q.id]: '' })
      await reload()
    } catch (e) {
      setErr({ ...err, [q.id]: e.message })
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
          {open.map((q) => (
            <li key={q.id} className="rounded-2xl bg-handoff-wash p-5 ring-1 ring-handoff/40 sm:p-6">
              <div className="text-[14px] font-semibold text-handoff-ink/75">{q.mentee_name || 'A mentee'} asked</div>
              <div className="mt-1 text-[18px] font-semibold leading-snug text-handoff-ink">{q.question}</div>
              <label htmlFor={`answer-${q.id}`} className="mt-4 block text-[14.5px] font-semibold text-handoff-ink">Your answer</label>
              <textarea
                id={`answer-${q.id}`}
                value={drafts[q.id] || ''}
                onChange={(e) => setDrafts({ ...drafts, [q.id]: e.target.value })}
                rows={3}
                className={`${field} !bg-white resize-y`}
              />
              {err[q.id] && <p role="alert" className="mt-2 text-[14px] text-indigo-800">{err[q.id]}</p>}
              <button onClick={() => send(q)} disabled={busy === q.id} className={`${primaryBtn} mt-3`}>
                {busy === q.id && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
                {busy === q.id ? 'Sending…' : `Send answer to ${(q.mentee_name || 'mentee').split(' ')[0]}`}
              </button>
            </li>
          ))}
        </ul>
      )}

      {answered.length > 0 && (
        <section className={open.length ? 'mt-12' : ''}>
          <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Answered <span className="text-ink-faint">{answered.length}</span></h2>
          <ul className={`${panel} divide-y divide-doc`}>
            {answered.map((q) => (
              <li key={q.id} className="px-5 py-4">
                <div className="text-[15.5px] font-semibold leading-snug">{q.question}</div>
                <div className="mt-0.5 text-[14px] text-ink-faint">Asked by {q.mentee_name || 'a mentee'}</div>
                {q.answer && <p className="mt-2.5 rounded-xl bg-paper px-4 py-3 text-[14.5px] leading-snug text-ink-soft">{q.answer}</p>}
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
  const tasks = m.tasks || []
  const blank = { title: '', description: '', category: 'Learning', estimated_time: '30 min' }
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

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
    if (!form.title.trim()) {
      setMsg('Give the task a title.')
      return
    }
    setBusy('assign')
    setMsg('')
    try {
      await api.assignTask({ mentee_id: m.id, ...form })
      setForm(blank)
      setAdding(false)
      setMsg(`Task added to ${first}’s plan.`)
      await reload()
    } catch (e2) {
      setMsg(e2.message)
    } finally {
      setBusy('')
    }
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
            <label className="text-[14.5px] font-semibold sm:col-span-2">Task<input value={form.title} onChange={set('title')} placeholder="Pair on your first code review" className={field} /></label>
            <label className="text-[14.5px] font-semibold sm:col-span-2">Details <span className="font-normal text-ink-faint">(optional)</span><input value={form.description} onChange={set('description')} className={field} /></label>
            <label className="text-[14.5px] font-semibold">Type
              <select value={form.category} onChange={set('category')} className={field}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="text-[14.5px] font-semibold">Time it takes<input value={form.estimated_time} onChange={set('estimated_time')} className={field} /></label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button disabled={!!busy} className={primaryBtn}>{busy === 'assign' && <Loader2 size={17} className="animate-spin" aria-hidden="true" />} Add to {first}’s plan</button>
            <button type="button" onClick={() => { setAdding(false); setMsg('') }} className={quietBtn}>Cancel</button>
          </div>
        </form>
      )}

      <div className="mt-6">
        <TaskBoard
          tasks={tasks}
          onStatusChange={async (id, status) => { await api.mentorSetTaskStatus(id, status); reload() }}
          onDelete={async (id) => {
            const t = tasks.find((x) => x.id === id)
            if (!confirm(`Remove “${t?.title}” from ${first}’s plan?`)) return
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
  useEffect(() => { load() }, [load])

  if (error && !data) return <Empty>{error} Refresh the page to try again.</Empty>
  if (!data) return <div className="py-16 text-center text-[15px] text-ink-faint">Loading…</div>
  return active === 'mentees'
    ? <MenteesPage mentees={data.mentees} reload={load} />
    : <QuestionsPage questions={data.questions} reload={load} />
}
