import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  run: vi.fn(),
  convert: vi.fn(),
  rollback: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlanRehearsalMutation: () => [h.plan, { isLoading: false }],
  useRunRehearsalMutation: () => [h.run, { isLoading: false }],
  useConvertRehearsedMutation: () => [h.convert, { isLoading: false }],
  useRollbackRecipeMutation: () => [h.rollback],
}));

// eslint-disable-next-line import/first
import { RehearsalPanel } from "../panels/RecipeAdmin";

const ok = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });

/** FX17 A: the confirm button inside the shared dialog (the page's own button has the same name). */
const dialogButton = (name: string) =>
  screen.getAllByRole("button", { name }).find(b => b.closest(".z-50"))!;

const report = (over: Record<string, unknown> = {}) => ({
  runId: "11111111-1111-4111-8111-111111111111",
  bots: 3,
  matched: 2,
  convertible: ["a", "b"],
  startedAt: "2026-12-17T10:00:00Z",
  held: [{ chatbotId: "c", reasons: ["crisis (en): the suite's result differed"] }],
  errors: [],
  biggest: [],
  converted: 0,
  costMicros: null,
  crisisTests: { run: 24, passed: 24 },
  replies: { compared: 0, skipped: 0, reasons: {} },
  ...over,
});

describe("Dress rehearsal: convert is its own confirmed step (FX17 A, T17-1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.plan.mockReturnValue(
      ok({
        bots: 330,
        alreadyConverted: 0,
        messages: 227,
        cases: 2784,
        calls: 6000,
        costMicros: 22_500_000,
      }),
    );
    h.run.mockReturnValue(ok(report()));
  });

  it("offers only Run beside the plan; never a convert button there", async () => {
    render(<RehearsalPanel />);
    fireEvent.click(screen.getByTestId("rehearsal-plan"));
    await screen.findByTestId("rehearsal-plan-result");
    expect(screen.getByTestId("rehearsal-run")).toBeTruthy();
    expect(screen.queryByTestId("rehearsal-convert")).toBeNull();
    expect(screen.queryByText(/convert/i)).toBeNull();
  });

  it("converts the matched bots by name and count, only after the dialog", async () => {
    h.convert.mockReturnValue(
      ok({ converted: 2, skipped: [], report: report({ converted: 2, convertible: [] }) }),
    );
    render(<RehearsalPanel />);
    fireEvent.click(screen.getByTestId("rehearsal-plan"));
    fireEvent.click(await screen.findByTestId("rehearsal-run"));
    fireEvent.click(await screen.findByTestId("rehearsal-convert"));
    expect(h.convert).not.toHaveBeenCalled();
    expect(screen.getByText(/This changes 2 bots\./)).toBeTruthy();
    fireEvent.click(dialogButton("Convert the 2 bots that matched"));
    await waitFor(() =>
      expect(h.convert).toHaveBeenCalledWith({
        runId: "11111111-1111-4111-8111-111111111111",
        chatbotIds: ["a", "b"],
        confirm: 2,
      }),
    );
    expect(await screen.findByTestId("rehearsal-converted")).toBeTruthy();
    expect(screen.queryByTestId("rehearsal-convert")).toBeNull();
  });

  it("cancel sends nothing", async () => {
    render(<RehearsalPanel />);
    fireEvent.click(screen.getByTestId("rehearsal-plan"));
    fireEvent.click(await screen.findByTestId("rehearsal-run"));
    fireEvent.click(await screen.findByTestId("rehearsal-convert"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(h.convert).not.toHaveBeenCalled();
  });
});
