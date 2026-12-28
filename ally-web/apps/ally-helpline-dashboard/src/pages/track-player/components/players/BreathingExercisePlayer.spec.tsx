import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameItemPlayer } from "./GameItemPlayer";
import { StartGameItemPayload, TrackGameKey, TrackItemType } from "../../../../types/tracks";

vi.mock("@api", () => ({
  useRecordGameResultMutation: () => [vi.fn()],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key} ${JSON.stringify(vars)}` : key,
  }),
}));

const completion = { completed: true, sectionCompleted: false, trackCompleted: false };

const payload = (): StartGameItemPayload =>
  ({
    type: TrackItemType.GAME,
    trackItemProgressId: "p1",
    gameKey: TrackGameKey.BREATHING_EXERCISE,
    intro: null,
    bestScore: null,
    playCount: 0,
    completion,
    breathingExercise: {
      inhale: 4,
      holdIn: 2,
      exhale: 4,
      holdOut: 2,
      cycles: 2,
      inhaleText: "Breathe in",
      holdInText: "Hold",
      exhaleText: "Breathe out",
      holdOutText: "Rest",
    },
  }) as StartGameItemPayload;

describe("breathing exercise on the web (OPP-1046)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("plays natively instead of the mobile-only notice, and the item counts as done on open", () => {
    const onCompleted = vi.fn();
    render(<GameItemPlayer payload={payload()} itemId="i1" onCompleted={onCompleted} />);

    expect(screen.getByTestId("breathing-intro")).toBeTruthy();
    expect(screen.queryByText("Mobile-only activity")).toBeNull();
    expect(screen.getByText("tracks2.breathing.defaultIntro")).toBeTruthy();
    expect(onCompleted).toHaveBeenCalledWith(completion);
  });

  it("runs the author's phases for the set number of cycles, then offers it again", () => {
    render(<GameItemPlayer payload={payload()} itemId="i1" onCompleted={vi.fn()} />);
    fireEvent.click(screen.getByText("tracks2.breathing.start"));

    expect(screen.getByText("Breathe in")).toBeTruthy();
    expect(screen.getByText(/cycleProgress.*"current":1/)).toBeTruthy();

    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByText("Hold")).toBeTruthy();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText("Breathe out")).toBeTruthy();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByText("Rest")).toBeTruthy();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText("Breathe in")).toBeTruthy();
    expect(screen.getByText(/cycleProgress.*"current":2/)).toBeTruthy();

    // The second cycle's four phases.
    for (const ms of [4000, 2000, 4000, 2000]) act(() => vi.advanceTimersByTime(ms));
    expect(screen.getByText("tracks2.breathing.done")).toBeTruthy();
    expect(screen.getByText("tracks2.breathing.again")).toBeTruthy();
  });
});
