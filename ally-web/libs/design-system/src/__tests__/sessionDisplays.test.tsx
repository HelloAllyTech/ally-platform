import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EventFeed, ScoreMeter, SessionTimeBar, SessionTimer } from "../index";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2024-01-01T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const start = new Date("2024-01-01T10:00:00Z").toISOString();

describe("SessionTimer", () => {
  it("shows the elapsed time and the label", () => {
    render(<SessionTimer startTime={start} timeLimit={600} label="Session Duration:" />);
    expect(screen.getByTestId("session-timer-value")).toHaveTextContent("00:00");
    expect(screen.getByTestId("session-timer-label")).toHaveTextContent("Session Duration:");
    act(() => void vi.advanceTimersByTime(65_000));
    expect(screen.getByTestId("session-timer-value")).toHaveTextContent("01:05");
  });

  it("warns once as the limit nears and ends the session a little past it", async () => {
    const onWarning = vi.fn();
    const onTimeLimit = vi.fn();
    render(
      <SessionTimer
        startTime={start}
        timeLimit={60}
        onWarning={onWarning}
        onTimeLimit={onTimeLimit}
      />,
    );
    await vi.advanceTimersByTimeAsync(31_000);
    expect(onWarning).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onTimeLimit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(45_000);
    expect(onTimeLimit).toHaveBeenCalledTimes(1);
  });

  it("holds still and calls nothing while paused", async () => {
    const onWarning = vi.fn();
    const onTimeLimit = vi.fn();
    render(
      <SessionTimer
        startTime={start}
        timeLimit={60}
        isPaused
        onWarning={onWarning}
        onTimeLimit={onTimeLimit}
      />,
    );
    await vi.advanceTimersByTimeAsync(80_000);
    expect(onWarning).not.toHaveBeenCalled();
    expect(onTimeLimit).not.toHaveBeenCalled();
    expect(screen.getByTestId("session-timer-value")).toHaveTextContent("00:00");
  });

  it("keeps its clock when the parent re-renders with new callbacks", async () => {
    const onWarning = vi.fn();
    const onTimeLimit = vi.fn();
    const { rerender } = render(
      <SessionTimer
        startTime={start}
        timeLimit={10}
        onWarning={onWarning}
        onTimeLimit={onTimeLimit}
      />,
    );
    for (let i = 0; i < 24; i++) {
      await vi.advanceTimersByTimeAsync(500);
      rerender(
        <SessionTimer
          startTime={start}
          timeLimit={10}
          onWarning={() => onWarning()}
          onTimeLimit={() => onTimeLimit()}
        />,
      );
    }
    expect(onWarning).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(onTimeLimit).toHaveBeenCalled();
  });
});

describe("SessionTimeBar", () => {
  it("shows nothing until it knows the start and the length", () => {
    const { container, rerender } = render(<SessionTimeBar maxTimeSeconds={600} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SessionTimeBar startTime={start} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows elapsed / total, advances each second and freezes while paused", () => {
    const { rerender } = render(<SessionTimeBar startTime={start} maxTimeSeconds={600} />);
    expect(screen.getByTestId("session-time-bar-value")).toHaveTextContent("00:00 / 10:00");
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.getByTestId("session-time-bar-value")).toHaveTextContent("00:05 / 10:00");
    expect(screen.getByTestId("session-time-bar-fill")).toHaveStyle({
      width: "0.8333333333333334%",
    });
    rerender(<SessionTimeBar startTime={start} maxTimeSeconds={600} isPaused />);
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.getByTestId("session-time-bar-value")).toHaveTextContent("00:05 / 10:00");
  });
});

describe("ScoreMeter", () => {
  it("draws the five steps and puts the marker at the score", () => {
    render(<ScoreMeter score={0} label="Points" />);
    for (const level of ["Very Low", "Low", "Neutral", "Good", "Very Good"]) {
      expect(screen.getByTestId(`score-meter-level-${level}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("score-meter-label")).toHaveTextContent("Points");
    expect(screen.getByTestId("score-meter-indicator")).toHaveStyle({ left: "50%" });
  });

  it("holds scores beyond the ends at the ends", () => {
    const { rerender } = render(<ScoreMeter score={-500} />);
    expect(screen.getByTestId("score-meter-indicator")).toHaveStyle({ left: "0%" });
    rerender(<ScoreMeter score={500} />);
    expect(screen.getByTestId("score-meter-indicator")).toHaveStyle({ left: "100%" });
  });
});

describe("EventFeed", () => {
  const ts = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60000).toISOString();

  it("shows nothing without events, and leaves out incomplete ones", () => {
    const { container, rerender } = render(<EventFeed events={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<EventFeed events={[{ emoji: "", message: "x", timestamp: ts(0) }]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists events with how long ago, dims the older ones, and can hide its title", () => {
    const events = [
      { emoji: "🙂", message: "Warm opening", timestamp: ts(3) },
      { emoji: "👍", message: "Good question", timestamp: ts(0) },
    ];
    const { rerender } = render(<EventFeed events={events} />);
    expect(screen.getByText("AI Feedback")).toBeInTheDocument();
    expect(screen.getByTestId("event-feed-message-0")).toHaveTextContent("🙂 Warm opening");
    expect(screen.getByTestId("event-feed-time-0")).toHaveTextContent("3 mins");
    expect(screen.getByTestId("event-feed-time-1")).toHaveTextContent("now");
    expect(screen.getByTestId("event-feed-item-0").className).toContain("opacity-50");
    expect(screen.getByTestId("event-feed-item-1").className).toContain("opacity-100");
    rerender(<EventFeed events={events} hideHeader />);
    expect(screen.queryByText("AI Feedback")).toBeNull();
  });
});
