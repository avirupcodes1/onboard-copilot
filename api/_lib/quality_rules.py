"""Quality rules for what mentors write: task titles and answers to questions.

Kept in sync with frontend/src/qualityRules.js, which shows the same messages
in the form as the mentor types. The server re-checks because the API can be
called without the form.
"""
from __future__ import annotations

import re
from typing import Iterable, Optional

MIN_LEN, MAX_LEN = 4, 80

# Whole-word matches only, so "hello" or "shell" are fine.
_BLOCKED = {
    "fuck", "fucking", "shit", "bitch", "bastard", "asshole", "damn", "hell",
    "crap", "wtf", "lol", "lmao", "omg", "dick", "piss", "bloody",
}


def normalise(title: str) -> str:
    return re.sub(r"\s+", " ", (title or "")).strip()


def title_problem(title: str, existing: Iterable[str] = ()) -> Optional[str]:
    """Return a message for the mentor if the title isn't acceptable, else None."""
    t = normalise(title)
    if not t:
        return "Give the task a title."
    if len(t) < MIN_LEN or len(t) > MAX_LEN:
        return f"Keep the title between {MIN_LEN} and {MAX_LEN} characters."
    words = re.findall(r"[A-Za-z]{2,}", t)
    if len(words) < 2:
        return "Describe the task in at least two words, for example “Set up your VPN”."
    if t.endswith("?"):
        return "Write the title as something to do, not a question."
    if t.endswith("!"):
        return "Write the title as a plain task, without an exclamation mark."
    letters = re.sub(r"[^A-Za-z]", "", t)
    if len(letters) > 4 and letters.isupper():
        return "Avoid writing the title in capital letters."
    if re.search(r"(.)\1{3,}", t) or any(not re.search(r"[aeiouyAEIOUY]", w) for w in words if len(w) > 3):
        return "That doesn’t look like real words. Describe a task the new hire can do."
    if any(w.lower() in _BLOCKED for w in re.findall(r"[A-Za-z']+", t)):
        return "Keep the title professional. It’s shown to the new hire."
    key = t.lower()
    if any(normalise(e).lower() == key for e in existing):
        return "This new hire already has a task with that title."
    return None


ANSWER_MIN, ANSWER_MAX = 20, 2000
_NON_ANSWERS = re.compile(
    r"^(idk|i\s*don'?t\s*know|no\s*idea|not\s*sure|dunno|ask\s*hr|google\s*it|n/?a|ok(ay)?|yes|no|yep|nope|later|tbd|will\s*check|check\s*later)[.!\s]*$",
    re.I,
)


def answer_problem(answer: str, question: str = "") -> Optional[str]:
    """Return a message for the mentor if the answer isn't ready to send, else None."""
    a = (answer or "").strip()
    flat = normalise(a)
    if not flat:
        return "Write an answer before sending."
    if _NON_ANSWERS.match(flat):
        return "Give the new hire a real answer, or tell them who can help and how to reach them."
    if len(flat) < ANSWER_MIN or len(re.findall(r"[A-Za-z]{2,}", flat)) < 5:
        return "Answer in at least one full sentence so the new hire has something to act on."
    if len(a) > ANSWER_MAX:
        return f"Keep the answer under {ANSWER_MAX:,} characters. Link to a document for the details."
    letters = re.sub(r"[^A-Za-z]", "", flat)
    if len(letters) > 12 and letters.isupper():
        return "Avoid writing the answer in capital letters."
    words = re.findall(r"[A-Za-z]{2,}", flat)
    if re.search(r"(.)\1{4,}", flat) or sum(1 for w in words if len(w) > 3 and not re.search(r"[aeiouyAEIOUY]", w)) > max(1, len(words) // 5):
        return "That doesn’t look like real words. Write the answer in plain sentences."
    if any(w.lower() in _BLOCKED for w in re.findall(r"[A-Za-z']+", flat)):
        return "Keep the answer professional. The new hire will read it as written."
    if question and normalise(question).lower().rstrip("?") == flat.lower().rstrip("?"):
        return "Your answer repeats the question. Write what the new hire should know or do."
    return None


def reason_problem(note: str) -> Optional[str]:
    """The note a mentor writes when closing a question as not relevant; the new hire reads it."""
    flat = normalise(note)
    if not flat:
        return "Tell the new hire why in a sentence."
    if len(flat) < 15 or len(re.findall(r"[A-Za-z]{2,}", flat)) < 3:
        return "Give a short reason in a full sentence, so the new hire knows what to do instead."
    letters = re.sub(r"[^A-Za-z]", "", flat)
    if len(letters) > 12 and letters.isupper():
        return "Avoid writing the reason in capital letters."
    if any(w.lower() in _BLOCKED for w in re.findall(r"[A-Za-z']+", flat)):
        return "Keep the reason professional. The new hire will read it as written."
    return None
