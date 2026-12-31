import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  switches: { recipe: true, wallet: true, router: true } as unknown,
  recipe: undefined as unknown,
  error: false,
  stage: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetPlatformSwitchesQuery: () => ({ data: h.switches }),
  useGetRecipeQuery: () => ({ data: h.recipe, isError: h.error }),
  useStageRecipeMutation: () => [h.stage, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AiAndCostPart } from "../sections/AiAndCostPart";

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });

const part = (over: Record<string, unknown>) => ({
  ref: "knowledge",
  screenPart: "knowledge",
  label: null,
  hasModel: true,
  locked: false,
  setting: null,
  effective: { model: "openai/gpt-5.4-mini", source: "ally" },
  costPerReplyMicros: 1_200,
  pricedOn: "2026-12-16",
  ...over,
});

const VIEW = {
  enabled: true,
  readOnly: false,
  parts: [
    part({}),
    part({ ref: "memory", screenPart: "memory", setting: { model: "openai/gpt-5.4" } }),
    part({ ref: "settings:tone", screenPart: "instructions", hasModel: false }),
    part({
      ref: "safety:crisis-check",
      screenPart: "safety",
      // MESH3-FX C: the server sends the catalogue's label; the screen shows it as sent.
      label: "Spots someone in crisis",
      locked: true,
      effective: { model: "openai/gpt-5.4-mini", source: "ally" },
      costPerReplyMicros: null,
    }),
  ],
  bot: { time_s: null, maxTimeS: 45, minTimeS: 8 },
  embedding: { model: "text-embedding-3-small", pending: null },
  models: [
    { model: "openai/gpt-5.4-mini", costPerReplyMicros: 1_200 },
    { model: "openai/gpt-5.4", costPerReplyMicros: 9_000 },
  ],
};

beforeEach(() => {
  h.switches = { recipe: true, wallet: true, router: true };
  vi.clearAllMocks();
  h.recipe = VIEW;
  h.error = false;
  h.stage.mockReturnValue(ok());
});

describe("MESH3 AI and cost block", () => {
  it("draws nothing while the server says the recipe is off (MESH3-FX D)", () => {
    h.switches = { recipe: false, wallet: true, router: true };
    h.recipe = undefined;
    const { container } = render(
      <AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("says where its model comes from, and the cost, dated (MESH3-FX D)", () => {
    // Falling through to Ally's model for its job: never "the bot's default".
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.getByTestId("ai-and-cost-knowledge-model").textContent).toContain(
      "Ally's choice (openai/gpt-5.4-mini)",
    );
    expect(screen.getByTestId("ai-and-cost-knowledge-model").textContent).not.toContain(
      "the bot's default",
    );
    expect(screen.getByTestId("ai-and-cost-knowledge-cost").textContent).toContain(
      "Prices on 2026-12-16",
    );
  });

  it("FX17 D5: with routing off a model can still be chosen, and says it takes effect later", () => {
    h.recipe = {
      ...VIEW,
      parts: VIEW.parts.map((p: any) =>
        p.ref === "knowledge" ? { ...p, pickReason: null, waitsFor: "routing" } : p,
      ),
    };
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-change"));
    expect(screen.queryByTestId("ai-and-cost-knowledge-pick-reason")).toBeNull();
    expect(screen.getByTestId("ai-and-cost-knowledge-waits-hint").textContent).toBe(
      "Takes effect when model routing is on.",
    );
  });

  it("FX20 B2: a model the part can't run isn't offered, and the server's reason is shown", async () => {
    const message =
      "Can't run this bot's booking and list tools. Pick another model for this part.";
    h.recipe = {
      ...VIEW,
      models: [
        ...VIEW.models,
        {
          model: "anthropic/claude-haiku-5.5",
          costPerReplyMicros: 300,
          available: true,
          reason: null,
        },
      ],
      parts: VIEW.parts.map((p: any) =>
        p.ref === "knowledge"
          ? {
              ...p,
              pickReason: null,
              cannotRun: [
                { model: "anthropic/claude-haiku-5.5", reason: "large_tool_schema", message },
              ],
            }
          : p,
      ),
    };
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-change"));
    const picker = screen.getByTestId("ai-and-cost-knowledge-pick-model");
    await userEvent.click(within(picker).getByRole("combobox"));
    expect(await screen.findAllByRole("option")).not.toHaveLength(0);
    expect(screen.queryByRole("option", { name: /claude-haiku-5.5/ })).toBeNull();
    expect(screen.getByTestId("ai-and-cost-knowledge-cannot-run").textContent).toContain(message);
  });

  it("FX17 D5: a model saved while routing is off says it waits", () => {
    h.recipe = {
      ...VIEW,
      parts: VIEW.parts.map((p: any) =>
        p.ref === "knowledge"
          ? {
              ...p,
              waitsFor: "routing",
              setting: { model: "openai/gpt-5.4" },
              effective: { model: "openai/gpt-5.4", source: "part" },
            }
          : p,
      ),
    };
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.getByTestId("ai-and-cost-knowledge-waits").textContent).toBe(
      "Takes effect when model routing is on.",
    );
  });

  it("says a part with no call of its own has no model", () => {
    render(<AiAndCostPart chatbotId="b1" partRef="settings:tone" partKind="instructions" />);
    expect(screen.getByText("This part doesn't use a model of its own.")).toBeTruthy();
  });

  it("shows the safety part read-only, with a lock and no Change", () => {
    render(<AiAndCostPart chatbotId="b1" partRef="safety" partKind="safety" locked />);
    const block = screen.getByTestId("ai-and-cost-safety");
    expect(block.getAttribute("data-locked")).toBe("true");
    expect(block.textContent).toContain("Set by Ally.");
    expect(block.textContent).toContain("Spots someone in crisis");
    expect(block.textContent).not.toMatch(/crisis-check|whatsapp-crisis/);
    expect(screen.queryByText("Change")).toBeNull();
  });

  it("FX17 F3: saving one part sends only that part, so the others (and safety) are never written", async () => {
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-change"));
    fireEvent.click(screen.getByTestId("ai-and-cost-knowledge-save"));
    await waitFor(() => expect(h.stage).toHaveBeenCalled());
    expect(h.stage).toHaveBeenCalledWith({ id: "b1", patch: { parts: { knowledge: null } } });
  });

  it("has no Change and no amounts for anyone but the creator", () => {
    h.recipe = {
      ...VIEW,
      readOnly: true,
      parts: VIEW.parts.map(p => ({ ...p, costPerReplyMicros: null })),
    };
    render(<AiAndCostPart chatbotId="b1" partRef="knowledge" partKind="knowledge" />);
    expect(screen.queryByTestId("ai-and-cost-knowledge-change")).toBeNull();
    expect(screen.queryByTestId("ai-and-cost-knowledge-cost")).toBeNull();
    expect(screen.getByText("Only the person who made this bot can change this.")).toBeTruthy();
  });
});
