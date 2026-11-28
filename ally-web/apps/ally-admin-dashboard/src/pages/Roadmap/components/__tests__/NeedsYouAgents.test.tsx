import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ROUTES } from "@constants";

import { NeedsYouAgents } from "../NeedsYouAgents";

const markRead = vi.fn();
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMarkRoadmapNoticesReadMutation: () => [markRead, { isLoading: false }],
}));

const renderIt = (agents: Parameters<typeof NeedsYouAgents>[0]["agents"]) =>
  render(
    <MemoryRouter>
      <NeedsYouAgents agents={agents} />
    </MemoryRouter>,
  );

describe("Needs you's agent lines (US-40)", () => {
  it("says what waits and opens where it is decided", () => {
    renderIt([
      { key: "suggestedDrafts", count: 3, since: null },
      { key: "debriefHandoff", count: 1, since: null },
    ]);
    expect(
      screen.getByRole("link", { name: /3 suggested drafts from the PM Agent to review/ }),
    ).toHaveAttribute("href", ROUTES.ROADMAP_SUGGESTED);
    expect(
      screen.getByRole("link", {
        name: /1 Debrief hand-off waiting for a builder or Owner to approve/,
      }),
    ).toHaveAttribute("href", ROUTES.DEBRIEFS_CHANGES);
  });

  it("marks a proposed-lesson notice read when its line is opened", () => {
    renderIt([{ key: "lessonsProposed", count: 2, since: null, noticeIds: ["n1", "n2"] }]);
    fireEvent.click(screen.getByRole("link", { name: /proposed 2 lessons/ }));
    expect(markRead).toHaveBeenCalledWith({ ids: ["n1", "n2"] });
  });

  it("renders nothing when nothing waits, or for a line this build does not know", () => {
    const { container } = renderIt([{ key: "unknown" as never, count: 1, since: null }]);
    expect(container).toBeEmptyDOMElement();
  });
});
