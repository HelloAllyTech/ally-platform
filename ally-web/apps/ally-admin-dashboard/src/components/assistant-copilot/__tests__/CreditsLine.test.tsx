import { render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it } from "vitest";

import { en } from "@constants";

import { CreditsLine, sortedCredits } from "../CreditsLine";

const S = en.assistantCopilot.creditsOut;
const LIMIT =
  "Your account has reached its spending limit for this period. Raise it in Credits → Account limits to carry on.";

describe("FX17 F4 CreditsLine", () => {
  it("an empty balance is out of credits, with Add credits", () => {
    render(
      <CreditsLine
        message={{ id: "a", role: "assistant", errorCode: "credits_required", error: "x" }}
        sorted={false}
      />,
    );
    expect(screen.getByText(S.line)).toBeTruthy();
    expect(screen.getByRole("link", { name: S.action })).toBeTruthy();
  });

  it("M12-18: an account limit says so, never out of credits", () => {
    render(
      <CreditsLine
        message={{
          id: "a",
          role: "assistant",
          errorCode: "credits_required",
          errorWhy: "account_limit",
          error: LIMIT,
        }}
        sorted={false}
      />,
    );
    expect(screen.queryByText(S.line)).toBeNull();
    expect(screen.getByText(LIMIT)).toBeTruthy();
    expect(screen.getByRole("link", { name: S.raiseLimit })).toBeTruthy();
  });

  it("a bot limit has the server's words and no credits link", () => {
    render(
      <CreditsLine
        message={{
          id: "a",
          role: "assistant",
          errorCode: "credits_required",
          errorWhy: "bot_limit",
          error: "This bot has reached its monthly limit.",
        }}
        sorted={false}
      />,
    );
    expect(screen.getByText("This bot has reached its monthly limit.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("CL-12: a refusal before a turn that worked is sorted, with no action", () => {
    const messages = [
      { id: "1", role: "assistant", errorCode: "credits_required", error: "x" },
      { id: "2", role: "user" },
      { id: "3", role: "assistant" },
      { id: "4", role: "assistant", errorCode: "credits_required", error: "x" },
    ];
    expect([...sortedCredits(messages)]).toEqual(["1"]);
    render(<CreditsLine message={messages[0]} sorted />);
    expect(screen.getByTestId("copilot-credits-sorted").textContent).toBe(S.resolved);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
