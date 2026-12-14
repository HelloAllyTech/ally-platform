"""The gate (ING-028): every registered roleplay has test cases for every
behaviour of its focus skills, and passed them on the code being shipped.

No model is called here. The results come from the case runner, which Claude
Code runs with real models and commits as the roleplay's TESTS.json:

    poetry run python -m app.core.roleplay_lab.case_runner LAB-009

A failure here means: the cases need fixing, a behaviour has no case, or the
roleplay (or an ingredient it uses) changed since its cases last ran, or a
case failed. Run the command, fix what fails, and commit the new TESTS.json.
"""

import pytest

from app.core.roleplay_lab import registry
from app.ingredients import cases


def _roleplays():
    found = []
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        assert cls is not None, roleplay_id
        found.append(cls)
    return found


ROLEPLAYS = _roleplays()
IDS = [c.manifest.code for c in ROLEPLAYS]


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_its_cases_can_run(cls):
    assert cases.case_problems(cls, cases.load_cases(cls)) == []


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_every_behaviour_it_focuses_on_has_a_case(cls):
    assert cases.coverage_problems(cls, cases.load_cases(cls)) == []


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_it_passed_its_cases_on_this_code(cls):
    results = cases.load_results(cls)
    assert cases.result_problems(cls, cases.load_cases(cls), results) == []
