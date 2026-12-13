import { useEffect, useState } from 'react'
import { MessageSquare, Paperclip, Trash2 } from 'lucide-react'
import { taskHref } from '../sections'
import CitationChip from './CitationChip'

// Kanban board for onboarding tasks: To do, In progress, Completed.
// Move a card by dragging it to another column, or with its status menu
// (works with keyboard, touch and screen readers). Moves show at once and
// roll back if the server refuses them.

const COLUMNS = [
  { status: 'pending', label: 'To do', empty: 'Nothing waiting.' },
  { status: 'in-progress', label: 'In progress', empty: 'Drag a task here when you start it.' },
  { status: 'done', label: 'Completed', empty: 'Finished tasks land here.' },
]
const LABEL = Object.fromEntries(COLUMNS.map((c) => [c.status, c.label]))

function Card({ task, onMove, onDelete, dragging, setDragging }) {
  const status = task.status || 'pending'
  const done = status === 'done'
  return (
    <li
      draggable={!!onMove}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id)
        e.dataTransfer.effectAllowed = 'move'
        setDragging(task.id)
      }}
      onDragEnd={() => setDragging(null)}
      className={`group rounded-xl bg-white p-4 shadow-[0_1px_0_rgba(26,20,48,.05),0_6px_16px_-10px_rgba(26,20,48,.25)] ring-1 ring-ink/[.07] transition ${
        onMove ? 'cursor-grab active:cursor-grabbing' : ''
      } ${dragging === task.id ? 'rotate-1 opacity-50' : ''}`}
    >
      <div className="flex items-start gap-2">
        <a
          href={taskHref(task.id)}
          draggable={false}
          className={`min-w-0 flex-1 rounded text-[15px] font-semibold leading-snug underline-offset-4 hover:text-indigo-700 hover:underline ${done ? 'text-ink-faint' : 'text-ink'}`}
        >
          {task.title}
        </a>
        {onDelete && (
          <button
            onClick={() => onDelete(task.id)}
            aria-label={`Remove task: ${task.title}`}
            title="Remove task"
            className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-doc-deep transition hover:bg-paper hover:text-red-600 group-hover:text-ink-faint"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
      {!done && task.description && <p className="mt-1.5 line-clamp-3 text-[14px] leading-snug text-ink-soft">{task.description}</p>}
      {task.citation && !done && <div className="mt-2.5"><CitationChip citation={task.citation} /></div>}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5 text-[13px] text-ink-faint">
          <span className="truncate">{[task.category, task.estimated_time].filter(Boolean).join(', ')}</span>
          {task.comment_count > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1" title={`${task.comment_count} ${task.comment_count === 1 ? 'comment' : 'comments'}`}>
              <MessageSquare size={13} aria-hidden="true" />{task.comment_count}
              <span className="sr-only">{task.comment_count === 1 ? 'comment' : 'comments'}</span>
            </span>
          )}
          {task.attachment_count > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1" title={`${task.attachment_count} ${task.attachment_count === 1 ? 'file' : 'files'}`}>
              <Paperclip size={13} aria-hidden="true" />{task.attachment_count}
              <span className="sr-only">{task.attachment_count === 1 ? 'file' : 'files'}</span>
            </span>
          )}
        </span>
        {onMove ? (
          <select
            value={status}
            onChange={(e) => onMove(task.id, e.target.value)}
            aria-label={`Status of ${task.title}`}
            className="shrink-0 cursor-pointer rounded-lg bg-paper py-1 pl-2 pr-6 text-[13px] font-semibold text-ink-soft ring-1 ring-doc-deep transition hover:ring-ink-faint focus:ring-2 focus:ring-indigo-600"
          >
            {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
          </select>
        ) : (
          <span className="shrink-0 text-[13px] font-semibold text-ink-soft">{LABEL[status]}</span>
        )}
      </div>
    </li>
  )
}

// `onStatusChange(taskId, status)` must return a promise; omit for read-only.
// `onDelete(taskId)` is optional (mentor view).
export default function TaskBoard({ tasks, onStatusChange, onDelete }) {
  const [local, setLocal] = useState(tasks || [])
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => setLocal(tasks || []), [tasks])

  async function move(id, status) {
    const before = local
    const task = before.find((t) => t.id === id)
    if (!task || (task.status || 'pending') === status) return
    setError('')
    setLocal(before.map((t) => (t.id === id ? { ...t, status } : t)))
    try {
      await onStatusChange(id, status)
    } catch (e) {
      setLocal(before)
      setError(`Couldn’t move “${task.title}”: ${e.message || 'try again.'}`)
    }
  }
  const onMove = onStatusChange ? move : undefined

  return (
    <div>
      {error && <p role="alert" className="mb-3 rounded-xl bg-indigo-50 px-4 py-2.5 text-[14.5px] text-indigo-800">{error}</p>}
      <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0">
        {COLUMNS.map((col) => {
          const items = local.filter((t) => (t.status || 'pending') === col.status)
          const isOver = over === col.status && dragging
          return (
            <section
              key={col.status}
              aria-label={`${col.label}, ${items.length} ${items.length === 1 ? 'task' : 'tasks'}`}
              onDragOver={(e) => {
                if (!onMove || !dragging) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (over !== col.status) setOver(col.status)
              }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
              onDrop={(e) => {
                e.preventDefault()
                setOver(null)
                const id = e.dataTransfer.getData('text/plain')
                if (id) move(id, col.status)
              }}
              className={`flex w-[82%] shrink-0 snap-start flex-col rounded-2xl p-3 transition md:w-auto ${
                isOver ? 'bg-indigo-50 ring-2 ring-indigo-600/40' : 'bg-doc/45'
              }`}
            >
              <h3 className="flex items-center gap-2 px-1.5 pb-3 pt-1 text-[14.5px] font-bold">
                {col.status === 'done' && <span className="h-2 w-2 rounded-full bg-indigo-600" aria-hidden="true" />}
                {col.status === 'in-progress' && <span className="h-2 w-2 rounded-full bg-indigo-600/40" aria-hidden="true" />}
                {col.status === 'pending' && <span className="h-2 w-2 rounded-full bg-ink-faint/50" aria-hidden="true" />}
                {col.label}
                <span className="font-semibold text-ink-faint">{items.length}</span>
              </h3>
              <ul className="flex min-h-[120px] flex-1 flex-col gap-2.5">
                {items.map((t) => (
                  <Card key={t.id} task={t} onMove={onMove} onDelete={onDelete} dragging={dragging} setDragging={setDragging} />
                ))}
                {items.length === 0 && (
                  <li className="flex flex-1 items-center justify-center rounded-xl border-2 border-dashed border-doc-deep/70 px-4 py-6 text-center text-[14px] text-ink-faint">
                    {col.empty}
                  </li>
                )}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
