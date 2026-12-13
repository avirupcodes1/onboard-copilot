import { useEffect, useState } from 'react'

// Areas of each role's workspace. The top bar shows them as tabs and the URL
// hash (#people, #handbook, …) holds the open one, so Back and refresh work.
export const SECTIONS = {
  mentee: [
    { key: 'ask', label: 'Ask the handbook' },
    { key: 'tasks', label: 'My tasks' },
    { key: 'mentor', label: 'My mentor' },
  ],
  mentor: [
    { key: 'questions', label: 'Questions' },
    { key: 'mentees', label: 'Mentees' },
  ],
  admin: [
    { key: 'people', label: 'New hires' },
    { key: 'handbook', label: 'Handbook' },
    { key: 'gaps', label: 'Gaps' },
    { key: 'questions', label: 'Mentor questions' },
  ],
}

// A task's details page lives at #task/<id> and keeps its board's tab lit.
const TASK_HOME = { mentee: 'tasks', mentor: 'mentees', admin: 'people' }
export const taskHref = (id) => `#task/${encodeURIComponent(id)}`
export const taskHome = (role) => `#${TASK_HOME[role] || ''}`
const taskIdFromHash = () => {
  const m = location.hash.match(/^#task\/(.+)$/)
  return m ? decodeURIComponent(m[1]) : null
}

const current = (items, role) => {
  const key = location.hash.slice(1)
  if (taskIdFromHash() && TASK_HOME[role]) return TASK_HOME[role]
  return items.some((s) => s.key === key) ? key : items[0]?.key
}

export function useSection(role) {
  const items = SECTIONS[role] || []
  const [active, setActive] = useState(() => current(items, role))
  useEffect(() => {
    const onHash = () => {
      setActive(current(items, role))
      scrollTo({ top: 0 })
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [role]) // eslint-disable-line react-hooks/exhaustive-deps
  return { items, active }
}

// The open task's id while the URL is #task/<id>, else null.
export function useTaskRoute() {
  const [id, setId] = useState(taskIdFromHash)
  useEffect(() => {
    const onHash = () => setId(taskIdFromHash())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  return id
}

// Boards listen for this so they show changes made on a task's details page.
export const TASKS_CHANGED = 'oc:tasks-changed'
export const announceTaskChange = () => dispatchEvent(new Event(TASKS_CHANGED))
