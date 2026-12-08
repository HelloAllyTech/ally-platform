"""Shared agent parts (docs/strategy-agent/port-langgraph.md §3).

The researcher, the critic and the question engine, built once for the Strategy
Agent's deep pass and discovery and reused by the Product Hub's interviews. Each
takes its specifics (prompts, rubric, tools, gaps, ranking context) as inputs;
none names the strategy. Every model call goes through the run guard.
"""
