"""The builder Copilot's graph (Agents v2 AF1, docs/agents-v2/AF1-LOOP-DESIGN.md §4).

ally-ai holds the graph, its state and the approvals; ally-be holds every read and write
(the gateway), the receipts and the fixed texts. Behind ally-be's MANAGER_ENABLED
switch.
"""
