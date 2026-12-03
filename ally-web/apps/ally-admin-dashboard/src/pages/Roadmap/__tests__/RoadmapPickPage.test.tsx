import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ROUTES, en } from "@constants";
import type { RoadmapPairIdea, RoadmapPairPickResponse } from "@types";

const mockPick = vi.fn();
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePickRoadmapPairMutation: () => [mockPick],
}));

import { RoadmapPickPage, pickDateLabel } from "../RoadmapPickPage";

const copy = en.roadmapPick;

const ideaA: RoadmapPairIdea = {
  id: "opp-a",
  code: "OPP-0972",
  displayCode: "IDEA-0972",
  title: "Phone-OTP sign-up for self-serve learners",
  body: "Let a visitor create an account with a phone number.\nNo admin needed.",
  effort: "m",
  productGoal: "Learning",
  stage: "new",
};
const ideaB: RoadmapPairIdea = {
  id: "opp-b",
  code: "OPP-0958",
  displayCode: "IDEA-0958",
  title: "AI spend guardrails",
  body: null,
  effort: null,
  productGoal: "Platform",
  stage: "new",
};

const response = (over: Partial<RoadmapPairPickResponse> = {}): RoadmapPairPickResponse => ({
  pickId: "pick-1",
  outcome: "recorded",
  slot: 1,
  pairsThatDay: 3,
  sentOn: "2026-12-03",
  chosen: ideaA,
  other: ideaB,
  ...over,
});

/** A mutation trigger's result: RTK Query's `.unwrap()`. */
const answers = (result: Promise<RoadmapPairPickResponse>) => ({ unwrap: () => result });
const refusal = (status: number) => answers(Promise.reject({ status, data: {} }));

let currentPath = "";
const PathProbe: React.FC = () => {
  currentPath = useLocation().pathname;
  return null;
};

const renderAt = (pickId: string, opportunityId: string) =>
  render(
    <MemoryRouter initialEntries={[ROUTES.ROADMAP_PICK(pickId, opportunityId)]}>
      <PathProbe />
      <Routes>
        <Route
          path={ROUTES.ROADMAP_PICK(":pickId", ":opportunityId")}
          element={<RoadmapPickPage />}
        />
        <Route path="/roadmap" element={<div>RoadmapQueue</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("RoadmapPickPage", () => {
  beforeEach(() => {
    mockPick.mockReset();
    currentPath = "";
  });

  it("records the pick as soon as the card opens, then shows that idea full screen", async () => {
    mockPick.mockReturnValue(answers(Promise.resolve(response())));
    renderAt("pick-1", "opp-a");

    expect(screen.getByTestId("pick-loading")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: ideaA.title })).toBeInTheDocument();
    expect(mockPick).toHaveBeenCalledTimes(1);
    expect(mockPick).toHaveBeenCalledWith({ pickId: "pick-1", opportunityId: "opp-a" });

    expect(screen.getByText("IDEA-0972")).toBeInTheDocument();
    expect(screen.getByTestId("pick-label")).toHaveTextContent("Your pick · 1 of 3 · Thu 3 Dec");
    expect(screen.getByText("Medium · Learning")).toBeInTheDocument();
    expect(screen.getByText(/No admin needed\./)).toBeInTheDocument();
    expect(screen.getByTestId("pick-confirmation")).toHaveTextContent(
      "Picked over IDEA-0958 · AI spend guardrails",
    );
    expect(screen.getByRole("link", { name: copy.openInRoadmap })).toHaveAttribute(
      "href",
      "/roadmap/i/IDEA-0972",
    );
  });

  it("switches the pick to the other card, in place of this one in history", async () => {
    mockPick
      .mockReturnValueOnce(answers(Promise.resolve(response())))
      .mockReturnValueOnce(
        answers(Promise.resolve(response({ outcome: "changed", chosen: ideaB, other: ideaA }))),
      );
    renderAt("pick-1", "opp-a");

    fireEvent.click(await screen.findByRole("button", { name: "Switch to IDEA-0958" }));

    expect(await screen.findByRole("heading", { level: 1, name: ideaB.title })).toBeInTheDocument();
    expect(mockPick).toHaveBeenCalledTimes(2);
    expect(mockPick).toHaveBeenLastCalledWith({ pickId: "pick-1", opportunityId: "opp-b" });
    expect(currentPath).toBe("/roadmap/pick/pick-1/opp-b");
    expect(screen.getByTestId("pick-confirmation")).toHaveTextContent(
      "Pick changed: this one over IDEA-0972",
    );
    // No size on this one: the line is just its area.
    expect(screen.getByText("Platform")).toBeInTheDocument();
  });

  it("says a pair sent to someone else can't count, and offers the Roadmap", async () => {
    mockPick.mockReturnValue(refusal(403));
    renderAt("pick-1", "opp-a");

    expect(await screen.findByTestId("pick-error")).toHaveTextContent(copy.notYours);
    expect(screen.getByRole("link", { name: copy.toRoadmap })).toHaveAttribute("href", "/roadmap");
    expect(screen.queryByRole("button", { name: copy.retry })).not.toBeInTheDocument();
  });

  it("says an old pair wasn't counted, and offers no switch", async () => {
    mockPick.mockReturnValue(
      answers(Promise.resolve(response({ outcome: "expired", sentOn: "2026-11-02" }))),
    );
    renderAt("pick-1", "opp-a");

    expect(await screen.findByTestId("pick-confirmation")).toHaveTextContent(
      "This pair is from Mon 2 Nov. Picks close after 14 days, so this one wasn't counted.",
    );
    expect(screen.queryByRole("button", { name: /Switch to/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.openInRoadmap })).toBeInTheDocument();
  });

  it("names a missing pair and an idea from outside it in plain words", async () => {
    mockPick.mockReturnValue(refusal(404));
    const { unmount } = renderAt("gone", "opp-a");
    expect(await screen.findByTestId("pick-error")).toHaveTextContent(copy.notFound);
    unmount();

    mockPick.mockReturnValue(refusal(400));
    renderAt("pick-1", "opp-z");
    expect(await screen.findByTestId("pick-error")).toHaveTextContent(copy.notInPair);
  });

  it("offers a retry when the server couldn't record it, and records on the retry", async () => {
    mockPick
      .mockReturnValueOnce(refusal(502))
      .mockReturnValueOnce(answers(Promise.resolve(response())));
    renderAt("pick-1", "opp-a");

    expect(await screen.findByTestId("pick-error")).toHaveTextContent(copy.failed);
    fireEvent.click(screen.getByRole("button", { name: copy.retry }));

    await waitFor(() => expect(mockPick).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("heading", { level: 1, name: ideaA.title })).toBeInTheDocument();
  });
});

describe("pickDateLabel", () => {
  it("reads the email's day as a calendar date, whatever the browser's time zone", () => {
    expect(pickDateLabel("2026-12-03")).toBe("Thu 3 Dec");
    expect(pickDateLabel("2026-01-01")).toBe("Thu 1 Jan");
  });

  it("is empty for anything that isn't a YYYY-MM-DD day", () => {
    expect(pickDateLabel("")).toBe("");
    expect(pickDateLabel(null)).toBe("");
    expect(pickDateLabel("3 Dec")).toBe("");
  });
});
