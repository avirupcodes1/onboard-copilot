"""LLM and embedding factories (Google Gemini or Groq).

Everything talks to models through this module so the rest of the code never
imports a provider SDK directly. Generation uses either Gemini
(`langchain-google-genai`) or Groq (`langchain-groq`); embeddings always use
Google's embedding model, because Groq has no embeddings API.

Provider choice (LLM_PROVIDER):
  auto   (default) Groq when GROQ_API_KEY is set, otherwise Gemini.
  gemini           Always Gemini (GEMINI_API_KEY / GOOGLE_API_KEY).
  groq             Always Groq (GROQ_API_KEY).

The app runs end-to-end with only one key. With only a Groq key, retrieval is
BM25-only (no dense embeddings); add a Gemini key alongside it to keep hybrid
BM25 + dense retrieval.

All provider/LangChain imports are lazy (inside functions) so the FastAPI app —
and its non-LLM endpoints — import and run even before the deps or key exist.
"""
import os
from functools import lru_cache
from typing import List, Optional

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "auto").lower()

# Model roles are env-configurable so the demo is easy to retune.
# Latency matters a LOT: a chat makes 3-5 sequential calls inside a 60s
# serverless function, so a slow model times out. Measured on this key via the
# LangChain client: gemini-flash-lite-latest ~1.0s ✓; gemini-3-flash-preview and
# gemini-flash-latest ~13-18s (thinking models) ✗; gemini-2.5-flash is fast but
# 404s in prod ("no longer available to new users"). So default both roles to
# gemini-flash-lite-latest — it's the fast model confirmed working in production.
# (Override via env to split GEN/FAST across two daily quota buckets if desired,
# e.g. FAST_MODEL=gemini-3.1-flash-lite-preview.)
GEN_MODEL = os.getenv("GEN_MODEL", "gemini-flash-lite-latest")
FAST_MODEL = os.getenv("FAST_MODEL", "gemini-flash-lite-latest")
EMBED_MODEL = os.getenv("EMBED_MODEL", "models/gemini-embedding-001")

# Groq roles get their own env vars so switching provider never feeds a Gemini
# model name to Groq. Groq shut down its Llama 3.x models on 2026-08-16 and
# recommends gpt-oss as the replacement. gpt-oss models reason before they
# answer; the reasoning arrives in a separate field (not in .content) but still
# spends output tokens, so keep the effort low and give the budget headroom.
GROQ_GEN_MODEL = os.getenv("GROQ_GEN_MODEL", "openai/gpt-oss-120b")
GROQ_FAST_MODEL = os.getenv("GROQ_FAST_MODEL", "openai/gpt-oss-20b")
GROQ_REASONING_EFFORT = os.getenv("GROQ_REASONING_EFFORT", "low").lower()
GROQ_REASONING_HEADROOM = int(os.getenv("GROQ_REASONING_HEADROOM", "1024"))

# "auto" = use Google dense embeddings when a key is present. Set to "none" to
# force BM25-only retrieval (skips the cold-start embedding call).
EMBEDDINGS_PROVIDER = os.getenv("EMBEDDINGS_PROVIDER", "auto").lower()

# Bound every external call so a slow or rate-limited model response can't run
# past the serverless function's 60s limit. LangChain's defaults are the trap:
# max_retries=6 with NO timeout, so a persistent 429 retries with exponential
# backoff for ~a minute *per call* — and a chat makes several calls -> 504.
AI_TIMEOUT = float(os.getenv("AI_TIMEOUT", "20"))        # per-request seconds (chat)
AI_MAX_RETRIES = int(os.getenv("AI_MAX_RETRIES", "1"))   # was defaulting to 6
EMBED_TIMEOUT = float(os.getenv("EMBED_TIMEOUT", "12"))  # hard wall-clock bound per embedding call


def _gemini_key() -> Optional[str]:
    # Accept either name — Google AI Studio calls it GEMINI_API_KEY;
    # LangChain's default env var is GOOGLE_API_KEY.
    return os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")


def _groq_key() -> Optional[str]:
    return os.getenv("GROQ_API_KEY")


def provider() -> str:
    """The generation provider in use: "groq" or "gemini"."""
    if LLM_PROVIDER in ("groq", "gemini"):
        return LLM_PROVIDER
    return "groq" if _groq_key() else "gemini"


def key_env_name() -> str:
    """The env var the active provider needs (for error messages)."""
    return "GROQ_API_KEY" if provider() == "groq" else "GEMINI_API_KEY"


def has_key() -> bool:
    """True when the active generation provider has its key."""
    return bool(_groq_key() if provider() == "groq" else _gemini_key())


def has_gemini_key() -> bool:
    return bool(_gemini_key())


def _supports_thinking(model: str) -> bool:
    # 2.5+ and 3.x are "thinking" models; 2.0/1.5/1.0 are not and reject the param.
    m = model.lower()
    return not any(tag in m for tag in ("2.0", "1.5", "1.0"))


