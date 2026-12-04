import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import { store } from "@store";
import type { RoadmapItemDetail } from "@types";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { SummaryPanel } from "../components/IdeaPanels";

const item = (whyRanks: unknown): RoadmapItemDetail =>
  ({
    id: "id-1",
    code: "OPP-1",
    shownStage: "building",
    statusParts: { stage: "building" },
    summary: { whyRanks },
    can: {},
  }) as unknown as RoadmapItemDetail;

const wrap = (ui: React.ReactElement) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );

describe("Why it ranks here", () => {
  it("lists the facts the card carries and says Prioritize picks count too", () => {
    wrap(
      <SummaryPanel
        item={item({ queueRank: 2, votes: 5, voters: 3, goalsHelped: 1, goalsAssessed: 4 })}
      />,
    );
    expect(screen.getByText(en.roadmapV2.idea.summary.whyRanks)).toBeInTheDocument();
    expect(
      screen.getByText(
        "#2 before building · 5 votes already on it, from 3 people · helps 1 of 4 goals",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(en.roadmapIdeaToPlan.whyRanks.picksNote)).toBeInTheDocument();
  });

  it("says nothing at all when there are no facts to list", () => {
    wrap(<SummaryPanel item={item({ queueRank: null, votes: 0, voters: 0, goalsAssessed: 0 })} />);
    expect(screen.queryByText(en.roadmapV2.idea.summary.whyRanks)).not.toBeInTheDocument();
    expect(screen.queryByText(en.roadmapIdeaToPlan.whyRanks.picksNote)).not.toBeInTheDocument();
  });
});
