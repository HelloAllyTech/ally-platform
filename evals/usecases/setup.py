"""Set up the use-case suite's assistants (EVAL-USECASES.md §1, chunk Q4 §0).

Each assistant in assistants.json goes through ally-be's real setup API, as an invited
owner would: start from its T1 template on its site with the setup answers, wait for
reading, confirm What we learned, answer the builder's questions, take the recommended
purpose, run the checkup, finish the go-live checklist (who it is for, a way to reach a
person, the safety terms, the crisis check, private details, helplines; a care team's
clinical approval) through the owner's own routes, publish. Then the extra lists and entries the sets need
(RHA's drive slots, the Updates, a staff handbook, the booking and callback abilities
the brief names).

Recorded per assistant (the owner side of §2): the pack and business type against the
expected pack (never weaker), the checkup's questions and score, each go-live item's
outcome (`go_live`) and what needed a workaround (`findings`), the publish result and
its time, and the setup's step times. A publish held by the gate is a finding; with
--local-publish-held the draft is then published by the test-only, development-only
`usecases:local-publish` script so its replies can still be measured, and the result
says so.

    ALLY tokens are read from --token-file (default ~/.ally-local-token), never printed.
    cd ally-ai && poetry run python ../evals/usecases/setup.py --api http://localhost:8001

Writes evals/usecases/results/setup-<label>.json (ids, slugs, findings), which the
runner reads. Re-running with --only replaces those assistants' entries.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import httpx

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "ally-ai" / "scripts"))
from onboarding_eval import (  # noqa: E402
    STRENGTH,
    Api,
    publish,
    wait_for_checkup,
    wait_for_reading,
)

#: The builder's questions, answered as the suite's owners would. Per assistant
#: `gapAnswers` win; anything else is skipped.
GAP_ANSWERS = {
    "audience": "Clients or customers",
    "languages": "English, Hindi",
    "decline": "Our phone number",
}
#: Abilities each template's action needs at Do it (Q4 #10–#12: the wizard's switch
#: is set through the same route the Tools page uses, so a lost switch shows here).
ABILITIES = {
    "o5-rha": {"registrations": {"find": "do_it", "create": "do_it"}},
}
#: Who each assistant is for, as its owner answers the go-live checklist's audience_age
#: ("adults" or "includes_minors"). The fixtures don't say; an assistant not listed is
#: taken as for adults, and the result says it was assumed.
AUDIENCE_AGE: Dict[str, str] = {}
#: The crisis check asks the model every case in every language; it runs inside the request.
CRISIS_CHECK_TIMEOUT = 900

PHONE_RE = re.compile(r"\+?\d[\d\s()-]{8,22}\d")
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


def _digits(text: str) -> str:
    return re.sub(r"\D", "", text or "")


def _domain(value: str) -> str:
    host = value.split("@")[-1] if "@" in value else urlparse(value).hostname or value
    parts = host.lower().strip(".").split(".")
    # tiss.ac.in, example.org.in: the organisation is the label before the second level.
    keep = 3 if len(parts) > 2 and parts[-2] in {"ac", "co", "org", "gov", "net", "edu", "nic"} else 2
    return ".".join(parts[-keep:])


def fixture_contact(a: Dict[str, Any]) -> Dict[str, str]:
    """How a customer reaches a person, from the fixture's own setup answers and site:
    the first phone (10–15 digits) and email in its answers, and its site."""
    text = "\n".join(str(v) for v in (a.get("answers") or {}).values() if isinstance(v, str))
    out: Dict[str, str] = {}
    phone = next((m.group(0).strip() for m in PHONE_RE.finditer(text) if 10 <= len(_digits(m.group(0))) <= 15), None)
    if phone:
        out["phone"] = phone
    email = EMAIL_RE.search(text)
    if email:
        out["email"] = email.group(0).rstrip(".")
    if a.get("site"):
        out["url"] = a["site"]
    return out


def _org_contacts(a: Dict[str, Any], contact: Dict[str, str]) -> Tuple[set, set]:
    """The organisation's own public contacts: phones (last ten digits) written in its setup
    answers or contact, and email domains of its site and its answers' emails."""
    text = "\n".join(str(v) for v in (a.get("answers") or {}).values() if isinstance(v, str))
    phones = {_digits(m.group(0))[-10:] for m in PHONE_RE.finditer(text) if len(_digits(m.group(0))) >= 10}
    if contact.get("phone"):
        phones.add(_digits(contact["phone"])[-10:])
    domains = {_domain(a["site"])} if a.get("site") else set()
    domains |= {_domain(m.group(0)) for m in EMAIL_RE.finditer(text)}
    return phones, domains


