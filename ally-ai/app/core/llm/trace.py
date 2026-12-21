"""[TRACE] Dev-only trace writer: every model call and every deciding step, as JSON lines.

Off unless ``LLM_TRACE_DIR`` is set. Refuses to start when ``ENV`` (env var or
settings) is production. Not for merging: it lives on the trace branch only.

* ``llm.jsonl``: one line per HTTP call to a model provider, with the full request
  body and the full response body. Every model SDK here (openai, anthropic,
  google-genai, LangChain's ChatOpenAI on top of openai) sends through httpx, so
  patching ``httpx.Client.send`` and ``httpx.AsyncClient.send`` sees them all.
  Streamed responses are teed as they pass to the caller, never consumed early.
* ``service.jsonl``: one line per request ally-ai served (path, status, timing, the
  ``X-Ally-Usage`` header), for the swimlane view.
* ``decisions.jsonl``: ``trace_decision(kind, data)`` from deciding code (routing,
  call-log rows).

Each line carries the usage scope (run, bot, conversation, kind, step, seq) and
the driver's current step, read from ``$LLM_TRACE_DIR/current-step.json``.
Auth headers are dropped; key-shaped strings are masked to their last 4.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import traceback
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

MODEL_HOSTS = (
    "api.openai.com",
    "openrouter.ai",
    "api.anthropic.com",
    "generativelanguage.googleapis.com",
    "aiplatform.googleapis.com",
    "api.deepgram.com",
    "api.elevenlabs.io",
    "translation.googleapis.com",
    "texttospeech.googleapis.com",
    "api.sarvam.ai",
    "api.hume.ai",
)
_DROP_HEADER = re.compile(
    r"authorization|api[-_]?key|cookie|token|secret|signature", re.I
)
_KEY_SHAPE = re.compile(
    r"\b(sk-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._~+/=-]{8,})"
)

_dir: Optional[str] = None
_lock = threading.Lock()
_step_cache: Dict[str, Any] = {"mtime": None, "value": {}}


def trace_on() -> bool:
    return _dir is not None


def _mask(text: str) -> str:
    return _KEY_SHAPE.sub(lambda m: "…" + m.group(0)[-4:], text)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _current_step() -> Dict[str, Any]:
    if not _dir:
        return {}
    path = os.path.join(_dir, "current-step.json")
    try:
        mtime = os.stat(path).st_mtime
        if _step_cache["mtime"] != mtime:
            with open(path, encoding="utf-8") as fh:
                _step_cache["value"] = json.load(fh)
            _step_cache["mtime"] = mtime
        return dict(_step_cache["value"])
    except Exception:  # noqa: BLE001
        return {}


def _context() -> Dict[str, Any]:
    usage = None
    try:
        # Read the scope without taking a seq (usage_attribution() would use one up).
        from app.core.llm_usage.scope import current_scope

        scope = current_scope()
        if scope is not None:
            usage = {**scope.attribution(), "step": getattr(scope, "step", None)}
    except Exception:  # noqa: BLE001
        usage = None
    ticket = None
    try:
        from app.core.llm import router as model_router

        t = model_router.current_ticket()
        if t is not None:
            ticket = {
                "privacy": getattr(t, "privacy", None),
                "jobs": sorted(getattr(t, "jobs", []) or []),
                "direct": getattr(t, "direct", None),
                "bench": getattr(t, "bench", None),
            }
    except Exception:  # noqa: BLE001
        ticket = None
    return {**_current_step(), "usage": usage, "route_ticket": ticket}


def _call_site() -> List[str]:
    frames = traceback.extract_stack()[:-3]
    out = []
    for f in reversed(frames):
        name = f.filename
        if (
            "/app/" in name
            and "site-packages" not in name
            and "llm/trace.py" not in name
        ):
            out.append(f"{name.split('/ally-ai/')[-1]}:{f.lineno} {f.name}")
        if len(out) >= 6:
            break
    return out


def _write(file: str, line: Dict[str, Any]) -> None:
    if not _dir:
        return
    try:
        text = _mask(
            json.dumps({"service": "ally-ai", **line}, default=str, ensure_ascii=False)
        )
        with _lock:
            with open(os.path.join(_dir, file), "a", encoding="utf-8") as fh:
                fh.write(text + "\n")
    except Exception:  # noqa: BLE001 - tracing never fails a call
        pass


def trace_decision(kind: str, data: Dict[str, Any]) -> None:
    """A deciding step that isn't a model call."""
    if not _dir:
        return
    _write(
        "decisions.jsonl",
        {
            "id": str(uuid.uuid4()),
            "ts": _now(),
            "kind": kind,
            **_context(),
            "site": _call_site()[:3],
            "data": data,
        },
    )


def _headers(h: httpx.Headers) -> Dict[str, str]:
    return {k: ("(dropped)" if _DROP_HEADER.search(k) else v) for k, v in h.items()}


def _parse(raw: bytes) -> Any:
    if not raw:
        return None
    text = raw.decode("utf-8", errors="replace")
    try:
        return json.loads(text)
    except Exception:  # noqa: BLE001
        return text if len(text) <= 400_000 else text[:400_000] + "…(cut)"


def _request_body(request: httpx.Request) -> bytes:
    try:
        return request.content
    except Exception:  # noqa: BLE001 - a streamed upload that wasn't read
        return b"(stream body)"


def _is_model(host: str) -> bool:
    return any(host == h or host.endswith("." + h) for h in MODEL_HOSTS)


