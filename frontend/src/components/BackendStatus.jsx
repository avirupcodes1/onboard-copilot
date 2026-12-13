import { useEffect, useState } from 'react'
import { api } from '../api'

// Minimal, user-facing status line. Dev details (version, chunk counts,
// retrieval mode, keys) intentionally not shown — hit /api/health for those.
export default function BackendStatus() {
  const [ok, setOk] = useState(null)

  useEffect(() => {
    let alive = true
    const poll = () =>
      api
        .health()
        .then(() => alive && setOk(true))
        .catch(() => alive && setOk(false))
    poll()
    const t = setInterval(poll, 30000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  if (ok === null) return null
  return (
    <footer className="mt-14 flex items-center justify-center gap-2 border-t border-doc py-5 text-[13px] text-ink-faint">
      <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-red-500'}`} />
      {ok ? 'All systems operational' : 'Can’t reach the server. Retrying every 30 seconds.'}
    </footer>
  )
}
