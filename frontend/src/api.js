// Fetch wrapper around the FastAPI backend, with bearer-token auth.
const BASE = '/api'

let TOKEN = localStorage.getItem('oc_token') || null
export function setToken(t) {
  TOKEN = t
  if (t) localStorage.setItem('oc_token', t)
  else localStorage.removeItem('oc_token')
}
export function getToken() {
  return TOKEN
}

async function req(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (TOKEN) headers['Authorization'] = `Bearer ${TOKEN}`
  const res = await fetch(`${BASE}${path}`, { ...options, headers })
  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = (await res.json()).detail || detail
    } catch {
      /* ignore */
    }
    // detail can be a string, {message, suggestion, field}, or FastAPI's list of field errors.
    const message =
      typeof detail === 'string' ? detail
        : Array.isArray(detail) ? detail.map((d) => d.msg).join('. ')
        : detail?.message || res.statusText
    const err = new Error(message)
    err.status = res.status
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      err.suggestion = detail.suggestion || ''
      err.field = detail.field || ''
    }
    throw err
  }
  if (res.status === 204) return null
  return res.json()
}

const json = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  health: () => req('/health'),

  // auth
  login: (email, password) => req('/auth/login', json({ email, password })),
  me: () => req('/auth/me'),

  // shared
  chat: (question, history = []) => req('/chat', json({ question, history })),
  chatForward: (token) => req('/chat/forward', json({ token })),
  search: (q, k = 6) => req(`/search?q=${encodeURIComponent(q)}&k=${k}`),

  // mentee
  myOverview: () => req('/my/overview'),
  setTaskStatus: (id, status) => req(`/my/tasks/${id}/status`, json({ status })),

  // mentor
  mentorOverview: () => req('/mentor/overview'),
  assignTask: (payload) => req('/mentor/assign-task', json(payload)),
  generateTasks: (mentee_id, prompt) => req('/mentor/generate-tasks', json({ mentee_id, prompt })),
  answerQuestion: (id, answer) => req(`/mentor/questions/${id}/answer`, json({ answer })),
  dismissQuestion: (id, reason, note) => req(`/mentor/questions/${id}/dismiss`, json({ reason, note })),
  mentorSetTaskStatus: (id, status) => req(`/mentor/tasks/${id}/status`, json({ status })),
  mentorDeleteTask: (id) => req(`/mentor/tasks/${id}`, { method: 'DELETE' }),

  // task details (any role that can see the task)
  task: (id) => req(`/tasks/${id}`),
  taskSetStatus: (id, status) => req(`/tasks/${id}/status`, json({ status })),
  taskComment: (id, body, mentions) => req(`/tasks/${id}/comments`, json({ body, mentions })),
  taskDeleteComment: (id, cid) => req(`/tasks/${id}/comments/${cid}`, { method: 'DELETE' }),
  taskAttach: (id, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return req(`/tasks/${id}/attachments`, { method: 'POST', body: fd })
  },
  taskDeleteAttachment: (id, aid) => req(`/tasks/${id}/attachments/${aid}`, { method: 'DELETE' }),
  // Downloads need the bearer token, so fetch the file and save it from a blob URL.
  taskDownload: async (id, attachment) => {
    const res = await fetch(`${BASE}/tasks/${id}/attachments/${attachment.id}`, {
      headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {},
    })
    if (!res.ok) throw new Error(res.status === 404 ? 'That file is no longer available.' : 'Download failed.')
    const url = URL.createObjectURL(await res.blob())
    const a = Object.assign(document.createElement('a'), { href: url, download: attachment.name })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },

  // admin
  adminOverview: () => req('/admin/overview'),
  addEmployee: (payload) => req('/admin/employees', json(payload)),
  updateEmployee: (id, payload) => req(`/admin/employees/${id}`, { ...json(payload), method: 'PATCH' }),
  uploadDocument: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return req('/documents', { method: 'POST', body: fd })
  },
  deleteDocument: (id) => req(`/documents/${id}`, { method: 'DELETE' }),
  resolveGap: (id) => req(`/gaps/${id}/resolve`, { method: 'POST' }),
}
