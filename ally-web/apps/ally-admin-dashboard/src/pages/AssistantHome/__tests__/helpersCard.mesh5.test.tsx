import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  stage: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useStageRecipeMutation: () => [h.stage, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { HelpersCard } from "../sections/HelpersCard";

const HELPERS = {
  on: ["tone"] as Array<"fact_check" | "translate" | "tone" | "summarise">,
  options: [
    { id: "fact_check" as const, addsS: 5, costPerReplyMicros: 300 },
    { id: "translate" as const, addsS: 5, costPerReplyMicros: 400 },
    { id: "tone" as const, addsS: 4, costPerReplyMicros: 200 },
    { id: "summarise" as const, addsS: 0, costPerReplyMicros: 100 },
  ],
};

describe("MESH5 helpers card", () => {
  beforeEach(() => {
    h.stage.mockReset();
  });

  it("shows each helper's added wait and cost before it is turned on", () => {
    render(<HelpersCard chatbotId="b1" helpers={HELPERS} readOnly={false} />);
    expect(screen.getByTestId("helper-translate-costs").textContent).toMatch(
      /Adds up to 5 seconds to each reply · About .+ a reply/,
    );
    expect(screen.getByTestId("helper-summarise-costs").textContent).toMatch(
      /No wait: it runs after the chat/,
    );
    expect(screen.getByTestId("helper-tone").textContent).toContain("On");
  });

  it("turning one on sends the whole list, in order, and says it waits for Publish", async () => {
    h.stage.mockReturnValue({ unwrap: () => Promise.resolve({ field: "recipe" }) });
    render(<HelpersCard chatbotId="b1" helpers={HELPERS} readOnly={false} />);
    const row = screen.getByTestId("helper-fact_check");
    fireEvent.click(row.querySelector("button")!);
    await waitFor(() =>
      expect(h.stage).toHaveBeenCalledWith({
        id: "b1",
        patch: { helpers: ["fact_check", "tone"] },
      }),
    );
    expect(await screen.findByText("Saved. It waits for Publish.")).toBeTruthy();
  });

  it("turning the last one off sends null", async () => {
    h.stage.mockReturnValue({ unwrap: () => Promise.resolve({ staged: false }) });
    render(<HelpersCard chatbotId="b1" helpers={HELPERS} readOnly={false} />);
    fireEvent.click(screen.getByTestId("helper-tone").querySelector("button")!);
    await waitFor(() =>
      expect(h.stage).toHaveBeenCalledWith({ id: "b1", patch: { helpers: null } }),
    );
  });

  it("anyone but the creator sees no buttons and no amounts", () => {
    const masked = {
      ...HELPERS,
      options: HELPERS.options.map(o => ({ ...o, costPerReplyMicros: null })),
    };
    render(<HelpersCard chatbotId="b1" helpers={masked} readOnly />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByTestId("helper-translate-costs").textContent).not.toMatch(/About/);
    expect(screen.getByText("Only the assistant's creator can change helpers.")).toBeTruthy();
  });
});
