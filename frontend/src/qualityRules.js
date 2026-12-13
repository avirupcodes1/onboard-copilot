// Quality rules for task titles and mentor answers. Mirrors api/_lib/quality_rules.py so the forms
// show the same message the server would return, before anything is sent.

const MIN_LEN = 4
const MAX_LEN = 80
const BLOCKED = new Set([
  'fuck', 'fucking', 'shit', 'bitch', 'bastard', 'asshole', 'damn', 'hell',
  'crap', 'wtf', 'lol', 'lmao', 'omg', 'dick', 'piss', 'bloody',
])

export const normalise = (s) => (s || '').replace(/\s+/g, ' ').trim()

export function titleProblem(title, existing = []) {
  const t = normalise(title)
  if (!t) return 'Give the task a title.'
  if (t.length < MIN_LEN || t.length > MAX_LEN) return `Keep the title between ${MIN_LEN} and ${MAX_LEN} characters.`
  const words = t.match(/[A-Za-z]{2,}/g) || []
  if (words.length < 2) return 'Describe the task in at least two words, for example “Set up your VPN”.'
  if (t.endsWith('?')) return 'Write the title as something to do, not a question.'
  if (t.endsWith('!')) return 'Write the title as a plain task, without an exclamation mark.'
  const letters = t.replace(/[^A-Za-z]/g, '')
  if (letters.length > 4 && letters === letters.toUpperCase()) return 'Avoid writing the title in capital letters.'
  if (/(.)\1{3,}/.test(t) || words.some((w) => w.length > 3 && !/[aeiouy]/i.test(w))) {
    return 'That doesn’t look like real words. Describe a task the new hire can do.'
  }
  if ((t.match(/[A-Za-z']+/g) || []).some((w) => BLOCKED.has(w.toLowerCase()))) {
    return 'Keep the title professional. It’s shown to the new hire.'
  }
  const key = t.toLowerCase()
  if (existing.some((e) => normalise(e).toLowerCase() === key)) return 'This new hire already has a task with that title.'
  return null
}

// ─── Mentor answers ───────────────────────────────────────────────────────────
const ANSWER_MIN = 20
const ANSWER_MAX = 2000
const NON_ANSWERS = /^(idk|i\s*don'?t\s*know|no\s*idea|not\s*sure|dunno|ask\s*hr|google\s*it|n\/?a|ok(ay)?|yes|no|yep|nope|later|tbd|will\s*check|check\s*later)[.!\s]*$/i

export function answerProblem(answer, question = '') {
  const a = (answer || '').trim()
  const flat = normalise(a)
  if (!flat) return 'Write an answer before sending.'
  if (NON_ANSWERS.test(flat)) return 'Give the new hire a real answer, or tell them who can help and how to reach them.'
  const words = flat.match(/[A-Za-z]{2,}/g) || []
  if (flat.length < ANSWER_MIN || words.length < 5) return 'Answer in at least one full sentence so the new hire has something to act on.'
  if (a.length > ANSWER_MAX) return `Keep the answer under ${ANSWER_MAX.toLocaleString()} characters. Link to a document for the details.`
  const letters = flat.replace(/[^A-Za-z]/g, '')
  if (letters.length > 12 && letters === letters.toUpperCase()) return 'Avoid writing the answer in capital letters.'
  const noVowel = words.filter((w) => w.length > 3 && !/[aeiouy]/i.test(w)).length
  if (/(.)\1{4,}/.test(flat) || noVowel > Math.max(1, Math.floor(words.length / 5))) {
    return 'That doesn’t look like real words. Write the answer in plain sentences.'
  }
  if ((flat.match(/[A-Za-z']+/g) || []).some((w) => BLOCKED.has(w.toLowerCase()))) {
    return 'Keep the answer professional. The new hire will read it as written.'
  }
  if (question && normalise(question).toLowerCase().replace(/\?+$/, '') === flat.toLowerCase().replace(/\?+$/, '')) {
    return 'Your answer repeats the question. Write what the new hire should know or do.'
  }
  return null
}

// ─── Closing a question as not relevant ───────────────────────────────────────
// Labels match DISMISS_LABELS in api/_lib/models.py. Each starts the mentor
// off with a note they can edit; the new hire reads it.
export const DISMISS_REASONS = [
  {
    key: 'not_work',
    label: 'Not about work at Northwind',
    template: 'This isn’t a question about working at Northwind, so I won’t answer it here. Ask me anything about your role, tools or our policies.',
  },
  {
    key: 'not_serious',
    label: 'Not a serious question',
    template: 'This doesn’t look like a serious work question, so I’m closing it. If there’s a real question behind it, ask it again in a bit more detail.',
  },
  {
    key: 'already_answered',
    label: 'Already answered',
    template: 'We’ve already covered this. Check my earlier answer under My mentor, and ask again if something is still unclear.',
  },
  {
    key: 'ask_elsewhere',
    label: 'Needs a different contact',
    template: 'I’m not the right person for this one. Please ask the People team in #ask-people, who can answer it properly.',
  },
]
export const dismissLabel = (key) => DISMISS_REASONS.find((r) => r.key === key)?.label || 'Closed'

export function reasonProblem(note) {
  const flat = normalise(note)
  if (!flat) return 'Tell the new hire why in a sentence.'
  if (flat.length < 15 || (flat.match(/[A-Za-z]{2,}/g) || []).length < 3) {
    return 'Give a short reason in a full sentence, so the new hire knows what to do instead.'
  }
  const letters = flat.replace(/[^A-Za-z]/g, '')
  if (letters.length > 12 && letters === letters.toUpperCase()) return 'Avoid writing the reason in capital letters.'
  if ((flat.match(/[A-Za-z']+/g) || []).some((w) => BLOCKED.has(w.toLowerCase()))) {
    return 'Keep the reason professional. The new hire will read it as written.'
  }
  return null
}
