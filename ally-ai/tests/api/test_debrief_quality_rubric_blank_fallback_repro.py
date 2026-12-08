import pytest
from fastapi.testclient import TestClient

TRANSCRIPT = [
    {"role": "counselor", "turn_index": 1, "text": "What brings you in today?"},
    {"role": "client", "turn_index": 2, "text": "Sometimes there's no point."},
]


@pytest.fixture
def client():
    from app.core.config import settings
    from app.main import app

    c = TestClient(app)
    c.headers.update({"x-api-key": settings.API.X_API_KEY})
    return c


@pytest.fixture(autouse=True)
def _stub_llm(monkeypatch):
    # Ensure the test never makes a real LLM call once the bug is fixed.
    from app.core.llm import dispatch

    async def _fake(**kwargs):
        return None, {
            "provider": "gemini",
            "model": "gemini-2.5-pro",
            "fell_back_from": None,
        }

    monkeypatch.setattr(dispatch, "generate_structured", _fake)


@pytest.mark.parametrize(
    "rubric",
    [
        " ",  # common: a single space
        " \n\t ",  # mixed ASCII whitespace
        "\n\n",  # newlines only
    ],
)
def test_whitespace_only_rubric_does_not_error_and_uses_default(client, rubric):
    # A whitespace-only rubric from ally-be should be treated as blank and fall back
    # to the default rubric, not crash the endpoint.
    r = client.post(
        "/api/v1/debrief-quality/judge",
        json={
            "transcript": TRANSCRIPT,
            "debrief": "You listened.",
            "rubric": rubric,
        },
    )
    # BUG: today this returns 500 ("[debrief-quality] judge failed") because the
    # whitespace rubric lacks required placeholders and raises PromptVariableMissing.
    assert r.status_code == 200
    body = r.json()
    # With our stubbed LLM returning no output, the endpoint should return empty lists.
    assert body["dimensions"] == [] and body["hard_fails"] == []
