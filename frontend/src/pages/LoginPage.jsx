import { useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import '@fontsource-variable/bricolage-grotesque'
import { useAuth } from '../auth/AuthContext'
import Logo from '../components/Logo'

// Sign-in as picking your badge on day one. Every badge carries a real demo
// account from the seed data (api/_lib/auth.py), so the logins live on the
// badges instead of in a footnote. Colours keep the landing page's meaning:
// magenta = answers (new hires), amber = the people questions go to (mentors).
const ROLES = [
  {
    key: 'mentee', label: 'New hire', does: 'Ask the handbook and work through first-week tasks',
    people: [
      { name: 'Jordan Lee', team: 'Engineering', email: 'jordan@northwind.example', initials: 'JL' },
      { name: 'Marcus Stone', team: 'Sales', email: 'marcus@northwind.example', initials: 'MS' },
      { name: 'Priya Kapoor', team: 'Product', email: 'priyak@northwind.example', initials: 'PK' },
    ],
  },
  {
    key: 'mentor', label: 'Mentor', does: 'Answer what the handbook can’t and plan first weeks',
    people: [
      { name: 'Sarah Chen', team: 'Engineering', email: 'sarah@northwind.example', initials: 'SC' },
      { name: 'Mike Johnson', team: 'Sales', email: 'mike@northwind.example', initials: 'MJ' },
      { name: 'Priya Patel', team: 'Product', email: 'priya@northwind.example', initials: 'PP' },
    ],
  },
  {
    key: 'admin', label: 'Admin', does: 'Manage handbook docs, people and gaps in the docs',
    people: [{ name: 'Alex Morgan', team: 'Operations', email: 'admin@northwind.example', initials: 'AM' }],
  },
]

const DEMO_PASSWORD = 'password123'

function Badge({ role, person, active, onPick, swing }) {
  return (
    <button
      type="button"
      className="badge"
      data-role={role.key}
      data-active={active}
      data-swing={swing}
      aria-pressed={active}
      onClick={onPick}
    >
      <span className="badge-strap" aria-hidden="true" />
      <span className="badge-band">
        <span>Northwind</span>
        <span className="badge-role">{role.label}</span>
      </span>
      <span className="badge-body">
        <span className="badge-avatar" aria-hidden="true">{person.initials}</span>
        <span className="badge-name">{person.name}</span>
        <span className="badge-team">{person.team}</span>
        <span className="badge-does">{role.does}</span>
      </span>
    </button>
  )
}

export default function LoginPage({ onBack }) {
  const { login } = useAuth()
  const [roleKey, setRoleKey] = useState('mentee')
  const [personIdx, setPersonIdx] = useState(0)
  const [email, setEmail] = useState(ROLES[0].people[0].email)
  const [password, setPassword] = useState(DEMO_PASSWORD)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [swingKey, setSwingKey] = useState(0)

  const role = ROLES.find((r) => r.key === roleKey)
  const person = role.people[personIdx]
  const others = role.people.filter((_, i) => i !== personIdx)

  function choose(r, idx = 0) {
    setRoleKey(r.key)
    setPersonIdx(idx)
    setEmail(r.people[idx].email)
    setPassword(DEMO_PASSWORD)
    setError('')
    setSwingKey((k) => k + 1)
  }

  async function submit(e) {
    e.preventDefault()
    if (!email.trim()) {
      setError('Enter an email address to sign in.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await login(email.trim(), password)
    } catch (err) {
      setError(err.message === 'Invalid email or password'
        ? 'That email and password don’t match a demo account. The password for every badge is password123.'
        : err.message || 'Sign-in failed. Check that the API is running and try again.')
      setBusy(false)
    }
  }

  return (
    <div className="landing grid min-h-screen lg:grid-cols-[1.3fr_1fr]">
      <section className="relative flex flex-col px-5 pb-12 pt-6 sm:px-10 lg:pb-16">
        <button onClick={onBack} className="inline-flex w-fit items-center gap-2.5 rounded-lg py-1 text-[15px] font-semibold text-ink">
          <ArrowLeft size={16} aria-hidden="true" className="text-ink-faint" />
          <Logo className="h-7 w-7 rounded-lg" />
          OnboardCopilot
        </button>

        <div className="mx-auto mt-10 w-full max-w-2xl flex-1 lg:mt-16">
          <h1 className="text-[clamp(2.4rem,5vw,4rem)] font-[720] leading-[0.95] tracking-[-0.04em]">Pick a badge to sign in.</h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink-soft">
            The demo runs a sample company, Northwind, with new hires, mentors and an admin already set up.
          </p>

          <div className="badge-rack mt-12" role="group" aria-label="Demo accounts">
            <span className="badge-rail" aria-hidden="true" />
            {ROLES.map((r) => (
              <Badge
                key={r.key}
                role={r}
                person={r.key === roleKey ? person : r.people[0]}
                active={r.key === roleKey}
                swing={r.key === roleKey ? swingKey % 2 : undefined}
                onPick={() => r.key !== roleKey && choose(r)}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-center border-t border-doc-deep bg-white px-5 py-12 sm:px-10 lg:border-l lg:border-t-0">
        <form onSubmit={submit} noValidate className="mx-auto w-full max-w-sm">
          <h2 className="text-3xl font-[700] tracking-[-0.03em]">Sign in as {person.name.split(' ')[0]}</h2>
          <p className="mt-2 text-[16px] text-ink-soft">{role.label} on the {person.team} team</p>

          {others.length > 0 && (
            <p className="mt-4 text-[15px] text-ink-soft">
              Or sign in as{' '}
              {others.map((o, i) => (
                <span key={o.email}>
                  <button
                    type="button"
                    onClick={() => choose(role, role.people.indexOf(o))}
                    className="font-semibold text-ink underline decoration-doc-deep decoration-2 underline-offset-4 hover:decoration-indigo-600"
                  >
                    {o.name}
                  </button>
                  {i < others.length - 1 ? ' or ' : ''}
                </span>
              ))}
            </p>
          )}

          <div className="mt-8 space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-[15px] font-semibold">Email</label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError('') }}
                className="mt-2 block w-full rounded-xl border border-doc-deep bg-paper px-4 py-3 text-[16px] text-ink outline-none transition focus:border-indigo-600 focus:bg-white focus:ring-4 focus:ring-indigo-600/15"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-[15px] font-semibold">Password</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                aria-describedby="login-password-hint"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError('') }}
                className="mt-2 block w-full rounded-xl border border-doc-deep bg-paper px-4 py-3 text-[16px] text-ink outline-none transition focus:border-indigo-600 focus:bg-white focus:ring-4 focus:ring-indigo-600/15"
              />
              <p id="login-password-hint" className="mt-2 text-[14px] text-ink-faint">Every demo badge uses the password password123.</p>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-5 rounded-xl bg-indigo-50 px-4 py-3 text-[14px] leading-snug text-indigo-800">{error}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-base font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-70"
          >
            {busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
            {busy ? 'Signing in…' : `Sign in as ${person.name.split(' ')[0]}`}
          </button>
        </form>
      </section>
    </div>
  )
}
