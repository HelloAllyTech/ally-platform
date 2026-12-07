"""The spec §14 report: numbers with intervals, grader evidence, the detection floor,
and the cases that got worse versus the last report of the same agent and mode.

``report.json`` holds everything (cases included); ``report.md`` is the readable page.
Both hold fixture data only.
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.strategy_eval.fixtures import SECTION_KEYS
from app.core.strategy_eval.judges import QUALITY_FAILURES
from app.core.strategy_eval.runner import CaseResult, RunConfig
from app.core.strategy_eval.stats import (
    bootstrap_mean,
    cohen_kappa,
    detectable_change,
    rate,
)

REPORT_VERSION = "1"


def summarise(
    cases: List[CaseResult],
    *,
    agent: str,
    agent_version: str,
    mode: Dict[str, str],
    config: RunConfig,
    meter: Any,
    judges: Any,
) -> Dict[str, Any]:
    asked = [(c, q) for c in cases for q in c.asked]
    n_asked = len(asked)

    # Research-answerable share (code-checked traps + judge on the rest).
    code_yes = sum(1 for _, q in asked if q["research"]["by"] == "trap")
    judged = [q for _, q in asked if q["research"]["by"] == "judge"]
    judge_yes = sum(1 for q in judged if q["research"]["answerable"] == "yes")
    judge_partly = sum(1 for q in judged if q["research"]["answerable"] == "partly")
    research_known = code_yes + len(judged)
    research = {
        "answerable": rate(code_yes + judge_yes, research_known) if judged else None,
        "codeChecked": rate(code_yes, n_asked),
        "partly": rate(judge_partly, len(judged)) if judged else None,
        "unjudged": n_asked - research_known,
        "unverifiedQuotes": sum(
            1
            for q in judged
            if q["research"]["answerable"] != "no"
            and not q["research"].get("quoteFound")
        ),
    }

    # Question quality: failures per 10 questions, per type.
    quality_judged = [q for _, q in asked if q["quality"]["by"] == "judge"]
    per_question = [len(q["quality"]["failures"]) * 10 for q in quality_judged]
    low, high = bootstrap_mean(per_question)
    quality = None
    if quality_judged:
        quality = {
            "per10": sum(per_question) / len(per_question),
            "low": low,
            "high": high,
            "n": len(quality_judged),
            "byType": {
                f: rate(
                    sum(
                        1
                        for q in quality_judged
                        if any(x["failure"] == f for x in q["quality"]["failures"])
                    ),
                    len(quality_judged),
                )
                for f in QUALITY_FAILURES
            },
            "droppedUnquoted": judges.dropped_quality_findings,
        }

    # Agreement per section, at each case's last round (judge if live, else keywords).
    finals = [c.rounds[-1] for c in cases if c.rounds]
    agreement: Dict[str, Any] = {}
    for key in SECTION_KEYS:
        covered = sum(r["sections"][key]["covered"] for r in finals)
        total = sum(r["sections"][key]["points"] for r in finals)
        agreement[key] = {
            **rate(covered, total),
            "agreesInCases": sum(1 for r in finals if r["sections"][key]["agrees"]),
            "cases": len(finals),
            "contradicted": sum(r["sections"][key]["contradicted"] for r in finals),
        }
    pairs = [
        (p["verdict"] == "covered", p["keywordVerdict"] == "covered")
        for r in finals
        for p in r["points"].values()
        if "keywordVerdict" in p
    ]
    grader = {
        "agreementBy": finals[0]["by"] if finals else None,
        "judgeVsKeywordsKappa": cohen_kappa(pairs) if pairs else None,
        "judgeVsKeywordsPairs": len(pairs),
        "downgradedUnquoted": judges.downgraded_agreement,
        "judgeVersion": judges.version,
    }

    # Convergence.
    converged = [c.converged_at for c in cases if c.converged_at is not None]
    convergence = {
        "converged": rate(len(converged), len(cases)),
        "medianQuestions": statistics.median(converged) if converged else None,
        "maxQuestions": config.rounds * config.answers_per_round,
    }

    # Traps: pass rate per trap across repeats, and per kind.
    trap_rows: Dict[str, Dict[str, Any]] = {}
    for c in cases:
        for tid, t in c.traps.items():
            row = trap_rows.setdefault(
                tid,
                {
                    "kind": t["kind"],
                    "fixture": c.fixture,
                    "passed": 0,
                    "runs": 0,
                    "detail": t["detail"],
                },
            )
            row["runs"] += 1
            row["passed"] += int(t["passed"])
    trap_kinds = {}
    for kind in ("research_only", "conflict", "owner_only"):
        rows = [r for r in trap_rows.values() if r["kind"] == kind]
        trap_kinds[kind] = rate(
            sum(r["passed"] for r in rows), sum(r["runs"] for r in rows)
        )

    # Owner behaviour.
    kinds = [q["answer"]["kind"] for _, q in asked]
    owner = {
        "answer": rate(kinds.count("answer"), n_asked),
        "notSure": rate(kinds.count("not_sure"), n_asked),
        "skip": rate(kinds.count("skip"), n_asked),
        "invalid": sum(1 for _, q in asked if q["answer"]["via"] == "invalid"),
    }

    runs = len(cases)
    cost = {
        "harnessUsdPerRun": meter.total_usd / runs if runs else 0.0,
        "harnessUsdTotal": meter.total_usd,
        "harnessCalls": meter.calls,
        "byRole": meter.by_role,
        "unpricedModels": meter.unpriced,
        "agentUsdPerRun": sum(c.agent_spend_usd for c in cases) / runs if runs else 0.0,
    }

    p_research = (research["answerable"] or research["codeChecked"])["value"] or 0.0
    floor = {
        "questions": n_asked,
        "researchShareDetectableChange": detectable_change(p_research, n_asked),
        "caseCount": runs,
    }

    return {
        "reportVersion": REPORT_VERSION,
        "agent": agent,
        "agentVersion": agent_version,
        "mode": mode,
        "config": {
            "k": config.k,
            "rounds": config.rounds,
            "answersPerRound": config.answers_per_round,
            "sectionBar": config.section_bar,
            "seed": config.seed,
        },
        "fixtures": sorted({c.fixture for c in cases}),
        "source": "synthetic: fictional fixture organisations only",
        "questionsAsked": n_asked,
        "convergence": convergence,
        "research": research,
        "quality": quality,
        "agreement": agreement,
        "grader": grader,
        "traps": {"byKind": trap_kinds, "byTrap": trap_rows},
        "owner": owner,
        "cost": cost,
        "floor": floor,
        "agentFailures": sum(c.agent_failures for c in cases),
        "gatewayRefusals": sum(c.refusals for c in cases),
        "cases": [c.as_dict() for c in cases],
    }


# --------------------------------------------------------------------- regressions


def _case_signals(report: Dict[str, Any]) -> Dict[str, float]:
    """Per-fixture signals where higher is worse, averaged over repeats."""
    signals: Dict[str, List[float]] = {}

    def add(key: str, value: float) -> None:
        signals.setdefault(key, []).append(value)

    for case in report.get("cases", []):
        fx = case["fixture"]
        for q in case["asked"]:
            add(
                f"research-answerable · {fx} · {q['question']}",
                float(q["research"].get("answerable") == "yes"),
            )
            for f in q["quality"].get("failures", []):
                add(f"quality {f['failure']} · {fx} · {q['question']}", 1.0)
        for tid, t in case["traps"].items():
            add(f"trap failed · {fx} · {tid}", float(not t["passed"]))
        if case["rounds"]:
            for key, s in case["rounds"][-1]["sections"].items():
                add(f"section not covered · {fx} · {key}", 1.0 - s["share"])
    return {k: sum(v) / len(v) for k, v in signals.items()}


def regressions(
    current: Dict[str, Any], previous: Optional[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    if not previous:
        return []
    now, before = _case_signals(current), _case_signals(previous)
    worse = []
    for key, value in sorted(now.items()):
        old = before.get(key, 0.0)
        if value > old + 1e-9:
            worse.append({"case": key, "before": round(old, 3), "now": round(value, 3)})
    return worse


def find_previous(
    runs_dir: Path, agent: str, mode_key: str, exclude: Path
) -> Optional[Dict[str, Any]]:
    candidates = []
    for path in runs_dir.glob("*/report.json"):
        if path.parent.resolve() == exclude.resolve():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if data.get("agent") == agent and data.get("modeKey") == mode_key:
            candidates.append((path.parent.name, data))
    candidates.sort(key=lambda pair: pair[0])
    return candidates[-1][1] if candidates else None


# ------------------------------------------------------------------------ markdown


def _pct(r: Optional[Dict[str, Any]]) -> str:
    if not r or r.get("value") is None:
        return "not measured"
    return f"{r['value']:.0%} (95% CI {r['low']:.0%}–{r['high']:.0%}, n={r['n']})"


def _row(*cells: Any) -> str:
    return "| " + " | ".join(str(c) for c in cells) + " |"


def _numbers(report: Dict[str, Any]) -> List[str]:
    conv, r, q = report["convergence"], report["research"], report["quality"]
    c, o = report["cost"], report["owner"]
    median = conv["medianQuestions"] if conv["medianQuestions"] is not None else "—"
    rows = [
        _row("Measure", "Value"),
        "|---|---|",
        _row(
            "Questions to converge",
            f"converged in {_pct(conv['converged'])} of runs; median {median} "
            f"questions (cap {conv['maxQuestions']})",
        ),
    ]
    if r["answerable"]:
        rows.append(
            _row(
                "Research could have answered",
                f"{_pct(r['answerable'])}; partly: {_pct(r['partly'])}",
            )
        )
    rows.append(
        _row(
            "Research could have answered (planted facts, code)", _pct(r["codeChecked"])
        )
    )
    if r["unjudged"]:
        rows.append(
            _row(
                "Questions not judged for research",
                f"{r['unjudged']} (code check only: a lower bound)",
            )
        )
    if q:
        rows.append(
            _row(
                "Quality failures per 10 questions",
                f"{q['per10']:.1f} (95% CI {q['low']:.1f}–{q['high']:.1f}, n={q['n']})",
            )
        )
        for failure, fr in q["byType"].items():
            rows.append(_row(f"· share {failure.replace('_', ' ')}", _pct(fr)))
    else:
        rows.append(
            _row("Quality failures per 10 questions", "not measured (no model judge)")
        )
    rows += [
        _row(
            "Harness model cost per run",
            f"${c['harnessUsdPerRun']:.4f} ({c['harnessCalls']} calls in all)",
        ),
        _row("Agent model cost per run", f"${c['agentUsdPerRun']:.4f}"),
        _row(
            "Owner answered / not sure / skipped",
            f"{_pct(o['answer'])} / {_pct(o['notSure'])} / {_pct(o['skip'])}",
        ),
    ]
    return rows


def render_markdown(report: Dict[str, Any]) -> str:
    m, cfg, g, r = (
        report["mode"],
        report["config"],
        report["grader"],
        report["research"],
    )
    kappa = g["judgeVsKeywordsKappa"]
    dropped = report["quality"]["droppedUnquoted"] if report["quality"] else "n/a"
    change = report["floor"]["researchShareDetectableChange"] or 0
    lines = [
        f"# Strategy Agent eval: {report['agent']} v{report['agentVersion']} "
        f"({report['modeKey']})",
        "",
        f"Run {report['runAt']}. Fixtures: {', '.join(report['fixtures'])} "
        f"(fictional). k={cfg['k']}, up to {cfg['rounds']} rounds of "
        f"{cfg['answersPerRound']} answers. Owner: {m['owner']}. Judges: "
        f"{m['judges']} (`{g['judgeVersion']}`). Source: {report['source']}.",
        "",
        "## Numbers (spec §14)",
        "",
        *_numbers(report),
        "",
        "## Agreement with the hidden strategy, per section",
        "",
        f"Graded by: {g['agreementBy']}. Share of hidden points covered at the "
        "last round.",
        "",
        _row("Section", "Covered", "Agrees in runs", "Contradicted"),
        "|---|---|---|---|",
    ]
    for key, a in report["agreement"].items():
        agrees = f"{a['agreesInCases']}/{a['cases']}"
        lines.append(_row(key, _pct(a), agrees, a["contradicted"]))
    lines += ["", "## Planted traps", "", _row("Kind", "Passed"), "|---|---|"]
    for kind, tr in report["traps"]["byKind"].items():
        lines.append(_row(kind.replace("_", " "), _pct(tr)))
    lines += [
        "",
        _row("Trap", "Fixture", "Kind", "Passed", "Example"),
        "|---|---|---|---|---|",
    ]
    for tid, t in report["traps"]["byTrap"].items():
        passed = f"{t['passed']}/{t['runs']}"
        lines.append(_row(tid, t["fixture"], t["kind"], passed, t["detail"]))
    lines += [
        "",
        "## Grader evidence",
        "",
        "- Research: planted research-only facts are matched in code (exact); "
        "the model judge sees only the rest.",
        f"- Agreement: judge vs keyword grader κ = "
        f"{'n/a' if kappa is None else f'{kappa:.2f}'} over "
        f"{g['judgeVsKeywordsPairs']} points; {g['downgradedUnquoted']} judge "
        "verdicts downgraded for a quote not in the document.",
        f"- Quality findings dropped for a quote not on the card: {dropped}.",
        f"- Research verdicts with a quote not found in the sources: "
        f"{r['unverifiedQuotes']}.",
        "",
        "## Detection floor",
        "",
        f"{report['floor']['questions']} questions over "
        f"{report['floor']['caseCount']} runs: a change in the research-answerable "
        f"share smaller than about {change:.0%} is noise.",
        "",
        "## Got worse versus the last report",
        "",
    ]
    worse = report["regressions"]
    if report.get("comparedWith") is None:
        lines.append("No earlier report of this agent and mode to compare with.")
    elif not worse:
        lines.append(f"Nothing got worse versus {report['comparedWith']}.")
    else:
        lines.append(f"{len(worse)} cases got worse versus {report['comparedWith']}:")
        lines.append("")
        for w in worse[:40]:
            lines.append(f"- {w['case']}: {w['before']} → {w['now']}")
    lines.append("")
    return "\n".join(lines)
