import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** The answers call, answered by each test when it chooses (FX1 N13: the ~25 s wait). */
let answer: (out: { answers: unknown[] }) => void = () => undefined;
const getAnswers = vi.fn(() => ({
  unwrap: () =>
    new Promise<{ answers: unknown[] }>(resolve => {
      answer = resolve;
    }),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<object>()),
  useGetUseCaseAnswersMutation: () => [getAnswers],
  useApplyDraftTemplateMutation: () => [vi.fn(), { isLoading: false }],
}));

import { MissingScreen } from "../Missing";

const template = {
  id: "helpline",
  name: "Helpline",
  setup: [
    { key: "helpline", ask: "What's your helpline phone number?", kind: "text" },
    { key: "hours", ask: "When is it open?", kind: "text" },
  ],
} as never;

const flowWith = (state: Record<string, unknown> = {}) => ({
  facts: 4,
  reading: false,
  state: { screen: 3, answers: {}, question: 0, ...state },
  update: vi.fn(),
  what: "mann-saathi.pdf",
  items: [],
  pages: 0,
});

const show = (flow: ReturnType<typeof flowWith>) =>
  render(
    <MissingScreen
      flow={flow as never}
      draftId="d-1"
      template={template}
      onBack={vi.fn()}
      onDone={vi.fn()}
    />,
  );

describe("step 3, only what's missing (FX1)", () => {
  it("says 'Still looking…' until the answers call returns, then 'We couldn't find this' (N13)", async () => {
    show(flowWith());
    expect(screen.getByText("Still looking…")).toBeInTheDocument();
    expect(screen.queryByText(/We couldn't find this/)).toBeNull();
    await act(async () => answer({ answers: [] }));
    expect(screen.getByText(/We couldn't find this/)).toBeInTheDocument();
  });

  it("keeps what was typed when they press Back (N14)", async () => {
    const flow = flowWith({ question: 1 });
    show(flow);
    await act(async () => answer({ answers: [] }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Mon–Sat, 10 am to 6 pm" } });
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(flow.update).toHaveBeenCalledWith({
      answers: { hours: "Mon–Sat, 10 am to 6 pm" },
      question: 0,
    });
  });

  it("a found answer ends with one full stop, and changing it drops 'We found… Right?' (N22)", async () => {
    show(flowWith());
    await act(async () =>
      answer({
        answers: [
          {
            key: "helpline",
            value: "+91 20 4100 7788.",
            sources: [{ title: "mann-saathi.pdf" }],
          },
        ],
      }),
    );
    expect(screen.getByText("We found: +91 20 4100 7788. Right?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "That's right" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "+91 20 4100 7799" } });
    expect(screen.queryByText(/We found:/)).toBeNull();
    expect(screen.queryByRole("button", { name: "That's right" })).toBeNull();
  });
});

describe("Try it in setup (FX1 N15)", () => {
  it("lifts the AI notice out of the answer, and never shows an internal source", async () => {
    const { splitNotice, sourceOf } = await import("../TryFirst");
    expect(
      splitNotice(
        "The centre is at Karve Road.\n\nYou are chatting with an AI assistant. The AI and people at Mann Saathi may read this chat.",
      ),
    ).toEqual({
      answer: "The centre is at Karve Road.",
      notice:
        "You are chatting with an AI assistant. The AI and people at Mann Saathi may read this chat.",
    });
    expect(splitNotice("Just an answer.")).toEqual({ answer: "Just an answer.", notice: null });
    const what = { document_title: "What we learned", page_from: 0 } as never;
    const pdf = { document_title: "mann-saathi", page_from: 1 } as never;
    expect(sourceOf({ citations: [what] }, "mann-saathi.pdf")).toBe("mann-saathi.pdf");
    expect(sourceOf({ citations: [what, pdf] }, null)).toBe("mann-saathi, page 1");
    expect(sourceOf({ citations: [] }, "mann-saathi.pdf")).toBeNull();
  });
});

describe("step 3 doesn't ask for documents just given (FX1 N23)", () => {
  it("skips 'Upload your policies and guides' when a document was added", async () => {
    const { asksForDocuments } = await import("../Missing");
    expect(asksForDocuments("Upload your policies and guides, or paste a link.")).toBe(true);
    expect(asksForDocuments("Who should new teammates ask when the guides don’t cover it?")).toBe(
      false,
    );
  });
});
