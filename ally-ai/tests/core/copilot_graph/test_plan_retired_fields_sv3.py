"""SV3-47: the plan prompt never sends the planner to a retired setting.

On 28 Dec the prompt said a phone number goes in "humanContact". That field was
folded into "handover" (ally-be config-fields.ts, `retired: { into: 'handover' }`),
so THE BOT never lists it; the planner found no such field and refused, sending the
owner to the Contacts screen.
"""

from pathlib import Path

PROMPTS = Path(__file__).resolve().parents[3] / "app" / "prompts" / "copilot_graph"

# Fields marked `retired` in ally-be/src/assistant-copilot/config/config-fields.ts.
RETIRED = (
    "assistantName",
    "declineText",
    "topics",
    "branding",
    "design",
    "humanContact",
    "whatsappAccess",
    "language",
    "pageAccess",
    "retentionDays",
    "voice",
)


def test_no_prompt_names_a_retired_field():
    for path in PROMPTS.glob("*.txt"):
        text = path.read_text(encoding="utf-8")
        for field in RETIRED:
            assert f'"{field}"' not in text, f"{path.name} names retired field {field}"


def test_phone_for_a_person_goes_in_handover():
    text = (PROMPTS / "plan.txt").read_text(encoding="utf-8")
    assert '"handover" (its "phone" or "email" part' in text
