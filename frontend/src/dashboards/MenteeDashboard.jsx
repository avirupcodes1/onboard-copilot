import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth/AuthContext'
import ChatWidget from '../components/ChatWidget'
import TaskList from '../components/TaskList'

// One segment per task, so progress shows which tasks are done, not just a percent.
function TaskSegments({ tasks }) {
  if (!tasks.length) return null
  return (
    <div className="mt-6 flex gap-1.5" aria-hidden="true">
      {tasks.map((t) => (
        <div
          key={t.id}
          title={`${t.title}: ${t.status.replace('-', ' ')}`}
          className={`h-2.5 flex-1 rounded-full ${
            t.status === 'done' ? 'bg-indigo-600' : t.status === 'in-progress' ? 'bg-indigo-600/35' : 'bg-doc-deep/60'
          }`}
        />
      ))}
    </div>
  )
}

function SectionHeading({ children, note }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[19px] font-bold tracking-[-0.02em]">{children}</h2>
      {note && <span className="text-[14px] text-ink-faint">{note}</span>}
    </div>
  )
}

export default function MenteeDashboard() {
  const { user } = useAuth()
  const [data, setData] = useState(null)

  const load = useCallback(() => {
    api.myOverview().then(setData).catch(() => {})
  }, [])
  useEffect(() => {
    load()
  }, [load])

  async function changeStatus(id, status) {
    await api.setTaskStatus(id, status)
    load()
  }

  const tasks = data?.tasks ?? []
  const done = tasks.filter((t) => t.status === 'done').length
  const mentor = data?.mentor
  const mentorFirst = mentor?.name?.split(' ')[0]
  const questions = data?.questions ?? []
  const waiting = questions.filter((q) => q.status !== 'answered').length

  return (
    <div>
      <section className="pb-8 pt-2">
        <h1 className="text-[clamp(2rem,4vw,2.9rem)] font-[720] leading-[1] tracking-[-0.035em]">
          {user.name.split(' ')[0]}’s first weeks
        </h1>
        <p className="mt-3 text-[17px] text-ink-soft">
          {data ? (
            <>
              {done} of {tasks.length} tasks done.
              {mentor && <> Your mentor is <span className="font-semibold text-ink">{mentor.name}</span>.</>}
            </>
          ) : (
            'Loading your onboarding plan…'
          )}
        </p>
        <TaskSegments tasks={tasks} />
        {tasks.length > 0 && <span className="sr-only">{done} of {tasks.length} onboarding tasks done</span>}
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.45fr_1fr]">
        <ChatWidget onEscalate={load} mentorName={mentor?.name} />

        <div className="space-y-10">
          <section>
            <SectionHeading note="Click the circle to change status">Your tasks</SectionHeading>
            <div className="max-h-[420px] overflow-y-auto rounded-2xl bg-white ring-1 ring-ink/[.07]">
              <TaskList tasks={tasks} onStatusChange={changeStatus} />
            </div>
          </section>

          {mentor && (
            <section>
              <SectionHeading note={waiting ? `${waiting} waiting` : undefined}>Questions for {mentorFirst}</SectionHeading>
              <div className="rounded-2xl bg-handoff-wash p-5 ring-1 ring-handoff/40">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-handoff text-[14px] font-bold text-handoff-ink">
                    {mentor.initials}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-[16px] font-semibold text-handoff-ink">{mentor.name}</div>
                    <div className="truncate text-[14px] text-handoff-ink/75">{mentor.specialty || mentor.team}</div>
                  </div>
                </div>

                {questions.length === 0 ? (
                  <p className="mt-4 text-[15px] leading-snug text-handoff-ink/85">
                    When the handbook doesn’t cover a question, the chat sends it to {mentorFirst}. Those questions and {mentorFirst}’s answers show up here.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-handoff/30 border-t border-handoff/30">
                    {questions.map((q) => (
                      <li key={q.id} className="py-3.5">
                        <div className="text-[15px] font-medium leading-snug text-handoff-ink">{q.question}</div>
                        {q.status === 'answered' ? (
                          <div className="mt-2 rounded-xl bg-white px-3.5 py-2.5 text-[14px] leading-snug text-ink">
                            <span className="font-semibold">{mentorFirst}:</span> {q.answer}
                          </div>
                        ) : (
                          <div className="mt-1 text-[14px] text-handoff-ink/70">Waiting for {mentorFirst}’s answer</div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
