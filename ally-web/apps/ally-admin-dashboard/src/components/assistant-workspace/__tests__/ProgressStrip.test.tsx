import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { GoLiveChecklist } from "@api";

vi.mock("@api", () => ({
  useGetChatbotDocumentsQuery: () => ({ data: [{ id: "d1" }] }),
}));

// eslint-disable-next-line import/first
import { ProgressStrip, stripState } from "../ProgressStrip";

const checklist = (over: Partial<GoLiveChecklist> = {}): GoLiveChecklist =>
  ({
    ok: false,
    enforced: true,
    missing: [],
    items: [
      { item: "purpose", done: true, message: "" },
      { item: "safety_terms", done: false, message: "" },
    ],
    languages: [],
    liveLanguages: [],
    terms: { version: "1", acceptedVersion: null, acceptedAt: null },
    pausedByGate: null,
    ...over,
  }) as GoLiveChecklist;

describe("stripState", () => {
  it("is done when the step's go-live items are, and blocks while one is not", () => {
    expect(stripState("purpose", { checklist: checklist(), sources: 0, live: false })).toBe("done");
    expect(stripState("safety", { checklist: checklist(), sources: 0, live: false })).toBe(
      "blocks",
    );
  });

  it("counts a source for knowledge and a passed language for testing", () => {
    expect(stripState("knowledge", { checklist: checklist(), sources: 2, live: false })).toBe(
      "done",
    );
    expect(stripState("testing", { checklist: checklist(), sources: 0, live: false })).toBe("todo");
    expect(
      stripState("testing", {
        checklist: checklist({
          languages: [{ language: "en", status: "pass" } as GoLiveChecklist["languages"][number]],
        }),
        sources: 0,
        live: false,
      }),
    ).toBe("done");
  });

  it("is live once the bot is", () => {
    expect(stripState("goLive", { checklist: checklist(), sources: 0, live: true })).toBe("live");
    expect(stripState("goLive", { checklist: checklist(), sources: 0, live: false })).toBe(
      "blocks",
    );
  });
});

describe("ProgressStrip", () => {
  it("marks the first step not done as next, and jumps on a tap", () => {
    const onJump = vi.fn();
    render(<ProgressStrip chatbotId="b1" live={false} checklist={checklist()} onJump={onJump} />);
    // Purpose and Knowledge are done; Answers is next.
    expect(screen.getByTestId("strip-answers")).toHaveAttribute("aria-current", "step");
    fireEvent.click(screen.getByTestId("strip-safety"));
    expect(onJump).toHaveBeenCalledWith("safety");
  });
});
