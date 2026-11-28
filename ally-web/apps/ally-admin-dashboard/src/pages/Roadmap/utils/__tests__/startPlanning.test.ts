import { describe, expect, it } from "vitest";

import { en } from "@constants";

import { planningStartedWhileWaiting, startPlanningToast } from "../startPlanning";

const copy = en.roadmapV2.session;

describe("Start planning on an idea whose author already started it (US-13)", () => {
  it("reads as Accept while the idea waits for review with an interview under way", () => {
    expect(
      planningStartedWhileWaiting({
        shownStage: "submitted",
        planHolder: { id: 3, name: "Asha", as: "author" },
      }),
    ).toBe(true);
    expect(
      planningStartedWhileWaiting({
        shownStage: "submitted",
        timeline: [{ kind: "planning_started" }],
      }),
    ).toBe(true);
    expect(planningStartedWhileWaiting({ shownStage: "submitted" })).toBe(false);
    expect(planningStartedWhileWaiting({ shownStage: "planning", planHolder: { id: 3 } })).toBe(
      false,
    );
  });

  it("never reports success when the idea is still waiting afterwards", () => {
    expect(startPlanningToast({ shownStage: "submitted" }, { shownStage: "submitted" })).toEqual({
      ok: false,
      message: copy.planningUnchanged,
    });
  });

  it("says Accepted for a started idea and Planning started otherwise", () => {
    expect(
      startPlanningToast(
        { shownStage: "submitted", planHolder: { id: 3 } },
        { shownStage: "planning" },
      ),
    ).toEqual({ ok: true, message: copy.planningAccepted });
    expect(startPlanningToast({ shownStage: "accepted" }, { shownStage: "planning" })).toEqual({
      ok: true,
      message: copy.planningStarted,
    });
  });
});
