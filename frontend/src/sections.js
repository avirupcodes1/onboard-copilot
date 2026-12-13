import { useEffect, useState } from 'react'

// Areas of each role's workspace. The top bar shows them as tabs and the URL
// hash (#people, #handbook, …) holds the open one, so Back and refresh work.
export const SECTIONS = {
  admin: [
    { key: 'people', label: 'New hires' },
    { key: 'handbook', label: 'Handbook' },
    { key: 'gaps', label: 'Gaps' },
    { key: 'questions', label: 'Mentor questions' },
  ],
}

const current = (items) => {
  const key = location.hash.slice(1)
  return items.some((s) => s.key === key) ? key : items[0]?.key
}

export function useSection(role) {
  const items = SECTIONS[role] || []
  const [active, setActive] = useState(() => current(items))
  useEffect(() => {
    const onHash = () => {
      setActive(current(items))
      scrollTo({ top: 0 })
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [role]) // eslint-disable-line react-hooks/exhaustive-deps
  return { items, active }
}
