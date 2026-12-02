import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BUILD_COPY } from "../create/copy";
import { CreateProgress, stepState } from "../create/CreateProgress";

import type { CreateStage } from "../create/CreateProgress";

const P = BUILD_COPY.progress;
const seen = (...stages: CreateStage[]) => new Set<CreateStage>(stages);

describe("Create progress", () => {
  it("reads a step as done, skipped, current or upcoming", () => {
    const visited = seen("start", "yours");
    expect(stepState("start", "try", visited)).toBe("done");
    expect(stepState("info", "try", visited)).toBe("skipped");
    expect(stepState("yours", "try", visited)).toBe("done");
    expect(stepState("try", "try", visited)).toBe("current");
    expect(stepState("yours", "info", visited)).toBe("upcoming");
  });

  it("names every step, marks the current one, and says done and skipped in words", () => {
    render(<CreateProgress current="yours" visited={seen("start", "yours")} />);
    const nav = screen.getByRole("navigation", { name: P.label });
    expect(nav.textContent).toContain(P.steps.start);
    expect(nav.textContent).toContain(P.steps.try);
    const current = screen.getByTestId("create-step-yours");
    expect(current.getAttribute("aria-current")).toBe("step");
    expect(screen.getByTestId("create-step-start").textContent).toContain(P.states.done);
    expect(screen.getByTestId("create-step-info").textContent).toContain(P.states.skipped);
    expect(screen.getByTestId("create-step-try").textContent).not.toContain(P.states.done);
  });
});
