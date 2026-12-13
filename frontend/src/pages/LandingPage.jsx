import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import '@fontsource-variable/bricolage-grotesque' // self-hosted; the browser fetches only the subsets it renders
import Logo from '../components/Logo'

// The five documents the demo ships with (api/_lib/seed/docs), bottom to top.
const HANDBOOK = [
  { tab: 'Sales', y: 146 },
  { tab: 'Engineering', y: 190 },
  { tab: 'IT security', y: 234 },
  { tab: 'Handbook', y: 278 },
  { tab: 'Benefits', y: 322 },
]

// A real run of the chat graph (rewrite → retrieve → grade → answer / escalate).
const STEPS = [
  { title: 'Turns the question into a search', body: '“How many PTO days do I get?” becomes “engineering team PTO policy allowance”.' },
  { title: 'Searches every handbook section', body: 'Keyword and meaning search run side by side, and the six best sections are kept.' },
  { title: 'Checks it can back the answer up', body: 'A second pass scores whether those sections really cover the question. Here: 0.90.' },
  { title: 'Answers with the source, or asks a person', body: 'Covered: a short answer citing the section. Not covered, like leave in Germany: it goes to the new hire’s mentor.' },
]

const ROLES = [
  { role: 'New hires', points: ['Ask about tools, policies and benefits in plain words', 'See the handbook section behind every answer', 'Work through a first-week checklist'] },
  { role: 'Mentors', points: ['Get only the questions the handbook can’t answer', 'Generate a first-week plan from your own docs', 'Follow each mentee’s progress'] },
  { role: 'Admins', points: ['Upload handbook docs as Markdown, text or PDF', 'See every question the docs missed', 'Add new hires and pair them with a mentor'] },
]

const PLANS = [
  { name: 'Starter', tagline: 'For small teams getting started', monthly: 0, features: ['Up to 5 new hires', 'Answers from 1 handbook', 'Task checklists', 'Community support'], cta: 'Try the demo' },
  { name: 'Growth', tagline: 'For teams that onboard every month', monthly: 49, features: ['Unlimited new hires', 'Mentor hand-off and routing', 'Task assignment and tracking', 'Handbook gap reports', 'Priority support'], cta: 'Try the demo', highlight: true },
  { name: 'Enterprise', tagline: 'For organizations with advanced needs', monthly: null, features: ['Everything in Growth', 'Single sign-on and audit logs', 'Custom integrations', 'Dedicated success manager'], cta: 'Contact us' },
]

const FAQS = [
  { q: 'How long does setup take?', a: 'Upload your existing handbook and policies and it can answer right away. There is nothing to train.' },
  { q: 'What happens when it doesn’t know the answer?', a: 'It doesn’t guess. The question goes to the new hire’s mentor, and admins see it in a list of topics the handbook is missing.' },
  { q: 'Do mentors need to be online all the time?', a: 'No. Most questions are answered from the docs. Mentors only see the few the docs can’t cover, and reply when they can.' },
  { q: 'Can I try it first?', a: 'Yes. The demo signs you in as a new hire, mentor or admin with a sample company handbook already loaded.' },
]

// Pointer parallax for the 3D scene: writes two CSS variables once per frame.
// Skipped on touch screens and when the visitor prefers reduced motion.
function useTilt() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    const set = (tx, ty) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        el.style.setProperty('--tx', `${tx}deg`)
        el.style.setProperty('--ty', `${ty}deg`)
      })
    }
    const move = (e) => {
      const r = el.getBoundingClientRect()
      set(-((e.clientY - r.top) / r.height - 0.5) * 7, ((e.clientX - r.left) / r.width - 0.5) * 10)
    }
    const leave = () => set(0, 0)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [])
  return ref
}

