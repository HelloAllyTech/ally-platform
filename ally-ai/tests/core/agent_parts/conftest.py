import pytest


@pytest.fixture(autouse=True)
def _forget_langsmith_env():
    """Running a runnable makes langsmith cache its env reads (`get_env_var` is an
    lru_cache); clear it after each test so a later test that sets
    LANGSMITH_TRACING (agent_runtime's never-traced check) sees its own value."""
    yield
    from langsmith import utils

    if hasattr(utils.get_env_var, "cache_clear"):
        utils.get_env_var.cache_clear()
