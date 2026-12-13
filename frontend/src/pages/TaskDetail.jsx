import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AtSign, Check, ChevronDown, ChevronLeft, Clock, Download, FileText, History, Image as ImageIcon,
  Link2, Loader2, MessageSquare, MoreVertical, Paperclip, SendHorizontal, Trash2, UploadCloud, X,
} from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth/AuthContext'
import { announceTaskChange, taskHome } from '../sections'
import CitationChip from '../components/CitationChip'
import { useConfirm } from '../components/ConfirmDialog'
import HandbookLoader from '../components/HandbookLoader'
import { panel, primaryBtn, quietBtn } from '../components/ui'

// One task: a compact header (status, people, next step), the description, a
// chat-style discussion with @mentions and files, and the history in a drawer.
// Reached from a board card at #task/<id>.

const STATUSES = [
  { status: 'pending', label: 'To do', dot: 'bg-ink-faint/60', pill: 'bg-white text-ink-soft ring-doc-deep' },
  { status: 'in-progress', label: 'In progress', dot: 'bg-indigo-600/50', pill: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  { status: 'done', label: 'Completed', dot: 'bg-indigo-600', pill: 'bg-indigo-600 text-white ring-indigo-600' },
]
const BY_STATUS = Object.fromEntries(STATUSES.map((s) => [s.status, s]))
// The one obvious next step for each status.
const NEXT = {
  pending: { to: 'in-progress', label: 'Start task' },
  'in-progress': { to: 'done', label: 'Mark as completed' },
  done: { to: 'in-progress', label: 'Reopen', quiet: true },
}
const AVATAR = { mentee: 'bg-indigo-600 text-white', mentor: 'bg-handoff text-handoff-ink', admin: 'bg-ink text-white' }
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip'
const MAX_BYTES = 4 * 1024 * 1024

const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?'
const sizeOf = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const first = (name = '') => name.split(' ')[0]

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
const When = ({ at, className = 'text-ink-faint' }) => (
  <time dateTime={at} title={new Date(at).toLocaleString()} className={className}>{ago(at)}</time>
)

function Avatar({ name, role, size = 'h-8 w-8 text-[12px]', ring = '' }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${size} ${ring} ${AVATAR[role] || 'bg-ink-soft text-white'}`}>
      {initialsOf(name)}
    </span>
  )
}

function useDismiss(open, close, ref) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && close()
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && close()
    addEventListener('keydown', onKey)
    addEventListener('pointerdown', onDown)
    return () => { removeEventListener('keydown', onKey); removeEventListener('pointerdown', onDown) }
  }, [open, close, ref])
}

// Message text with each mention drawn as a chip; a mention of the reader stands out.
function MessageText({ body, mentions, me }) {
  if (!mentions?.length) return body
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const byTag = Object.fromEntries(mentions.map((m) => [`@${m.name}`, m]))
  return body.split(new RegExp(`(${mentions.map((m) => esc(`@${m.name}`)).join('|')})`, 'g')).map((part, i) => {
    const m = byTag[part]
    if (!m) return <span key={i}>{part}</span>
    return (
      <span key={i} className={`rounded-md px-1 font-semibold ${m.id === me ? 'bg-handoff-wash text-handoff-ink ring-1 ring-handoff/50' : 'bg-indigo-50 text-indigo-700'}`}>
        {part}
      </span>
    )
  })
}

// ─── header pieces ────────────────────────────────────────────────────────────
function MoreMenu({ status, onStatus, onHistory, onCopy }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, ref)
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14.5px] font-medium text-ink hover:bg-paper'
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-soft ring-1 ring-doc-deep transition hover:text-ink hover:ring-ink-faint"
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-2 w-60 rounded-2xl bg-white p-1.5 shadow-[0_16px_40px_-16px_rgba(26,20,48,.4)] ring-1 ring-ink/10">
          <button role="menuitem" className={item} onClick={() => { close(); onHistory() }}>
            <History size={17} className="text-ink-faint" aria-hidden="true" /> Activity log
          </button>
          <button role="menuitem" className={item} onClick={() => { close(); onCopy() }}>
            <Link2 size={17} className="text-ink-faint" aria-hidden="true" /> Copy link
          </button>
          <div className="mx-3 mb-1 mt-2 border-t border-doc pt-2.5 text-[13px] font-semibold text-ink-faint">Change status</div>
          {STATUSES.map((s) => (
            <button
              key={s.status}
              role="menuitemradio"
              aria-checked={status === s.status}
              className={item}
              onClick={() => { close(); onStatus(s.status) }}
            >
              <span className={`ml-1 h-2.5 w-2.5 rounded-full ${s.dot}`} aria-hidden="true" />
              <span className="flex-1">{s.label}</span>
              {status === s.status && <Check size={16} className="text-indigo-600" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Pill({ children, className = 'bg-white text-ink-soft ring-doc-deep' }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13.5px] font-semibold ring-1 ${className}`}>{children}</span>
}

