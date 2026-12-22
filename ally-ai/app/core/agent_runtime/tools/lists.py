"""List tools (chunk 6): `find_<list>`, `create_<list>` and `update_<list>`.

ally-be generates each one from a list's definition and sends it in the gateway
block as `{name, description, input_schema, kind}`. Here each definition becomes a
gateway tool at run time: there is no module per list. The input model is built
from the schema (flat: strings, whole numbers and enums, each with an empty
default, as the step schema needs) and cached on the definition's hash, so the
same list gives the same class and the step schema's own cache keeps hitting,
while the cache can't grow without bound.

What the gateway returns becomes passages: a find's records, a write's record, a
refusal's alternatives, numbered after the run's passages and cited like a
document's. They are not searches, and "found nothing new" doesn't apply to them.
"""

from __future__ import annotations

import hashlib
import json
from enum import Enum
from functools import lru_cache
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple, Type

from pydantic import BaseModel, ConfigDict, Field, create_model

from app.core.agent_runtime.tools.base import Tool, ToolContext, ToolResult
from app.core.agent_runtime.tools.confirmed import chosen_records

#: At most this many definitions a run (ally-be caps them too).
MAX_LIST_TOOLS = 12
#: Built input models kept; a bot has at most 12 list tools a run.
_MODEL_CACHE_SIZE = 64

LIST_TOOL_KINDS = ("find", "create", "update")


def _canonical(definition: Mapping[str, Any]) -> str:
    """One definition as text. Not key-sorted: the order of its fields is the order
    ally-be chose (the list's field order), and the model sees them in it."""
    return json.dumps(definition, separators=(",", ":"), ensure_ascii=False)


def definition_key(definition: Mapping[str, Any]) -> str:
    """A hash of one definition: the cache key for its input model."""
    return hashlib.sha256(_canonical(definition).encode()).hexdigest()


def _field_type(name: str, index: int, spec: Mapping[str, Any]) -> Tuple[Any, Any]:
    description = str(spec.get("description") or name)
    values = spec.get("enum")
    if isinstance(values, list) and values:
        members = {f"v{i}": str(value) for i, value in enumerate(values)}
        enum = Enum(f"{name.title().replace('_', '')}{index}", members, type=str)
        default = str(spec.get("default", values[0]))
        return enum, Field(
            enum(default) if default in members.values() else enum(str(values[0])),
            alias=name,
            description=description,
        )
    if spec.get("type") == "integer":
        default = spec.get("default", 0)
        return int, Field(
            int(default) if isinstance(default, (int, float)) else 0,
            alias=name,
            description=description,
        )
    return str, Field(
        str(spec.get("default") or ""), alias=name, description=description
    )


@lru_cache(maxsize=_MODEL_CACHE_SIZE)
def _input_model(key: str, canonical: str) -> Type[BaseModel]:
    definition = json.loads(canonical)
    properties: Dict[str, Any] = (definition.get("input_schema") or {}).get(
        "properties"
    ) or {}
    fields: Dict[str, Any] = {}
    for index, (name, spec) in enumerate(properties.items()):
        # Field keys are any `[a-z0-9_]` slug: one that starts with `_` or a digit
        # isn't a Python name, so each field has a safe name and the key as alias.
        fields[f"f{index}"] = _field_type(name, index, spec or {})
    return create_model(
        f"Input_{definition['name']}",
        __config__=ConfigDict(populate_by_name=True, extra="ignore"),
        **fields,
    )


def input_model_for(definition: Mapping[str, Any]) -> Type[BaseModel]:
    """The definition's input model: one class per distinct definition."""
    canonical = _canonical(definition)
    return _input_model(definition_key(definition), canonical)


def _prepare(args: BaseModel) -> Dict[str, Any]:
    """The body's `input`: the schema's keys, empty values left out."""
    body = args.model_dump(mode="json", by_alias=True)
    return {key: value for key, value in body.items() if value not in ("", None)}


def record_passages(
    raw: Any, first_number: int
) -> Tuple[List[Dict[str, Any]], List[int]]:
    """ally-be's record passages as the run's passages, numbered from
    `first_number`: the list as the title, the record's title as the section, its
    id as the chunk id. Cited like a document passage, with `record_id` set."""
    passages: List[Dict[str, Any]] = []
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict) or not item.get("record_id"):
            continue
        passages.append(
            {
                "chunk_id": str(item["record_id"]),
                "record_id": str(item["record_id"]),
                "document_id": "",
                "document_title": str(item.get("list") or ""),
                "section_path": str(item.get("record_title") or ""),
                "page_from": 0,
                "page_to": 0,
                "source_url": "",
                "similarity": 0.0,
                "text": str(item.get("text") or ""),
            }
        )
    numbers = list(range(first_number, first_number + len(passages)))
    return passages, numbers


