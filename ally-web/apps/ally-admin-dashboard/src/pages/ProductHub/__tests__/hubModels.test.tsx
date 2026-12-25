import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import { hubAgentValues } from "./fixture";

const save = vi.hoisted(() => vi.fn());
vi.mock("@api/productHub", () => ({
  useGetHubSettingsAuditQuery: () => ({ data: [] }),
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  useUpdateHubModelsMutation: () => [save, { isLoading: false }],
  useUpdateHubGeneralMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());

const { HubAgentSettings } = await import("../settings/HubAgentSettings");

const field = (id: string) => document.getElementById(id) as HTMLSelectElement;

const DEFAULTS = {
  drafter: "gemini-3-flash-preview",
  critic: "gemini-2.5-flash",
  backup: "gemini-2.5-flash",
};
const settings = (over: Record<string, unknown> = {}) =>
  ({
    canEdit: true,
    general: {},
    hubAgent: hubAgentValues,
    models: {
      ...DEFAULTS,
      picked: [],
      defaults: DEFAULTS,
      choices: [
        { model: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "gemini" },
        { model: "gpt-4.1-mini", label: "GPT-4.1 mini", provider: "openai" },
      ],
      ...over,
    },
  }) as never;

const renderIt = (s = settings()) => {
  render(
    <MemoryRouter>
      <HubAgentSettings settings={s} />
    </MemoryRouter>,
  );
  fireEvent.click(within(screen.getByTestId("hub-block-fine")).getAllByRole("button")[0]);
};

describe("Settings › Agent: models (12-17)", () => {
  beforeEach(() => save.mockReset());

  it("shows each role on its default, and saves only what changed", async () => {
    save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderIt();
    const drafter = field("hub-models-drafter");
    expect(drafter).toHaveTextContent("Default: gemini-3-flash-preview");
    expect(screen.getAllByText("Default: Gemini 2.5 Flash").length).toBe(2);
    expect(screen.getByText("Default: gemini-3-flash-preview")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    await pickOption(drafter, "GPT-4.1 mini");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ drafter: "gpt-4.1-mini" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("puts a picked role back on its default with null", async () => {
    save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderIt(settings({ drafter: "gpt-4.1-mini", picked: ["drafter"] }));
    // With a role picked, it is drawn as the design-system select: its text is the choice, and the
    // default is picked by opening it and clicking its row.
    const drafter = field("hub-models-drafter");
    expect(drafter).toHaveTextContent("GPT-4.1 mini");
    await pickOption(drafter, "Default: gemini-3-flash-preview");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ drafter: null }));
  });

  it("won't save grading on the same model as writing", async () => {
    renderIt();
    await pickOption(field("hub-models-drafter"), "Gemini 2.5 Flash");
    expect(screen.getByTestId("hub-models-same")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says why nothing can be picked when the list is empty", () => {
    renderIt(settings({ choices: [] }));
    expect(screen.getByTestId("hub-models-none")).toBeTruthy();
  });
  describe("OpenRouter models (12-17)", () => {
    const withOpenRouter = (over: Record<string, unknown> = {}) =>
      settings({
        choices: [
          { model: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "gemini" },
          { model: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "openrouter" },
          { model: "openai/gpt-4.1-mini", label: "GPT-4.1 mini", provider: "openrouter" },
        ],
        ...over,
      });

    it("labels an OpenRouter model apart from the same model direct", async () => {
      renderIt(withOpenRouter());
      await pickOption(field("hub-models-backup"), "Gemini 2.5 Flash · via OpenRouter");
      expect(field("hub-models-backup")).toHaveTextContent("Gemini 2.5 Flash · via OpenRouter");
    });

    it("treats one model through OpenRouter and direct as the same grader", async () => {
      renderIt(withOpenRouter());
      await pickOption(field("hub-models-drafter"), "Gemini 2.5 Flash · via OpenRouter");
      expect(screen.getByTestId("hub-models-same")).toBeTruthy();
    });

    it("warns when writing and Backup both go through OpenRouter", async () => {
      renderIt(withOpenRouter());
      expect(screen.queryByTestId("hub-models-backup-route")).toBeNull();
      await pickOption(field("hub-models-drafter"), "GPT-4.1 mini · via OpenRouter");
      await pickOption(field("hub-models-backup"), "Gemini 2.5 Flash · via OpenRouter");
      expect(screen.getByTestId("hub-models-backup-route")).toBeTruthy();
      // A warning, not a block.
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
  });
});
