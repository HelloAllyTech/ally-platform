import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AssistantCopilotHeadsUp } from "@types";

import { AssistantCopilotHeadsUpCard } from "../AssistantCopilotHeadsUpCard";

const broad: AssistantCopilotHeadsUp = {
  key: "purpose_too_broad",
  what: "What it’s for is too broad to answer well",
  why: "Answers turn vague, and people can’t tell what to ask.",
  fix: "Narrow it to the main job, and add suggested questions.",
  lever: "what_its_for",
  blocking: false,
  source: "look_over",
};

const privateDetails: AssistantCopilotHeadsUp = {
  ...broad,
  key: "personal_details_in_knowledge",
  what: "Its documents hold details about private people",
  blocking: true,
  detail: "One of its documents holds details about private people.",
};

describe("AssistantCopilotHeadsUpCard (Good Bots phase 3)", () => {
  it("says what is wrong, why, and the recommended fix, with Fix it", () => {
    const onFix = vi.fn();
    render(<AssistantCopilotHeadsUpCard headsUp={broad} onFix={onFix} onLeave={vi.fn()} />);
    expect(screen.getByText(broad.what)).toBeTruthy();
    expect(screen.getByText(broad.why)).toBeTruthy();
    expect(screen.getByText(broad.fix)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fix it" }));
    expect(onFix).toHaveBeenCalledWith(broad);
  });

  it("leaves it only with a reason, then shows the reason", async () => {
    const onLeave = vi.fn(async () => undefined);
    const { rerender } = render(
      <AssistantCopilotHeadsUpCard headsUp={broad} onFix={vi.fn()} onLeave={onLeave} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Leave it" }));
    const confirm = screen.getByRole("button", { name: "Leave it as is" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Why leave it as is?"), {
      target: { value: "We answer anything on purpose" },
    });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(onLeave).toHaveBeenCalledWith(broad, "We answer anything on purpose"),
    );
    rerender(
      <AssistantCopilotHeadsUpCard
        headsUp={{ ...broad, left: { reason: "We answer anything on purpose" } }}
        onFix={vi.fn()}
        onLeave={onLeave}
      />,
    );
    expect(screen.getByTestId("copilot-heads-up-left").textContent).toBe(
      "Left as is: We answer anything on purpose",
    );
  });

  it("marks a blocker and offers no Leave it", () => {
    render(
      <AssistantCopilotHeadsUpCard headsUp={privateDetails} onFix={vi.fn()} onLeave={vi.fn()} />,
    );
    expect(screen.getByText("Blocks going live")).toBeTruthy();
    expect(screen.getByText(privateDetails.detail as string)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Leave it" })).toBeNull();
  });

  it("lets the rules a purpose seemed to call for be kept, and shows a refusal", async () => {
    const onLeave = vi.fn(async () => {
      throw { data: { message: "Only an owner can keep these rules." } };
    });
    render(
      <AssistantCopilotHeadsUpCard
        headsUp={{ ...privateDetails, key: "pack_mismatch", detail: undefined }}
        onFix={vi.fn()}
        onLeave={onLeave}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep these rules" }));
    fireEvent.change(screen.getByLabelText("Why leave it as is?"), {
      target: { value: "Books only" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Leave it as is" }));
    expect(await screen.findByText("Only an owner can keep these rules.")).toBeTruthy();
  });
});
