import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  Checklist,
  ChecklistMode,
  ParticipantCard,
  StateStepper,
  TurnIndicator,
  TurnState,
} from "../index";

describe("TurnIndicator", () => {
  it("says whose turn it is, and nothing while idle", () => {
    const { container, rerender } = render(<TurnIndicator turnState={TurnState.AI_SPEAKING} />);
    expect(screen.getByRole("status")).toHaveTextContent("Speaking...");
    rerender(<TurnIndicator turnState={TurnState.IDLE} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("uses smaller text and padding when compact, with the same words", () => {
    const { rerender } = render(<TurnIndicator turnState={TurnState.USER_TURN_TO_LISTEN} />);
    expect(screen.getByRole("status")).toHaveTextContent("Your turn to listen");
    expect(screen.getByRole("status").className).toContain("px-ds-3");
    rerender(<TurnIndicator turnState={TurnState.USER_TURN_TO_LISTEN} compact />);
    expect(screen.getByRole("status")).toHaveTextContent("Your turn to listen");
    expect(screen.getByRole("status").className).toContain("px-ds-1");
  });

  it("takes its words from the labels it is given", () => {
    render(
      <TurnIndicator
        turnState={TurnState.THINKING}
        labels={{
          speaking: "s",
          listening: "l",
          yourTurnToSpeak: "a",
          yourTurnToListen: "b",
          thinking: "Pensando...",
          paused: "p",
        }}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Pensando...");
  });
});

describe("ParticipantCard", () => {
  it("shows the name and the turn pill, in both sizes", () => {
    const { rerender } = render(<ParticipantCard name="Asha" turnState={TurnState.AI_SPEAKING} />);
    expect(screen.getByText("Asha")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Speaking...");
    rerender(<ParticipantCard name="Asha" turnState={TurnState.AI_SPEAKING} compact />);
    expect(screen.getByText("Asha")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Speaking...");
  });

  it("shows no turn pill when there is no turn state or it is idle", () => {
    const { rerender } = render(<ParticipantCard name="Asha" />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<ParticipantCard name="Asha" turnState={TurnState.IDLE} />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the picture when there is one and a silhouette when not", () => {
    const { container, rerender } = render(<ParticipantCard name="Asha" imageUrl="/asha.jpg" />);
    expect(screen.getByAltText("Asha")).toHaveAttribute("src", "/asha.jpg");
    rerender(<ParticipantCard name="Asha" />);
    expect(screen.queryByAltText("Asha")).toBeNull();
    expect(container.querySelector("svg.lucide-user")).not.toBeNull();
  });

  it("marks a muted person with a muted mic and rings a speaking one", () => {
    const { container, rerender } = render(<ParticipantCard name="Asha" muted compact />);
    expect(container.querySelector("svg.lucide-mic-off")).not.toBeNull();
    rerender(<ParticipantCard name="Asha" speaking />);
    expect(container.querySelector("svg.lucide-mic-off")).toBeNull();
    expect(container.innerHTML).toContain("border-ds-immersive-accent");
  });
});

describe("StateStepper", () => {
  const states = [
    { id: "1", name: "Opening" },
    { id: "2", name: "Exploring" },
    { id: "3", name: "Closing" },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-01-01T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("lists every stage, marking the current one", () => {
    render(<StateStepper states={states} currentIndex={1} hideTimeBar />);
    for (const s of states) expect(screen.getByText(s.name)).toBeInTheDocument();
    expect(screen.getByTestId("state-stepper-state-2")).toHaveAttribute("aria-current", "step");
    expect(screen.getByTestId("state-stepper-state-1")).not.toHaveAttribute("aria-current");
    expect(screen.queryByTestId("state-stepper-title")).toBeNull();
  });

  it("shows the time row and bar only when it knows the start and the length", () => {
    const start = new Date("2024-01-01T10:00:00Z").toISOString();
    const { rerender } = render(<StateStepper states={states} currentIndex={0} />);
    expect(screen.queryByTestId("state-stepper-timer")).toBeNull();
    rerender(
      <StateStepper states={states} currentIndex={0} startTime={start} maxTimeSeconds={600} />,
    );
    expect(screen.getByTestId("state-stepper-title")).toHaveTextContent("Session Progress");
    expect(screen.getByTestId("state-stepper-timer")).toHaveTextContent("00:00 / 10:00");
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.getByTestId("state-stepper-timer")).toHaveTextContent("00:05 / 10:00");
  });

  it("copes with no stages", () => {
    const { container } = render(<StateStepper states={[]} currentIndex={0} hideTimeBar />);
    expect(container.querySelector("ol")).toBeNull();
  });
});

describe("Checklist", () => {
  const items = [
    { id: "b", name: "Reflect feelings", rank: 2, message: "Say it back" },
    { id: "a", name: "Ask open questions", rank: 1, message: "Not yes/no" },
  ];

  it("shows nothing when off", () => {
    const { container } = render(
      <Checklist mode={ChecklistMode.OFF} items={items} triggeredIds={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("sorts by rank, counts what is done and ticks those items", () => {
    render(<Checklist mode={ChecklistMode.GUIDED} items={items} triggeredIds={["a"]} />);
    const names = screen
      .getAllByText(/Ask open questions|Reflect feelings/)
      .map(n => n.textContent);
    expect(names).toEqual(["Ask open questions", "Reflect feelings"]);
    expect(screen.getByText("Session Checklist")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText(/2 completed/)).toBeInTheDocument();
  });

  it("opens a guided item to read its message", () => {
    render(<Checklist mode={ChecklistMode.GUIDED} items={items} triggeredIds={[]} hideHeader />);
    expect(screen.queryByText("Not yes/no")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Ask open questions/ }));
    expect(screen.getByText("Not yes/no")).toBeInTheDocument();
  });

  it("hides an unguided item's name until it is done, showing its rank", () => {
    render(
      <Checklist mode={ChecklistMode.UNGUIDED} items={items} triggeredIds={["a"]} hideHeader />,
    );
    expect(screen.getByText("Ask open questions")).toBeInTheDocument();
    expect(screen.queryByText("Reflect feelings")).toBeNull();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("in list mode shows no progress count or ticks", () => {
    render(<Checklist mode={ChecklistMode.LIST} items={items} triggeredIds={[]} hideHeader />);
    expect(screen.queryByText(/completed/)).toBeNull();
    expect(screen.getByText("Ask open questions")).toBeInTheDocument();
  });

  it("uses the labels it is given, leaving unset ones at English", () => {
    render(
      <Checklist
        mode={ChecklistMode.GUIDED}
        items={items}
        triggeredIds={[]}
        labels={{ title: "Lista", completed: undefined }}
      />,
    );
    expect(screen.getByText("Lista")).toBeInTheDocument();
    expect(screen.getByText(/0 completed|2 completed/)).toBeInTheDocument();
  });
});
