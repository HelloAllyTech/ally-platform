import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RoleplayInterviewPlan } from "@types";
import { layOutPlanStates } from "@utils/roleplayStates";

import { RoleplayPlanCard } from "../RoleplayPlanCard";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

const plan: RoleplayInterviewPlan = {
  version: 1,
  title: "Riya: a quiet hint",
  scenario: "A late-night call to a student helpline.",
  characterSheet: { name: "Riya", summary: "20", hides: "x", opensUpWhen: "y", speaks: "z" },
  roleplayType: { id: "risk_disclosure", name: "Risk disclosure", reason: "asks about suicide" },
  learningMoments: [
    {
      opening: "Mentions not sleeping",
      targetBehaviour: "Reflects the feeling",
      temptation: "give sleep tips",
      state: "Hinting",
    },
  ],
  moments: ["Mentions not sleeping"],
  states: [
    { name: "Rupture", guidelines: "Goes quiet.", scoreLower: -60, scoreUpper: 0 },
    { name: "Hinting", guidelines: "Deflects.", scoreLower: 0, scoreUpper: 60, starting: true },
    { name: "Ready to end", guidelines: "Agrees a next step.", scoreLower: 60, scoreUpper: 120 },
  ],
  passCriteria: { helpful: ["Asks directly"], unhelpful: ["Changes the subject"] },
  openingLine: "I don't know why I called.",
};

describe("the plan's state ladder (IDEA-0964)", () => {
  it("shows the type, every state with its range and where it starts, and each moment", () => {
    render(<RoleplayPlanCard plan={plan} onApprove={vi.fn()} approving={false} approved={false} />);
    expect(screen.getByTestId("plan-type").textContent).toContain("Roleplay type: Risk disclosure");
    expect(screen.getByTestId("plan-scenario").textContent).toBe(
      "A late-night call to a student helpline.",
    );
    const states = screen.getByTestId("plan-states").textContent ?? "";
    expect(states).toContain("Rupture (-60 to 0)");
    expect(states).toContain("Hinting (0 to 60)");
    expect(states).toContain("Starts here");
    expect(screen.getByTestId("plan-moments").textContent).toContain(
      'From "Hinting" · practises: Reflects the feeling · tempts: give sleep tips',
    );
  });

  it("builds the plan's own ranges exactly, and older plans by mode", () => {
    const built = layOutPlanStates(plan.states, "practice");
    expect(built.map(s => [s.name, s.scoreLower, s.scoreUpper, s.ragEnabled])).toEqual([
      ["Rupture", -60, 0, false],
      ["Hinting", 0, 60, true],
      ["Ready to end", 60, 120, true],
    ]);
    const legacy = layOutPlanStates([{ name: "Guarded", guidelines: "Short." }], "practice");
    expect(legacy.map(s => [s.name, s.scoreLower, s.scoreUpper])).toEqual([
      ["Pulling away", -140, 0],
      ["Guarded", 0, 70],
    ]);
  });
});
