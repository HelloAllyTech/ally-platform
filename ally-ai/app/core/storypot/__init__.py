"""Ally Storypot: the script and storyboard agent.

An organisation puts in ingredients and gets short animated videos. This package holds
the model calls for that product and nothing else. It stands on the shared LLM layer
(`app.core.llm.dispatch`), the prompt resolver and the usage task labels only, and must
keep working if Good Bots is deleted: it never imports `copilot_graph`, `builder`,
`agent_runtime` or `checkup`.
"""
