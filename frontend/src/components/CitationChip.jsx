import { useState } from 'react'
import { FileText, ChevronDown } from 'lucide-react'

// A clickable citation: shows the source doc + heading, expands to the snippet.
export default function CitationChip({ citation, number }) {
  const [open, setOpen] = useState(false)
  if (!citation) return null
  return (
    <div className="inline-block">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[13px] font-medium text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100"
        title={citation.chunk_id}
      >
        {number ? <span className="shrink-0 font-bold">{number}</span> : <FileText size={13} aria-hidden="true" className="shrink-0" />}
        {citation.doc_title}
        <span className="truncate text-indigo-700/70">{citation.heading}</span>
        <ChevronDown size={12} className={open ? 'rotate-180 transition' : 'transition'} />
      </button>
      {open && (
        <div className="mt-2 max-w-md rounded-xl bg-paper p-3 text-[14px] leading-snug text-ink-soft ring-1 ring-doc">
          <div className="mb-1 text-[12px] font-semibold text-ink-faint">{citation.chunk_id}</div>
          {citation.snippet}…
        </div>
      )}
    </div>
  )
}
