import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { IdeaPage } from "../home/IdeaPage";

/**
 * Chunk 10d: every title and heading in the Hub is readable in full. Page and card headings wrap
 * with no ellipsis and no line clamp; only list rows clamp at three lines (with the full text on
 * hover), and only chips may cut off (also with hover).
 */
const LONG =
  "Need for easier access to quiz scores for funders, so programme managers can send each funder the cohort results they ask for at renewal without exporting spreadsheets by hand";

// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeasQuery: () => ({ data: [] }),
  useDeleteHubIdeaMutation: () => [vi.fn(), { isLoading: false }],
  useHubIdeaActionMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubIdeaQuery: () => ({
    data: {
      idea: {
        id: "i-1",
        title: LONG,
        type: null,
        area: null,
        state: "in_interview",
        createdAt: "2026-12-01T00:00:00Z",
      },
      links: [],
      similar: [],
      opportunity: null,
    },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../home/IdeaInterview", () => ({
  IdeaInterview: () => null,
  InterviewComposer: () => null,
  useInterview: () => ({ data: undefined }),
}));
vi.mock("../home/CaseSoFar", () => ({ CaseProgress: () => null, CaseSoFar: () => null }));
vi.mock("../home/IdeaPieces", () => ({ IdeaPieces: () => null }));
vi.mock("../home/IdeaParts", () => ({
  IdeaFacts: () => null,
  IdeaLink: () => null,
  IdeaStatusChip: () => null,
  SimilarIdeas: () => null,
}));

const CUTS = /\b(truncate|line-clamp-\d|text-ellipsis|whitespace-nowrap)\b/;

/** No ellipsis or clamp on the heading itself, nor on anything around it inside the page. */
const expectReadableInFull = (el: HTMLElement) => {
  for (let at: HTMLElement | null = el; at && at.tagName !== "MAIN"; at = at.parentElement)
    expect(at.className).not.toMatch(CUTS);
  expect(el.className).toContain("break-words");
};

describe("readable titles (chunk 10d)", () => {
  // Revamp R1: from md up the Hub header names the idea on one line (ellipsis, full title on
  // hover, canvas "Revamp · act first"); on a phone the page's own heading wraps it in full.
  it("wraps an idea's page heading in full on a phone, with no ellipsis", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub/ideas/i-1"]}>
        <Routes>
          <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const heading = screen.getByTestId("idea-title");
    expect(heading.textContent).toBe(LONG);
    expect(heading.className).toContain("md:hidden");
    expectReadableInFull(heading);
  });
});
