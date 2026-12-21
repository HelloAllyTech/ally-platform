import asyncio
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api import root
from app.api.v1.api import api_router
from app.core.agent_runtime.graph import close_agent_runtime, open_agent_runtime
from app.core.ally_core.client import AllyCoreClient
from app.core.config import settings
from app.core.constants import ENV, APISettings
from app.core.llm.trace import TraceRequestsMiddleware, init_llm_trace
from app.core.llm_usage.emitter import usage_feed_on
from app.core.model_shutdown import run_model_shutdown_checks
from app.core.pm_agent.store import close_pm_agent_store, open_pm_agent_store
from app.core.vector_db.weaviate_client import WeaviateClient
from app.middleware import get_middlewares
from app.utils.logger import get_trace_id, logger, logging_config
from app.utils.startup import initialize_openai_clients

# [TRACE] dev-only; a no-op unless LLM_TRACE_DIR is set.
_TRACE_ON = init_llm_trace()


def warn_if_usage_feed_off() -> None:
    """In production, say loudly at startup when no usage rows will be sent (CR1)."""
    try:
        is_prod = str(settings.ENV.ENV).upper() in {ENV.PROD.value, "PRODUCTION"}
    except Exception:
        is_prod = False
    if is_prod and not usage_feed_on():
        logger.warning(
            "LLM usage feed is OFF: LLM_USAGE__QUEUE_URL is unset; "
            "Ally can't meter costs or tokens"
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Application startup and shutdown lifecycle"""
    logger.info("Starting application...")
    warn_if_usage_feed_off()
    # Initialize Weaviate client
    WeaviateClient.create_client()
    await WeaviateClient.connect(WeaviateClient.get_client())
    await AllyCoreClient.create_client()

    # Initialize OpenAI clients
    initialize_openai_clients()
    logger.info("OpenAI clients initialized")

    # The checkpoint database: opened when the Agents v2 runtime is switched on,
    # and whenever one is configured, because the Debrief graph checkpoints
    # every run there too (durable resume, v9 FR-3) whatever the chatbots' flag
    # says. Never raises: if it is unreachable the runtimes fall back as before
    # and everything else starts.
    if settings.AGENT_RUNTIME.ENABLED or settings.AGENT_RUNTIME.CHECKPOINT_DB_URL:
        await open_agent_runtime()
    # The PM agent's memory, on the checkpoint database's pool (in memory without one).
    await open_pm_agent_store()
    # CM1: a configured model that is shut down (or about to be) alerts, at
    # start-up and daily. In the background: it never delays start-up.
    # Not under tests, which would otherwise call OpenAI from every lifespan.
    model_check = (
        None
        if str(settings.ENV.ENV).upper() == "TEST"
        else asyncio.create_task(run_model_shutdown_checks())
    )

    yield
    if model_check:
        model_check.cancel()
    await close_pm_agent_store()
    await close_agent_runtime()
    await WeaviateClient.close(WeaviateClient.get_client())
    await AllyCoreClient.close(AllyCoreClient.get_client())
    logger.info("Shutting down application...")


# Initialize FastAPI app
app = FastAPI(
    title="Lifeline AI",
    description="AI Service for Lifeline Project",
    version="1.0.0",
    lifespan=lifespan,
    middleware=get_middlewares(),
)


if _TRACE_ON:  # [TRACE]
    app.add_middleware(TraceRequestsMiddleware)


# Catch-all exception handler so dep-resolution / middleware errors don't
# escape as bare uvicorn 500s with no trace_id and no traceback.
@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    trace_id = get_trace_id()
    logger.exception(
        "Unhandled exception on %s %s (exception_type=%s): %s",
        request.method,
        request.url.path,
        type(exc).__name__,
        str(exc),
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Internal Server Error: {type(exc).__name__}",
            "trace_id": trace_id,
        },
        headers={"X-Trace-ID": trace_id},
    )


# Include router

app.include_router(root.router, prefix=APISettings.API_STR)
app.include_router(api_router, prefix=APISettings.API_V1_STR)

if __name__ == "__main__":
    uvicorn.run(
        app,
        host=settings.SERVER.HOST,
        port=settings.SERVER.PORT,
        log_config=logging_config,
        access_log=False,
    )
