import { useEffect, useRef, useState } from 'react'
import { Loader2, Trash2, Upload, Check, Pencil } from 'lucide-react'
import { api } from '../api'
import { dismissLabel } from '../qualityRules'
import { useSection } from '../sections'
import { field, primaryBtn, quietBtn, panel, PageHead, Empty } from '../components/ui'
import { useConfirm } from '../components/ConfirmDialog'
import HandbookLoader from '../components/HandbookLoader'

// Admin workspace: one page per area, picked from the top bar's tabs.

// ─── New hires ────────────────────────────────────────────────────────────────
const BLANK = { name: '', email: '', role: '', team: '', mentor_id: '' }

function People({ data, reload }) {
  const employees = data.employees
  const mentors = data.mentors
  const mentorName = (id) => mentors.find((m) => m.id === id)?.name || 'Not assigned'
  const avg = employees.length ? Math.round(employees.reduce((s, e) => s + (e.progress || 0), 0) / employees.length) : 0
  // null: no form. Otherwise the form's fields, plus `editing` (the person) when changing someone.
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', field: '' })
  const formRef = useRef(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const editing = form?.editing

  function open(next) {
    setForm(next)
    setMsg({ text: '', field: '' })
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      formRef.current?.querySelector('input')?.focus({ preventScroll: true })
    })
  }

  function startEdit(e) {
    open({ name: e.name, email: e.email || '', role: e.role || '', team: e.team || '', mentor_id: e.mentor_id || '', editing: e })
  }

  async function submit(e) {
    e.preventDefault()
    const missing = !form.name.trim() ? 'name' : !form.email.trim() ? 'email' : !form.mentor_id ? 'mentor_id' : ''
    if (missing) {
      setMsg({ text: 'Add a name, a work email and a mentor to continue.', field: missing })
      return
    }
    setBusy(true)
    setMsg({ text: '', field: '' })
    const payload = { name: form.name, email: form.email, role: form.role.trim() || 'New Hire', team: form.team, mentor_id: form.mentor_id }
    try {
      if (editing) await api.updateEmployee(editing.id, payload)
      else await api.addEmployee(payload)
      setForm(null)
      await reload()
    } catch (err) {
      setMsg({ text: err.message, field: err.field || '' })
    } finally {
      setBusy(false)
    }
  }

  const bad = (k) => (msg.field === k ? ' !border-red-500' : '')
  const movesQuestions = editing && editing.open_questions > 0 && form.mentor_id && form.mentor_id !== editing.mentor_id
  const editButton = (e) => (
    <button onClick={() => startEdit(e)} aria-label={`Edit ${e.name}’s details`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[14px] font-semibold text-ink-soft ring-1 ring-doc-deep transition hover:text-ink hover:ring-ink-faint">
      <Pencil size={14} aria-hidden="true" /> Edit
    </button>
  )

  return (
    <>
      <PageHead
        title="New hires"
        lede={employees.length ? `${employees.length} people onboarding with ${mentors.length} mentors. On average they’re ${avg}% through their first-week tasks.` : 'Nobody is onboarding yet.'}
        action={!form && <button onClick={() => open({ ...BLANK })} className={primaryBtn}>Add a new hire</button>}
      />

      {form && (
        <form ref={formRef} onSubmit={submit} className={`${panel} mb-8 scroll-mt-24 p-6`} noValidate>
          <h2 className="text-[19px] font-bold tracking-[-0.02em]">{editing ? `Edit ${editing.name}’s details` : 'Add a new hire'}</h2>
          <p className="mt-1 text-[15px] text-ink-soft">
            {editing
              ? 'Changes apply right away. If you change the email, they sign in with the new one; their password stays the same.'
              : 'They can sign in right away with the demo password, password123.'}
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-[14.5px] font-semibold">Full name<input value={form.name} onChange={set('name')} className={field + bad('name')} autoComplete="off" /></label>
            <label className="text-[14.5px] font-semibold">Work email<input type="email" value={form.email} onChange={set('email')} className={field + bad('email')} autoComplete="off" /></label>
            <label className="text-[14.5px] font-semibold">Job title <span className="font-normal text-ink-faint">(optional)</span><input value={form.role} onChange={set('role')} placeholder="Software Engineer" className={field} /></label>
            <label className="text-[14.5px] font-semibold">Team <span className="font-normal text-ink-faint">(optional)</span><input value={form.team} onChange={set('team')} placeholder="Engineering" className={field} /></label>
            <label className="text-[14.5px] font-semibold sm:col-span-2">Mentor
              <select value={form.mentor_id} onChange={set('mentor_id')} className={field + bad('mentor_id')}>
                <option value="">Choose a mentor</option>
                {mentors.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.team}</option>)}
              </select>
              {movesQuestions && (
                <span className="mt-1.5 block text-[14px] font-normal text-handoff-ink">
                  {editing.open_questions === 1 ? 'Their open question moves' : `Their ${editing.open_questions} open questions move`} to {mentorName(form.mentor_id)}.
                </span>
              )}
            </label>
          </div>
          {msg.text && <p role="alert" className="mt-4 rounded-xl bg-indigo-50 px-4 py-2.5 text-[14.5px] text-indigo-800">{msg.text}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button disabled={busy} className={primaryBtn}>
              {busy && <Loader2 size={17} className="animate-spin" aria-hidden="true" />} {editing ? 'Save changes' : 'Add new hire'}
            </button>
            <button type="button" onClick={() => { setForm(null); setMsg({ text: '', field: '' }) }} className={quietBtn}>Cancel</button>
          </div>
        </form>
      )}

      {employees.length === 0 ? (
        <Empty>Add your first new hire to give them a mentor and a first-week plan.</Empty>
      ) : (
        <>
        {/* Phones: one row per person instead of a wide table. */}
        <ul className={`${panel} divide-y divide-doc sm:hidden`}>
          {employees.map((e) => (
            <li key={e.id} className="px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-indigo-50 text-[13px] font-bold text-indigo-700">{e.initials}</span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="font-semibold">{e.name}</div>
                  <div className="truncate text-[14px] text-ink-faint">{[e.role, e.team].filter(Boolean).join(', ')}</div>
                </div>
                {editButton(e)}
              </div>
              <div className="mt-3 flex gap-1" aria-hidden="true">
                {Array.from({ length: e.tasks_total || 0 }, (_, i) => (
                  <span key={i} className={`h-2 flex-1 rounded-full ${i < e.tasks_done ? 'bg-indigo-600' : 'bg-doc'}`} />
                ))}
              </div>
              <div className="mt-2 text-[14px] text-ink-soft">
                {e.tasks_done} of {e.tasks_total} tasks done. Mentor: {mentorName(e.mentor_id)}.
                {e.open_questions > 0 && <span className="font-semibold text-handoff-ink"> {e.open_questions} {e.open_questions === 1 ? 'question' : 'questions'} waiting.</span>}
              </div>
            </li>
          ))}
        </ul>
        <div className={`${panel} hidden overflow-x-auto sm:block`}>
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="text-[14px] text-ink-faint">
                <th className="px-6 pb-3 pt-5 font-semibold">Name</th>
                <th className="px-3 pb-3 pt-5 font-semibold">Mentor</th>
                <th className="px-3 pb-3 pt-5 font-semibold">Open questions</th>
                <th className="w-64 px-3 pb-3 pt-5 font-semibold">First-week tasks</th>
                <th className="px-6 pb-3 pt-5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-doc border-t border-doc">
              {employees.map((e) => (
                <tr key={e.id} className="text-[15px]">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-indigo-50 text-[13px] font-bold text-indigo-700">{e.initials}</span>
                      <div className="leading-tight">
                        <div className="font-semibold">{e.name}</div>
                        <div className="text-[14px] text-ink-faint">{[e.role, e.team].filter(Boolean).join(', ')}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-4 text-ink-soft">{mentorName(e.mentor_id)}</td>
                  <td className="px-3 py-4">
                    {e.open_questions ? <span className="font-semibold text-handoff-ink">{e.open_questions} waiting</span> : <span className="text-ink-faint">None</span>}
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex flex-1 gap-1" aria-hidden="true">
                        {Array.from({ length: e.tasks_total || 0 }, (_, i) => (
                          <span key={i} className={`h-2 flex-1 rounded-full ${i < e.tasks_done ? 'bg-indigo-600' : 'bg-doc'}`} />
                        ))}
                      </div>
                      <span className="w-12 shrink-0 text-right text-[14px] text-ink-soft">{e.tasks_done} of {e.tasks_total}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">{editButton(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </>
  )
}

// ─── Handbook ─────────────────────────────────────────────────────────────────
function Handbook({ data, reload }) {
  const confirm = useConfirm()
  const docs = data.documents
  const sections = docs.reduce((s, d) => s + d.chunks, 0)
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)
  const [searching, setSearching] = useState(false)

  async function onUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    setMsg('')
    try {
      await api.uploadDocument(file)
      await reload()
      setMsg(`Added ${file.name}. The chat can answer from it now.`)
    } catch (err) {
      setMsg(`Couldn’t add ${file.name}: ${err.message}`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function remove(d) {
    const ok = await confirm({
      title: 'Remove this document?',
      body: `“${d.title}” will be removed from the handbook, and the chat will stop answering from it.`,
      confirmLabel: 'Remove document',
    })
    if (!ok) return
    await api.deleteDocument(d.id)
    reload()
  }

  async function search(e) {
    e.preventDefault()
    if (!q.trim()) return
    setSearching(true)
    try {
      setRes(await api.search(q))
    } finally {
      setSearching(false)
    }
  }

  return (
    <>
      <PageHead
        title="Handbook"
        lede={`${docs.length} documents, split into ${sections} sections the chat can cite. Upload Markdown, text or PDF files to add more.`}
        action={
          <label className={`${primaryBtn} cursor-pointer`}>
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Upload size={17} aria-hidden="true" />}
            {busy ? 'Adding…' : 'Upload a document'}
            <input ref={fileRef} type="file" accept=".md,.txt,.pdf" className="sr-only" onChange={onUpload} disabled={busy} />
          </label>
        }
      />
      {msg && <p role="status" className="-mt-4 mb-6 text-[15px] text-ink-soft">{msg}</p>}
      {data.documents_persist === false && (
        <p className="-mt-2 mb-6 max-w-[68ch] rounded-xl bg-handoff-wash px-4 py-3 text-[15px] leading-snug text-handoff-ink ring-1 ring-handoff/40">
          Uploaded documents are only kept until the server restarts, because document storage isn’t connected. Built-in documents are always available.
        </p>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
        <section>
          <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Documents</h2>
          {docs.length === 0 ? (
            <Empty>Upload a document so the chat has something to answer from.</Empty>
          ) : (
            <ul className={`${panel} divide-y divide-doc`}>
              {docs.map((d) => (
                <li key={d.id} className="group flex items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15.5px] font-semibold">{d.title}</div>
                    <div className="text-[14px] text-ink-faint">
                      {d.chunks} sections, {d.source === 'upload' ? 'uploaded by an admin' : 'sample handbook'}
                    </div>
                  </div>
                  <button onClick={() => remove(d)} aria-label={`Remove ${d.title}`} title="Remove document" className="rounded-lg p-2 text-ink-faint transition hover:bg-paper hover:text-red-600">
                    <Trash2 size={17} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-[19px] font-bold tracking-[-0.02em]">Check what the chat finds</h2>
          <p className="mt-1 text-[15px] text-ink-soft">Type a question to see which handbook sections it would answer from, best match first.</p>
          <form onSubmit={search} className="mt-4 flex gap-2">
            <label htmlFor="kb-search" className="sr-only">Search the handbook</label>
            <input id="kb-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="password policy" className={`${field} mt-0`} />
            <button disabled={searching || !q.trim()} className={quietBtn}>{searching ? 'Searching…' : 'Search'}</button>
          </form>
          {res && (
            res.results.length === 0 ? (
              <p className="mt-5 text-[15px] text-ink-faint">No sections match. This question would go to a mentor.</p>
            ) : (
              <ol className="mt-5 space-y-3">
                {res.results.map((r) => (
                  <li key={r.chunk_id} className={`${panel} px-5 py-4`}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[15px] font-semibold">{r.doc_title}: {r.heading}</span>
                      <span className="shrink-0 text-[13px] tabular-nums text-ink-faint" title="Match score">{r.score}</span>
                    </div>
                    <p className="mt-1.5 text-[14px] leading-snug text-ink-soft">{r.snippet.replace(/\*\*|__|`/g, '').replace(/^[\s\-•]+/, '')}…</p>
                  </li>
                ))}
              </ol>
            )
          )}
        </section>
      </div>
    </>
  )
}

// ─── Gaps ─────────────────────────────────────────────────────────────────────
function Gaps({ data, reload }) {
  // A gap whose question the mentor closed as not relevant isn't missing from the docs.
  const open = data.gaps.filter((g) => g.status !== 'resolved' && g.status !== 'dismissed')
  const resolved = data.gaps.filter((g) => g.status === 'resolved' || g.status === 'dismissed')
  const Item = ({ g }) => (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className={`text-[15.5px] font-semibold leading-snug ${g.status === 'resolved' || g.status === 'dismissed' ? 'text-ink-faint' : ''}`}>{g.question}</div>
        <div className="mt-1 text-[14px] text-ink-faint">{[g.asked_by && `Asked by ${g.asked_by}`, g.reason].filter(Boolean).join('. ')}</div>
      </div>
      {g.status === 'dismissed' ? (
        <span className="shrink-0 text-[14px] font-medium text-ink-faint">Closed by the mentor as not relevant</span>
      ) : g.status === 'resolved' ? (
        <span className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-ink-faint"><Check size={15} aria-hidden="true" /> Resolved</span>
      ) : (
        <button onClick={async () => { await api.resolveGap(g.id); reload() }} className={`${quietBtn} shrink-0 !py-2 text-[14.5px]`}>Mark resolved</button>
      )}
    </li>
  )
  return (
    <>
      <PageHead
        title="Gaps in the handbook"
        lede="Questions the chat couldn’t answer from the handbook and sent to a mentor instead. Add the missing section on the Handbook page, then mark the gap resolved."
      />
      {data.gaps.length === 0 ? (
        <Empty>No gaps yet. Every question so far was answered from the handbook.</Empty>
      ) : (
        <div className="space-y-8">
          {open.length > 0 && (
            <section>
              <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Open <span className="text-ink-faint">{open.length}</span></h2>
              <ul className="divide-y divide-handoff/30 rounded-2xl bg-handoff-wash ring-1 ring-handoff/40">{open.map((g) => <Item key={g.id} g={g} />)}</ul>
            </section>
          )}
          {resolved.length > 0 && (
            <section>
              <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Closed <span className="text-ink-faint">{resolved.length}</span></h2>
              <ul className={`${panel} divide-y divide-doc`}>{resolved.map((g) => <Item key={g.id} g={g} />)}</ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}

// ─── Mentor questions ─────────────────────────────────────────────────────────
function Questions({ data }) {
  const mentorName = (id) => data.mentors.find((m) => m.id === id)?.name || 'a mentor'
  const qs = [...data.questions].sort((a, b) => (a.status !== 'open') - (b.status !== 'open'))
  const waiting = qs.filter((q) => q.status === 'open').length
  return (
    <>
      <PageHead
        title="Mentor questions"
        lede={qs.length ? `${waiting} of ${qs.length} ${qs.length === 1 ? 'question' : 'questions'} still waiting for a mentor’s answer.` : 'Questions new hires send to their mentors show up here.'}
      />
      {qs.length === 0 ? (
        <Empty>No questions have gone to mentors yet.</Empty>
      ) : (
        <ul className={`${panel} divide-y divide-doc`}>
          {qs.map((q) => (
            <li key={q.id} className="px-5 py-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <div className="text-[15.5px] font-semibold leading-snug">{q.question}</div>
                <span className={`shrink-0 text-[14px] font-semibold ${q.status === 'open' ? 'text-handoff-ink' : 'text-ink-faint'}`}>
                  {q.status === 'answered' ? 'Answered' : q.status === 'dismissed' ? 'Not relevant' : 'Waiting'}
                </span>
              </div>
              <div className="mt-1 text-[14px] text-ink-faint">
                {q.mentee_name || 'A new hire'} asked {mentorName(q.mentor_id)}{q.status === 'dismissed' ? `. Closed: ${dismissLabel(q.dismiss_reason)}` : ''}
              </div>
              {(q.answer || q.dismiss_note) && <p className="mt-2.5 rounded-xl bg-paper px-4 py-3 text-[14.5px] leading-snug text-ink-soft">{q.answer || q.dismiss_note}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const PAGES = { people: People, handbook: Handbook, gaps: Gaps, questions: Questions }

export default function AdminDashboard() {
  const { active } = useSection('admin')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = () =>
    api.adminOverview().then((d) => { setData(d); setError('') }).catch((e) => setError(e.message || 'Couldn’t load the workspace.'))
  useEffect(() => { load() }, [])

  if (error && !data) return <Empty>{error} Refresh the page to try again.</Empty>
  if (!data) return <HandbookLoader label="Opening the admin workspace" />
  const Page = PAGES[active] || People
  return <Page data={data} reload={load} />
}
