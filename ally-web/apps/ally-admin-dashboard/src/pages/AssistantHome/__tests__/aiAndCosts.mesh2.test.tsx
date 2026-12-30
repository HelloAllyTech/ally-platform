import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  aiCosts: undefined as unknown,
  aiError: false,
  ownKey: undefined as unknown,
  setLimits: vi.fn(),
  setAi: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAiCostsQuery: () => ({ data: h.aiCosts, isError: h.aiError }),
  useGetOwnKeyQuery: () => ({ data: h.ownKey }),
  useSetBotLimitsMutation: () => [h.setLimits, { isLoading: false }],
  useSetAiSettingsMutation: () => [h.setAi, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AI_COSTS_COPY as C } from "../../Credits/walletCopy";
import { AiAndCosts } from "../sections/AiAndCosts";

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const props = { bot: { id: "b1" }, home: {}, canEdit: true, canManage: true, go: vi.fn() } as never;

const FULL = {
  readOnly: false,
  limits: {
    month: { capMicros: 20_000_000, usedMicros: 4_000_000, periodStart: "2026-12-01" },
    conversation: { capMicros: null, hintMicros: 500_000 },
    timeZone: "Asia/Kolkata",
  },
  usage: { periodStart: "2026-12-01", totalMicros: 4_000_000, byGroup: [] },
  privacy: "strict",
  packDefault: "strict",
  safetyPack: "mental_health",
  modelChoice: { mode: "standard", groups: {} },
  groups: [{ group: "answering", jobs: ["whatsapp-agent-step"] }],
  models: ["openai/gpt-5.4-mini"],
  pricePerReplyMicros: { "openai/gpt-5.4-mini": 1_200 },
  // MESH3-FX E: the server prices "about $x a reply" on the model that really answers.
  replyEstimate: { model: "openai/gpt-5.4-mini", micros: 1_200 },
};

beforeEach(() => {
  vi.clearAllMocks();
  h.aiCosts = FULL;
  h.aiError = false;
  h.ownKey = undefined;
});

describe("MESH2 AI and costs card", () => {
  it("draws nothing while the wallet is off", () => {
    h.aiError = true;
    h.aiCosts = undefined;
    const { container } = render(<AiAndCosts {...props} />);
    expect(container.innerHTML).toBe("");
  });

  it("draws nothing for a reply that isn't this card's (an old server, a proxy page)", () => {
    for (const reply of [[], {}, { readOnly: true }]) {
      h.aiCosts = reply;
      const { container, unmount } = render(<AiAndCosts {...props} />);
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });

  it("shows other owners statuses, never amounts", () => {
    h.aiCosts = {
      readOnly: true,
      creatorName: "Asha",
      askCreator: "Ask Asha to change it.",
      monthLimit: "running_low",
      privacy: "strict",
      packDefault: "strict",
      modelChoice: { mode: "standard", groups: {} },
    };
    render(<AiAndCosts {...props} />);
    const card = screen.getByTestId("settings-ai-costs").textContent ?? "";
    expect(card).toContain("Running low");
    expect(card).toContain("Only the creator can change these.");
    expect(card).not.toMatch(/\$\d/);
    expect(screen.queryByTestId("ai-costs-limits")).toBeNull();
  });

  it("shows this month, the price per reply and the conversation hint (placeholder $0.50)", () => {
    render(<AiAndCosts {...props} />);
    expect(screen.getByTestId("ai-costs-this-month").textContent).toBe(
      "This month: $4.00 · about $0.0012 a reply",
    );
    expect(screen.getByTestId("ai-costs-conversation-hint").textContent).toContain(
      "Most conversations cost under $0.50.",
    );
    expect(screen.getByTestId("ai-costs-pack-default").textContent).toBe(
      "Mental health bots start at Strict.",
    );
  });

  it("saves the limits in dollars; an empty box clears", async () => {
    h.setLimits.mockReturnValue(ok(FULL.limits));
    render(<AiAndCosts {...props} />);
    fireEvent.change(screen.getByTestId("ai-costs-month"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("ai-costs-conversation"), { target: { value: "0.40" } });
    fireEvent.submit(screen.getByTestId("ai-costs-limits"));
    await waitFor(() =>
      expect(h.setLimits).toHaveBeenCalledWith({ id: "b1", monthUsd: null, conversationUsd: 0.4 }),
    );
  });

  it("Open needs the warning ticked, and sends that it was", async () => {
    h.setAi.mockReturnValue(ok({}));
    render(<AiAndCosts {...props} />);
    expect(screen.queryByTestId("ai-costs-open-warning")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Open/ }));
    fireEvent.click(screen.getByTestId("ai-costs-open-warning"));
    fireEvent.submit(screen.getByTestId("ai-costs-settings"));
    await waitFor(() =>
      expect(h.setAi).toHaveBeenCalledWith({
        id: "b1",
        privacyLevel: "open",
        acceptOpenWarning: true,
        modelChoice: { mode: "standard" },
      }),
    );
  });

  it("Choose my own lists only the groups the server offers, never safety", () => {
    render(<AiAndCosts {...props} />);
    fireEvent.click(screen.getByRole("radio", { name: C.modelsOwn }));
    expect(screen.getByText("Safety checks always use the models Ally picks.")).toBeTruthy();
    expect(screen.getByTestId("ai-costs-model-answering")).toBeTruthy();
    expect(screen.queryByTestId("ai-costs-model-safety")).toBeNull();
  });

  it("shows the models read-only while each part sets its own, and never sends them (MESH3-FX C)", async () => {
    h.setAi.mockReturnValue(ok({}));
    h.aiCosts = {
      ...FULL,
      modelChoice: { mode: "own", groups: { answering: "openai/gpt-5.4-mini" }, setBy: "parts" },
    };
    render(<AiAndCosts {...props} />);
    expect(screen.getByTestId("ai-costs-models-by-parts")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: C.modelsOwn })).toBeNull();
    expect(screen.getByTestId("ai-costs-model-answering").textContent).toContain(
      "openai/gpt-5.4-mini",
    );
    expect(screen.getByText("Each part's model is set in its own AI and cost block.")).toBeTruthy();
    fireEvent.submit(screen.getByTestId("ai-costs-settings"));
    await waitFor(() => expect(h.setAi).toHaveBeenCalled());
    expect(h.setAi.mock.calls[0][0]).not.toHaveProperty("modelChoice");
  });

  it("says when the bot is paused at its limit or on a refused key", () => {
    h.aiCosts = {
      ...FULL,
      limits: { ...FULL.limits, month: { ...FULL.limits.month, usedMicros: 20_000_000 } },
    };
    h.ownKey = {
      available: true,
      fundingMode: "own_key",
      key: { last4: "wxyz", setAt: "", testedAt: null, failingSince: "2026-12-15T08:00:00Z" },
    };
    render(<AiAndCosts {...props} />);
    expect(screen.getByTestId("ai-costs-at-limit").textContent).toBe(
      "Paused: this month's limit is reached.",
    );
    expect(screen.getByTestId("ai-costs-key-failing").textContent).toBe(
      "Paused: OpenRouter refused your key.",
    );
  });
});
