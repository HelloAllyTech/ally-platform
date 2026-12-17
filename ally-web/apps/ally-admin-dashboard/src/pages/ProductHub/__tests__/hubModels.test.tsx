import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  useUpdateHubModelsMutation: () => [save, { isLoading: false }],
}));

const { ModelsSettings } = await import("../settings/ModelsSettings");

const DEFAULTS = {
  drafter: "gemini-3-flash-preview",
  critic: "gemini-2.5-flash",
  backup: "gemini-2.5-flash",
};
const settings = (over: Record<string, unknown> = {}) =>
  ({
    canEdit: true,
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

const renderIt = (s = settings()) =>
  render(
    <MemoryRouter>
      <ModelsSettings settings={s} />
    </MemoryRouter>,
  );

describe("Settings › Models (12-17)", () => {
  beforeEach(() => save.mockReset());

  it("shows each role on its default, and saves only what changed", async () => {
    save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderIt();
    const drafter = screen.getByTestId("hub-models-drafter") as HTMLSelectElement;
    expect(drafter.value).toBe("");
    expect(screen.getAllByText("Default: Gemini 2.5 Flash").length).toBe(2);
    expect(screen.getByText("Default: gemini-3-flash-preview")).toBeTruthy();
    expect((screen.getByTestId("hub-models-save") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(drafter, { target: { value: "gpt-4.1-mini" } });
    fireEvent.click(screen.getByTestId("hub-models-save"));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ drafter: "gpt-4.1-mini" }));
    expect(await screen.findByText(/Models saved/)).toBeTruthy();
  });

  it("puts a picked role back on its default with null", async () => {
    save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderIt(settings({ drafter: "gpt-4.1-mini", picked: ["drafter"] }));
    const drafter = screen.getByTestId("hub-models-drafter") as HTMLSelectElement;
    expect(drafter.value).toBe("gpt-4.1-mini");
    fireEvent.change(drafter, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("hub-models-save"));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ drafter: null }));
  });

  it("won't save grading on the same model as writing", () => {
    renderIt();
    fireEvent.change(screen.getByTestId("hub-models-drafter"), {
      target: { value: "gemini-2.5-flash" },
    });
    expect(screen.getByTestId("hub-models-same")).toBeTruthy();
    expect((screen.getByTestId("hub-models-save") as HTMLButtonElement).disabled).toBe(true);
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

    it("labels an OpenRouter model apart from the same model direct", () => {
      renderIt(withOpenRouter());
      expect(screen.getAllByText("Gemini 2.5 Flash · via OpenRouter").length).toBe(3);
    });

    it("treats one model through OpenRouter and direct as the same grader", () => {
      renderIt(withOpenRouter());
      fireEvent.change(screen.getByTestId("hub-models-drafter"), {
        target: { value: "google/gemini-2.5-flash" },
      });
      expect(screen.getByTestId("hub-models-same")).toBeTruthy();
    });

    it("warns when writing and Backup both go through OpenRouter", () => {
      renderIt(withOpenRouter());
      expect(screen.queryByTestId("hub-models-backup-route")).toBeNull();
      fireEvent.change(screen.getByTestId("hub-models-drafter"), {
        target: { value: "openai/gpt-4.1-mini" },
      });
      fireEvent.change(screen.getByTestId("hub-models-backup"), {
        target: { value: "google/gemini-2.5-flash" },
      });
      expect(screen.getByTestId("hub-models-backup-route")).toBeTruthy();
      // A warning, not a block.
      expect((screen.getByTestId("hub-models-save") as HTMLButtonElement).disabled).toBe(false);
    });
  });
});
