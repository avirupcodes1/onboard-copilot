// Shared building blocks for the signed-in workspaces (admin, mentor, new hire).

export const field =
  'mt-1.5 block w-full rounded-xl border border-doc-deep bg-paper px-3.5 py-2.5 text-[15px] text-ink outline-none transition focus:border-indigo-600 focus:bg-white focus:ring-4 focus:ring-indigo-600/15'
export const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60'
export const quietBtn =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[15px] font-semibold text-ink ring-1 ring-doc-deep transition hover:ring-ink-faint disabled:opacity-60'
export const panel = 'rounded-2xl bg-white ring-1 ring-ink/[.07]'

export function PageHead({ title, lede, action, children }) {
  return (
    <div className="mb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[clamp(1.9rem,3.6vw,2.6rem)] font-[720] leading-[1.02] tracking-[-0.035em]">{title}</h1>
          {lede && <p className="mt-2.5 max-w-2xl text-[16.5px] leading-relaxed text-ink-soft">{lede}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  )
}

export function SectionHeading({ children, note }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[19px] font-bold tracking-[-0.02em]">{children}</h2>
      {note && <span className="text-[14px] text-ink-faint">{note}</span>}
    </div>
  )
}

export function Empty({ children }) {
  return <div className={`${panel} px-6 py-12 text-center text-[15px] text-ink-faint`}>{children}</div>
}

// One segment per task, so progress shows which tasks are done, not just a percent.
export function TaskSegments({ tasks, className = '' }) {
  if (!tasks?.length) return null
  return (
    <div className={`flex gap-1.5 ${className}`} aria-hidden="true">
      {tasks.map((t) => (
        <div
          key={t.id}
          title={`${t.title}: ${(t.status || 'pending').replace('-', ' ')}`}
          className={`h-2.5 flex-1 rounded-full ${
            t.status === 'done' ? 'bg-indigo-600' : t.status === 'in-progress' ? 'bg-indigo-600/35' : 'bg-doc-deep/60'
          }`}
        />
      ))}
    </div>
  )
}
