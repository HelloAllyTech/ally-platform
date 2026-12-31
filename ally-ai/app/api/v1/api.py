from fastapi import APIRouter

from app.api.v1.endpoints import (
    agent_runtime,
    analytics_agent,
    ask_ally,
    builder,
    checkup,
    context_chunk,
    conversation,
    copilot,
    debrief,
    debrief_language,
    debrief_quality,
    drift,
    feedback_groundedness,
    filler_quality,
    helpline,
    knowledge_agent,
    knowledge_chunk,
    language_quality,
    pm_agent,
    product_hub,
    product_pm_agent,
    rag_quality,
    recall_quality,
    reference_document,
    roadmap_opportunity,
    round_trip,
    storypot,
    strategy_agent,
    summary,
    voice_notes,
)

api_router = APIRouter()

api_router.include_router(conversation.router, prefix="/conversation", tags=["health"])
api_router.include_router(summary.router, prefix="/summary", tags=["health"])
api_router.include_router(
    reference_document.router,
    prefix="/reference-documents",
    tags=["reference_documents"],
)
api_router.include_router(
    roadmap_opportunity.router,
    prefix="/roadmap-opportunities",
    tags=["roadmap_opportunities"],
)
api_router.include_router(
    knowledge_chunk.router,
    prefix="/knowledge-chunks",
    tags=["knowledge_chunks"],
)
api_router.include_router(
    context_chunk.router,
    prefix="/context-chunks",
    tags=["context_chunks"],
)
api_router.include_router(
    knowledge_agent.router,
    prefix="/knowledge-agent",
    tags=["knowledge_agent"],
)
api_router.include_router(agent_runtime.router, prefix="/agent", tags=["agent_runtime"])
api_router.include_router(
    agent_runtime.builder_router, prefix="/agent", tags=["agent_runtime"]
)
api_router.include_router(builder.router, prefix="/builder", tags=["builder"])
api_router.include_router(checkup.router, prefix="/checkup", tags=["checkup"])
api_router.include_router(helpline.router, prefix="/helpline", tags=["helpline"])
api_router.include_router(drift.router, prefix="/drift", tags=["drift"])
api_router.include_router(storypot.router, prefix="/storypot", tags=["storypot"])
api_router.include_router(
    feedback_groundedness.router,
    prefix="/feedback-groundedness",
    tags=["feedback-groundedness"],
)
api_router.include_router(debrief.router, prefix="/debrief", tags=["debrief"])
api_router.include_router(ask_ally.router, prefix="/ask-ally", tags=["ask-ally"])
api_router.include_router(pm_agent.router, prefix="/pm-agent", tags=["pm-agent"])
api_router.include_router(
    strategy_agent.router, prefix="/strategy-agent", tags=["strategy-agent"]
)
api_router.include_router(copilot.router, prefix="/copilot", tags=["copilot"])
api_router.include_router(
    product_hub.router, prefix="/product-hub", tags=["product-hub"]
)
# Chunk 13g G2: the PM Agent's LangGraph port, in shadow beside the TypeScript run.
api_router.include_router(
    product_pm_agent.router, prefix="/product-pm-agent", tags=["product-pm-agent"]
)
api_router.include_router(
    debrief_quality.router,
    prefix="/debrief-quality",
    tags=["debrief-quality"],
)
api_router.include_router(
    analytics_agent.router, prefix="/analytics-agent", tags=["analytics_agent"]
)
api_router.include_router(
    language_quality.router, prefix="/language-quality", tags=["language_quality"]
)
api_router.include_router(
    filler_quality.router, prefix="/filler-quality", tags=["filler_quality"]
)
api_router.include_router(
    rag_quality.router, prefix="/rag-quality", tags=["rag_quality"]
)
api_router.include_router(
    recall_quality.router, prefix="/recall-quality", tags=["recall_quality"]
)
api_router.include_router(
    round_trip.router, prefix="/round-trip-wer", tags=["language_quality"]
)
api_router.include_router(
    debrief_language.router,
    prefix="/debrief-language",
    tags=["debrief-language"],
)
api_router.include_router(
    voice_notes.router, prefix="/voice-notes", tags=["voice-notes"]
)
