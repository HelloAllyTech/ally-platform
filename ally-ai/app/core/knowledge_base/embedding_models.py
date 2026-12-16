"""Which embedding model a bot's knowledge is read with, and where its passages are.

MESH3 (decision 6, 16 Dec): direct OpenAI embedding models only, 3-small (every bot
today) and 3-large. A query must be embedded with the model that embedded the
passages, so each model has its own collection (migration 012), and the model is
chosen per run: ally-be sends `embedding_model` on the agent run once a bot's
re-read has finished, and on the knowledge-chunk endpoints while it re-reads.

Similarity thresholds were tuned on 3-small. 3-large's scores sit on a different
scale, so the same `min_similarity` may keep more or fewer passages; it is flagged
in CHUNK-MESH3-NOTES.md for calibration before a bot is moved for real.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Iterator, Optional

from app.core.constants import EmbeddingConstants
from app.core.vector_db.constants import VectorDBCollectionNames

DEFAULT_EMBEDDING_MODEL = EmbeddingConstants.MODEL
LARGE_EMBEDDING_MODEL = "text-embedding-3-large"

#: The models a bot may use, and the collection each one's passages live in.
EMBEDDING_MODEL_COLLECTIONS: dict[str, str] = {
    DEFAULT_EMBEDDING_MODEL: VectorDBCollectionNames.KNOWLEDGE_CHUNKS,
    LARGE_EMBEDDING_MODEL: VectorDBCollectionNames.KNOWLEDGE_CHUNKS_LARGE,
}

_CURRENT: ContextVar[str] = ContextVar(
    "agent_embedding_model", default=DEFAULT_EMBEDDING_MODEL
)


def normalise(model: Optional[str]) -> str:
    """A known model, else the default (an unknown name never reaches OpenAI)."""
    return model if model in EMBEDDING_MODEL_COLLECTIONS else DEFAULT_EMBEDDING_MODEL


def current_embedding_model() -> str:
    """The model this run reads knowledge with."""
    return _CURRENT.get()


def set_embedding_model(model: Optional[str]) -> None:
    """Set for the rest of this run's context (the runner, at the start of a run)."""
    _CURRENT.set(normalise(model))


@contextmanager
def using_embedding_model(model: Optional[str]) -> Iterator[str]:
    """Within the block, knowledge is read with `model`."""
    token = _CURRENT.set(normalise(model))
    try:
        yield _CURRENT.get()
    finally:
        _CURRENT.reset(token)
