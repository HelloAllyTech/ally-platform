"""The stub agent: the floor every real agent must beat.

It researches nothing and thinks nothing. Discovery puts the fixture's generic questions
on the bench in their fixed order; each fast pass writes the owner's answer, as ally-be
describes it, into the question's section as a decided element; the deep pass only
publishes a version. No model calls, so its numbers are known and free to reproduce.
"""

from __future__ import annotations

from typing import Any, Dict

from app.core.strategy_eval.agent import Gateway, RunRequest, RunResult
from app.core.strategy_eval.formats import describe_choice


class StubAgent:
    name = "stub"
    version = "1"

    def __init__(self, fixture: Dict[str, Any]) -> None:
        self.fixture = fixture
        self._section_by_question = {
            q["question"]: q["sectionKey"] for q in fixture["genericQuestions"]
        }

    async def run(self, request: RunRequest, gateway: Gateway) -> RunResult:
        if request.kind == "discovery":
            await gateway.call(
                "report_progress",
                {"step": "discovery", "message": "Asking the generic questions"},
            )
            drafts = [
                {
                    "question": q["question"],
                    "why": q["why"],
                    "affects": [q["sectionKey"]],
                    "format": q["format"],
                    "options": q["options"],
                    **(
                        {"formatConfig": q["formatConfig"]}
                        if q.get("formatConfig")
                        else {}
                    ),
                    "source": "unknown_element",
                    "researchCheck": {"checked": False},
                }
                for q in self.fixture["genericQuestions"]
            ]
            out = await gateway.call("propose_questions", {"questions": drafts})
            return RunResult(
                steps=[f"proposed {len(out.get('accepted', []))} questions"]
            )

        if request.kind == "fast":
            answer, card = request.answer or {}, request.card or {}
            if answer.get("kind") != "answer":
                return RunResult(steps=[f"nothing to write for {answer.get('kind')}"])
            section = self._section_by_question.get(card.get("question"))
            if section is None:
                section = (card.get("affects") or ["challenge"])[0]
            text = describe_choice(card, answer.get("choice"), answer.get("freeText"))
            out = await gateway.call(
                "propose_element_change",
                {
                    "sectionKey": section,
                    "elementKey": f"{section}:{card['questionId']}",
                    "statement": text,
                    "status": "decided",
                    "confidence": 1,
                    "sources": {"answerIds": [answer["answerId"]]},
                },
            )
            return RunResult(
                steps=[f"wrote {section}: {'ok' if out.get('ok') else out}"]
            )

        await gateway.call(
            "publish_version", {"summary": "Stub deep pass: no changes."}
        )
        return RunResult(steps=["published"])
