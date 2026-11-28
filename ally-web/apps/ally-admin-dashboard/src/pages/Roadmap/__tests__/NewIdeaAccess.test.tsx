import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import { store } from "@store";

let mockCanFile = true;
vi.mock("../hooks/useCanFileIdeas", () => ({ useCanFileIdeas: () => mockCanFile }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSearchRoadmapQuery: () => ({ data: { items: [], recent: [] }, isFetching: false }),
}));
vi.mock("../drafts/DraftView", () => ({ DraftView: () => <div>the draft form</div> }));

import { QuickOpen } from "../components/QuickOpen";
import { RoadmapNewIdeaPage } from "../RoadmapNewIdeaPage";

beforeEach(() => {
  mockCanFile = true;
});

describe("only people who can file are offered New idea (US-10)", () => {
  const quickOpen = () =>
    render(
      <Provider store={store}>
        <MemoryRouter>
          <QuickOpen
            open
            onClose={() => undefined}
            onOpenIdea={() => undefined}
            onOpenView={() => undefined}
            views={[]}
            fullScreen={false}
          />
        </MemoryRouter>
      </Provider>,
    );

  it("Quick open lists New idea for someone who can file", () => {
    quickOpen();
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
      expect.stringContaining(en.roadmapV2.newIdea.button),
    ]);
  });

  it("Quick open does not list New idea for a Viewer", () => {
    mockCanFile = false;
    quickOpen();
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("the New idea route explains why instead of showing a form that can only fail", () => {
    mockCanFile = false;
    render(
      <MemoryRouter>
        <RoadmapNewIdeaPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(en.roadmapV2.draft.cannotFile.title)).toBeInTheDocument();
    expect(screen.queryByText("the draft form")).not.toBeInTheDocument();
  });

  it("and shows the form to someone who can", () => {
    render(
      <MemoryRouter>
        <RoadmapNewIdeaPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("the draft form")).toBeInTheDocument();
  });
});
