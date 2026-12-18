import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

const BOT = "6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetSafetyModelsQuery: () => ({
    data: {
      jobs: [
        {
          job: "crisis-check",
          label: "Spots someone in crisis",
          overridable: true,
          reason: "router_off",
          model: null,
          allyModel: "openai/gpt-5.4-mini",
          routed: false,
          checkId: null,
        },
      ],
      models: ["openai/gpt-5.4-mini"],
      confirmPhrase: "use a weaker safety model",
      name: "Calm Line",
      languages: ["en"],
      checks: [],
    },
    isError: false,
  }),
  useGetSafetyCheckQuery: () => ({ data: undefined }),
  useStartSafetyCheckMutation: () => [vi.fn(), { isLoading: false }],
  useResetSafetyModelMutation: () => [vi.fn()],
}));

// eslint-disable-next-line import/first
import { SafetyModelsPanel } from "../panels/RecipeAdmin";

/** FX17 D6 (CL-9): Ally staff read what to do, never "only Ally can change". */
describe("Safety models, for Ally staff", () => {
  it("names the action, not who may act", () => {
    render(<SafetyModelsPanel />);
    const panel = screen.getByTestId("safety-models-panel");
    expect(panel.textContent).not.toMatch(/only Ally|Set by Ally/i);
    fireEvent.change(screen.getByTestId("safety-models-bot"), { target: { value: BOT } });
    expect(screen.getByTestId("safety-job-crisis-check-reason").textContent).toBe(
      "Turn the router on in Models & routing to change this.",
    );
    expect(panel.textContent).not.toMatch(/once Ally turns on/);
  });
});
