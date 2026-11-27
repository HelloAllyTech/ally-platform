import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** UX2 (§3, P5): every answer kept, as typed, with what it became. */
const h = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantAnswersQuery: () => ({ data: h.data }),
}));

/* eslint-disable import/first */
import { YourAnswers } from "../sections/YourAnswers";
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
});
