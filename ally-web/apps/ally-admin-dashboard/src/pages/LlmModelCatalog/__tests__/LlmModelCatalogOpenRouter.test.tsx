import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";
import { describe, expect, it, vi } from "vitest";

vi.mock("@assets", () => ({
  DoubleArrowRight: () => <svg />,
}));

vi.mock("@components", () => ({
  Button: ({ children, onClick, disabled }: any) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock("@constants", () => ({
  LLM_CATALOG_PROVIDER_OPTIONS: [
    { value: "openai", label: "OpenAI" },
    { value: "openrouter", label: "OpenRouter" },
  ],
}));

import { LlmModelCatalogPanel, openRouterCheckLine } from "../LlmModelCatalogPanel";

const base = {
  model: "google/gemini-2.5-flash",
  found: true,
  name: "Google: Gemini 2.5 Flash",
  inputPerMUsd: 0.3,
  outputPerMUsd: 2.5,
  priced: true,
  error: null,
};

describe("Language Models: OpenRouter rows (12-17)", () => {
  it("asks for OpenRouter's id and checks it before saving", async () => {
    const onCheckOpenRouter = vi.fn().mockResolvedValue(base);
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <LlmModelCatalogPanel
        selected={null}
        onClose={vi.fn()}
        onSave={onSave}
        onCheckOpenRouter={onCheckOpenRouter}
      />,
    );
    // Not offered for a direct provider.
    expect(screen.queryByText("Check on OpenRouter")).toBeNull();

    await pickOption(screen.getByLabelText("Provider"), "OpenRouter");
    const id = screen.getByLabelText("Model id");
    expect(id.getAttribute("placeholder")).toBe("google/gemini-2.5-flash");
    fireEvent.change(id, { target: { value: "google/gemini-2.5-flash" } });
    fireEvent.click(screen.getByText("Check on OpenRouter"));

    await waitFor(() => expect(onCheckOpenRouter).toHaveBeenCalledWith("google/gemini-2.5-flash"));
    expect(await screen.findByText(/OpenRouter lists it/)).toBeTruthy();

    fireEvent.click(screen.getByText("Save"));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "openrouter", model: "google/gemini-2.5-flash" }),
        undefined,
      ),
    );
  });

  it("says plainly what the check found", () => {
    expect(openRouterCheckLine(base)).toBe(
      "OpenRouter lists it: “Google: Gemini 2.5 Flash”, $0.3 in / $2.5 out per million tokens.",
    );
    expect(openRouterCheckLine({ ...base, priced: false })).toMatch(/won't offer it/);
    expect(openRouterCheckLine({ ...base, found: false })).toMatch(/does not list this id/);
    expect(
      openRouterCheckLine({ ...base, error: "OpenRouter could not be reached (HTTP 503)." }),
    ).toBe("OpenRouter could not be reached (HTTP 503).");
  });
});
