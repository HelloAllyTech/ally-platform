import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({ run: vi.fn(), cancel: vi.fn(), fallback: vi.fn(), likely: vi.fn() }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTestBotDraftMutation: () => [h.fallback],
  useRunLikelyBotDraftMutation: () => [h.likely],
}));
vi.mock("@hooks/useChatbotTestStream", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatbotTestStream: () => ({ run: h.run, cancel: h.cancel }),
}));

// eslint-disable-next-line import/first
import { SPLIT_COPY } from "../copy";
// eslint-disable-next-line import/first
import { DraftTestPane } from "../DraftTestPane";

const T = SPLIT_COPY.pane;

const view = {
  id: "d1",
  status: "active",
  version: 1,
  chatbotId: "b1",
  draft: {
    assistantName: "Sunny",
    introduction: "Hi",
    suggestedQuestions: [],
    branding: { accentColour: "#0F766E" },
  },
} as never;

beforeEach(() => {
  h.run.mockReset();
});

describe("the test preview is one preview", () => {
  it("has no Chat page / WhatsApp / Chat bubble switcher: the replies are the same in each", () => {
    render(<DraftTestPane draftId="d1" view={view} />);
    expect(screen.queryByRole("radiogroup", { name: "How it looks" })).toBeNull();
    for (const label of ["Chat page", "WhatsApp", "Chat bubble"]) {
      expect(screen.queryByRole("radio", { name: label })).toBeNull();
    }
    expect(screen.queryByTestId("draft-test-strip")).toBeNull();
  });

  it("draws every reply as a chat bubble", async () => {
    h.run.mockResolvedValue({
      reply: "Ten dollars.",
      handledBy: "rag",
      citations: [],
      conversationId: "c",
    });
    render(<DraftTestPane draftId="d1" view={view} />);
    fireEvent.change(screen.getByLabelText(T.inputLabel), { target: { value: "Fees?" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.send }));
    });
    await waitFor(() => expect(screen.getByText("Ten dollars.")).toBeTruthy());
    expect(screen.getByText("Fees?").className).toContain("bp-bubble--user");
    expect(screen.getByText("Ten dollars.").className).toContain("bp-bubble--assistant");
  });

  it("is set in the builder's typeface, with the owner's colours but not the owner's font", () => {
    render(<DraftTestPane draftId="d1" view={view} />);
    const stage = screen.getByTestId("draft-test-stage");
    expect(stage.className).toContain("brand-surface--in-builder");
    const style = stage.getAttribute("style") ?? "";
    expect(style).toContain("--brand-bg");
    expect(style).not.toMatch(/--ally-font-|--brand-heading:/);
  });
});
