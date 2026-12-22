import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

/** MESH5 §2e: an approved wisdom suggestion on a part's AI and cost block. */

const h = vi.hoisted(() => ({
  recipe: undefined as unknown,
  stage: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetPlatformSwitchesQuery: () => ({ data: { recipe: true, wallet: true, router: true } }),
  useGetRecipeQuery: () => ({ data: h.recipe, isError: false }),
  useStageRecipeMutation: () => [h.stage, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AiAndCostPart } from "../sections/AiAndCostPart";

const view = (over: Record<string, unknown> = {}, readOnly = false) => ({
  enabled: true,
  readOnly,
  parts: [
    {
      ref: "knowledge",
      screenPart: "knowledge",
      label: null,
      hasModel: true,
      locked: false,
      setting: { model: "openai/gpt-5.4" },
      effective: { model: "openai/gpt-5.4", source: "part" },
      pickReason: null,
      costPerReplyMicros: 9_000,
      pricedOn: "2026-12-18",
      suggestion: {
        model: "openai/gpt-5.4-mini",
        why: "cheaper",
        testedOn: "2026-12-17",
        sources: ["bench", "live"],
      },
      ...over,
    },
  ],
  bot: { time_s: null, maxTimeS: 45, minTimeS: 8 },
  embedding: { model: "text-embedding-3-small", pending: null },
  models: [
    { model: "openai/gpt-5.4-mini", costPerReplyMicros: 1_200, available: true },
    { model: "openai/gpt-5.4", costPerReplyMicros: 9_000, available: true },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  h.recipe = view();
  h.stage.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("MESH5 wisdom suggestion", () => {
  it("says what, why and when it was tested", () => {
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.getByTestId("ai-and-cost-knowledge-suggestion").textContent).toContain(
      "Suggested: openai/gpt-5.4-mini, because it answers as well for less. Tested on 2026-12-17.",
    );
  });

  it("Use it fills the change form; saving stages it like any change", async () => {
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-use-suggestion"));
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-save"));
    await waitFor(() => expect(h.stage).toHaveBeenCalled());
    expect(h.stage).toHaveBeenCalledWith({
      id: "b1",
      patch: {
        parts: { knowledge: expect.objectContaining({ model: "openai/gpt-5.4-mini" }) },
      },
    });
  });

  it("nothing without a suggestion, or for someone who can't change the bot", () => {
    h.recipe = view({ suggestion: null });
    const { unmount } = render(
      <AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />,
    );
    expect(screen.queryByTestId("ai-and-cost-knowledge-suggestion")).toBeNull();
    unmount();
    h.recipe = view({}, true);
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.queryByTestId("ai-and-cost-knowledge-suggestion")).toBeNull();
  });
});
