"""A small client for the Lab's MCP, for the wisdom tools' commands.

Claude Code itself talks to the MCP through ``.mcp.json``; the commands in this
package (variants, the benchmark, calibration, failures) call the same tools
over the same endpoint with the same variables: ``ALLY_ROLEPLAY_LAB_URL`` and
``ALLY_ROLEPLAY_LAB_KEY`` (a key with write scope for the write tools). Nothing
here runs in the worker.
"""

from __future__ import annotations

import itertools
import json
import os
from typing import Any, Dict, Optional

import httpx

TIMEOUT_S = 60.0


class WisdomError(RuntimeError):
    """The store refused or could not be reached; the message says which."""


class WisdomClient:
    def __init__(
        self,
        url: Optional[str] = None,
        key: Optional[str] = None,
        *,
        transport: Optional[httpx.BaseTransport] = None,
    ) -> None:
        self.url = (
            url if url is not None else os.environ.get("ALLY_ROLEPLAY_LAB_URL", "")
        )
        self.key = (
            key if key is not None else os.environ.get("ALLY_ROLEPLAY_LAB_KEY", "")
        )
        self._ids = itertools.count(1)
        self._transport = transport

    @property
    def configured(self) -> bool:
        return bool(self.url and self.key)

    def call(self, tool: str, arguments: Optional[Dict[str, Any]] = None) -> Any:
        """One tool's answer, parsed from its JSON text. Raises WisdomError on
        a refusal (a read-only key on a write tool) or a transport error."""
        if not self.configured:
            raise WisdomError(
                "Set ALLY_ROLEPLAY_LAB_URL and ALLY_ROLEPLAY_LAB_KEY (Roleplay Lab "
                "tab → Connect Claude Code; a write tool needs a key with write "
                "scope)."
            )
        body = {
            "jsonrpc": "2.0",
            "id": next(self._ids),
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments or {}},
        }
        try:
            with httpx.Client(timeout=TIMEOUT_S, transport=self._transport) as http:
                response = http.post(
                    self.url,
                    json=body,
                    headers={"Authorization": f"Bearer {self.key}"},
                )
        except httpx.HTTPError as error:
            raise WisdomError(f"The Lab's MCP could not be reached: {error}") from error
        try:
            reply = response.json()
        except ValueError as error:
            raise WisdomError(
                f"The Lab's MCP answered {response.status_code}"
            ) from error
        if "error" in reply:
            raise WisdomError(str(reply["error"].get("message", reply["error"])))
        result = reply.get("result") or {}
        text = "".join(
            part.get("text", "")
            for part in result.get("content", [])
            if isinstance(part, dict)
        )
        if result.get("isError"):
            try:
                text = json.loads(text).get("error", text)
            except (ValueError, AttributeError):
                pass
            raise WisdomError(f"{tool}: {text}")
        try:
            return json.loads(text)
        except ValueError:
            return text