// ─── activity log drawer ──────────────────────────────────────────────────────
function HistoryDrawer({ open, onClose, activity }) {
  const closeRef = useRef(null)
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  const items = [...activity].reverse()
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/25" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-labelledby="log-h" className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-paper shadow-2xl">
        <div className="flex items-center justify-between border-b border-doc px-6 py-4">
          <h2 id="log-h" className="text-[18px] font-bold">Activity log</h2>
          <button ref={closeRef} onClick={onClose} aria-label="Close activity log" className="rounded-lg p-2 text-ink-soft hover:bg-white hover:text-ink">
            <X size={18} />
          </button>
        </div>
        <ol className="flex-1 overflow-y-auto px-6 py-5">
          {items.map((a, i) => (
            <li key={a.id} className="relative flex gap-3 pb-5 last:pb-0">
              {i < items.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[15px] top-9 w-px bg-doc-deep" />}
              <Avatar name={a.actor_name} role={a.actor_role} size="h-8 w-8 text-[11px]" ring="ring-4 ring-paper" />
              <div className="min-w-0 pt-1">
                <p className="text-[14.5px] leading-snug">
                  <span className="font-semibold">{a.actor_name}</span> <span className="text-ink-soft">{a.text}</span>
                </p>
                <p className="mt-0.5 text-[13px]"><When at={a.at} /></p>
              </div>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  )
}

// ─── message box with @mentions and attach ────────────────────────────────────
function Composer({ people, me, onPost, onAttach, uploading }) {
  const [body, setBody] = useState('')
  const [picked, setPicked] = useState({})
  const [menu, setMenu] = useState(null) // { start, query, index }
  const [error, setError] = useState('')
  const ref = useRef(null)
  const fileRef = useRef(null)
  const others = people.filter((p) => p.id !== me)
  const matches = menu ? others.filter((p) => p.name.toLowerCase().includes(menu.query.toLowerCase())).slice(0, 6) : []
  const open = !!(menu && matches.length)

  const grow = (el) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px` }
  const placeCaret = (pos) => requestAnimationFrame(() => { ref.current.focus(); ref.current.setSelectionRange(pos, pos); grow(ref.current) })

  function readMenu(text, caret) {
    const m = text.slice(0, caret).match(/(?:^|\s)@([^\s@]{0,24})$/)
    setMenu(m ? { start: caret - m[1].length - 1, query: m[1], index: 0 } : null)
  }
  function choose(p) {
    const caret = ref.current.selectionStart
    const tag = `@${p.name} `
    setBody(body.slice(0, menu.start) + tag + body.slice(caret))
    setPicked((s) => ({ ...s, [p.id]: p }))
    placeCaret(menu.start + tag.length)
    setMenu(null)
  }
  function startMention() {
    const caret = ref.current.selectionStart ?? body.length
    const pad = caret > 0 && !/\s/.test(body[caret - 1]) ? ' @' : '@'
    setBody(body.slice(0, caret) + pad + body.slice(caret))
    setMenu({ start: caret + pad.length - 1, query: '', index: 0 })
    placeCaret(caret + pad.length)
  }
  function onKeyDown(e) {
    if (open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setMenu({ ...menu, index: (menu.index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length })
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(matches[menu.index]); return }
      if (e.key === 'Escape') { setMenu(null); return }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
  }
  async function send() {
    const text = body.trim()
    if (!text) return
    const mentions = Object.values(picked).filter((p) => text.includes(`@${p.name}`)).map((p) => p.id)
    setError('')
    setBody('')
    setPicked({})
    setMenu(null)
    requestAnimationFrame(() => ref.current && grow(ref.current))
    try {
      await onPost(text, mentions)
    } catch (err) {
      setBody(text)
      setError(err.message || 'Couldn’t send the message.')
    }
  }
  async function attach(files) {
    const file = files?.[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setError('')
    try { await onAttach(file) } catch (err) { setError(err.message || 'Upload failed.') }
  }

  const iconBtn = 'inline-flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-50'
  return (
    <div className="relative border-t border-doc bg-white px-3 py-3 sm:px-4">
      {open && (
        <ul id="mention-list" role="listbox" aria-label="People on this task" className="absolute bottom-full left-12 z-20 mb-1 w-72 max-w-[calc(100%-3.5rem)] overflow-hidden rounded-xl bg-white py-1 shadow-[0_-12px_32px_-12px_rgba(26,20,48,.35)] ring-1 ring-ink/10">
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
      {error && <p role="alert" className="mb-2 px-1 text-[14px] text-red-700">{error}</p>}
      <div className="flex items-end gap-1.5">
        <input ref={fileRef} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => attach(e.target.files)} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Attach a file" title="Attach a file (up to 4 MB)" className={iconBtn}>
          {uploading ? <Loader2 size={19} className="animate-spin" /> : <Paperclip size={19} />}
        </button>
        <button type="button" onClick={startMention} aria-label="Mention someone" title="Mention someone" className={`${iconBtn} hidden sm:inline-flex`}>
          <AtSign size={19} />
        </button>
        <label htmlFor="message-box" className="sr-only">Message</label>
        <textarea
          id="message-box"
          ref={ref}
          rows={1}
          maxLength={2000}
          value={body}
          placeholder="Write a message. Type @ to mention someone."
          onChange={(e) => { setBody(e.target.value); grow(e.target); if (error) setError(''); readMenu(e.target.value, e.target.selectionStart) }}
          onKeyDown={onKeyDown}
          onClick={(e) => readMenu(body, e.target.selectionStart)}
          onBlur={() => setTimeout(() => setMenu(null), 120)}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="mention-list"
          aria-activedescendant={open ? `mention-${matches[menu.index].id}` : undefined}
          className="max-h-[200px] min-h-[42px] min-w-0 flex-1 resize-none rounded-xl border border-doc-deep bg-paper px-3.5 py-2.5 text-[15px] leading-snug text-ink outline-none transition focus:border-indigo-600 focus:bg-white focus:ring-4 focus:ring-indigo-600/15"
        />
        <button type="button" onClick={send} disabled={!body.trim()} className={`${primaryBtn} h-[42px] !px-4 disabled:!opacity-40`}>
          <SendHorizontal size={17} aria-hidden="true" /> <span className="hidden sm:inline">Send</span><span className="sr-only sm:hidden">Send</span>
        </button>
      </div>
      <p className="mt-1.5 hidden px-1 text-[12.5px] text-ink-faint sm:block sm:pl-[92px]">Enter to send, Shift + Enter for a new line.</p>
    </div>
  )
}

// ─── page ─────────────────────────────────────────────────────────────────────
export default function TaskDetail({ id }) {
  const confirm = useConfirm()
  const { user } = useAuth()
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [showDesc, setShowDesc] = useState(true)
  const [showLog, setShowLog] = useState(false)
  const [dropping, setDropping] = useState(false)
  const feedRef = useRef(null)
  const back = taskHome(user.role)
  const backLabel = user.role === 'mentee' ? 'My tasks' : user.role === 'mentor' ? 'Mentees' : 'Back'

  const load = useCallback(() => api.task(id).then((d) => { setDetail(d); setError('') }).catch((e) => setError(e.message)), [id])
  useEffect(() => { load(); scrollTo({ top: 0 }) }, [load])
  // Pick up replies when the person comes back to this tab.
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [load])

  const count = detail?.comments.length || 0
  useEffect(() => {
    const el = feedRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])

  const closeLog = useCallback(() => setShowLog(false), [])
  const activity = useMemo(() => {
    const roleOf = Object.fromEntries((detail?.people || []).map((p) => [p.id, p.role]))
    return (detail?.activity || []).map((a) => ({ ...a, actor_role: roleOf[a.actor_id] }))
  }, [detail])

  if (error && !detail) {
    return (
      <div className={`${panel} px-6 py-14 text-center`}>
        <p className="text-[17px] font-semibold">This task doesn’t exist or isn’t shared with you.</p>
        <a href={back} className={`${quietBtn} mt-5`}><ChevronLeft size={17} aria-hidden="true" /> {backLabel}</a>
      </div>
    )
  }
  if (!detail) return <HandbookLoader label="Opening the task" />

  const { task, assignee, people, comments, attachments } = detail
  const status = task.status || 'pending'
  const next = NEXT[status]
  const mentor = people.find((p) => p.role === 'mentor')
  const assigneeP = people.find((p) => p.id === assignee?.id)
  const created = detail.activity.find((a) => a.kind === 'created')

  async function setStatus(to) {
    if (to === status || saving) return
    const before = detail
    setNote('')
    setSaving(true)
    setDetail({ ...detail, task: { ...task, status: to } })
    try {
      setDetail(await api.taskSetStatus(id, to))
      announceTaskChange()
    } catch (e) {
      setDetail(before)
      setNote(`Couldn’t change the status: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function post(body, mentions) {
    // Show the message straight away; swap in the server's copy when it lands.
    const temp = { id: `tmp-${Date.now()}`, body, mentions: [], created_at: new Date().toISOString(), author_id: user.id, author_name: user.name, author_role: user.role, pending: true }
    setDetail((d) => ({ ...d, comments: [...d.comments, temp] }))
    try {
      setDetail(await api.taskComment(id, body, mentions))
      announceTaskChange()
    } catch (e) {
      setDetail((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== temp.id) }))
      throw e
    }
  }

  async function attach(file) {
    if (!file) return
    if (file.size > MAX_BYTES) throw new Error('Files can be up to 4 MB.')
    setUploading(true)
    try {
      setDetail(await api.taskAttach(id, file))
      announceTaskChange()
    } finally {
      setUploading(false)
    }
  }

  async function run(fn) {
    try {
      setDetail(await fn())
      announceTaskChange()
    } catch (e) {
      setNote(e.message)
    }
  }

  const download = (f) => api.taskDownload(id, f).catch((e) => setNote(e.message))

  return (
    <article onDragEnter={(e) => { if (e.dataTransfer?.types?.includes('Files')) setDropping(true) }}>
      {/* Drop a file anywhere on the page to attach it. */}
      {dropping && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-indigo-600/10 p-6 backdrop-blur-[2px]"
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={(e) => { if (e.target === e.currentTarget) setDropping(false) }}
          onDrop={(e) => { e.preventDefault(); setDropping(false); attach(e.dataTransfer.files[0]).catch((err) => setNote(err.message)) }}
        >
          <div className="pointer-events-none rounded-2xl border-2 border-dashed border-indigo-600 bg-white px-10 py-8 text-center shadow-xl">
            <UploadCloud size={28} className="mx-auto text-indigo-600" aria-hidden="true" />
            <p className="mt-2 text-[16px] font-semibold">Drop to attach to this task</p>
            <p className="mt-1 text-[13.5px] text-ink-faint">PDF, image, Office, text or ZIP, up to 4 MB</p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="mb-5 flex flex-wrap items-start gap-x-4 gap-y-3">
        <a href={back} aria-label={`Back to ${backLabel}`} title={`Back to ${backLabel}`} className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-ink-soft ring-1 ring-doc-deep transition hover:text-ink hover:ring-ink-faint">
          <ChevronLeft size={19} />
        </a>
        <div className="min-w-0 flex-1 basis-[260px]">
          <h1 className="text-[clamp(1.45rem,2.6vw,1.9rem)] font-[720] leading-tight tracking-[-0.03em]">{task.title}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Pill className={BY_STATUS[status].pill}>
              <span className={`h-2 w-2 rounded-full ${status === 'done' ? 'bg-white' : BY_STATUS[status].dot}`} aria-hidden="true" />
              {BY_STATUS[status].label}
            </Pill>
            {task.category && <Pill>{task.category}</Pill>}
            {task.estimated_time && <Pill><Clock size={13} aria-hidden="true" /> {task.estimated_time}</Pill>}
            {attachments.length > 0 && <Pill><Paperclip size={13} aria-hidden="true" /> {attachments.length} {attachments.length === 1 ? 'file' : 'files'}</Pill>}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="mr-1 flex -space-x-2" role="group" aria-label={`On this task: ${[assigneeP, mentor].filter(Boolean).map((p) => p.name).join(' and ')}`}>
            {[assigneeP, mentor].filter(Boolean).map((p) => (
              <span key={p.id} title={`${p.name}, ${p.id === assignee?.id ? 'assigned' : p.role_label.toLowerCase()}`}>
                <Avatar name={p.name} role={p.role} size="h-9 w-9 text-[12px]" ring="ring-[3px] ring-paper" />
              </span>
            ))}
          </div>
          <button onClick={() => setStatus(next.to)} disabled={saving} className={`${next.quiet ? quietBtn : primaryBtn} h-10 whitespace-nowrap !py-0`}>
            {saving ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : !next.quiet && <Check size={17} aria-hidden="true" />}
            {next.label}
          </button>
          <MoreMenu
            status={status}
            onStatus={setStatus}
            onHistory={() => setShowLog(true)}
            onCopy={() => navigator.clipboard?.writeText(location.href).then(() => setNote('Link copied.'), () => setNote('Couldn’t copy the link.'))}
          />
        </div>
      </header>

      {note && (
        <p role="status" className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-indigo-50 px-4 py-2.5 text-[14.5px] text-indigo-800">
          {note}
          <button onClick={() => setNote('')} aria-label="Dismiss" className="rounded p-0.5 hover:bg-white/60"><X size={15} /></button>
        </p>
      )}

      {/* Description */}
      <section className={`${panel} mb-4`}>
        <button onClick={() => setShowDesc((v) => !v)} aria-expanded={showDesc} aria-controls="desc" className="flex w-full items-center gap-2.5 px-5 py-3.5 text-left">
          <ChevronDown size={18} className={`text-ink-faint transition-transform ${showDesc ? '' : '-rotate-90'}`} aria-hidden="true" />
          <span className="text-[16px] font-bold">Description</span>
          <span className="ml-auto hidden truncate text-[13.5px] text-ink-faint sm:block">
            {task.assigned_by_name ? `Added by ${task.assigned_by_name}` : ''}{created ? `, ${ago(created.at)}` : ''}
          </span>
        </button>
        <div id="desc" hidden={!showDesc} className="border-t border-doc px-5 pb-5 pt-4">
          <p className="whitespace-pre-line text-[15.5px] leading-relaxed text-ink">{task.description || 'No description.'}</p>
          {task.citation && <div className="mt-3"><CitationChip citation={task.citation} /></div>}
          <p className="mt-4 text-[14px] text-ink-soft">
            For <span className="font-semibold text-ink">{assignee?.name}</span>{mentor ? <>, mentored by <span className="font-semibold text-ink">{mentor.name}</span></> : null}.
          </p>
        </div>
      </section>

      {/* Discussion */}
      <section className={`${panel} flex flex-col overflow-hidden`} aria-labelledby="discussion-h">
        <div className="flex items-center gap-3 border-b border-doc px-5 py-3.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700" aria-hidden="true">
            <MessageSquare size={18} />
          </span>
          <div className="min-w-0">
            <h2 id="discussion-h" className="text-[16px] font-bold leading-tight">
              Discussion <span className="font-semibold text-ink-faint">{comments.length || ''}</span>
            </h2>
            <p className="truncate text-[13.5px] text-ink-faint">Questions and updates between {first(assignee?.name)}{mentor ? ` and ${first(mentor.name)}` : ''}</p>
          </div>
          <button onClick={() => setShowLog(true)} className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13.5px] font-semibold text-ink-soft hover:bg-paper hover:text-ink">
            <History size={15} aria-hidden="true" /> <span className="hidden sm:inline">Activity log</span><span className="sr-only sm:hidden">Activity log</span>
          </button>
        </div>

        {attachments.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto border-b border-doc bg-paper/60 px-5 py-2.5" aria-label="Files">
            {attachments.map((f) => {
              const Icon = /^image\//.test(f.content_type) ? ImageIcon : FileText
              const canRemove = f.uploaded_by === user.id || user.role !== 'mentee'
              return (
                <li key={f.id} className="flex shrink-0 items-center gap-2 rounded-xl bg-white py-1.5 pl-3 pr-1.5 ring-1 ring-doc-deep" title={`${f.name}, ${sizeOf(f.size)}, added by ${f.uploaded_by_name} ${ago(f.created_at)}`}>
                  <Icon size={16} className="text-ink-faint" aria-hidden="true" />
                  <button onClick={() => download(f)} className="max-w-[200px] truncate text-[14px] font-semibold hover:text-indigo-700 hover:underline">{f.name}</button>
                  <span className="text-[12.5px] text-ink-faint">{sizeOf(f.size)}</span>
                  <button onClick={() => download(f)} aria-label={`Download ${f.name}`} className="rounded-lg p-1 text-ink-faint hover:bg-paper hover:text-ink"><Download size={15} /></button>
                  {canRemove && (
                    <button onClick={async () => { if (await confirm({ title: 'Remove this file?', body: `${f.name} will be removed from this task for everyone. This can’t be undone.`, confirmLabel: 'Remove file' })) run(() => api.taskDeleteAttachment(id, f.id)) }} aria-label={`Remove ${f.name}`} className="rounded-lg p-1 text-ink-faint hover:bg-paper hover:text-red-600"><Trash2 size={15} /></button>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <div ref={feedRef} className="min-h-[280px] overflow-y-auto px-4 py-5 sm:px-6 md:h-[min(52vh,540px)]">
          {comments.length === 0 ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-paper text-ink-faint" aria-hidden="true"><MessageSquare size={24} /></span>
              <p className="mt-3 text-[16.5px] font-semibold">No messages yet</p>
              <p className="mt-1 max-w-sm text-[14.5px] text-ink-faint">Ask a question or share an update. Type @ to mention someone so they see it.</p>
            </div>
          ) : (
            <ol className="space-y-4" aria-label="Messages">
              {comments.map((c) => {
                const mine = c.author_id === user.id
                return (
                  <li key={c.id} className={`group flex gap-2.5 ${mine ? 'flex-row-reverse' : ''}`}>
                    <Avatar name={c.author_name} role={c.author_role} />
                    <div className={`flex min-w-0 max-w-[80%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div className={`mb-1 flex items-baseline gap-2 px-1 text-[13px] ${mine ? 'flex-row-reverse' : ''}`}>
                        <span className="font-semibold text-ink">{mine ? 'You' : c.author_name}</span>
                        {c.pending ? <span className="text-ink-faint">Sending…</span> : <When at={c.created_at} />}
                        {mine && !c.pending && (
                          <button
                            onClick={async () => { if (await confirm({ title: 'Delete this message?', body: 'It will be removed for everyone on this task. This can’t be undone.', confirmLabel: 'Delete message' })) run(() => api.taskDeleteComment(id, c.id)) }}
                            className="font-semibold text-ink-faint opacity-0 transition hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                      <p className={`whitespace-pre-line break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed text-ink ${
                        mine ? 'rounded-tr-md bg-indigo-50' : 'rounded-tl-md bg-paper ring-1 ring-doc'
                      } ${c.pending ? 'opacity-60' : ''}`}>
                        <MessageText body={c.body} mentions={c.mentions} me={user.id} />
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </div>

        <Composer people={people} me={user.id} onPost={post} onAttach={attach} uploading={uploading} />
      </section>

      <HistoryDrawer open={showLog} onClose={closeLog} activity={activity} />
    </article>
  )
}
