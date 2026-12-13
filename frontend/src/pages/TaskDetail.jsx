import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AtSign, ChevronLeft, Download, FileText, Image as ImageIcon, Loader2, Paperclip, Trash2, UploadCloud } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth/AuthContext'
import { announceTaskChange, taskHome } from '../sections'
import CitationChip from '../components/CitationChip'
import { field, primaryBtn, quietBtn, panel } from '../components/ui'

// One task, in full: status, people, files, comments with @mentions, and the
// history of everything that happened to it. Reached from a board card at #task/<id>.

const STATUSES = [
  { status: 'pending', label: 'To do', dot: 'bg-ink-faint/50' },
  { status: 'in-progress', label: 'In progress', dot: 'bg-indigo-600/40' },
  { status: 'done', label: 'Completed', dot: 'bg-indigo-600' },
]
const AVATAR = { mentee: 'bg-indigo-600 text-white', mentor: 'bg-handoff text-handoff-ink', admin: 'bg-ink text-white' }
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip'
const MAX_BYTES = 4 * 1024 * 1024

const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?'
const sizeOf = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
const When = ({ at }) => (
  <time dateTime={at} title={new Date(at).toLocaleString()} className="text-ink-faint">{ago(at)}</time>
)

function Avatar({ name, role, size = 'h-9 w-9 text-[13px]' }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${size} ${AVATAR[role] || 'bg-ink-soft text-white'}`}>
      {initialsOf(name)}
    </span>
  )
}

// Comment text with each mention drawn as a chip; a mention of the reader stands out.
function CommentBody({ body, mentions, me }) {
  if (!mentions?.length) return <>{body}</>
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const byTag = Object.fromEntries(mentions.map((m) => [`@${m.name}`, m]))
  const parts = body.split(new RegExp(`(${mentions.map((m) => esc(`@${m.name}`)).join('|')})`, 'g'))
  return parts.map((part, i) => {
    const m = byTag[part]
    if (!m) return <span key={i}>{part}</span>
    return (
      <span key={i} className={`rounded-md px-1 font-semibold ${m.id === me ? 'bg-handoff-wash text-handoff-ink ring-1 ring-handoff/50' : 'bg-indigo-50 text-indigo-700'}`}>
        {part}
      </span>
    )
  })
}

// ─── comment box with @mention suggestions ────────────────────────────────────
function Composer({ people, me, busy, onPost }) {
  const [body, setBody] = useState('')
  const [picked, setPicked] = useState({}) // id -> person
  const [menu, setMenu] = useState(null) // { start, query, index }
  const [error, setError] = useState('')
  const ref = useRef(null)
  const others = people.filter((p) => p.id !== me)
  const matches = menu ? others.filter((p) => p.name.toLowerCase().includes(menu.query.toLowerCase())).slice(0, 6) : []

  function readMenu(text, caret) {
    const m = text.slice(0, caret).match(/(?:^|\s)@([^\s@]{0,24})$/)
    setMenu(m ? { start: caret - m[1].length - 1, query: m[1], index: 0 } : null)
  }

  function choose(p) {
    const el = ref.current
    const caret = el.selectionStart
    const tag = `@${p.name} `
    const next = body.slice(0, menu.start) + tag + body.slice(caret)
    setBody(next)
    setPicked((s) => ({ ...s, [p.id]: p }))
    setMenu(null)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(menu.start + tag.length, menu.start + tag.length)
    })
  }

  function startMention() {
    const el = ref.current
    const caret = el.selectionStart ?? body.length
    const pad = caret > 0 && !/\s/.test(body[caret - 1]) ? ' @' : '@'
    const next = body.slice(0, caret) + pad + body.slice(caret)
    setBody(next)
    setMenu({ start: caret + pad.length - 1, query: '', index: 0 })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret + pad.length, caret + pad.length)
    })
  }

  function onKeyDown(e) {
    if (menu && matches.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const d = e.key === 'ArrowDown' ? 1 : -1
        setMenu({ ...menu, index: (menu.index + d + matches.length) % matches.length })
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        choose(matches[menu.index])
        return
      }
    }
    if (e.key === 'Escape' && menu) setMenu(null)
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
  }

  async function submit(e) {
    e?.preventDefault()
    const text = body.trim()
    if (!text) {
      setError('Write a comment before posting.')
      ref.current?.focus()
      return
    }
    const mentions = Object.values(picked).filter((p) => text.includes(`@${p.name}`)).map((p) => p.id)
    setError('')
    try {
      await onPost(text, mentions)
      setBody('')
      setPicked({})
      setMenu(null)
    } catch (err) {
      setError(err.message || 'Couldn’t post the comment.')
    }
  }

  const open = !!(menu && matches.length)
  return (
    <form onSubmit={submit} className="relative">
      <label htmlFor="comment-box" className="sr-only">Add a comment</label>
      <textarea
        id="comment-box"
        ref={ref}
        rows={3}
        maxLength={2000}
        value={body}
        placeholder="Add a comment. Type @ to mention someone on this task."
        onChange={(e) => {
          setBody(e.target.value)
          if (error) setError('')
          readMenu(e.target.value, e.target.selectionStart)
        }}
        onKeyDown={onKeyDown}
        onClick={(e) => readMenu(body, e.target.selectionStart)}
        onBlur={() => setTimeout(() => setMenu(null), 120)}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls="mention-list"
        aria-activedescendant={open ? `mention-${matches[menu.index].id}` : undefined}
        aria-invalid={!!error}
        className={`${field} !mt-0 resize-y !bg-white ${error ? '!border-red-500' : ''}`}
      />
      {open && (
        <ul id="mention-list" role="listbox" aria-label="People on this task" className="absolute left-0 z-20 mt-1 w-72 overflow-hidden rounded-xl bg-white py-1 shadow-[0_12px_32px_-12px_rgba(26,20,48,.35)] ring-1 ring-ink/10">
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`mention-${p.id}`}
              role="option"
              aria-selected={i === menu.index}
              onMouseDown={(e) => { e.preventDefault(); choose(p) }}
              onMouseEnter={() => setMenu({ ...menu, index: i })}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 ${i === menu.index ? 'bg-paper' : ''}`}
            >
              <Avatar name={p.name} role={p.role} size="h-7 w-7 text-[11px]" />
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{p.name}</span>
              <span className="text-[13px] text-ink-faint">{p.role_label}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-1.5 text-[14px] text-red-700">{error}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button disabled={busy} className={primaryBtn}>
          {busy && <Loader2 size={17} className="animate-spin" aria-hidden="true" />} Post comment
        </button>
        <button type="button" onClick={startMention} className={`${quietBtn} !px-3`} title="Mention someone">
          <AtSign size={17} aria-hidden="true" /> Mention
        </button>
        <span className="ml-auto hidden text-[13px] text-ink-faint sm:inline">⌘ Enter to post</span>
      </div>
    </form>
  )
}

