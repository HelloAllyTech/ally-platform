"""The actor's history must hold each character reply once (2026-12-04).

LiveKit's LLMAdapter sends the whole chat context every turn, with LiveKit
`item_` ids; the graph stores its own reply under a fresh id. `add_messages`
dedups by id only, so every reply used to appear twice in a row.
"""

from typing import Annotated, List

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel

from app.core.graph.state import merge_messages


class S(BaseModel):
    messages: Annotated[List[AnyMessage], merge_messages]


def _graph(replies):
    it = iter(replies)

    def respond(state: S):
        # Like generate_response: a new AIMessage with no id.
        return {"messages": [AIMessage(content=next(it))]}

    g = StateGraph(S)
    g.add_node("respond", respond)
    g.add_edge(START, "respond")
    g.add_edge("respond", END)
    return g.compile(checkpointer=MemorySaver())


def _texts(graph, cfg):
    return [
        (type(m).__name__[0], m.content)
        for m in graph.get_state(cfg).values["messages"]
    ]


def test_each_reply_is_kept_once_across_turns():
    graph = _graph(["Hello there.", "I'm fine, thanks."])
    cfg = {"configurable": {"thread_id": "t"}}
    # Turn 1: LiveKit context = learner's first line.
    graph.invoke({"messages": [HumanMessage("hi", id="item_1")]}, cfg)
    # Turn 2: LiveKit sends everything again, the reply under its own id.
    graph.invoke(
        {
            "messages": [
                HumanMessage("hi", id="item_1"),
                AIMessage("Hello there.", id="item_2"),
                HumanMessage("how are you", id="item_3"),
            ]
        },
        cfg,
    )
    assert _texts(graph, cfg) == [
        ("H", "hi"),
        ("A", "Hello there."),
        ("H", "how are you"),
        ("A", "I'm fine, thanks."),
    ]


def test_an_interrupted_reply_keeps_only_what_was_spoken():
    graph = _graph(["No, I have never had a drink in my life.", "Okay."])
    cfg = {"configurable": {"thread_id": "t"}}
    graph.invoke({"messages": [HumanMessage("ever had alcohol?", id="item_1")]}, cfg)
    graph.invoke(
        {
            "messages": [
                HumanMessage("ever had alcohol?", id="item_1"),
                AIMessage("No, I have never", id="item_2"),  # cut off
                HumanMessage("I mean in the last year", id="item_3"),
            ]
        },
        cfg,
    )
    assert _texts(graph, cfg)[:3] == [
        ("H", "ever had alcohol?"),
        ("A", "No, I have never"),
        ("H", "I mean in the last year"),
    ]


def test_lines_the_graph_never_generated_are_kept():
    # The opening statement is spoken by session.say, not the graph.
    graph = _graph(["Sure, go ahead."])
    cfg = {"configurable": {"thread_id": "t"}}
    graph.invoke(
        {
            "messages": [
                AIMessage("Hello... the doctor sent me.", id="item_0"),
                HumanMessage("I'll ask a few questions", id="item_1"),
            ]
        },
        cfg,
    )
    assert _texts(graph, cfg) == [
        ("A", "Hello... the doctor sent me."),
        ("H", "I'll ask a few questions"),
        ("A", "Sure, go ahead."),
    ]


def test_a_repeated_line_said_twice_stays_twice():
    graph = _graph(["Sorry, can you repeat?", "Sorry, can you repeat?", "Yes."])
    cfg = {"configurable": {"thread_id": "t"}}
    graph.invoke({"messages": [HumanMessage("mumble", id="item_1")]}, cfg)
    graph.invoke(
        {
            "messages": [
                HumanMessage("mumble", id="item_1"),
                AIMessage("Sorry, can you repeat?", id="item_2"),
                HumanMessage("mumble again", id="item_3"),
            ]
        },
        cfg,
    )
    graph.invoke(
        {
            "messages": [
                HumanMessage("mumble", id="item_1"),
                AIMessage("Sorry, can you repeat?", id="item_2"),
                HumanMessage("mumble again", id="item_3"),
                AIMessage("Sorry, can you repeat?", id="item_4"),
                HumanMessage("do you drink?", id="item_5"),
            ]
        },
        cfg,
    )
    assert [t for t in _texts(graph, cfg)] == [
        ("H", "mumble"),
        ("A", "Sorry, can you repeat?"),
        ("H", "mumble again"),
        ("A", "Sorry, can you repeat?"),
        ("H", "do you drink?"),
        ("A", "Yes."),
    ]