def list_tool(definition: Mapping[str, Any]) -> Tool:
    """One definition as a gateway tool."""
    name = str(definition["name"])
    kind = str(definition.get("kind") or "find")
    properties: Dict[str, Any] = (definition.get("input_schema") or {}).get(
        "properties"
    ) or {}

    async def handler(args: BaseModel, ctx: ToolContext) -> ToolResult:
        # A create or update is checked in ally-be's gateway (chunk H1 Part B): it
        # writes only after the person said yes, in a later turn, to a question that
        # named exactly this entry; otherwise it answers `needs_confirmation` with the
        # question to ask. No check here can let a write through, so none is done.
        body = _prepare(args)
        if kind == "create":
            # FX20 K (TR-1): the option the person tapped or said yes to is the
            # entry, when the model left its link empty.
            body.update(
                chosen_records(properties, body, ctx.passages, ctx.messages, ctx.today)
            )
        if ctx.gateway is None or ctx.run_id is None or ctx.step is None:
            outcome: Dict[str, Any] = {"ok": False, "error": "no_gateway"}
        else:
            outcome = await ctx.gateway.call(
                name, run_id=ctx.run_id, step=ctx.step, input=body
            )
        ok = bool(outcome.get("ok"))
        result = (
            outcome.get("result") if isinstance(outcome.get("result"), dict) else {}
        )
        passages, added = record_passages(result.get("passages"), len(ctx.passages) + 1)
        record: Dict[str, Any] = {
            "tool": name,
            "kind": "gateway",
            "list_kind": kind,
            "ok": ok,
            "added": added,
        }
        if ok and kind == "find":
            if isinstance(result.get("total"), int):
                record["total"] = result["total"]
            # RX1 I1, I3: what an empty look means (`empty_finds`). It asked about a
            # time; it read only the person's own entries; the list has nothing on it.
            if any(
                key.endswith(_TIME_FILTERS) for key in _prepare(args) if key != "sort"
            ):
                record["timed"] = True
            for fact in ("own", "list_empty", "without_words"):
                if result.get(fact) is True:
                    record[fact] = True
            if result.get("nearest") in (True, "other_details"):
                # Nothing at the time asked for: these are the nearest (chunk 8a),
                # or the nearest by time alone when nothing then fits the other details.
                record["nearest"] = result["nearest"]
            aggregate = result.get("aggregate")
            if isinstance(aggregate, dict) and "value" in aggregate:
                record["aggregate"] = {
                    "kind": str(aggregate.get("kind") or ""),
                    "value": aggregate.get("value"),
                }
        if not ok:
            record["error"] = str(outcome.get("error") or "failed")
            message = result.get("message")
            if isinstance(message, str) and message:
                # A refusal from the list's rules: copy deck §26, plain words.
                record["message"] = message[:300]
            questions = result.get("questions")
            if record["error"] == "needs_confirmation" and isinstance(questions, dict):
                # The gateway's question before a write (chunk H1): the run's reply.
                record["questions"] = {
                    k: str(v)[:400] for k, v in questions.items() if k in ("en", "hi")
                }
        summary = (
            f"{name}: ok, {len(added)} record" + ("" if len(added) == 1 else "s")
            if ok
            else f"{name}: error {record['error']}"
        )
        return ToolResult(passages=passages, summary=summary, record=record)

    return Tool(
        name=name,
        description=str(definition.get("description") or ""),
        input_model=input_model_for(definition),
        risk="low" if kind == "find" else "medium",
        handler=handler,
        kind="gateway",
    )


@lru_cache(maxsize=_MODEL_CACHE_SIZE)
def _tool(key: str, canonical: str) -> Tool:
    return list_tool(json.loads(canonical))


def list_tools(definitions: Optional[List[Mapping[str, Any]]]) -> List[Tool]:
    """The run's list tools, in the order ally-be sent them."""
    tools: List[Tool] = []
    for definition in (definitions or [])[:MAX_LIST_TOOLS]:
        tools.append(_tool(definition_key(definition), _canonical(definition)))
    return tools


#: A find's time filters (ally-be `findSchema`): exactly, from and up to.
_TIME_FILTERS = ("_at", "_from", "_to")


def _booked_from(definitions: Optional[List[Mapping[str, Any]]]) -> List[str]:
    """RX1 I1: the finds of the lists people book from (Free times): each booking
    create's dated relation, as `find_<list>`, when the run offers that find."""
    offered = {str((d or {}).get("name") or "") for d in definitions or []}
    out: List[str] = []
    for d in definitions or []:
        if (d or {}).get("kind") != "create" or d.get("playbook") != "booking":
            continue
        properties = (d.get("input_schema") or {}).get("properties") or {}
        for prop in properties.values():
            target = (prop or {}).get("relation")
            name = f"find_{target}"
            if target and prop.get("dated") and name in offered and name not in out:
                out.append(name)
    return out


