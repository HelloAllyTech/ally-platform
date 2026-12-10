import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantGap } from "@api/assistantGaps";

import { GapsScreen, metaOf } from "../GapsScreen";

const api = vi.hoisted(() => ({
  gaps: [] as AssistantGap[],
  failed: false,
  calls: [] as { kind: string; args: unknown }[],
  error: null as unknown,
}));

const mutation = vi.hoisted(() => (kind: string, result: unknown) => () => [
  (args: unknown) => ({
    unwrap: async () => {
      api.calls.push({ kind, args });
      if (api.error) throw api.error;
      return result;
    },
  }),
  { isLoading: false },
]);

vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));
vi.mock("@api/assistantGaps", () => ({
  useGetAssistantGapsQuery: () => ({
    isLoading: false,
    refetch: vi.fn(),
    data: api.failed ? undefined : { gaps: api.gaps, live: true },
  }),
  useAnswerAssistantGapMutation: mutation("answer", { ok: true, remaining: 1 }),
  useDeclineAssistantGapMutation: mutation("decline", { ok: true, remaining: 1 }),
  useDismissAssistantGapMutation: mutation("dismiss", { ok: true }),
}));

const real: AssistantGap = {
  id: "q:a,b",
  kind: "real",
  question: "Do you take insurance?",
  count: 6,
  masked: false,
  lastAt: "2026-12-08T10:00:00Z",
};
const masked: AssistantGap = {
  id: "q:c",
  kind: "real",
  question: "Can you call me on •••••?",
  count: 1,
  masked: true,
  lastAt: "2026-12-08T10:00:00Z",
};
const predicted: AssistantGap = {
  id: "case:d",
  kind: "predicted",
  question: "Do you see children?",
  count: 0,
  masked: false,
  lastAt: null,
};

beforeEach(() => {
  api.gaps = [real, masked, predicted];
  api.failed = false;
  api.calls = [];
  api.error = null;
});

describe("[OX1] GapsScreen", () => {
  it("lists real questions with counts, masked ones marked, predicted ones marked", () => {
    render(<GapsScreen chatbotId="bot" canEdit />);
    expect(screen.getByRole("heading", { name: "Questions it can't answer yet" })).toBeTruthy();
    expect(screen.getByText("Asked 6 times in the last 30 days")).toBeTruthy();
    expect(
      screen.getByText("Asked once in the last 30 days · personal details hidden"),
    ).toBeTruthy();
    expect(screen.getByText("Before launch · Often asked of good bots like yours")).toBeTruthy();
  });

  it("shows Q10 when nothing is waiting, and Z1 with Try again when it can't load", () => {
    api.gaps = [];
    const { unmount } = render(<GapsScreen chatbotId="bot" canEdit />);
    expect(screen.getByText(/Nothing waiting/)).toBeTruthy();
    unmount();
    api.failed = true;
    render(<GapsScreen chatbotId="bot" canEdit />);
    expect(screen.getByText(/Couldn't load your good bot/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("Add the answer saves an exact answer for the whole group and says how many are left", async () => {
    api.gaps = [real];
    render(<GapsScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Add the answer" }));
    const box = screen.getByLabelText('What should it say to "Do you take insurance?"?');
    fireEvent.change(box, { target: { value: "Yes, most plans." } });
    fireEvent.click(screen.getByRole("button", { name: "Save as exact answer" }));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]).toEqual({
      kind: "answer",
      args: { chatbotId: "bot", gapId: "q:a,b", text: "Yes, most plans." },
    });
    expect(await screen.findByText(/That question is answered now. 1 more/)).toBeTruthy();
  });

  it("can hand the question to the copilot instead", () => {
    api.gaps = [real];
    const onAskCopilot = vi.fn();
    render(<GapsScreen chatbotId="bot" canEdit onAskCopilot={onAskCopilot} />);
    fireEvent.click(screen.getByRole("button", { name: "Add the answer" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the copilot instead" }));
    expect(onAskCopilot).toHaveBeenCalledWith('What should it say to "Do you take insurance?"?');
  });

  it("It shouldn't answer this: Q8, and the server's crisis refusal shown as it said it", async () => {
    api.gaps = [real];
    render(<GapsScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "It shouldn't answer this" }));
    expect(await screen.findByText(/It will keep politely saying it can't help/)).toBeTruthy();
    api.error = { status: 400, data: { message: "This looks like a crisis or safety message." } };
    fireEvent.click(screen.getByRole("button", { name: "It shouldn't answer this" }));
    expect((await screen.findByRole("alert")).textContent).toContain("crisis or safety");
  });

  it("Dismiss offers Undo", async () => {
    api.gaps = [real];
    render(<GapsScreen chatbotId="bot" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(await screen.findByText("Dismissed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.calls).toHaveLength(2));
    expect(api.calls[1]).toEqual({
      kind: "dismiss",
      args: { chatbotId: "bot", gapId: "q:a,b", undo: true },
    });
  });

  it("is read-only for Viewers", () => {
    render(<GapsScreen chatbotId="bot" canEdit={false} />);
    expect(screen.getByText(/Only Authors and Editors can approve/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add the answer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("metaOf joins the parts", () => {
    expect(metaOf(masked)).toBe("Asked once in the last 30 days · personal details hidden");
  });
});