def _gemini_chat(model: str, max_tokens: int):
    """LangChain ChatGoogleGenerativeAI client.

    For thinking models (2.5+/3.x) we set thinking_budget=0: this RAG pipeline
    doesn't need internal "thinking", and leaving it on makes short-budget calls
    return empty content (thinking eats the token budget) and burns quota faster.
    Non-thinking models (2.0-family) reject the param, so we omit it there.
    """
    from langchain_google_genai import ChatGoogleGenerativeAI

    kwargs = dict(
        model=model,
        max_output_tokens=max_tokens,
        google_api_key=_gemini_key(),
        timeout=AI_TIMEOUT,
        max_retries=AI_MAX_RETRIES,
    )
    if _supports_thinking(model):
        kwargs["thinking_budget"] = 0
    return ChatGoogleGenerativeAI(**kwargs)


def _groq_chat(model: str, max_tokens: int):
    """LangChain ChatGroq client, bounded the same way as Gemini."""
    from langchain_groq import ChatGroq

    kwargs = dict(
        model=model,
        max_tokens=max_tokens,
        api_key=_groq_key(),
        timeout=AI_TIMEOUT,
        max_retries=AI_MAX_RETRIES,
    )
    if "gpt-oss" in model.lower():
        # Reasoning tokens count against max_tokens; without headroom a short
        # budget (e.g. the 256-token query rewrite) can end before any answer.
        kwargs["max_tokens"] = max_tokens + GROQ_REASONING_HEADROOM
        kwargs["reasoning_effort"] = GROQ_REASONING_EFFORT
    return ChatGroq(**kwargs)


@lru_cache(maxsize=8)
def chat(model: str, max_tokens: int = 1024, provider_name: str = "gemini"):
    """Return a cached chat client for a given provider and model."""
    if provider_name == "groq":
        return _groq_chat(model, max_tokens)
    return _gemini_chat(model, max_tokens)


def model_names() -> dict:
    """The GEN/FAST model ids the active provider will use."""
    if provider() == "groq":
        return {"gen": GROQ_GEN_MODEL, "fast": GROQ_FAST_MODEL}
    return {"gen": GEN_MODEL, "fast": FAST_MODEL}


def gen_llm(max_tokens: int = 2048):
    return chat(model_names()["gen"], max_tokens, provider())


def fast_llm(max_tokens: int = 1024):
    return chat(model_names()["fast"], max_tokens, provider())


# ─── Embeddings (Google, on by default) ───────────────────────────────────────
# Embeddings stay on Google whichever provider generates answers: Groq has no
# embeddings API. Without a Gemini key, retrieval falls back to BM25-only.
def _embed_enabled() -> bool:
    if EMBEDDINGS_PROVIDER in ("none", "off", "bm25"):
        return False
    return has_gemini_key()


def embeddings_enabled() -> bool:
    return _embed_enabled()


@lru_cache(maxsize=1)
def _embedder():
    from langchain_google_genai import GoogleGenerativeAIEmbeddings

    return GoogleGenerativeAIEmbeddings(model=EMBED_MODEL, google_api_key=_gemini_key())


def _normalize(arr):
    import numpy as np

    a = np.array(arr, dtype="float32")
    if a.ndim == 1:
        n = np.linalg.norm(a)
        return a / (n if n else 1.0)
    norms = np.linalg.norm(a, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return a / norms  # L2-normalized so dot product == cosine


# A module-level pool lets us put a hard wall-clock bound on an embedding call.
# GoogleGenerativeAIEmbeddings has its own default retry loop we can't easily cap
# via the constructor, so if a call hangs (or 429-retries), we return control
# after EMBED_TIMEOUT and fall back to BM25 instead of blocking the request. The
# background thread finishes on its own; we don't wait for it.
_embed_pool = None


def _embed_bounded(fn, arg):
    global _embed_pool
    from concurrent.futures import ThreadPoolExecutor

    if _embed_pool is None:
        _embed_pool = ThreadPoolExecutor(max_workers=2)
    return _embed_pool.submit(fn, arg).result(timeout=EMBED_TIMEOUT)


def embed_documents(texts: List[str]):
    """Return an (n, d) L2-normalized numpy array, or None if disabled/failed."""
    if not _embed_enabled():
        return None
    try:
        return _normalize(_embed_bounded(_embedder().embed_documents, list(texts)))
    except Exception as exc:  # pragma: no cover - best effort (incl. timeout)
        print(f"[embeddings] disabled: {exc}")
        return None


def embed_query(text: str):
    if not _embed_enabled():
        return None
    try:
        return _normalize(_embed_bounded(_embedder().embed_query, text))
    except Exception as exc:  # pragma: no cover - best effort (incl. timeout)
        print(f"[embeddings] disabled: {exc}")
        return None
