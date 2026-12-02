import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** UX2 (§3, P5): every answer kept, as typed, with what it became. */
const h = vi.hoisted(() => ({
  data: undefined as unknown,
  preview: vi.fn(),
  add: vi.fn(),
  later: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // UX3: answering a skipped question in place.
  useAnswerLaterMutation: () => [
    (args: unknown) => ({ unwrap: () => h.later(args) }),
    { isLoading: false },
  ],
  useGetAssistantAnswersQuery: () => ({ data: h.data }),
  usePreviewAnswerRowsMutation: () => [
    (args: unknown) => ({ unwrap: () => h.preview(args) }),
    { isLoading: false },
  ],
  useAddAnswerRowsMutation: () => [
    (args: unknown) => ({ unwrap: () => h.add(args) }),
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { rowLine, YourAnswers } from "../sections/YourAnswers";
/* eslint-enable import/first */

describe("YourAnswers", () => {
  it("shows each answer as written and what it became; one no row came from says so", () => {
    h.data = {
      template: "Donors and volunteers",
      answers: [
        {
          key: "give",
          ask: "How can people give?",
          kind: "long_text",
          answer: "UPI - scan the code\nFood - rice at the desk",
          became: [{ kind: "entries", list: "ways_to_give", listName: "Ways to give", n: 2 }],
        },
        {
          key: "shifts",
          ask: "When can volunteers help?",
          kind: "long_text",
          answer: "Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30",
          became: [{ kind: "not_turned", list: "volunteer_shifts", listName: "Volunteer shifts" }],
        },
        {
          key: "tax",
          ask: "Are donations tax-exempt?",
          kind: "long_text",
          answer: null,
          became: [],
        },
      ],
    };
    const go = vi.fn();
    render(<YourAnswers botId="b1" canEdit go={go} />);
    const items = screen.getAllByTestId("your-answer");
    expect(items[0].textContent).toContain("UPI - scan the code");
    expect(items[0].textContent).toContain("→ 2 entries in Ways to give");
    expect(items[1].textContent).toContain("Tue Thu Sat mornings at the desk");
    expect(items[1].textContent).toContain("Not turned into Volunteer shifts yet.");
    fireEvent.click(screen.getByRole("button", { name: "Add them now" }));
    expect(go).toHaveBeenCalledWith("knowledge", "lists");
    expect(items[2].textContent).toContain("Skipped");
  });

  it("shows nothing when no example was used", () => {
    h.data = { template: null, answers: [] };
    const { container } = render(<YourAnswers botId="b1" canEdit go={vi.fn()} />);
    expect(container.textContent).toBe("");
  });

  // UX2 (§3, P5): Meera's shifts, turned into entries and confirmed in one click.
  it("turns an answer into entries, shows them, and adds them on one click", async () => {
    const MEERA = "Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30";
    h.data = {
      template: "Donors and volunteers",
      answers: [
        {
          key: "shifts",
          ask: "Do you have volunteer shifts coming up?",
          kind: "long_text",
          answer: MEERA,
          became: [{ kind: "fact" }],
          rows: { list: "volunteer_shifts", listName: "Volunteer shifts" },
        },
      ],
    };
    const rows = [
      { values: { name: "Desk", starts_at: "2026-12-01T09:00:00" }, timeGuessed: true },
      { values: { name: "Kitchen", starts_at: "2026-11-30T10:30:00" }, timeGuessed: false },
    ];
    h.preview.mockResolvedValue({
      list: "volunteer_shifts",
      listName: "Volunteer shifts",
      rows,
      refused: 0,
      leftover: "",
    });
    h.add.mockResolvedValue({ added: 2, list: "volunteer_shifts", listName: "Volunteer shifts" });
    render(<YourAnswers botId="b1" canEdit go={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Turn into Volunteer shifts" }));
    const preview = await screen.findByTestId("answer-rows-preview");
    expect(h.preview).toHaveBeenCalledWith({ id: "b1", key: "shifts" });
    expect(preview.textContent).toContain("2 entries for Volunteer shifts");
    expect(preview.textContent).toMatch(/Desk · Tue, 1 Dec/);
    expect(preview.textContent).toContain("(time guessed)");

    fireEvent.click(screen.getByRole("button", { name: "Add these 2" }));
    await waitFor(() =>
      expect(h.add).toHaveBeenCalledWith({
        id: "b1",
        key: "shifts",
        rows: rows.map(r => r.values),
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("answer-rows-preview")).toBeNull());
  });

  it("says so when nothing could be made, and keeps the answer", async () => {
    h.data = {
      template: "Donors and volunteers",
      answers: [
        {
          key: "shifts",
          ask: "Do you have volunteer shifts coming up?",
          kind: "long_text",
          answer: "Whenever people are free",
          became: [{ kind: "fact" }],
          rows: { list: "volunteer_shifts", listName: "Volunteer shifts" },
        },
      ],
    };
    h.preview.mockResolvedValue({
      list: "volunteer_shifts",
      listName: "Volunteer shifts",
      rows: [],
      refused: 0,
      leftover: "Whenever people are free",
    });
    render(<YourAnswers botId="b1" canEdit go={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn into Volunteer shifts" }));
    const preview = await screen.findByTestId("answer-rows-preview");
    expect(preview.textContent).toContain("We couldn't turn this into Volunteer shifts");
    expect(screen.queryByRole("button", { name: /Add these/ })).toBeNull();
  });

  it("shows a detail that repeats another once", () => {
    // No UTC offset: the time is read as local, so the expected text holds in any timezone.
    expect(
      rowLine({ name: "Kitchen", starts_at: "2026-11-30T10:30:00", place: "Kitchen" }),
    ).toMatch(/^Kitchen · Mon, 30 Nov, 10:30 am$/);
  });

  it("UX3 (U2): Answer it opens a box under a skipped written question and saves it", async () => {
    h.later.mockResolvedValue({ key: "tax" });
    h.data = {
      template: "Donors and volunteers",
      answers: [
        {
          key: "tax",
          ask: "Are donations tax-exempt?",
          kind: "long_text",
          answer: null,
          became: [],
        },
        { key: "helpline", ask: "Your helpline number", kind: "phone", answer: null, became: [] },
      ],
    };
    const go = vi.fn();
    render(<YourAnswers botId="b1" canEdit go={go} />);
    const [tax, phone] = screen.getAllByTestId("your-answer");
    fireEvent.click(tax.querySelector("button")!);
    // Not sent off to another page: answered right here.
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Write an answer first.");
    fireEvent.change(screen.getByLabelText("Are donations tax-exempt?"), {
      target: { value: "  Money gifts get 80G.  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(h.later).toHaveBeenCalledWith({
        id: "b1",
        key: "tax",
        answer: "Money gifts get 80G.",
      }),
    );
    // A phone number has its own setting: Answer it opens that.
    fireEvent.click(phone.querySelector("button")!);
    expect(go).toHaveBeenCalledWith("knowledge", "knows");
  });
});
