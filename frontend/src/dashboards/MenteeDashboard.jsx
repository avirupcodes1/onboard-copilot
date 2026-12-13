import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth/AuthContext'
import { useSection, TASKS_CHANGED } from '../sections'
import { dismissLabel } from '../qualityRules'
import ChatWidget from '../components/ChatWidget'
import TaskBoard from '../components/TaskBoard'
import { PageHead, TaskSegments, Empty, panel } from '../components/ui'
import HandbookLoader from '../components/HandbookLoader'

// New-hire workspace: Ask the handbook, My tasks, My mentor (tabs in the top bar).
// Every page stays mounted and only the active one is shown, so the chat
// conversation survives switching tabs.

function AskPage({ mentor, onEscalate }) {
  const mentorName = mentor?.name
  return (
    <>
      <PageHead
        title="Ask the handbook"
        lede={`Answers link to the handbook section they came from. If the handbook doesn’t cover it, you can send the question to ${mentorName || 'your mentor'}.`}
      />
      <ChatWidget onEscalate={onEscalate} mentorName={mentorName} heading={false} className="h-[min(680px,calc(100vh-290px))] min-h-[460px]" />
    </>
  )
}

function TasksPage({ user, data, onStatus }) {
  const tasks = data?.tasks ?? []
  const done = tasks.filter((t) => t.status === 'done').length
  return (
    <>
      <PageHead
        title={`${user.name.split(' ')[0]}’s first weeks`}
        lede={data ? `${done} of ${tasks.length} tasks completed. Drag a card to another column, or open a task to comment, attach files and see its history.` : 'Your onboarding plan, task by task.'}
      >
        <TaskSegments tasks={tasks} className="mt-6" />
        {tasks.length > 0 && <span className="sr-only">{done} of {tasks.length} onboarding tasks done</span>}
      </PageHead>
      {!data && <HandbookLoader label="Loading your first-week plan" />}
      {data && (tasks.length ? (
        <TaskBoard tasks={tasks} onStatusChange={onStatus} />
      ) : (
        <Empty>No tasks yet. Your mentor will add your first-week plan here.</Empty>
      ))}
    </>
  )
}

function MentorPage({ data }) {
  const mentor = data?.mentor
  const questions = data?.questions ?? []
  if (!data) return <><PageHead title="My mentor" /><HandbookLoader label="Finding your mentor" /></>
  if (!mentor) return <><PageHead title="My mentor" /><Empty>You don’t have a mentor yet. Your admin will pair you with one.</Empty></>
  const first = mentor.name.split(' ')[0]
  const waiting = questions.filter((q) => q.status === 'open').length
  return (
    <>
      <PageHead
        title="My mentor"
        lede={`Questions the handbook can’t answer go to ${first}. ${waiting ? `${waiting} ${waiting === 1 ? 'is' : 'are'} waiting for an answer.` : ''}`}
      />
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <div className="h-fit rounded-2xl bg-handoff-wash p-6 ring-1 ring-handoff/40">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-handoff text-[18px] font-bold text-handoff-ink">{mentor.initials}</div>
          <div className="mt-4 text-[20px] font-bold leading-tight text-handoff-ink">{mentor.name}</div>
          <div className="mt-1 text-[15px] text-handoff-ink/75">{mentor.specialty || mentor.team}</div>
          {mentor.email && (
            <a href={`mailto:${mentor.email}`} className="mt-4 inline-block text-[15px] font-semibold text-handoff-ink underline decoration-handoff underline-offset-4">
              {mentor.email}
            </a>
          )}
        </div>

        <section>
          <h2 className="mb-3 text-[19px] font-bold tracking-[-0.02em]">Your questions</h2>
          {questions.length === 0 ? (
            <Empty>Nothing sent to {first} yet. Ask the handbook first; anything it can’t answer comes here.</Empty>
          ) : (
            <ul className={`${panel} divide-y divide-doc`}>
              {[...questions].sort((a, b) => (a.status !== 'open') - (b.status !== 'open')).map((q) => (
                <li key={q.id} className="px-5 py-4">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <div className="text-[15.5px] font-semibold leading-snug">{q.question}</div>
                    <span className={`shrink-0 text-[14px] font-semibold ${q.status === 'open' ? 'text-handoff-ink' : 'text-ink-faint'}`}>
                      {q.status === 'answered' ? 'Answered' : q.status === 'dismissed' ? 'Closed' : 'Waiting'}
                    </span>
                  </div>
                  {q.status === 'dismissed' && (
                    <div className="mt-2.5 rounded-xl bg-paper px-4 py-3 text-[15px] leading-snug text-ink-soft ring-1 ring-doc">
                      <div className="text-[14px] font-semibold text-ink">{first} closed this: {dismissLabel(q.dismiss_reason)}</div>
                      {q.dismiss_note && <p className="mt-1">{q.dismiss_note}</p>}
                    </div>
                  )}
                  {q.status === 'answered' && q.answer && (
                    <p className="mt-2.5 rounded-xl bg-handoff-wash px-4 py-3 text-[15px] leading-snug text-handoff-ink">
                      <span className="font-semibold">{first}:</span> {q.answer}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}

export default function MenteeDashboard() {
  const { user } = useAuth()
  const { active } = useSection('mentee')
  const [data, setData] = useState(null)

  const load = useCallback(() => {
    api.myOverview().then(setData).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    addEventListener(TASKS_CHANGED, load)
    return () => removeEventListener(TASKS_CHANGED, load)
  }, [load])

  async function changeStatus(id, status) {
    await api.setTaskStatus(id, status)
    load()
  }

  return (
    <>
      <div hidden={active !== 'ask'}><AskPage mentor={data?.mentor} onEscalate={load} /></div>
      <div hidden={active !== 'tasks'}><TasksPage user={user} data={data} onStatus={changeStatus} /></div>
      <div hidden={active !== 'mentor'}><MentorPage data={data} /></div>
    </>
  )
}
