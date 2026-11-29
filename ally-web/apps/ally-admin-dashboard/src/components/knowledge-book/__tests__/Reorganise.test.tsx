import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomeSavesContext } from "../../../pages/AssistantHome/useHomeField";
import { book, rejects } from "./apiMock";
import { BOT, chapter, source } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { KnowledgeBook } = await import("../KnowledgeBook");
const { Reorganise, regroupWorkingLabel } = await import("../Reorganise");

const phone = (on: boolean) =>
  (window.matchMedia as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    (query: string) => ({
      matches: on && query.includes("max-width: 767px"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );

const regroup = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  state: "staging",
  step: "reading",
  locked: true,
  progress: { done: 1, total: 3, current: "Volunteer guide" },
  estimate: null,
  review: null,
  skipped: [],
  error: null,
  startedAt: "2026-11-29T10:00:00Z",
  appliedAt: null,
  undoneAt: null,
  discardedAt: null,
  undoUntil: null,
  canUndo: false,
  operationId: null,
  ...over,
});

const plan = (over: Record<string, unknown> = {}) => ({
  live: true,
  available: true,
  reason: null,
  estimate: {
    sources: 3,
    passages: 120,
    handPassages: 2,
    chaptersNow: 6,
    costUsd: 0.0123,
    worstCaseUsd: 0.02,
    allyPaysUsd: 0,
    minutes: 2,
    questions: 40,
  },
  skipped: [],
  busy: [],
  canSpend: true,
  current: null,
  ...over,
});

const renderBook = (canEdit = true) =>
  render(
    <HomeSavesContext.Provider value={{ changed: vi.fn(), status: vi.fn() }}>
      <KnowledgeBook botId={BOT} canEdit={canEdit} />
    </HomeSavesContext.Provider>,
  );

beforeEach(() => {
  book.reset();
  localStorage.clear();
  phone(false);
  book.chapters.data = { chapters: [chapter()], unfiled: 0 };
  book.sources.data = { sources: [source()] };
});

describe("Reorganise (P9)", () => {
  it("shows the estimate first and starts only when asked", async () => {
    book.estimate.data = plan();
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: "Reorganise" }));
    expect(book.calls).toContainEqual({ name: "estimate", arg: BOT });
    const panel = screen.getByTestId("regroup-estimate");
    expect(within(panel).getByText(/about 120 passages/)).toBeTruthy();
    expect(within(panel).getByText(/About \$0\.01 of your credits/)).toBeTruthy();
    expect(within(panel).getByText(/About 2 min/)).toBeTruthy();
    expect(within(panel).getByText(/tries 40 test questions/)).toBeTruthy();
    expect(book.calls.some(c => c.name === "regroupStart")).toBe(false);
    fireEvent.click(within(panel).getByRole("button", { name: "Reorganise now" }));
    await vi.waitFor(() => expect(book.calls).toContainEqual({ name: "regroupStart", arg: BOT }));
  });

  it("cannot start on a live assistant while it is switched off", () => {
    book.estimate.data = plan({ available: false, reason: "Not available yet for a live one." });
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: "Reorganise" }));
    expect(screen.getByText("Not available yet for a live one.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Reorganise now" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("is for Authors and Editors on a larger screen only", () => {
    renderBook(false);
    expect(screen.queryByRole("button", { name: "Reorganise" })).toBeNull();
    phone(true);
    renderBook(true);
    expect(screen.queryByRole("button", { name: "Reorganise" })).toBeNull();
  });

  it("while it runs: progress in the Working indicator, edits locked, a way out", async () => {
    book.regroup.data = { regroup: regroup() };
    renderBook();
    expect(screen.getByTestId("working-regroup").textContent).toMatch(
      /reading Volunteer guide \(2 of 3\)/,
    );
    expect(screen.queryByRole("button", { name: "Add knowledge" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop and keep the old version" }));
    await vi.waitFor(() => expect(book.calls).toContainEqual({ name: "regroupDiscard", arg: BOT }));
  });

  it("shows the before-and-after review and switches", async () => {
    book.regroup.data = {
      regroup: regroup({
        state: "ready",
        step: "ready",
        review: {
          questions: 40,
          fromCheckup: 10,
          fromPassages: 30,
          differ: 12,
          declinesBefore: 3,
          declinesAfter: 2,
          gate: 0.38,
          chaptersBefore: 6,
          chaptersAfter: 4,
          examples: [
            {
              question: "When are shifts?",
              before: {
                declined: false,
                similarity: 0.6,
                text: "Shifts run 9 to 5.",
                chapterTitle: "About us",
                documentTitle: "Guide",
              },
              after: {
                declined: false,
                similarity: 0.62,
                text: "Shifts run 9 to 5.",
                chapterTitle: "Volunteer shifts",
                documentTitle: "Guide",
              },
            },
          ],
          at: "2026-11-29T10:05:00Z",
        },
      }),
    };
    renderBook();
    expect(screen.getByTestId("regroup-differ").textContent).toBe(
      "Ready: 12 of 40 test questions answer differently.",
    );
    expect(screen.getByText("From “Volunteer shifts”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch to the new version" }));
    await vi.waitFor(() => expect(book.calls).toContainEqual({ name: "regroupApply", arg: BOT }));
  });

  it("says why a switch was refused", async () => {
    book.regroup.data = {
      regroup: regroup({
        state: "ready",
        step: "ready",
        review: {
          questions: 2,
          fromCheckup: 0,
          fromPassages: 2,
          differ: 0,
          declinesBefore: 0,
          declinesAfter: 0,
          gate: 0.38,
          chaptersBefore: 1,
          chaptersAfter: 1,
          examples: [],
          at: "2026-11-29T10:05:00Z",
        },
      }),
    };
    book.answers.regroupApply = rejects({
      status: 409,
      data: { message: "Your knowledge changed while it was being reorganised." },
    });
    renderBook();
    expect(screen.getByText("Ready: all 2 test questions find the same answer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch to the new version" }));
    expect(
      await screen.findByText("Your knowledge changed while it was being reorganised."),
    ).toBeTruthy();
  });

  it("offers Undo for 7 days after a switch", async () => {
    book.regroup.data = {
      regroup: regroup({
        state: "applied",
        step: "done",
        locked: false,
        appliedAt: "2026-11-29T10:06:00Z",
        undoUntil: "2026-12-06T10:06:00Z",
        canUndo: true,
      }),
    };
    renderBook();
    expect(screen.getByTestId("regroup-applied")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await vi.waitFor(() => expect(book.calls).toContainEqual({ name: "regroupUndo", arg: BOT }));
    expect(await screen.findByTestId("regroup-message")).toBeTruthy();
  });

  it("names each step for the Working indicator, and nothing once done", () => {
    expect(
      regroupWorkingLabel(regroup({ step: "credits", state: "waiting_credits" }) as never),
    ).toMatch(/waiting for credits/);
    expect(
      regroupWorkingLabel(regroup({ step: "comparing", state: "comparing" }) as never),
    ).toMatch(/comparing/);
    expect(regroupWorkingLabel(regroup({ state: "applied", step: "done" }) as never)).toBeNull();
    expect(regroupWorkingLabel(null)).toBeNull();
  });

  it("renders nothing for someone who cannot edit", () => {
    const { container } = render(<Reorganise botId={BOT} canEdit={false} regroup={null} />);
    expect(container.textContent).toBe("");
  });
});