function HandbookScene({ highlight }) {
  return (
    <div className="hero-stage" aria-hidden="true">
      <div className="hero-scene">
        <div className="floor-shadow" />
        <div className="deck">
          {HANDBOOK.map((p, i) => {
            const top = i === HANDBOOK.length - 1
            return (
              <div key={p.tab} className={`page${top ? ' page-top' : ''}`} style={{ '--z': `${i * 13}px`, '--d': `${i * 90}ms`, '--tab-y': `${p.y}px` }}>
                <div className="page-tab">{p.tab}</div>
                {top && (
                  <>
                    <div className="page-body">
                      <div className="page-heading">Benefits &amp; Time Off</div>
                    </div>
                    <div className="chunk-hole" />
                    <div className="page-lines">
                      {[92, 100, 76, 88, 60].map((w, k) => <div key={k} className="page-line" style={{ width: `${w}%` }} />)}
                    </div>
                    <div className="chunk-lift" data-on={highlight}>
                      <div className="chunk-beam" />
                      <div className="chunk">
                        <div className="chunk-id">Paid Time Off (PTO)</div>
                        <div className="chunk-text">We set a minimum expectation of 15 days of PTO per year.</div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>

        <div className="float-card answer-card">
          <div className="rounded-2xl bg-white p-4 shadow-[0_28px_60px_-24px_rgba(26,20,48,.45)] ring-1 ring-ink/5">
            <div className="ml-auto w-fit rounded-2xl rounded-br-md bg-indigo-600 px-3 py-1.5 text-sm text-white">How many PTO days do I get?</div>
            <p className="mt-3 text-[14px] leading-snug text-ink">At least 15 days a year. PTO is flexible, so it doesn’t accrue or carry over.</p>
            <span className="cite-chip mt-2.5 !align-baseline !text-[12px]" data-on={highlight}>benefits-and-time-off#5</span>
          </div>
        </div>

        <div className="float-card handoff-card">
          <div className="flex gap-3 rounded-2xl bg-handoff-wash p-3.5 shadow-[0_24px_50px_-24px_rgba(110,66,0,.45)] ring-1 ring-handoff/40">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-handoff text-[12px] font-bold text-handoff-ink">SC</div>
            <div className="text-[13px] leading-snug text-handoff-ink">
              <div className="font-semibold">Parental leave in Germany?</div>
              <div className="mt-0.5">Not in the handbook. Sent to Sarah Chen, your mentor.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Block({ x, y, h, tone = '', children }) {
  return (
    <div className={`block ${tone}`} style={{ left: x, top: y, '--h': `${h}px` }}>
      <div className="face front" />
      <div className="face right" />
      <div className="face top">{children}</div>
    </div>
  )
}

function TraceBoard() {
  return (
    <div className="iso-stage" aria-hidden="true">
      <div className="iso-plane">
        <div className="iso-path" style={{ left: 116, top: 236, width: 28, height: 8 }} />
        <div className="iso-path" style={{ left: 236, top: 236, width: 28, height: 8 }} />
        <div className="iso-path hot" style={{ left: 356, top: 236, width: 16, height: 8 }} />
        <div className="iso-path hot" style={{ left: 364, top: 152, width: 8, height: 92 }} />
        <div className="iso-path hot" style={{ left: 364, top: 152, width: 20, height: 8 }} />
        <div className="iso-path warm" style={{ left: 364, top: 244, width: 8, height: 84 }} />
        <div className="iso-path warm" style={{ left: 364, top: 320, width: 20, height: 8 }} />
        <Block x={24} y={194} h={16}>Question</Block>
        <Block x={144} y={194} h={30}>Search handbook</Block>
        <Block x={264} y={194} h={44}>Check confidence</Block>
        <Block x={384} y={110} h={66} tone="hot">Answer + source</Block>
        <Block x={384} y={278} h={34} tone="warm">Ask mentor</Block>
      </div>
    </div>
  )
}

function Pricing({ onGetStarted }) {
  const [annual, setAnnual] = useState(true)
  return (
    <div>
      <div className="mb-10 flex items-center gap-1 rounded-full bg-white p-1 text-sm ring-1 ring-doc-deep w-fit">
        {[['Monthly', false], ['Yearly, save 20%', true]].map(([label, value]) => (
          <button
            key={label}
            onClick={() => setAnnual(value)}
            aria-pressed={annual === value}
            className={`rounded-full px-4 py-1.5 transition-colors ${annual === value ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-px overflow-hidden rounded-3xl bg-doc-deep md:grid-cols-3">
        {PLANS.map((p) => (
          <div key={p.name} className={`flex flex-col p-7 ${p.highlight ? 'bg-ink text-white' : 'bg-white'}`}>
            <div className="text-lg font-semibold">{p.name}</div>
            <div className={`mt-1 text-sm ${p.highlight ? 'text-white/60' : 'text-ink-faint'}`}>{p.tagline}</div>
            <div className="mt-6 flex items-baseline gap-1.5">
              <span className="text-5xl font-semibold tracking-tight">
                {p.monthly === null ? 'Custom' : `$${annual ? Math.round(p.monthly * 0.8) : p.monthly}`}
              </span>
              {p.monthly !== null && (
                <span className={`text-sm ${p.highlight ? 'text-white/60' : 'text-ink-faint'}`}>per month{p.monthly > 0 && annual ? ', billed yearly' : ''}</span>
              )}
            </div>
            <ul className="mt-6 flex-1 space-y-2.5">
              {p.features.map((f) => (
                <li key={f} className={`flex items-start gap-2 text-[15px] ${p.highlight ? 'text-white/85' : 'text-ink-soft'}`}>
                  <Check size={16} className={`mt-1 shrink-0 ${p.highlight ? 'text-indigo-300' : 'text-indigo-600'}`} aria-hidden="true" /> {f}
                </li>
              ))}
            </ul>
            <button
              onClick={onGetStarted}
              className={`mt-8 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${p.highlight ? 'bg-indigo-600 text-white hover:bg-indigo-500' : 'bg-paper text-ink ring-1 ring-doc-deep hover:bg-doc'}`}
            >
              {p.cta}
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function LandingPage({ onGetStarted }) {
  const heroRef = useTilt()
  const [highlight, setHighlight] = useState(false)

  return (
    <div className="landing min-h-screen">
      <nav className="sticky top-0 z-20 border-b border-doc/70 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <a href="#top" className="flex items-center gap-2.5">
            <Logo className="h-8 w-8 rounded-lg" />
            <span className="text-[17px] font-bold tracking-tight">OnboardCopilot</span>
          </a>
          <div className="hidden items-center gap-7 text-[15px] text-ink-soft md:flex">
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#roles" className="hover:text-ink">Who it’s for</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={onGetStarted} className="hidden rounded-xl px-3.5 py-2 text-[15px] font-medium text-ink-soft hover:text-ink sm:block">Sign in</button>
            <button onClick={onGetStarted} className="rounded-xl bg-indigo-600 px-4 py-2 text-[15px] font-semibold text-white hover:bg-indigo-700">Try the demo</button>
          </div>
        </div>
      </nav>

      <header id="top" ref={heroRef} className="overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-4 px-5 pb-10 pt-14 lg:grid-cols-[1fr_1.05fr] lg:pb-20 lg:pt-20">
          <div className="relative z-10">
            <h1 className="text-[clamp(2.8rem,6.2vw,4.9rem)] font-[720] leading-[0.94] tracking-[-0.04em] text-ink">
              Every answer comes with its source.
              <button
                type="button"
                className="cite-chip ml-2 !text-[clamp(.8rem,1.4vw,1rem)]"
                data-on={highlight}
                onMouseEnter={() => setHighlight(true)}
                onMouseLeave={() => setHighlight(false)}
                onFocus={() => setHighlight(true)}
                onBlur={() => setHighlight(false)}
                aria-label="Citation: benefits handbook, section 5"
              >
                benefits#5
              </button>
            </h1>
            <p className="mt-7 max-w-[34rem] text-lg leading-relaxed text-ink-soft sm:text-xl">
              OnboardCopilot answers new-hire questions from your own handbook and shows the exact section it used.
              When the handbook doesn’t cover something, the question goes to their mentor instead of getting a guess.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <button onClick={onGetStarted} className="rounded-xl bg-indigo-600 px-6 py-3.5 text-base font-semibold text-white shadow-[0_10px_30px_-10px_rgba(226,0,116,.7)] transition hover:-translate-y-0.5 hover:bg-indigo-700">
                Try the demo
              </button>
              <a href="#how" className="rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-ink ring-1 ring-doc-deep transition hover:bg-doc/50">
                See how it answers
              </a>
            </div>
          </div>
          <HandbookScene highlight={highlight} />
        </div>
      </header>

      <section id="how" className="below-fold border-y border-doc bg-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-2 lg:py-28">
          <div>
            <h2 className="text-4xl font-[700] leading-[1.02] tracking-[-0.03em] sm:text-5xl">It shows its work.</h2>
            <p className="mt-4 max-w-md text-lg text-ink-soft">Every question takes the same path, and the trace under each reply shows what happened at each step.</p>
            <ol className="mt-10 space-y-7">
              {STEPS.map((s, i) => (
                <li key={s.title} className="grid grid-cols-[2rem_1fr] gap-x-3">
                  <span className="pt-0.5 text-[15px] font-semibold tabular-nums text-indigo-600">{i + 1}</span>
                  <div>
                    <div className="text-lg font-semibold leading-snug">{s.title}</div>
                    <p className="mt-1 max-w-md text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <TraceBoard />
        </div>
      </section>

      <section id="roles" className="below-fold mx-auto max-w-6xl px-5 py-20 lg:py-28">
        <h2 className="max-w-2xl text-4xl font-[700] leading-[1.02] tracking-[-0.03em] sm:text-5xl">Built around the three people in every onboarding.</h2>
        <div className="mt-14 grid gap-y-10 md:grid-cols-3 md:divide-x md:divide-doc-deep">
          {ROLES.map((r, i) => (
            <div key={r.role} className={i === 0 ? 'md:pr-8' : 'md:px-8'}>
              <h3 className="text-2xl font-semibold tracking-tight">{r.role}</h3>
              <ul className="mt-5 space-y-3">
                {r.points.map((p) => (
                  <li key={p} className="flex gap-2.5 text-[16px] leading-snug text-ink-soft">
                    <Check size={17} className="mt-0.5 shrink-0 text-indigo-600" aria-hidden="true" /> {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="below-fold border-y border-doc bg-white">
        <div className="mx-auto max-w-6xl px-5 py-20 lg:py-28">
          <h2 className="text-4xl font-[700] leading-[1.02] tracking-[-0.03em] sm:text-5xl">Pricing</h2>
          <p className="mb-8 mt-4 text-lg text-ink-soft">Start free. Pay when you onboard more than five people.</p>
          <Pricing onGetStarted={onGetStarted} />
        </div>
      </section>

      <section className="below-fold mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.4fr] lg:py-28">
        <h2 className="text-4xl font-[700] leading-[1.02] tracking-[-0.03em] sm:text-5xl">Questions</h2>
        <div className="divide-y divide-doc-deep border-y border-doc-deep">
          {FAQS.map((f, i) => (
            <details key={f.q} className="group py-5" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown size={20} className="shrink-0 text-ink-faint transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-ink-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="below-fold bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-5 py-20 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="max-w-xl text-4xl font-[700] leading-[1.02] tracking-[-0.03em] sm:text-5xl">Ask it something your handbook covers. Then something it doesn’t.</h2>
            <p className="mt-4 max-w-lg text-lg text-white/65">Sign in as a new hire, mentor or admin. A sample company handbook is already loaded.</p>
          </div>
          <button onClick={onGetStarted} className="shrink-0 rounded-xl bg-indigo-600 px-7 py-4 text-base font-semibold text-white transition hover:-translate-y-0.5 hover:bg-indigo-500">
            Try the demo
          </button>
        </div>
      </section>

      <footer className="bg-ink text-white/55">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-white/10 px-5 py-8 text-sm">
          <div className="flex items-center gap-2.5">
            <Logo className="h-7 w-7 rounded-lg" />
            <span className="font-semibold text-white">OnboardCopilot</span>
          </div>
          <div className="flex gap-6">
            <a href="https://github.com/avirupcodes1/onboard-copilot" className="hover:text-white">Source on GitHub</a>
            <span>© 2026 OnboardCopilot</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