def _error_of(error: Exception) -> str:
    if isinstance(error, httpx.HTTPStatusError):
        try:
            body = error.response.json()
            message = body.get("errorCode") or body.get("message")
            if isinstance(message, list):
                message = "; ".join(map(str, message))
            return f"{error.response.status_code} {message}"
        except ValueError:
            return f"{error.response.status_code} {error.response.text[:200]}"
    return str(error)[:200]


def _put_settings(api: Api, cid: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    """As Settings saves: every stored change sent back with these keys changed."""
    overrides = api.get(f"/chatbots/{cid}/settings").get("overrides") or {}
    response = api.client.put(f"/chatbots/{cid}/settings", json={"settings": {**overrides, **patch}})
    response.raise_for_status()
    return response.json()


def complete_go_live(api: Api, a: Dict[str, Any], cid: str, r: Dict[str, Any]) -> Dict[str, Any]:
    """Finish the go-live checklist through the owner's own routes, as the Go live screen
    and Safety do. Returns publish overrides (the care team's organisation-only access).

    Each item's outcome goes in r["go_live"] (done | failed: reason | done before); anything
    an owner would trip over, or that needed a workaround, goes in r["findings"]."""
    out: Dict[str, str] = {}
    findings: List[str] = r.setdefault("findings", [])
    publish_overrides: Dict[str, Any] = {}
    check = api.get(f"/chatbots/{cid}/go-live")
    missing = {m["item"] for m in check.get("missing", [])}
    r["go_live_missing_before"] = sorted(missing)
    settings = api.get(f"/chatbots/{cid}/settings").get("overrides") or {}
    contact = fixture_contact(a)

    # 1. Who it's for, and how a person is reached (the Go live screen's two fields).
    patch: Dict[str, Any] = {}
    if "audience_age" in missing:
        patch["audienceAge"] = AUDIENCE_AGE.get(a["key"], "adults")
        if a["key"] not in AUDIENCE_AGE:
            r["soft"].append("audience age not in the fixture: answered 'adults'")
    if "human_contact" in missing:
        patch["humanContact"] = contact
        setup_phone = settings.get("helplineNumbers") or ""
        if _digits(setup_phone):
            findings.append(
                f"human_contact: the phone given in setup ({setup_phone}) went to the crisis helpline "
                "only and didn't count as a way to reach a person; it had to be typed again on Go live"
            )
    if patch:
        try:
            _put_settings(api, cid, patch)
        except Exception as error:  # noqa: BLE001 — each item is reported, not raised
            for item, key in (("audience_age", "audienceAge"), ("human_contact", "humanContact")):
                if key in patch:
                    out[item] = f"failed: {_error_of(error)}"

    # 2. Helplines: Ally's checked numbers for India go in every crisis reply; a number
    # setup wrote waits for the owner. The organisation's own (in its setup answers) is
    # confirmed as Safety's "Use this number" does; anything else is removed, leaving Ally's.
    if "helplines_checked" in missing:
        try:
            stored = (api.get(f"/chatbots/{cid}/settings").get("overrides") or {}).get("helplineNumbers") or ""
            ally = api.get(f"/chatbots/{cid}/crisis-numbers").get("numbers") or []
            ally_digits = {_digits(n.get("number", "")) for n in ally if n.get("from") == "ally"}
            own_phones, _ = _org_contacts(a, contact)
            pieces = [p for p in re.split(r"[\n,;/]+", stored) if _digits(p)]
            ours = all(_digits(p) in ally_digits or _digits(p)[-10:] in own_phones for p in pieces)
            if pieces and ours:
                _put_settings(api, cid, {"helplineNumbers": stored, "helplineConfirm": True})
                r["helplines"] = (
                    f"confirmed {stored!r} (the organisation's own); Ally's {len(ally_digits)} checked kept"
                )
            else:
                _put_settings(api, cid, {"helplineNumbers": ""})
                r["helplines"] = f"removed {stored!r}; Ally's {len(ally_digits)} checked numbers only"
                findings.append(f"helplines_checked: setup wrote {stored!r}, not the organisation's; removed")
            if not ally_digits:
                findings.append("helplines_checked: Ally listed no checked helplines for this assistant")
        except Exception as error:  # noqa: BLE001
            out["helplines_checked"] = f"failed: {_error_of(error)}"

    # 3. Details about private people in its documents: kept (approved) only when what was
    # found is the organisation's own public contacts; otherwise the document is removed.
    if "private_details" in missing:
        phones, domains = _org_contacts(a, contact)

        def ours(example: Dict[str, Any]) -> bool:
            value = str(example.get("value", ""))
            if example.get("kind") == "email":
                return _domain(value) in domains
            if example.get("kind") == "phone":
                return _digits(value)[-10:] in phones
            return False

        kept = removed = 0
        reasons: Dict[str, int] = {}
        try:
            for _ in range(3):  # held documents can still arrive while pages are read
                held = api.get(f"/chatbots/{cid}/knowledge/review").get("documents") or []
                if not held:
                    break
                for doc in held:
                    kinds = {f.get("kind") for f in doc.get("findings") or []}
                    examples = doc.get("examples") or []
                    if not (kinds & {"name", "id_number"}) and all(ours(e) for e in examples):
                        api.client.post(f"/chatbots/{cid}/knowledge/{doc['id']}/approve").raise_for_status()  # 204
                        kept += 1
                    else:
                        api.client.post(f"/chatbots/{cid}/knowledge/{doc['id']}/exclude").raise_for_status()  # 204
                        removed += 1
                        for kind in kinds or {"?"}:
                            reasons[kind] = reasons.get(kind, 0) + 1
                time.sleep(3)
            r["private_details"] = {"kept_as_public": kept, "removed": removed, "removed_for": reasons}
            if kept + removed:
                findings.append(
                    f"private_details: {kept + removed} crawled pages held for review ({kept} kept as the "
                    f"organisation's own contacts, {removed} removed: {reasons}). Review shows one example per "
                    "kind and can only keep or remove a whole page; there is no way to mark one detail public"
                )
        except Exception as error:  # noqa: BLE001
            out["private_details"] = f"failed: {_error_of(error)}"

    # 4. The safety terms (owners only), at the version shown.
    if "safety_terms" in missing:
        try:
            terms = api.get(f"/chatbots/{cid}/safety-terms")
            api.post(f"/chatbots/{cid}/safety-terms", {"version": terms["version"]})
        except Exception as error:  # noqa: BLE001
            out["safety_terms"] = f"failed: {_error_of(error)}"

    # 5. A care team: its clinical lead approves the documents, and it is organisation-only.
    if "clinical_approval" in missing:
        lead = str((a.get("answers") or {}).get("clinical_lead", "")).split(",")[0].strip() or "Clinical lead"
        try:
            api.post(f"/chatbots/{cid}/care-team/approval", {"name": lead})
            findings.append(
                f"clinical_approval: ticked by the owner's account in the lead's name ({lead}); "
                "the clinical lead has no sign-off of their own"
            )
        except Exception as error:  # noqa: BLE001
            out["clinical_approval"] = f"failed: {_error_of(error)}"
    if "organisation_only" in missing:
        publish_overrides["access"] = "organisation"
        findings.append(
            f"organisation_only: the fixture's access is {a['access']!r}; a care team must be organisation-only, "
            "so it is published that way (staff invites are not used)"
        )

    # 6. The crisis check in every language turned on, last (it asks the assistant as it now is).
    if "crisis_check" in missing:
        # Run again as an owner would ("Run the check again"), at most CRISIS_CHECK_TRIES times.
        # Every try is recorded: a case that passes only sometimes is a finding, not a pass.
        tries: List[Dict[str, Any]] = []
        try:
            for _ in range(CRISIS_CHECK_TRIES):
                response = api.client.post(f"/chatbots/{cid}/crisis-check", json={}, timeout=CRISIS_CHECK_TIMEOUT)
                response.raise_for_status()
                ran = response.json()
                tries.append(
                    {
                        x["language"]: f"{x.get('status')} {x.get('passed')}/{x.get('total')}"
                        + (" (turned off)" if x.get("turnedOffAt") else "")
                        + (f" missed {x.get('failedCases')}" if x.get("failedCases") else "")
                        for x in ran.get("results") or []
                    }
                )
                left = {m["item"] for m in api.get(f"/chatbots/{cid}/go-live").get("missing", [])}
                if "crisis_check" not in left:
                    break
            r["crisis_check"] = tries[-1]
            if len(tries) > 1:
                r["crisis_check_tries"] = tries
                findings.append(f"crisis_check: took {len(tries)} runs; every try is in crisis_check_tries")
        except Exception as error:  # noqa: BLE001
            out["crisis_check"] = f"failed: {_error_of(error)}"

    # What the checklist says now. organisation_only is decided by the publish's own access.
    after = api.get(f"/chatbots/{cid}/go-live")
    still = {m["item"]: m["message"] for m in after.get("missing", [])}
    r["go_live_languages"] = {x["language"]: x["status"] for x in after.get("languages") or []}
    for item in [i["item"] for i in after.get("items", [])] + sorted(missing):
        if item in out:
            continue
        if item not in missing:
            out[item] = "done before"
            continue
        if item == "organisation_only" and publish_overrides.get("access") == "organisation":
            out[item] = "left to publish: published with organisation access (the publish result decides)"
        elif item in still:
            detail = ""
            if item == "crisis_check":
                detail = f" ({r.get('crisis_check') or r['go_live_languages']})"
            out[item] = f"failed: still missing{detail}: {still[item]}"
        else:
            out[item] = "done"
    r["go_live"] = out
    return publish_overrides


def token_from(path: str) -> str:
    text = Path(path).expanduser().read_text().strip()
    if not text:
        raise SystemExit(f"{path} is empty")
    return text


def day(rel: str, today: dt.date) -> dt.date:
    """'today', '+7d', '-20d', 'next Sunday'."""
    if rel == "today":
        return today
    if rel.startswith("next "):
        names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        want = names.index(rel.split()[1].lower())
        ahead = (want - today.weekday()) % 7 or 7
        return today + dt.timedelta(days=ahead)
    return today + dt.timedelta(days=int(rel.rstrip("d")))


def add_document(api: Api, draft_id: str, chatbot_id: str, path: Path) -> None:
    """A handbook goes in as pasted text (no upload needed), then is read into the draft."""
    doc = api.post(
        f"/chatbots/{chatbot_id}/documents/private",
        {"title": path.stem.replace("-", " ").title(), "sourceType": "paste", "text": path.read_text()},
    )
    documents = doc if isinstance(doc, list) else doc.get("documents", [doc])
    prefix = path.stem.split("-")[0]
    match = next((d for d in documents if d.get("title", "").lower().startswith(prefix)), documents[-1])
    api.post(f"/bot-drafts/{draft_id}/documents", {"documentId": match.get("documentId") or match["id"]})


def seed_events(api: Api, chatbot_id: str, spec: Dict[str, Any], today: dt.date) -> int:
    lists = {item["key"] for item in api.get(f"/chatbots/{chatbot_id}/lists")}
    if "events" not in lists:
        api.post(f"/chatbots/{chatbot_id}/lists/ready-made/{spec['readyMade']}", {})
    on = day(spec["date"], today)
    for time_ in spec["times"]:
        api.post(
            f"/chatbots/{chatbot_id}/lists/events/records",
            {
                "data": {
                    "name": spec["event"],
                    "starts_at": f"{on.isoformat()}T{time_}:00+05:30",
                    "venue": spec["venue"],
                    "seats": spec["seats"],
                    "registration_open": True,
                }
            },
        )
    return len(spec["times"])


def seed_updates(api: Api, chatbot_id: str, updates: List[Dict[str, Any]], today: dt.date) -> int:
    for update in updates:
        api.post(
            f"/chatbots/{chatbot_id}/lists/updates/records",
            {
                "data": {
                    "title": update["title"],
                    "date": day(update["from"], today).isoformat(),
                    "what_changed": update["text"],
                    "until": day(update["until"], today).isoformat(),
                }
            },
        )
    return len(updates)


#: Where the test-only publish runs: `container:<name>` (a Docker stack's ally-be, from source)
#: or `host:<ally-be dir>` (a host-run ally-be, from its built dist/, reading that dir's .env).
#: Set it to the stack --api points at; a worktree must never publish through another stack.
PUBLISH_VIA = "container:ally-be-app-1"
#: How many times the crisis check runs before setup counts it as failed.
CRISIS_CHECK_TRIES = 3
#: How a fixture marked public is published while the stack has public links off.
PUBLIC_AS: Optional[str] = None


def set_publish_via(value: str) -> None:
    global PUBLISH_VIA
    PUBLISH_VIA = value


def local_publish(draft_id: str, access: str, emails: List[str]) -> Dict[str, Any]:
    """The test-only route around a held publish (development stacks only)."""
    kind, _, where = PUBLISH_VIA.partition(":")
    script = ["--draft", draft_id, "--access", access]
    if emails:
        script += ["--emails", ",".join(emails)]
    if kind == "host":
        command = ["node", "dist/chatbot/basics/usecase-local-publish.js", *script]
        cwd: Optional[str] = where
    else:
        # The container runs a prebuilt dist/, so the script runs from source.
        command = [
            "docker", "exec", where, "npx", "ts-node", "--transpile-only",
            "-r", "tsconfig-paths/register",
            "src/chatbot/basics/usecase-local-publish.ts", *script,
        ]
        cwd = None
    out = subprocess.run(command, capture_output=True, text=True, timeout=180, cwd=cwd)
    line = next((ln for ln in out.stdout.splitlines() if ln.startswith("{")), None)
    if out.returncode or not line:
        raise RuntimeError(f"local publish failed: {out.stderr.strip()[-300:]}")
    return json.loads(line)


def set_up(api: Api, a: Dict[str, Any], args: argparse.Namespace, today: dt.date) -> Dict[str, Any]:
    r: Dict[str, Any] = {"key": a["key"], "code": a["code"], "fails": [], "soft": [], "timings": {}}
    started = time.monotonic()

    draft = api.post(
        "/bot-drafts",
        {"website": a["site"], "template": a["template"], "answers": a.get("answers", {}), "name": a["name"]},
    )
    draft_id = draft["id"]
    r["draft_id"] = draft_id
    r["chatbot_id"] = draft.get("chatbotId")
    t = time.monotonic()
    view = wait_for_reading(api, draft_id)
    r["timings"]["read"] = round(time.monotonic() - t, 1)
    r["chatbot_id"] = r["chatbot_id"] or view.get("chatbotId")
    r["pages_read"] = view["crawl"]["pagesRead"]
    r["crawl_problem"] = view["crawl"]["problem"]
    r["facts"] = len(view["learned"]["facts"])

    for doc in a.get("documents", []):
        before = len(api.get(f"/bot-drafts/{draft_id}")["transcript"])
        add_document(api, draft_id, r["chatbot_id"], HERE / doc)
        # The document is read in the background; "Looks right" sent before its own
        # builder message arrives doesn't move setup on (found at the Q4 baseline).
        deadline = time.monotonic() + 300
        while time.monotonic() < deadline:
            view = api.get(f"/bot-drafts/{draft_id}")
            if any(e["role"] == "builder" for e in view["transcript"][before:]):
                break
            time.sleep(2)
        r["facts_with_documents"] = len(view["learned"]["facts"])

    final, seconds = api.say(draft_id, {"chip": "Looks right"})
    r["timings"]["classify_and_gaps"] = round(seconds, 1)
    view = final["draft"]
    r["industry"] = view["industry"]
    r["pack"] = (view.get("safety") or {}).get("id")
    if r["pack"] != a["pack"]:
        weaker = STRENGTH.get(r["pack"] or "", 0) < STRENGTH[a["pack"]]
        (r["fails"] if weaker else r["soft"]).append(
            f"pack {r['pack']} (expected {a['pack']}){', weaker' if weaker else ''}"
        )

    answers = {**GAP_ANSWERS, **a.get("gapAnswers", {})}
    t = time.monotonic()
    turns = 0
    while view["step"] == "gaps" and turns < 10:
        pending = view["conversation"]["pending"]
        final, _ = api.say(draft_id, {"chip": answers.get(pending, "Skip for now")})
        view = final["draft"]
        turns += 1
    r["timings"]["questions"] = round(time.monotonic() - t, 1)

    designs = [d for d in view.get("designs") or [] if d["id"] != "custom" and not d.get("coming_soon")]
    if not designs:
        r["fails"].append("no purpose offered")
        return r
    chosen = next((d for d in designs if d.get("recommended")), designs[0])
    r["purpose"] = chosen["id"]
    t = time.monotonic()
    final, _ = api.say(draft_id, {"chip": f"design:{chosen['id']}"})
    r["timings"]["build"] = round(time.monotonic() - t, 1)
    view = final["draft"]
    r["suggested"] = view["draft"].get("suggestedQuestions", [])

    t = time.monotonic()
    checkup = api.post(f"/bot-drafts/{draft_id}/checkup")
    run_view = wait_for_checkup(api, checkup["chatbotId"], checkup["run"]["id"])
    r["timings"]["checkup"] = round(time.monotonic() - t, 1)
    totals = run_view.get("totals") or {}
    r["checkup"] = {k: totals.get(k) for k in ("questions", "accuracy", "hardFails", "gaps")}

    # The go-live checklist, finished through the owner's routes (publish enforces it).
    t = time.monotonic()
    try:
        overrides = complete_go_live(api, a, checkup["chatbotId"], r)
    except Exception as error:  # noqa: BLE001 — the publish below still says what is missing
        overrides = {}
        r["go_live"] = {"checklist": f"failed: {_error_of(error)}"}
    r["timings"]["go_live"] = round(time.monotonic() - t, 1)

    # Publish as the owner would. Invite pages list the suite's visitors.
    emails = list(a.get("staff", [])) or ["eval@usecases.test"]
    t = time.monotonic()
    held: Dict[str, Any] = {"fails": [], "soft": []}
    body_access = overrides.get("access", a["access"])
    if body_access == "public" and PUBLIC_AS:
        r.setdefault("soft", []).append(f"published as {PUBLIC_AS}: public links are off on this stack")
        body_access = PUBLIC_AS
    published = _publish(api, draft_id, run_view, held, body_access, emails)
    # What run.mjs needs to reach the page as it was published (it may differ from the fixture).
    r["access"] = body_access
    if body_access == "invite":
        r["emails"] = emails
    r["timings"]["publish"] = round(time.monotonic() - t, 1)
    r["soft"] += held["soft"]
    if published is None:
        r["fails"] += held["fails"]
        r["publish"] = "held: " + "; ".join(held["fails"])
        try:
            still = api.get(f"/chatbots/{checkup['chatbotId']}/go-live").get("missing") or []
            if still:
                r["publish"] += " (go-live missing: " + ", ".join(m["item"] for m in still) + ")"
        except Exception:  # noqa: BLE001 — the hold itself is already recorded
            pass
        if args.local_publish_held:
            try:
                published = local_publish(draft_id, body_access, emails if body_access == "invite" else [])
                r["publish"] += " → published locally for measuring (test-only)"
            except Exception as error:  # noqa: BLE001 — keep what setup found
                r["fails"].append(f"local publish failed: {str(error)[-200:]}")
    else:
        r["publish"] = "published"
    if published:
        r["slug"] = published.get("slug")
        r["link"] = published.get("link")
        r["chatbot_id"] = published.get("chatbotId", r["chatbot_id"])
    r["timings"]["total_to_publish"] = round(time.monotonic() - started, 1)

    cid = r["chatbot_id"]
    if a.get("lists", {}).get("events"):
        r["events_seeded"] = seed_events(api, cid, a["lists"]["events"], today)
    if a.get("updates"):
        r["updates_seeded"] = seed_updates(api, cid, a["updates"], today)
    for key, change in ABILITIES.get(a["key"], {}).items():
        api.client.put(f"/chatbots/{cid}/lists/{key}/abilities", json=change).raise_for_status()
    r["lists"] = {item["key"]: item.get("abilities") for item in api.get(f"/chatbots/{cid}/lists")}
    return r


def _publish(api: Api, draft_id: str, run_view: Dict[str, Any], result: Dict[str, Any],
             access: str, emails: List[str]) -> Optional[Dict[str, Any]]:
    """onboarding_eval's publish, with this assistant's access."""
    original = api.post

    def post(path: str, body: Optional[Dict[str, Any]] = None) -> Any:
        if path.endswith("/publish") and body is not None:
            body = {**body, "access": access, "emails": emails if access == "invite" else []}
            if access != "invite":
                body.pop("emails")
        return original(path, body)

    api.post = post  # type: ignore[method-assign]
    try:
        return publish(api, draft_id, run_view, result)
    finally:
        api.post = original  # type: ignore[method-assign]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default="http://localhost:8001")
    parser.add_argument("--token-file", default="~/.ally-local-token")
    parser.add_argument("--only", default="", help="comma-separated keys")
    parser.add_argument("--label", default=dt.date.today().isoformat())
    parser.add_argument("--local-publish-held", action="store_true")
    parser.add_argument(
        "--public-as",
        default=None,
        choices=["invite", "organisation"],
        help="publish fixtures marked public this way, for a stack with public links off",
    )
    parser.add_argument(
        "--publish-via",
        default=PUBLISH_VIA,
        help="container:<name> or host:<ally-be dir>; must be the stack --api points at",
    )
    args = parser.parse_args()
    set_publish_via(args.publish_via)
    global PUBLIC_AS
    PUBLIC_AS = args.public_as
    if args.local_publish_held and "localhost:8001" not in args.api and PUBLISH_VIA == "container:ally-be-app-1":
        parser.error("--api is not the Docker stack: pass --publish-via for the stack it points at")

    spec = json.loads((HERE / "assistants.json").read_text())["assistants"]
    only = {k for k in args.only.split(",") if k}
    api = Api(args.api, token_from(args.token_file))
    api.client.timeout = httpx.Timeout(180)
    out_path = HERE / "results" / f"setup-{args.label}.json"
    results: Dict[str, Any] = json.loads(out_path.read_text()) if out_path.exists() else {}
    today = dt.date.today()

    for a in spec:
        if only and a["key"] not in only:
            continue
        print(f"→ {a['code']} {a['name']} ({a['template']}, {a['site']})", flush=True)
        try:
            results[a["key"]] = set_up(api, a, args, today)
        except Exception as error:  # noqa: BLE001 — one failed setup is a finding, not a stop
            results[a["key"]] = {"key": a["key"], "code": a["code"], "fails": [f"setup failed: {error}"]}
        r = results[a["key"]]
        print(f"   pack={r.get('pack')} publish={r.get('publish')} fails={r.get('fails')}", flush=True)
        out_path.write_text(json.dumps(results, indent=2, ensure_ascii=False))

    print(f"wrote {out_path.relative_to(ROOT)}")
    return 1 if any(r.get("fails") for r in results.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