def empty_finds(
    calls: Sequence[Mapping[str, Any]],
    definitions: Optional[List[Mapping[str, Any]]],
) -> Tuple[bool, str, bool]:
    """What this run's finds that found nothing mean (RX1 I1, I3): whether one of
    them is itself the answer; the find of the list people book from that it never
    called, when the answer needed it; and whether every find it made found nothing.

    An empty find is the answer when it looked at a time ("nothing's free on
    Thursday evening"), or came back with the nearest instead, on a list with
    entries; or when it read the person's own entries ("you have no bookings").
    An empty look at the list people book from (Free times) is the answer too:
    nothing is free. It isn't when it looked by words, or the list has nothing on
    it: the agent
    searches its information first. And "nothing is free" after looking only in
    Booked sessions isn't, while Free times was never looked at."""
    finds = [c for c in calls if c.get("list_kind") == "find" and c.get("ok")]
    empty = [
        c
        for c in finds
        if c.get("nearest") or not (c.get("added") or c.get("aggregate"))
    ]
    if not empty:
        return False, "", False
    called = {str(c.get("tool") or "") for c in finds}
    sources = _booked_from(definitions)
    missed = next((n for n in sources if n not in called), "")

    def answers(call: Mapping[str, Any]) -> bool:
        if call.get("nearest"):
            return True
        if call.get("list_empty"):
            return False
        if call.get("own"):
            return not missed
        return bool(call.get("timed")) or call.get("tool") in sources

    found_nothing = any(answers(c) for c in empty)
    return found_nothing, "" if found_nothing else missed, len(empty) == len(finds)


def offers_create(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run can book or add something: any create tool."""
    return any((d or {}).get("kind") == "create" for d in definitions or [])


def may_book(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run may book (FX1 N12): a create tool on a list that isn't only
    for taking details or applications. A create on Callback requests, Leads,
    Applications or Questions for the team saves an entry; it doesn't book a place.
    A create with no playbook (an older request) still counts, as before."""

    def books(d: Mapping[str, Any]) -> bool:
        if d.get("kind") != "create":
            return False
        if d.get("playbook") == "booking":
            return True
        if d.get("playbook") in ("details", "orders"):
            return False
        return not (d.get("takes_details") or d.get("passes_on"))

    return any(books(d or {}) for d in definitions or [])


def offers_change(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run can change or withdraw an entry (TF1 round 2, Sahyog N-8):
    any update tool, which ally-be sends only when the list's Change ability allows."""
    return any((d or {}).get("kind") == "update" for d in definitions or [])


def books_into(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run has a list it books into (Q4 H9): a create tool whose list's
    playbook is booking (Slots and Appointments, Classes, Tables, Events)."""
    return any(
        (d or {}).get("kind") == "create" and (d or {}).get("playbook") == "booking"
        for d in definitions or []
    )


def unread_finds(
    calls: Sequence[Mapping[str, Any]],
    definitions: Optional[List[Mapping[str, Any]]],
) -> List[str]:
    """FX15 B-C1: the finds this run offers on lists of what the bot has (Events,
    Courses, Free times) that it never called. Not the person's own records (orders,
    details): those answer "my booking", never "what's on"."""
    called = {str(c.get("tool") or "") for c in calls if c.get("list_kind") == "find"}
    # What's already booked (Registrations, Booked sessions) isn't what's on.
    booked = {
        (d or {}).get("list_name")
        for d in definitions or []
        if (d or {}).get("kind") == "create" and d.get("playbook") == "booking"
    }
    return [
        str(d.get("name"))
        for d in definitions or []
        if (d or {}).get("kind") == "find"
        and d.get("playbook") not in ("orders", "details")
        and d.get("name")
        and str(d.get("name")) not in called
        and d.get("list_name") not in booked
    ]


def looks_up_records(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run can look up the person's own records (Q4 H8): a find tool on
    an orders or details list (orders, applications, tickets, callbacks)."""
    return any(
        (d or {}).get("kind") == "find"
        and (d or {}).get("playbook") in ("orders", "details")
        for d in definitions or []
    )


def takes_details(definitions: Optional[List[Mapping[str, Any]]]) -> bool:
    """Whether this run can save the person's details for the team (chunk 6b): a
    create tool on a list with a person or phone field (Leads, Callback requests),
    which ally-be marks `takes_details`."""
    return any(
        (d or {}).get("kind") == "create" and (d or {}).get("takes_details")
        for d in definitions or []
    )
