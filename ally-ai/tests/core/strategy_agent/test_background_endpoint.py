"""`POST /strategy-agent/background-runs` (port chunk 17): drift and target kinds
only, on their own graphs and context; `/runs` is unchanged."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.endpoints import strategy_agent as ep
from app.core.strategy_agent.background import BackgroundContext


def client(monkeypatch, seen):
    async def fake_run(graph, req, **kw):
        seen.append((graph, req, kw))
        return {"status": "finished", "steps": [], "estimated_cost_usd": 0.0}

    monkeypatch.setattr(ep, "run_strategy", fake_run)
    monkeypatch.setattr(ep.runtime_checkpointer, "checkpointer_available", lambda: True)
    monkeypatch.setattr(ep.runtime_checkpointer, "get_checkpointer", lambda: None)
    ep._graphs.clear()
    app = FastAPI()
    app.include_router(ep.router, prefix="/strategy-agent")
    return TestClient(app)


BODY = {
    "run_id": "r1",
    "gateway_url": "https://be.test/gw",
    "token": "t",
    "cap_usd": 0.5,
}


def test_background_kinds_run_on_their_own_graph_and_context(monkeypatch):
    seen = []
    c = client(monkeypatch, seen)
    for kind in ("drift", "targets_sort", "targets_research"):
        res = c.post("/strategy-agent/background-runs", json={**BODY, "kind": kind})
        assert res.status_code == 200, res.text
    graphs = {id(g) for g, _, _ in seen}
    assert len(graphs) == 3
    assert all(kw["context_cls"] is BackgroundContext for _, _, kw in seen)


def test_background_endpoint_refuses_other_kinds_and_runs_refuses_background(
    monkeypatch,
):
    c = client(monkeypatch, [])
    assert (
        c.post(
            "/strategy-agent/background-runs", json={**BODY, "kind": "deep"}
        ).status_code
        == 422
    )
    assert (
        c.post("/strategy-agent/runs", json={**BODY, "kind": "drift"}).status_code
        == 422
    )
