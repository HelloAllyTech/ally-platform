import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** `/roadmap/strategy`: a Product Hub holder's Questions view only points to Decisions. */
const w = vi.hoisted(() => ({ features: [] as string[], props: [] as unknown[] }));

vi.mock("@hooks", () => ({ useUser: () => ({ features: w.features }) }));
vi.mock("@pages/Roadmap/strategy/RoadmapStrategyPage", () => ({
  RoadmapStrategyPage: (p: unknown) => {
    w.props.push(p);
    return <p>old strategy page</p>;
  },
}));

const { RoadmapStrategyRoute } = await import("@pages/Roadmap/strategy/RoadmapStrategyRoute");

describe("the old Strategy route", () => {
  beforeEach(() => {
    w.props.length = 0;
  });

  it("tells the page to send a Product Hub holder's questions to Decisions", () => {
    w.features = ["product_hub"];
    render(
      <MemoryRouter>
        <RoadmapStrategyRoute />
      </MemoryRouter>,
    );
    expect(w.props.at(-1)).toEqual({ questionsInDecisions: true });
  });

  it("leaves the page exactly as it was for everyone else", () => {
    w.features = ["strategy_agent"];
    render(
      <MemoryRouter>
        <RoadmapStrategyRoute />
      </MemoryRouter>,
    );
    expect(w.props.at(-1)).toEqual({ questionsInDecisions: false });
    expect(screen.getByText("old strategy page")).toBeTruthy();
  });
});