// ─── files ────────────────────────────────────────────────────────────────────
function Files({ detail, me, role, onUpload, onDownload, onRemove }) {
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef(null)

  async function send(files) {
    const file = files?.[0]
    if (!file) return
    setError('')
    if (file.size > MAX_BYTES) return setError('Files can be up to 4 MB.')
    setBusy(true)
    try {
      await onUpload(file)
    } catch (e) {
      setError(e.message || 'Upload failed.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const files = detail.attachments
  return (
    <section aria-labelledby="files-h">
      <h2 id="files-h" className="mb-2 text-[14.5px] font-bold">Files <span className="font-semibold text-ink-faint">{files.length}</span></h2>
      {files.length > 0 && (
        <ul className="mb-2.5 space-y-1.5">
          {files.map((f) => {
            const Icon = /^image\//.test(f.content_type) ? ImageIcon : FileText
            const canRemove = f.uploaded_by === me || role !== 'mentee'
            return (
              <li key={f.id} className="group flex items-center gap-2.5 rounded-xl bg-paper px-3 py-2.5 ring-1 ring-doc-deep/70">
                <Icon size={18} className="shrink-0 text-ink-faint" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <button onClick={() => onDownload(f)} className="block max-w-full truncate text-left text-[14.5px] font-semibold text-ink hover:text-indigo-700 hover:underline">
                    {f.name}
                  </button>
                  <div className="truncate text-[12.5px] text-ink-faint">{sizeOf(f.size)}, {f.uploaded_by_name}, <When at={f.created_at} /></div>
                </div>
                <button onClick={() => onDownload(f)} aria-label={`Download ${f.name}`} title="Download" className="rounded-lg p-1.5 text-ink-faint hover:bg-white hover:text-ink">
                  <Download size={16} />
                </button>
                {canRemove && (
                  <button onClick={() => onRemove(f)} aria-label={`Remove ${f.name}`} title="Remove" className="rounded-lg p-1.5 text-ink-faint hover:bg-white hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files) }}
        className={`rounded-xl border-2 border-dashed px-4 py-4 text-center transition ${over ? 'border-indigo-600 bg-indigo-50' : 'border-doc-deep'}`}
      >
        <input ref={input} id="attach" type="file" accept={ACCEPT} className="sr-only" onChange={(e) => send(e.target.files)} />
        <label htmlFor="attach" className={`${quietBtn} cursor-pointer !py-2 text-[14.5px]`}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={16} aria-hidden="true" />}
          {busy ? 'Uploading…' : 'Attach a file'}
        </label>
        <p className="mt-1.5 text-[12.5px] text-ink-faint">or drop it here. PDF, image, Office, text or ZIP, up to 4 MB.</p>
      </div>
      {error && <p role="alert" className="mt-2 text-[14px] text-red-700">{error}</p>}
    </section>
  )
}

// ─── page ─────────────────────────────────────────────────────────────────────
export default function TaskDetail({ id }) {
  const { user } = useAuth()
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [tab, setTab] = useState('comments')
  const [note, setNote] = useState('')
  const back = taskHome(user.role)
  const backLabel = user.role === 'mentee' ? 'My tasks' : user.role === 'mentor' ? 'Mentees' : 'Back'

  const load = useCallback(() => api.task(id).then((d) => { setDetail(d); setError('') }).catch((e) => setError(e.message)), [id])
  useEffect(() => { load(); scrollTo({ top: 0 }) }, [load])

  // Run a change, take the fresh task back from the server, and tell the boards.
  const apply = useCallback(async (key, fn) => {
    setBusy(key)
    setNote('')
    try {
      setDetail(await fn())
      announceTaskChange()
    } finally {
      setBusy('')
    }
  }, [])

  const history = useMemo(() => [...(detail?.activity || [])].reverse(), [detail])

  if (error && !detail) {
    return (
      <div className={`${panel} px-6 py-14 text-center`}>
        <p className="text-[17px] font-semibold">This task doesn’t exist or isn’t shared with you.</p>
        <a href={back} className={`${quietBtn} mt-5`}><ChevronLeft size={17} aria-hidden="true" /> {backLabel}</a>
      </div>
    )
  }
  if (!detail) return <div className="py-16 text-center text-[15px] text-ink-faint">Loading task…</div>

  const { task, assignee, people, comments } = detail
  const mentor = people.find((p) => p.role === 'mentor')
  const status = task.status || 'pending'

  async function setStatus(next) {
    if (next === status || busy) return
    const before = detail
    setDetail({ ...detail, task: { ...task, status: next } })
    try {
      await apply('status', () => api.taskSetStatus(id, next))
    } catch (e) {
      setDetail(before)
      setNote(`Couldn’t change the status: ${e.message}`)
    }
  }

  return (
    <article>
      <a href={back} className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1 text-[15px] font-semibold text-ink-soft hover:text-ink">
        <ChevronLeft size={18} aria-hidden="true" /> {backLabel}
      </a>

      <header className="mb-8 mt-4">
        <p className="text-[14.5px] font-semibold text-ink-faint">{[task.category, task.estimated_time].filter(Boolean).join(', ')}</p>
        <h1 className="mt-1 max-w-3xl text-[clamp(1.8rem,3.4vw,2.5rem)] font-[720] leading-[1.05] tracking-[-0.035em]">{task.title}</h1>
        <p className="mt-2.5 text-[16px] text-ink-soft">
          For {assignee?.name || 'a new hire'}{task.assigned_by_name ? `, added by ${task.assigned_by_name}` : ''}.
        </p>
      </header>

      {note && <p role="alert" className="mb-5 rounded-xl bg-indigo-50 px-4 py-2.5 text-[14.5px] text-indigo-800">{note}</p>}

      {/* Narrow: details, then status/people/files, then activity. Wide: those three sit in a side column. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px]">
          <section className={`${panel} min-w-0 p-5 sm:p-6 lg:col-start-1 lg:row-start-1 lg:self-start`} aria-labelledby="details-h">
            <h2 id="details-h" className="text-[14.5px] font-bold text-ink-soft">What to do</h2>
            <p className="mt-2 whitespace-pre-line text-[16.5px] leading-relaxed text-ink">{task.description || 'No details yet.'}</p>
            {task.citation && <div className="mt-4"><CitationChip citation={task.citation} /></div>}
          </section>

        {/* Side column: status, people, files. */}
        <aside className="space-y-7 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <section aria-labelledby="status-h">
            <h2 id="status-h" className="mb-2 text-[14.5px] font-bold">Status</h2>
            <div role="radiogroup" aria-labelledby="status-h" className="grid grid-cols-3 gap-1 rounded-xl bg-doc/60 p-1">
              {STATUSES.map((s) => (
                <button
                  key={s.status}
                  role="radio"
                  aria-checked={status === s.status}
                  onClick={() => setStatus(s.status)}
                  className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-2 text-[13.5px] font-semibold transition ${
                    status === s.status ? 'bg-white text-ink shadow-sm ring-1 ring-ink/[.06]' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" />
                  {s.label}
                </button>
              ))}
            </div>
            {busy === 'status' && <p className="mt-1.5 text-[13px] text-ink-faint">Saving…</p>}
          </section>

          <section aria-labelledby="people-h">
            <h2 id="people-h" className="mb-2 text-[14.5px] font-bold">People</h2>
            <dl className="space-y-2.5">
              {[{ label: 'Assigned to', p: people.find((p) => p.id === assignee?.id) }, { label: 'Mentor', p: mentor }]
                .filter((r) => r.p)
                .map((r) => (
                  <div key={r.label} className="flex items-center gap-2.5">
                    <Avatar name={r.p.name} role={r.p.role} size="h-8 w-8 text-[12px]" />
                    <div className="min-w-0">
                      <dt className="text-[12.5px] text-ink-faint">{r.label}</dt>
                      <dd className="truncate text-[14.5px] font-semibold">{r.p.name}{r.p.id === user.id ? ' (you)' : ''}</dd>
                    </div>
                  </div>
                ))}
            </dl>
          </section>

          <Files
            detail={detail}
            me={user.id}
            role={user.role}
            onUpload={(file) => apply('upload', () => api.taskAttach(id, file))}
            onDownload={(f) => api.taskDownload(id, f).catch((e) => setNote(e.message))}
            onRemove={(f) => { if (confirm(`Remove ${f.name}?`)) apply('rm-' + f.id, () => api.taskDeleteAttachment(id, f.id)).catch((e) => setNote(e.message)) }}
          />
        </aside>

          <section className="min-w-0 lg:col-start-1 lg:row-start-2" aria-labelledby="activity-h">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="activity-h" className="text-[19px] font-bold tracking-[-0.02em]">Activity</h2>
              <div role="tablist" aria-label="Activity" className="inline-flex rounded-xl bg-doc/60 p-1">
                {[
                  { key: 'comments', label: 'Comments', n: comments.length },
                  { key: 'history', label: 'History', n: history.length },
                ].map((t) => (
                  <button
                    key={t.key}
                    role="tab"
                    id={`tab-${t.key}`}
                    aria-selected={tab === t.key}
                    aria-controls={`panel-${t.key}`}
                    onClick={() => setTab(t.key)}
                    className={`rounded-lg px-3.5 py-1.5 text-[14.5px] font-semibold transition ${tab === t.key ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}
                  >
                    {t.label} <span className="text-ink-faint">{t.n}</span>
                  </button>
                ))}
              </div>
            </div>

            <div role="tabpanel" id="panel-comments" aria-labelledby="tab-comments" hidden={tab !== 'comments'}>
              <div className="flex gap-3">
                <Avatar name={user.name} role={user.role} />
                <div className="min-w-0 flex-1">
                  <Composer
                    people={people}
                    me={user.id}
                    busy={busy === 'comment'}
                    onPost={(body, mentions) => apply('comment', () => api.taskComment(id, body, mentions))}
                  />
                </div>
              </div>
              {comments.length === 0 ? (
                <p className="mt-6 text-[15px] text-ink-faint">No comments yet. Ask a question or share an update, and mention someone so they see it.</p>
              ) : (
                <ol className="mt-6 space-y-5">
                  {[...comments].reverse().map((c) => (
                    <li key={c.id} className="flex gap-3">
                      <Avatar name={c.author_name} role={c.author_role} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 text-[14px]">
                          <span className="font-bold text-ink">{c.author_name}</span>
                          <When at={c.created_at} />
                          {c.author_id === user.id && (
                            <button
                              onClick={() => { if (confirm('Delete this comment?')) apply('del-' + c.id, () => api.taskDeleteComment(id, c.id)).catch((e) => setNote(e.message)) }}
                              className="ml-auto text-[13px] font-semibold text-ink-faint hover:text-red-600"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                        <p className="mt-1 whitespace-pre-line break-words rounded-xl rounded-tl-sm bg-white px-4 py-3 text-[15.5px] leading-relaxed text-ink ring-1 ring-ink/[.07]">
                          <CommentBody body={c.body} mentions={c.mentions} me={user.id} />
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div role="tabpanel" id="panel-history" aria-labelledby="tab-history" hidden={tab !== 'history'}>
              <ol className="relative ml-[17px] border-l-2 border-doc-deep/70">
                {history.map((a) => (
                  <li key={a.id} className="relative pb-5 pl-6 last:pb-0">
                    <span aria-hidden="true" className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full ring-4 ring-paper ${a.kind === 'status' && a.to === 'done' ? 'bg-indigo-600' : a.kind === 'status' ? 'bg-indigo-600/40' : 'bg-doc-deep'}`} />
                    <p className="text-[15px] leading-snug">
                      <span className="font-semibold">{a.actor_name}</span> <span className="text-ink-soft">{a.text}</span>
                    </p>
                    <p className="mt-0.5 text-[13px]"><When at={a.at} /></p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
      </div>
    </article>
  )
}
