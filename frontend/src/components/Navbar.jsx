import { useEffect, useRef, useState } from 'react'
import { LogOut, ChevronDown } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import Logo from './Logo'
import { useSection } from '../sections'

// Same names and colours as the sign-in badges: magenta new hire,
// amber mentor, ink admin.
const ROLE = {
  mentee: { label: 'New hire', avatar: 'bg-indigo-600 text-white' },
  mentor: { label: 'Mentor', avatar: 'bg-handoff text-handoff-ink' },
  admin: { label: 'Admin', avatar: 'bg-ink text-white' },
}

export default function Navbar() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const { items: sections, active } = useSection(user.role)
  const role = ROLE[user.role] || { label: user.role, avatar: 'bg-ink-soft text-white' }
  const initials = user.initials || user.name?.[0]?.toUpperCase() || '?'
  const roleLine = [role.label, user.team].filter(Boolean).join(', ')

  // Close on Escape or on a click anywhere outside the menu.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    const onDown = (e) => !wrapRef.current?.contains(e.target) && setOpen(false)
    addEventListener('keydown', onKey)
    addEventListener('pointerdown', onDown)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('pointerdown', onDown)
    }
  }, [open])

  return (
    <header className="sticky top-0 z-30 border-b border-doc bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <div className="flex min-w-0 items-center gap-8">
          <div className="flex shrink-0 items-center gap-2.5">
            <Logo className="h-8 w-8 rounded-lg" />
            <span className="text-[17px] font-bold tracking-[-0.02em]">OnboardCopilot</span>
          </div>
          {sections.length > 0 && <SectionTabs sections={sections} active={active} className="hidden md:flex" />}
        </div>

        <div ref={wrapRef} className="relative">
          <button
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={`Account menu for ${user.name}`}
            className="flex items-center gap-3 rounded-xl py-1.5 pl-1.5 pr-2.5 text-left transition hover:bg-white"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[13px] font-bold ${role.avatar}`}>
              {initials}
            </span>
            <span className="hidden min-w-0 flex-col leading-tight sm:flex">
              <span className="truncate text-[15px] font-semibold">{user.name}</span>
              <span className="truncate text-[13px] text-ink-faint">{roleLine}</span>
            </span>
            <ChevronDown size={16} aria-hidden="true" className={`text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>

          {open && (
            <div role="menu" className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl bg-white shadow-[0_24px_50px_-20px_rgba(26,20,48,.35)] ring-1 ring-ink/10">
              <div className="px-5 py-4">
                <div className="truncate text-[15px] font-semibold">{user.name}</div>
                {user.email && <div className="truncate text-[14px] text-ink-soft">{user.email}</div>}
                <div className="mt-1 text-[13px] text-ink-faint">{roleLine}</div>
              </div>
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  history.replaceState(null, '', location.pathname)
                  logout()
                }}
                className="flex w-full items-center gap-2.5 border-t border-doc px-5 py-3 text-[15px] font-medium text-ink-soft transition hover:bg-paper hover:text-ink"
              >
                <LogOut size={16} aria-hidden="true" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
      {sections.length > 0 && (
        <div className="border-t border-doc px-5 md:hidden">
          <SectionTabs sections={sections} active={active} className="-mb-px flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" />
        </div>
      )}
    </header>
  )
}

function SectionTabs({ sections, active, className }) {
  return (
    <nav aria-label="Sections" className={className}>
      <ul className="flex h-full items-stretch gap-1">
        {sections.map((s) => (
          <li key={s.key} className="flex">
            <a
              href={`#${s.key}`}
              aria-current={s.key === active ? 'page' : undefined}
              className={`flex items-center whitespace-nowrap border-b-2 px-3 py-3.5 text-[15px] font-semibold transition md:py-0 md:h-16 ${
                s.key === active ? 'border-indigo-600 text-ink' : 'border-transparent text-ink-faint hover:text-ink'
              }`}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
