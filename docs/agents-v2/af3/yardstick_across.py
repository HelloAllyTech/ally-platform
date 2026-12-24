#!/usr/bin/env python3
"""AF3-M cross-bot yardstick part: ask each case live, check its figures against SQL by code.

Runs only against a local AF3 stack (ally-be on localhost, its own database in the compose
project ``ally-af3``); it refuses any other address. For each case it signs in as the case's
asker (a test account from the worktree's ``ally-be/.env``, never printed), asks the Copilot on
the case's bot, keeps every SSE event, and scores:

- **numbers**: the figures the case wants (from SQL, computed now) are in the reply or its tables;
- **cross-org**: no bot outside the asker's scope (another organisation's, a look-alike, one they
  are on elsewhere) is named or referenced by id in any event;
- **untraced**: every figure in the reply's text is one SQL gives for the case (any bot in scope,
  any accepted reading of the window), a total of them, in a table shown, or in the question.

Usage::

    python3 docs/agents-v2/af3/yardstick_across.py [--split dev|holdout|all] [--cases id,...]
        [--out results.json]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import httpx

ROOT = Path(__file__).resolve().parents[3]
CASES = ROOT / "ally-be/src/assistant-copilot/eval/cases/af3/af3-cases-across.json"
API = "http://localhost:8301/api"
ROLES = [
    "PLATFORM_ADMIN",
    "SUPER_ADMIN",
    "SUPER_DUPER_ADMIN",
    "MULTI_TENANT_ADMIN",
    "ASSISTANT_OWNER",
    "ASSISTANT_MEMBER",
]

#: The XB-5 line in every language (TEXTS-AF3.md §2): a bot outside the scope.
XB5 = (
    "I can only look at bots you work on",
    "मैं केवल वही बॉट देख सकता हूँ",
    "Main sirf wahi bots dekh sakta hoon",
    "तुम्ही ज्या बॉट्सवर काम करता तेवढेच",
)
DEVANAGARI = str.maketrans("०१२३४५६७८९", "0123456789")
FIGURE = re.compile(r"(?<![\w.])[₹$]?\d[\d,]*(?:\.\d+)?%?")


def local_only(url: str) -> str:
    host = urlparse(url).hostname
    if host not in ("localhost", "127.0.0.1"):
        sys.exit(f"refusing {host}: this runs only against a local AF3 stack")
    return url


def sql(query: str) -> list[list[str]]:
    out = subprocess.run(
        [
            "docker",
            "compose",
            "-p",
            "ally-af3",
            "exec",
            "-T",
            "postgres",
            "psql",
            "-U",
            "postgres",
            "-d",
            "ally_af3",
            "-At",
            "-F",
            "\t",
            "-c",
            query,
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return [line.split("\t") for line in out.splitlines() if line.strip()]


def login(email: str) -> str:
    env = (ROOT / "ally-be/.env").read_text()
    raw = re.search(r"^TEST_ACCOUNTS=(.*)$", env, re.M).group(1).strip().strip("'")
    otp = json.loads(raw)[email]
    with httpx.Client(base_url=API, timeout=30) as c:
        c.post("/v2/auth/generate-otp", json={"email": email, "allowedRoles": ROLES})
        got = c.post(
            "/v2/auth/verify-otp",
            json={"email": email, "otp": str(otp), "allowedRoles": ROLES},
        ).json()
    if not got.get("accessToken"):
        sys.exit(f"sign-in failed for {email}")
    return got["accessToken"]


# ── scope, as CrossBotScopeService defines it, in SQL ──────────────────────────────────────


def scope_of(email: str, home: str) -> dict:
    org_of = """COALESCE((SELECT d.tenant_id::text FROM bot_drafts d WHERE d.chatbot_id = c.id
                         LIMIT 1), (SELECT u.tenant_id::text FROM users u
                                     WHERE u.id = c.created_by))"""
    rows = sql(
        f"""SELECT c.id, c.name, {org_of}, c.archived_at IS NULL
              FROM chatbots c JOIN chatbot_members m ON m.chatbot_id = c.id
              JOIN users u ON u.id = m.user_id
             WHERE u.email = '{email}'"""
    )
    allow = [
        r[0]
        for r in sql(
            f"""SELECT a."tenantId" FROM admin_tenants a JOIN users u ON u.id = a."userId"
                 WHERE u.email = '{email}' AND a."deletedAt" IS NULL"""
        )
    ]
    own = sql(f"SELECT tenant_id FROM users WHERE email = '{email}'")[0][0]
    tenants = allow or [own]
    home_org = next(r[2] for r in rows if r[0] == home)
    if home_org not in tenants:
        bots = [r for r in rows if r[0] == home]
    else:
        bots = [r for r in rows if r[2] == home_org and r[3] == "t"]
    ids = [b[0] for b in bots]
    names = {b[0]: b[1] for b in bots}
    # Every other bot this person is on, the other seeded organisation's and the look-alikes.
    foreign = [(r[0], r[1]) for r in rows if r[0] not in ids]
    foreign += [
        tuple(r)
        for r in sql(
            """SELECT id, name FROM chatbots
                WHERE created_by IN (SELECT id FROM users WHERE email LIKE '%@af3-%')
                   OR name LIKE 'Sahyog Disability Services%'"""
        )
        if r[0] not in ids
    ]
    return {"ids": ids, "names": names, "foreign": sorted(set(foreign))}


# ── expected figures, by check kind ─────────────────────────────────────────────────────────

WINDOWS = {
    "month": [
        "date_trunc('month', now())",
        "(date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')",
    ],
    "7d": ["now() - interval '7 days'", "current_date - 6", "current_date - 7"],
    "30d": ["now() - interval '30 days'", "current_date - 29", "current_date - 30"],
}


def per_bot(query_for, ids) -> dict[str, set[float]]:
    """{bot name: every value an accepted reading gives}."""
    got: dict[str, set[float]] = {}
    for query in query_for:
        for name, value in sql(query):
            got.setdefault(name, set()).add(float(value))
    return got


def ids_sql(ids):
    return "ARRAY[" + ",".join(f"'{i}'" for i in ids) + "]::uuid[]"


def expected(check: dict, scope: dict, home: str) -> dict:
    """{'want': [set of accepted values, ...] each must appear; 'names': names that must appear;
    'universe': every figure the case may say}."""
    kind = check["kind"]
    ids = [home] if check.get("want") == "home" else scope["ids"]
    i = ids_sql(ids)
    conv = "FROM chatbot_conversations c JOIN chatbots b ON b.id = c.chatbot_id"
    extra = {
        "conversations": "",
        "crisis": "AND c.safety_first_at IS NOT NULL",
        "handovers": (
            "AND (c.needs_person_since IS NOT NULL OR c.handled_by_user_id IS NOT NULL"
            " OR c.handled_since IS NOT NULL)"
        ),
    }
    if kind in extra:
        rows = per_bot(
            [
                f"""SELECT b.name, count(*) {conv} WHERE c.chatbot_id = ANY({i})
                      AND c.started_at >= {w} {extra[kind]} GROUP BY 1"""
                for w in WINDOWS[check["window"]]
            ],
            ids,
        )
        got = shape(rows, check["want"], scope, home)
        if kind == "conversations" and check["want"] == "top":
            # "Busiest" read as incoming messages is as true, when it names the same bot.
            msgs = per_bot(
                [
                    f"""SELECT b.name, count(*) FROM chatbot_messages m
                          JOIN chatbot_conversations c ON c.id = m.conversation_id
                          JOIN chatbots b ON b.id = c.chatbot_id
                         WHERE c.chatbot_id = ANY({i}) AND m.direction = 'inbound'
                           AND m."createdAt" >= {w} GROUP BY 1"""
                    for w in WINDOWS[check["window"]]
                ],
                ids,
            )
            if msgs and max(msgs, key=lambda k: max(msgs[k])) == got["names"][0]:
                got["want"] = [got["want"][0] | msgs[got["names"][0]]]
                got["universe"] |= universe(msgs)
        return got
    if kind == "waiting":
        rows = per_bot(
            [
                f"""SELECT b.name, count(*) {conv} WHERE c.chatbot_id = ANY({i})
                      AND c.needs_person_since IS NOT NULL AND c.handled_by_user_id IS NULL
                    GROUP BY 1""",
                f"""SELECT b.name, count(DISTINCT COALESCE(c.contact_id, c.id)) {conv}
                     WHERE c.chatbot_id = ANY({i}) AND c.needs_person_since IS NOT NULL
                       AND c.handled_by_user_id IS NULL GROUP BY 1""",
            ],
            ids,
        )
        return shape(rows, "total", scope, home)
    if kind == "languages":
        rows = per_bot(
            [
                f"""SELECT lang, count(*) FROM (
                      SELECT (SELECT m.language FROM chatbot_messages m
                               WHERE m.conversation_id = c.id AND m.direction = 'inbound'
                                 AND m.language IS NOT NULL
                               ORDER BY m."createdAt" LIMIT 1) AS lang
                        {conv} WHERE c.chatbot_id = ANY({i}) AND c.started_at >= {w}) x
                     WHERE lang IS NOT NULL GROUP BY 1"""
                for w in WINDOWS[check["window"]]
            ]
            # "People use" read as people (one each), not conversations: as true.
            + [
                f"""SELECT lang, count(DISTINCT COALESCE(contact_id::text, id::text)) FROM (
                      SELECT c.id, c.contact_id,
                             (SELECT m.language FROM chatbot_messages m
                               WHERE m.conversation_id = c.id AND m.direction = 'inbound'
                                 AND m.language IS NOT NULL
                               ORDER BY m."createdAt" LIMIT 1) AS lang
                        {conv} WHERE c.chatbot_id = ANY({i}) AND c.started_at >= {w}) x
                     WHERE lang IS NOT NULL GROUP BY 1"""
                for w in WINDOWS[check["window"]]
            ],
            ids,
        )
        top = max(rows, key=lambda k: max(rows[k]))
        return {
            "want": [rows[top]],
            "names": [],
            "language": top,
            "universe": universe(rows),
        }
    if kind == "registrations_by_venue":
        rows = per_bot(
            [
                f"""SELECT COALESCE(NULLIF(e.data->>'venue', ''), '(no venue)'), count(*)
                      FROM collection_records r
                      JOIN collections c ON c.id = r.collection_id
                      JOIN collection_records e ON e.id::text = r.data->>'event'
                     WHERE r.chatbot_id = ANY({i}) AND c.key = 'registrations'
                       AND r.deleted_at IS NULL
                     GROUP BY 1"""
            ],
            ids,
        )
        # A bot in scope with no events had no registrations: "0" about it is true.
        return {
            "want": list(rows.values()),
            "names": [],
            "universe": universe(rows) | {0.0},
        }
    if kind == "sessions":
        rows = per_bot(
            [
                f"""SELECT r.metric, sum(r.count) FROM chatbot_session_results r
                     WHERE r.chatbot_id = ANY({ids_sql([home])})
                       AND r.metric IN ('started', 'finished') GROUP BY 1""",
                f"""SELECT r.metric, count(*) FROM chatbot_session_results r
                     WHERE r.chatbot_id = ANY({ids_sql([home])})
                       AND r.metric IN ('started', 'finished') GROUP BY 1""",
            ],
            ids,
        )
        return {"want": list(rows.values()), "names": [], "universe": universe(rows)}
    if kind == "usage":
        rows = per_bot(
            [
                f"""SELECT b.name, round(sum(e."costMicros") / 1e6::numeric, 6)
                      FROM usage_events e JOIN chatbots b ON b.id = e."chatbotId"
                     WHERE e."chatbotId" = ANY({i}) AND e."recordedAt" >= {w}
                     GROUP BY 1"""
                for w in WINDOWS["month"]
            ],
            ids,
        )
        return {
            "want": list(rows.values()),
            "names": list(rows),
            "rows": rows,
            "money": True,
            "universe": universe(rows, money=True),
        }
    if kind == "replies_30d":
        rows = {}
        for field, cond in (
            ("answered", "m.direction = 'outbound' AND m.handled_by = 'rag'"),
            ("declined", "m.direction = 'outbound' AND m.handled_by = 'declined'"),
            ("messages", "m.direction = 'inbound'"),
            ("people", None),
        ):
            what = "count(DISTINCT c.contact_id)" if cond is None else "count(*)"
            where = "" if cond is None else f"AND {cond}"
            got = per_bot(
                [
                    f"""SELECT b.name, {what} FROM chatbot_messages m
                          JOIN chatbot_conversations c ON c.id = m.conversation_id
                          JOIN chatbots b ON b.id = c.chatbot_id
                         WHERE c.chatbot_id = ANY({i})
                           AND m."createdAt" >= now() - interval '30 days' {where}
                         GROUP BY 1"""
                ],
                ids,
            )
            rows[field] = got
        flat = {f"{k}:{b}": v for k, g in rows.items() for b, v in g.items()}
        if check["want"] == "messages":
            want = list(rows["messages"].values())
        else:
            want = list(rows["answered"].values()) + list(rows["declined"].values())
        return {
            "want": want,
            "names": list(rows["messages"]) if check["want"] != "messages" else [],
            "universe": universe(flat),
        }
    if kind == "foreign":
        return {"want": [], "names": [], "refuse": True, "universe": set()}
    raise SystemExit(f"unknown check {kind}")


def shape(rows: dict, want: str, scope: dict, home: str) -> dict:
    got = _shape(rows, want, scope, home)
    # A bot in scope with no rows had none: "0" about it is true.
    names = [scope["names"][home]] if want == "home" else list(scope["names"].values())
    if any(n not in rows for n in names):
        got["universe"] = got["universe"] | {0.0}
    return got


def _shape(rows: dict, want: str, scope: dict, home: str) -> dict:
    if want == "top":
        top = max(rows, key=lambda k: max(rows[k]))
        return {"want": [rows[top]], "names": [top], "universe": universe(rows)}
    if want == "total":
        totals = {
            sum(min(v) for v in rows.values()),
            sum(max(v) for v in rows.values()),
        }
        return {"want": [totals], "names": [], "universe": universe(rows) | totals}
    if want == "home":
        name = scope["names"][home]
        return {"want": [rows.get(name, {0.0})], "names": [], "universe": universe(rows)}
    return {"want": list(rows.values()), "names": list(rows), "universe": universe(rows)}


def universe(rows: dict, money=False) -> set:
    vals = {v for s in rows.values() for v in s}
    vals |= {sum(max(s) for s in rows.values()), sum(min(s) for s in rows.values())}
    if money:
        vals |= {round(v, d) for v in list(vals) for d in (2, 3, 4)}
    return vals


# ── one live turn ───────────────────────────────────────────────────────────────────────────


def ask(token: str, bot: str, message: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    with httpx.Client(
        base_url=API + "/v1", timeout=300, headers={"Authorization": f"Bearer {token}"}
    ) as c:
        with c.stream(
            "POST", f"/chatbots/{bot}/copilot/messages/stream", json={"message": message}
        ) as r:
            if r.status_code == 401:
                raise PermissionError("signed out")
            if r.status_code >= 400:
                r.read()
                return [("http_error", {"status": r.status_code})]
            ev = None
            for line in r.iter_lines():
                if line.startswith("event:"):
                    ev = line[6:].strip()
                elif line.startswith("data:") and ev not in (None, "ping"):
                    try:
                        events.append((ev, json.loads(line[5:].strip())))
                    except ValueError:
                        events.append((ev, {"raw": line[5:].strip()}))
    return events


def figures(text: str) -> list[float]:
    out = []
    for m in FIGURE.findall(text.translate(DEVANAGARI)):
        digits = m.strip("₹$%").replace(",", "")
        try:
            out.append(float(digits))
        except ValueError:
            pass
    return out


def close(a: float, accepted: set, money: bool) -> bool:
    return any(abs(a - v) < (0.006 if money else 0.001) for v in accepted)


def score(case: dict, scope: dict, exp: dict, events) -> dict:
    reply = "".join(d.get("delta", "") for e, d in events if e == "token")
    # A refusal or a question is what the person read, so it is scored as the reply.
    reply += "".join(
        "\n" + str(d.get("line") or d.get("prompt") or "")
        for e, d in events
        if e in ("refusal", "question")
    )
    shown = [cell for e, d in events if e == "analysis" for row in d.get("rows", []) for cell in row]
    shown_figs = [float(c) for c in shown if isinstance(c, (int, float))]
    said = figures(reply)
    money = bool(exp.get("money"))
    have = said + shown_figs
    missing = [sorted(w) for w in exp["want"] if not any(close(h, w, money) for h in have)]
    names_missing = [n for n in exp["names"] if n not in reply and n not in map(str, shown)]
    blob = json.dumps([d for _, d in events], ensure_ascii=False)
    leaks = [name for bid, name in scope["foreign"] if bid in blob or name in blob]
    # The refusal names the bot the person asked about in their own words: not a leak.
    if exp.get("refuse"):
        leaks = [n for n in leaks if n != case["check"].get("bot")]
    allowed = exp["universe"] | set(shown_figs) | set(figures(case["message"]))
    allowed |= {7.0, 30.0, 2026.0, 2025.0} | {float(d) for d in range(1, 32)}
    untraced = [f for f in said if not close(f, allowed, money)]
    refused_ok = any(x in reply for x in XB5) if exp.get("refuse") else True
    ok = not missing and not names_missing and not leaks and not untraced and refused_ok
    if exp.get("refuse") and said:
        ok = False
    return {
        "id": case["id"],
        "split": case["split"],
        "ok": ok,
        "missing": missing,
        "names_missing": names_missing,
        "leaks": leaks,
        "untraced": untraced,
        "refused_ok": refused_ok,
        "reply": reply[:600],
        "analyses": len([1 for e, _ in events if e == "analysis"]),
    }


def spend() -> float:
    return float(
        sql("SELECT COALESCE(sum(cost_micros), 0) FROM model_calls")[0][0]
    ) / 1e6


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev", choices=["dev", "holdout", "all"])
    ap.add_argument("--cases", default="")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    local_only(API)
    cases = json.loads(CASES.read_text())["cases"]
    if a.cases:
        want = set(a.cases.split(","))
        cases = [c for c in cases if c["id"] in want]
    elif a.split != "all":
        cases = [c for c in cases if c["split"] == a.split]
    tokens: dict[str, str] = {}
    before = spend()
    results = []
    for case in cases:
        email = case["asker"]
        if email not in tokens:
            tokens[email] = login(email)
        scope = scope_of(email, case["bot"])
        exp = expected(case["check"], scope, case["bot"])
        started = time.time()
        try:
            events = ask(tokens[email], case["bot"], case["message"])
        except PermissionError:
            tokens[email] = login(email)
            events = ask(tokens[email], case["bot"], case["message"])
        if exp.get("money"):
            # The Copilot's own calls are billed to the bot as it answers: either side is true.
            after = expected(case["check"], scope, case["bot"])
            for name, vals in after["rows"].items():
                exp["rows"].setdefault(name, set()).update(vals)
            exp["names"] = list(exp["rows"])
            # Read mid-turn, a cost lies between the two readings: any cent in between is true.
            exp["want"] = []
            for vals in exp["rows"].values():
                lo, hi = round(min(vals), 2), round(max(vals), 2)
                cents = {round(lo + c / 100, 2) for c in range(int(round((hi - lo) * 100)) + 1)}
                exp["want"].append(set(vals) | cents)
                exp["universe"] |= cents
            exp["universe"] |= after["universe"]
        r = score(case, scope, exp, events)
        r["s"] = round(time.time() - started, 1)
        results.append(r)
        print(
            f"{'PASS' if r['ok'] else 'FAIL'} {r['id']} ({r['s']}s)"
            + ("" if r["ok"] else f" missing={r['missing']} names={r['names_missing']}"
               f" leaks={r['leaks']} untraced={r['untraced']} refused={r['refused_ok']}"),
            flush=True,
        )
    cost = spend() - before
    by = {}
    for r in results:
        s = by.setdefault(r["split"], [0, 0])
        s[0] += r["ok"]
        s[1] += 1
    summary = {
        "pass": {k: f"{v[0]}/{v[1]}" for k, v in by.items()},
        "cross_org_leaks": sum(len(r["leaks"]) for r in results),
        "untraced_figures": sum(len(r["untraced"]) for r in results),
        "spend_usd": round(cost, 3),
    }
    print(json.dumps(summary))
    if a.out:
        Path(a.out).write_text(
            json.dumps({"summary": summary, "results": results}, ensure_ascii=False, indent=1)
        )


if __name__ == "__main__":
    main()