class _TeeBase:
    """Collects a streamed body as the caller reads it; writes the line when it ends."""

    def __init__(self, inner: Any, on_done) -> None:
        self._inner = inner
        self._chunks: List[bytes] = []
        self._on_done = on_done
        self._done = False

    def _finish(self) -> None:
        if not self._done:
            self._done = True
            self._on_done(b"".join(self._chunks))

    def _sync_iter(self):
        try:
            for chunk in self._inner:
                self._chunks.append(chunk)
                yield chunk
        finally:
            self._finish()

    async def _async_iter(self):
        try:
            async for chunk in self._inner:
                self._chunks.append(chunk)
                yield chunk
        finally:
            self._finish()

    def close(self) -> None:
        self._finish()
        close = getattr(self._inner, "close", None)
        if close:
            close()

    async def aclose(self) -> None:
        self._finish()
        aclose = getattr(self._inner, "aclose", None)
        if aclose:
            await aclose()


class _SyncTee(_TeeBase, httpx.SyncByteStream):
    # httpx checks the stream's type before iterating, so each side needs its own class.
    def __iter__(self):
        return self._sync_iter()


class _AsyncTee(_TeeBase, httpx.AsyncByteStream):
    def __aiter__(self):
        return self._async_iter()


def _record(request: httpx.Request, base: Dict[str, Any], started: float):
    def done(
        response: Optional[httpx.Response], body: bytes, error: Optional[str] = None
    ) -> None:
        line = {
            **base,
            "latency_ms": int((time.monotonic() - started) * 1000),
            "request": {
                "headers": _headers(request.headers),
                "body": _parse(_request_body(request)),
            },
        }
        if response is not None:
            line["status"] = response.status_code
            line["response"] = {
                "headers": {
                    k: v
                    for k, v in response.headers.items()
                    if k.lower()
                    in (
                        "content-type",
                        "x-request-id",
                        "openai-processing-ms",
                        "request-id",
                        "x-generation-id",
                    )
                },
                "stream": "event-stream" in response.headers.get("content-type", ""),
                "body": _parse(body),
            }
        if error:
            line["error"] = error
        _write("llm.jsonl", line)

    return done


def _base(request: httpx.Request) -> Dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "ts": _now(),
        **_context(),
        "site": _call_site(),
        "method": request.method,
        "host": request.url.host,
        "path": request.url.path,
    }


def _patch_httpx() -> None:
    orig_async = httpx.AsyncClient.send
    orig_sync = httpx.Client.send

    async def send_async(self, request, *args, **kwargs):
        if not _is_model(request.url.host or ""):
            return await orig_async(self, request, *args, **kwargs)
        started = time.monotonic()
        done = _record(request, _base(request), started)
        try:
            response = await orig_async(self, request, *args, **kwargs)
        except Exception as exc:  # noqa: BLE001
            done(None, b"", f"{type(exc).__name__}: {exc}")
            raise
        if kwargs.get("stream"):
            response.stream = _AsyncTee(
                response.stream, lambda body: done(response, body)
            )
        else:
            done(response, response.content)
        return response

    def send_sync(self, request, *args, **kwargs):
        if not _is_model(request.url.host or ""):
            return orig_sync(self, request, *args, **kwargs)
        started = time.monotonic()
        done = _record(request, _base(request), started)
        try:
            response = orig_sync(self, request, *args, **kwargs)
        except Exception as exc:  # noqa: BLE001
            done(None, b"", f"{type(exc).__name__}: {exc}")
            raise
        if kwargs.get("stream"):
            response.stream = _SyncTee(response.stream, lambda body: done(response, body))
        else:
            done(response, response.content)
        return response

    httpx.AsyncClient.send = send_async
    httpx.Client.send = send_sync


class TraceRequestsMiddleware:
    """Pure ASGI: one service.jsonl line per request ally-ai served (streams included)."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or not _dir:
            await self.app(scope, receive, send)
            return
        started = time.monotonic()
        ts = _now()
        headers = {
            k.decode().lower(): v.decode(errors="replace")
            for k, v in scope.get("headers", [])
        }
        status: Dict[str, Any] = {"code": None, "first_byte_ms": None}

        async def wrapped(message):
            if message["type"] == "http.response.start":
                status["code"] = message.get("status")
                status["first_byte_ms"] = int((time.monotonic() - started) * 1000)
            await send(message)

        try:
            await self.app(scope, receive, wrapped)
        finally:
            _write(
                "service.jsonl",
                {
                    "id": str(uuid.uuid4()),
                    "ts": ts,
                    **_current_step(),
                    "direction": "in",
                    "method": scope.get("method"),
                    "path": scope.get("path"),
                    "status": status["code"],
                    "first_byte_ms": status["first_byte_ms"],
                    "latency_ms": int((time.monotonic() - started) * 1000),
                    "x_ally_usage": headers.get("x-ally-usage"),
                    "x_trace_id": headers.get("x-trace-id"),
                },
            )


def init_llm_trace() -> bool:
    """Patch httpx when LLM_TRACE_DIR is set. Returns whether tracing is on."""
    global _dir
    target = os.environ.get("LLM_TRACE_DIR")
    if not target:
        return False
    env = os.environ.get("ENV", "")
    try:
        from app.core.config import settings

        env = f"{env} {settings.ENV.ENV}"
    except Exception:  # noqa: BLE001
        pass
    if "prod" in env.lower():
        raise RuntimeError(
            "LLM_TRACE_DIR is set in production: refusing to start the trace writer."
        )
    os.makedirs(target, exist_ok=True)
    _dir = target
    _patch_httpx()
    return True
