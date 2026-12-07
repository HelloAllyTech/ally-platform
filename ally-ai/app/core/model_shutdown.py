"""A configured model that is shut down is never used silently (chunk CM1).

At start-up and once a day, every model this service is configured with (every
`*MODEL` setting, env included, plus the text-generation constant) is checked
against OpenAI's model list. The list gives each model a `shutdown_date`; a model
whose date is within `WARN_DAYS`, past, or that the list no longer has is logged
at ERROR, which the Slack log handler posts to Ally's alerts channel when Slack
alerts are on. A failed check is an ERROR too: no answer is not "all fine".

Only OpenAI's list carries shutdown dates today, so only OpenAI-looking ids are
judged; a Gemini or Claude id is skipped, never reported as missing.

Nothing here blocks start-up or a request, and nothing here changes a model: the
alert is the point. The keyword backstop keeps working whatever a model does.
"""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional

import httpx
from pydantic import BaseModel

from app.core.config import settings
from app.core.constants import TextGenerationConstants
from app.utils.logger import get_logger

logger = get_logger(__name__)

WARN_DAYS = 30
CHECK_EVERY_SECONDS = 24 * 60 * 60
OPENAI_MODELS_URL = "https://api.openai.com/v1/models"
_OPENAI_ID = re.compile(r"^(gpt-|chatgpt-|o\d)", re.IGNORECASE)


@dataclass(frozen=True)
class ModelFinding:
    """One configured model that needs moving: `soon`, or `gone` (past or missing)."""

    setting: str
    model: str
    status: str
    shutdown_date: Optional[date]

    def line(self) -> str:
        when = self.shutdown_date.isoformat() if self.shutdown_date else "unknown"
        if self.status == "soon":
            return f"{self.setting}={self.model} shuts down on {when}"
        if self.shutdown_date:
            return f"{self.setting}={self.model} was shut down on {when}"
        return f"{self.setting}={self.model} is not in OpenAI's model list"


def configured_models() -> Dict[str, str]:
    """Every model id this process is configured with, by setting name
    (`KNOWLEDGE_AGENT__CRISIS_MODEL`), env overrides applied."""
    found: Dict[str, str] = {}

    def walk(prefix: str, node: Any) -> None:
        if not isinstance(node, BaseModel):
            return
        for name in type(node).model_fields:
            value = getattr(node, name, None)
            key = f"{prefix}__{name}" if prefix else name
            if isinstance(value, BaseModel):
                walk(key, value)
            elif name.endswith("MODEL") and isinstance(value, str) and value.strip():
                found[key] = value.strip()

    walk("", settings)
    found["TextGenerationConstants.DEFAULT_MODEL"] = (
        TextGenerationConstants.DEFAULT_MODEL
    )
    return found


def _parse_date(raw: Any) -> Optional[date]:
    if isinstance(raw, (int, float)):
        return date.fromtimestamp(raw)
    if isinstance(raw, str) and raw:
        try:
            return date.fromisoformat(raw[:10])
        except ValueError:
            return None
    return None


def assess(
    models: Dict[str, str],
    catalogue: Dict[str, Optional[date]],
    today: date,
    warn_days: int = WARN_DAYS,
) -> List[ModelFinding]:
    """The configured models to alert on. `catalogue` maps every model id the
    provider lists to its shutdown date (None: no date announced)."""
    findings: List[ModelFinding] = []
    horizon = today + timedelta(days=warn_days)
    for setting, model in sorted(models.items()):
        if not _OPENAI_ID.match(model):
            continue
        if model not in catalogue:
            findings.append(ModelFinding(setting, model, "gone", None))
            continue
        when = catalogue[model]
        if when is None:
            continue
        if when <= today:
            findings.append(ModelFinding(setting, model, "gone", when))
        elif when <= horizon:
            findings.append(ModelFinding(setting, model, "soon", when))
    return findings


async def fetch_openai_catalogue(
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Optional[date]]:
    """OpenAI's model list for this key: id -> shutdown date (or None)."""
    own = client is None
    client = client or httpx.AsyncClient(timeout=15)
    try:
        response = await client.get(
            OPENAI_MODELS_URL,
            headers={"Authorization": f"Bearer {settings.OPENAI.API_KEY}"},
        )
        response.raise_for_status()
        data: Iterable[Dict[str, Any]] = response.json().get("data") or []
        return {m["id"]: _parse_date(m.get("shutdown_date")) for m in data}
    finally:
        if own:
            await client.aclose()


async def check_configured_models(
    today: Optional[date] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> List[ModelFinding]:
    """Run the check once and log what it finds. Never raises."""
    try:
        catalogue = await fetch_openai_catalogue(client)
    except Exception as e:  # noqa: BLE001 — a failed check is reported, not fatal
        logger.error(
            "Model shutdown check failed: could not read OpenAI's model list (%s)",
            type(e).__name__,
        )
        return []
    findings = assess(configured_models(), catalogue, today or date.today())
    for finding in findings:
        logger.error("Model shutdown check: %s; move it now", finding.line())
    if not findings:
        logger.info("Model shutdown check: every configured OpenAI model is current")
    return findings


async def run_model_shutdown_checks() -> None:
    """Start-up, then daily, until cancelled (the app's lifespan owns the task)."""
    while True:
        await check_configured_models()
        await asyncio.sleep(CHECK_EVERY_SECONDS)
