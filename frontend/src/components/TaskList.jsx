import { Check, Trash2 } from 'lucide-react'
import CitationChip from './CitationChip'

const NEXT = { pending: 'in-progress', 'in-progress': 'done', done: 'pending' }
const NEXT_LABEL = { pending: 'Mark as started', 'in-progress': 'Mark as done', done: 'Mark as not started' }
const STATUS_TEXT = { pending: 'Not started', 'in-progress': 'Started', done: 'Done' }

// Status circle: empty = not started, half-filled = started, filled with a tick = done.
function StatusMark({ status }) {
  if (status === 'done') {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white">
        <Check size={14} strokeWidth={3} />
      </span>
    )
  }
  if (status === 'in-progress') {
    return (
      <span className="block h-6 w-6 rounded-full border-2 border-indigo-600" style={{ background: 'linear-gradient(90deg, #E20074 50%, transparent 50%)' }} />
    )
  }
  return <span className="block h-6 w-6 rounded-full border-2 border-doc-deep" />
}

// `onStatusChange(taskId, nextStatus)`: omit to render read-only.
// `onDelete(taskId)`: optional; shows a remove button (mentor view).
export default function TaskList({ tasks, onStatusChange, onDelete }) {
  if (!tasks?.length) {
    return <div className="px-5 py-10 text-center text-[15px] text-ink-faint">No tasks yet.</div>
  }
  return (
    <ul className="divide-y divide-doc">
      {tasks.map((t) => {
        const status = t.status || 'pending'
        return (
          <li key={t.id} className="group flex items-start gap-3.5 px-5 py-4">
            <button
              disabled={!onStatusChange}
              onClick={() => onStatusChange?.(t.id, NEXT[status] || 'in-progress')}
              aria-label={onStatusChange ? `${NEXT_LABEL[status]}: ${t.title}` : `${STATUS_TEXT[status]}: ${t.title}`}
              title={onStatusChange ? NEXT_LABEL[status] : STATUS_TEXT[status]}
              className="mt-0.5 shrink-0 rounded-full transition hover:scale-110 disabled:cursor-default disabled:hover:scale-100"
            >
              <StatusMark status={status} />
            </button>
            <div className="min-w-0 flex-1">
              <div className={`text-[15.5px] font-semibold leading-snug ${status === 'done' ? 'text-ink-faint line-through decoration-ink-faint/60' : 'text-ink'}`}>
                {t.title}
              </div>
              {status !== 'done' && t.description && (
                <div className="mt-1 text-[14px] leading-snug text-ink-soft">{t.description}</div>
              )}
              <div className="mt-1.5 text-[13px] text-ink-faint">
                {[t.category, t.estimated_time, t.assigned_by_name && `from ${t.assigned_by_name}`, status === 'in-progress' && 'Started'].filter(Boolean).join(', ')}
              </div>
              {t.citation && status !== 'done' && <div className="mt-2"><CitationChip citation={t.citation} /></div>}
            </div>
            {onDelete && (
              <button
                onClick={() => onDelete(t.id)}
                aria-label={`Remove task: ${t.title}`}
                title="Remove task"
                className="mt-0.5 text-doc-deep transition group-hover:text-ink-faint hover:!text-red-600"
              >
                <Trash2 size={16} />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
