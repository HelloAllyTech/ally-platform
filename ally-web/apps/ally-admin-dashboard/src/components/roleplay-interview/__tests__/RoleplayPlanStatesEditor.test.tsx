import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import { RoleplayInterviewPlan } from "@types";

import { RoleplayPlanCard } from "../RoleplayPlanCard";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

const s = en.roleplayInterview.plan.editStates;

const plan: RoleplayInterviewPlan = {
  version: 2,
  title: "Kamakshi: caring alone",
  characterSheet: { name: "Kamakshi", summary: "45", hides: "x", opensUpWhen: "y", speaks: "z" },
  moments: ["Mentions her mother forgets her name"],
  learningMoments: [
    {
      opening: "Mentions her mother forgets her name",
      targetBehaviour: "Reflects the feeling",
      temptation: "give advice",
      state: "Guarded",
    },
  ],
  states: [
    { name: "Rupture", guidelines: "Goes quiet.", scoreLower: -60, scoreUpper: 0 },
    {
      name: "Guarded",
      guidelines: "Short answers.",
      scoreLower: 0,
      scoreUpper: 60,
      starting: true,
    },
    { name: "Opening up", guidelines: "Shares more.", scoreLower: 60, scoreUpper: 120 },
    { name: "Ready to end", guidelines: "Agrees a next step.", scoreLower: 120, scoreUpper: 180 },
  ],
  passCriteria: { helpful: ["Reflects feelings"], unhelpful: ["Gives advice"] },
  openingLine: "I only have a few minutes.",
};

const renderCard = (onSaveStates = vi.fn().mockResolvedValue(null), extra = {}) => {
  render(
    <RoleplayPlanCard
      plan={plan}
      onApprove={vi.fn()}
      approving={false}
      approved={false}
      onSaveStates={onSaveStates}
      {...extra}
    />,
  );
  fireEvent.click(screen.getByText(en.roleplayInterview.plan.editStatesButton));
  return onSaveStates;
};

const row = (index: number) => screen.getByTestId(`plan-state-row-${index}`);
const inputs = (index: number) => row(index).querySelectorAll("input");

describe("editing the plan's states on the card", () => {
  it("renames a state and moves where it ends; the next state follows, and the edit is saved", async () => {
    const onSave = renderCard();
    fireEvent.change(inputs(1)[0], { target: { value: "Testing the learner" } });
    fireEvent.change(inputs(1)[2], { target: { value: "80" } });
    // Opening up now starts at 80, so it is only 40 wide: flagged, and Save is off.
    expect(screen.getByTestId("plan-states-problems").textContent).toContain(
      s.tooNarrow("Opening up", 40, 50),
    );
    expect(screen.getByText(s.save).closest("button")!.disabled).toBe(true);
    fireEvent.change(inputs(2)[2], { target: { value: "140" } });
    fireEvent.change(inputs(3)[2], { target: { value: "200" } });
    expect(screen.queryByTestId("plan-states-problems")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByText(s.save));
    });
    expect(onSave).toHaveBeenCalledWith([
      {
        name: "Rupture",
        guidelines: "Goes quiet.",
        scoreLower: -60,
        scoreUpper: 0,
        from: "Rupture",
      },
      {
        name: "Testing the learner",
        guidelines: "Short answers.",
        scoreLower: 0,
        scoreUpper: 80,
        from: "Guarded",
      },
      {
        name: "Opening up",
        guidelines: "Shares more.",
        scoreLower: 80,
        scoreUpper: 140,
        from: "Opening up",
      },
      {
        name: "Ready to end",
        guidelines: "Agrees a next step.",
        scoreLower: 140,
        scoreUpper: 200,
        from: "Ready to end",
      },
    ]);
    // Saved: back to the plan view.
    expect(screen.queryByTestId("plan-states-editor")).toBeNull();
  });

  it("keeps Rupture and Ready to end named, adds a state before Ready to end and removes one", () => {
    renderCard();
    expect(inputs(0)[0].readOnly).toBe(true);
    expect(inputs(3)[0].readOnly).toBe(true);
    fireEvent.click(screen.getByText(s.add));
    expect(screen.getByTestId("plan-state-row-4")).toBeTruthy();
    // The new state is 50 wide from where Opening up ends; Ready to end keeps its 60.
    expect([inputs(3)[1].value, inputs(3)[2].value]).toEqual(["120", "170"]);
    expect([inputs(4)[1].value, inputs(4)[2].value]).toEqual(["170", "230"]);
    expect(screen.getByTestId("plan-states-problems").textContent).toContain(s.needsName(4));
    fireEvent.click(screen.getByLabelText(s.removeLabel(s.untitled(4))));
    expect(screen.queryByTestId("plan-state-row-4")).toBeNull();
  });

  it("shows the server's problems and stays open when the edit is refused", async () => {
    renderCard(vi.fn().mockResolvedValue(['The first state must be "Rupture".']));
    await act(async () => {
      fireEvent.click(screen.getByText(s.save));
    });
    expect(screen.getByTestId("plan-states-problems").textContent).toContain(
      'The first state must be "Rupture".',
    );
    expect(screen.getByTestId("plan-states-editor")).toBeTruthy();
  });

  it("can't be approved while out of date or while the states are being edited", () => {
    renderCard(undefined, { outOfDate: true });
    expect(screen.getByTestId("plan-out-of-date")).toBeTruthy();
    expect(screen.getByText(en.roleplayInterview.plan.approve).closest("button")!.disabled).toBe(
      true,
    );
  });
});
