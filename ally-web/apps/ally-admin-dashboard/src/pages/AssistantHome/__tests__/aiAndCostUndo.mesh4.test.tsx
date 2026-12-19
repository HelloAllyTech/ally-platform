import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  switches: { recipe: true, wallet: true, router: false, copilotModels: true } as unknown,
  recipe: undefined as unknown,
  rollBack: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetPlatformSwitchesQuery: () => ({ data: h.switches }),
  useGetRecipeQuery: () => ({ data: h.recipe, isError: false }),
  useStageRecipeMutation: () => [vi.fn(), { isLoading: false }],
  useRollBackCopilotAiMutation: () => [h.rollBack, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AiAndCostPart } from "../sections/AiAndCostPart";

const VIEW = {
  enabled: true,
  readOnly: false,
  parts: [
    {
      ref: "knowledge",
      screenPart: "knowledge",
      label: null,
      hasModel: true,
      locked: false,
      setting: { steps: 2 },
      effective: { model: "openai/gpt-5.4-mini", source: "ally" },
      costPerReplyMicros: 1_200,
      pricedOn: "2026-12-16",
    },
  ],
  bot: { time_s: null, maxTimeS: 45, minTimeS: 8 },
  embedding: { model: "text-embedding-3-small", pending: null },
  models: [{ model: "openai/gpt-5.4-mini", costPerReplyMicros: 1_200 }],
};

const resolves = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });

beforeEach(() => {
  h.switches = { recipe: true, wallet: true, router: false, copilotModels: true };
  h.recipe = VIEW;
  h.rollBack.mockReset();
});

describe("MESH4: Undo to last published, in the AI and cost block's header", () => {
  it("puts this part's published settings back and says publish finishes it", async () => {
    h.rollBack.mockReturnValue(resolves({ nothing: false, staged: true }));
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    const header = screen.getByTestId("ai-and-cost-knowledge-header");
    expect(header.textContent).toContain("AI and cost");
    fireEvent.click(screen.getByRole("button", { name: "Undo to last published" }));
    await waitFor(() =>
      expect(screen.getByText("Back to the published settings. Publish to finish.")).toBeTruthy(),
    );
    expect(h.rollBack).toHaveBeenCalledWith({ chatbotId: "b1", part: "knowledge" });
  });

  it("says when nothing differs from what's published", async () => {
    h.rollBack.mockReturnValue(resolves({ nothing: true }));
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    fireEvent.click(screen.getByRole("button", { name: "Undo to last published" }));
    await waitFor(() =>
      expect(screen.getByText("Already the same as what's published.")).toBeTruthy(),
    );
  });

  it("isn't offered while MESH4 is off, or to anyone but the creator", () => {
    h.switches = { recipe: true, wallet: true, router: false };
    const { unmount } = render(
      <AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />,
    );
    expect(screen.queryByRole("button", { name: "Undo to last published" })).toBeNull();
    unmount();
    h.switches = { recipe: true, wallet: true, router: false, copilotModels: true };
    h.recipe = { ...VIEW, readOnly: true };
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.queryByRole("button", { name: "Undo to last published" })).toBeNull();
  });
});
