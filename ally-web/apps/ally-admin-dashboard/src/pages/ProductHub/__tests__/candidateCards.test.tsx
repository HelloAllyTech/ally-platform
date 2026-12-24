import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { generatorApi } from "./generatorMock";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());

const { useCandidateCards } = await import("../needs-you/CandidateCards");

/** The cards as Decisions shows them: the first one, with what was just done above it. */
const CandidateCards: React.FC = () => {
  const { cards, notes } = useCandidateCards();
  return (
    <>
      {notes.map(n => (
        <p key={n} role="status">
          {n}
        </p>
      ))}
      {cards[0]?.node(false)}
    </>
  );
};

const card = {
  id: "c1",
  title: "Shorter first-run setup",
  problem: "Setup takes too long for new counsellors.",
  why: "New counsellors give up before their first session.",
  size: "A few weeks for one team",
  evidence: "3 notes from 2 people, 1 issue report",
  labels: ["Outside current strategy"],
  since: "2026-12-14T03:30:00Z",
  signals: [{ source: "notes", quote: "setup took forever", authorName: "Asha", seenAt: null }],
};
const reasons = [
  { key: "off_strategy", label: "Off strategy" },
  { key: "too_small", label: "Too small" },
];

afterEach(() => {
  generatorApi.candidates.current = undefined;
  generatorApi.react.mockReset();
});

describe("Candidate cards (pieces 8-9)", () => {
  it("shows nothing when no card waits on me", () => {
    generatorApi.candidates.current = { candidates: [], declineReasons: reasons };
    const { container } = render(<CandidateCards />);
    expect(container.textContent).toBe("");
  });

  it("shows the problem first, then why, size, evidence and labels, with the quotes on demand", () => {
    generatorApi.candidates.current = { candidates: [card], declineReasons: reasons };
    render(<CandidateCards />);
    const c = screen.getByTestId("hub-candidate");
    expect(within(c).getByText(card.problem)).toBeTruthy();
    expect(within(c).getByText(card.why)).toBeTruthy();
    expect(within(c).getByText(card.evidence)).toBeTruthy();
    expect(within(c).getByText("Outside current strategy")).toBeTruthy();
    expect(within(c).queryByText(/setup took forever/)).toBeNull();
    fireEvent.click(within(c).getByText("See the evidence"));
    expect(within(c).getByText(/setup took forever/)).toBeTruthy();
    // The bucket is never shown.
    expect(c.textContent).not.toMatch(/wildcard|emerging/i);
  });

  it("shows the size once when it only repeats the evidence (12-24)", () => {
    const same = {
      ...card,
      size: "3 notes and 2 issue reports",
      evidence: "3 notes, 2 issue reports",
    };
    generatorApi.candidates.current = { candidates: [same], declineReasons: reasons };
    render(<CandidateCards />);
    const c = screen.getByTestId("hub-candidate");
    expect(within(c).queryByText("Size")).toBeNull();
    expect(within(c).getByText(same.evidence)).toBeTruthy();
  });

  it("Draft it drafts it and says so", async () => {
    generatorApi.candidates.current = { candidates: [card], declineReasons: reasons };
    generatorApi.react.mockReturnValue({
      id: "c1",
      reaction: "up",
      state: "candidate",
      drafting: true,
    });
    render(<CandidateCards />);
    fireEvent.click(screen.getByText("Draft it"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/drafting it now/));
    expect(generatorApi.react).toHaveBeenCalledWith({ id: "c1", reaction: "up" });
    expect(screen.queryByTestId("hub-candidate")).toBeNull();
  });

  it("says a like waits when the drafts are at their limit", async () => {
    generatorApi.candidates.current = { candidates: [card], declineReasons: reasons };
    generatorApi.react.mockReturnValue({
      id: "c1",
      reaction: "up",
      state: "candidate",
      drafting: false,
      queueFull: true,
    });
    render(<CandidateCards />);
    fireEvent.click(screen.getByText("Draft it"));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(/already waiting on someone/),
    );
  });

  it("Not this needs a reason or a few words before it sends", async () => {
    generatorApi.candidates.current = { candidates: [card], declineReasons: reasons };
    generatorApi.react.mockReturnValue({
      id: "c1",
      reaction: "down",
      state: "declined",
      drafting: false,
    });
    render(<CandidateCards />);
    fireEvent.click(screen.getByText("Not this"));
    const send = screen.getByText("Send") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await pickOption(screen.getByRole("combobox", { name: "Reason" }), "Too small");
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Turned down/));
    expect(generatorApi.react).toHaveBeenCalledWith({
      id: "c1",
      reaction: "down",
      reason: "too_small",
    });
  });

  it("a failed reaction keeps the card and says so on it", async () => {
    generatorApi.candidates.current = { candidates: [card], declineReasons: reasons };
    generatorApi.react.mockReturnValue({ unwrap: () => Promise.reject(new Error("x")) });
    render(<CandidateCards />);
    expect(screen.queryByText("Later")).toBeNull();
    fireEvent.click(screen.getByText("Draft it"));
    await waitFor(() =>
      expect(within(screen.getByTestId("hub-candidate")).getByRole("alert").textContent).toMatch(
        /didn't go through/,
      ),
    );
  });
});
