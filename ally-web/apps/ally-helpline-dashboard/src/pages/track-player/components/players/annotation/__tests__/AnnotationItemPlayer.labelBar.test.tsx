import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { StartAnnotationItemPayload, TrackItemType } from "../../../../../../types/tracks";
import { AnnotationItemPlayer } from "../AnnotationItemPlayer";

vi.mock("@api", () => ({
  useSubmitAnnotationAttemptMutation: () => [vi.fn(), { isLoading: false }],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.label ? `${key}:${opts.label}` : key,
  }),
}));

const payload: StartAnnotationItemPayload = {
  type: TrackItemType.ANNOTATED_ARTIFACT,
  trackItemProgressId: "progress-1",
  attemptsUsed: 0,
  maxAttempts: null,
  lastResult: null,
  annotation: {
    kind: "TRANSCRIPT",
    units: [
      { id: "u1", speaker: "Client", text: "I can't sleep any more." },
      { id: "u2", speaker: "Counsellor", text: "Tell me more." },
    ],
    labels: [
      { id: "direct", text: "Says it directly", color: "amber" },
      { id: "trigger", text: "Trigger", color: "teal" },
    ],
    settings: {
      passScore: 70,
      maxAttempts: null,
      falsePositivePenalty: 10,
      revealKey: "after_pass_or_last_attempt",
    },
  },
} as StartAnnotationItemPayload;

// OPP-1049: on an iPad the labels sat in a panel above the transcript and
// scrolled out of view, so the lines below could not be marked.
describe("AnnotationItemPlayer label bar", () => {
  it("pins the labels in a sticky bar with a next-step hint", () => {
    render(
      <AnnotationItemPlayer
        payload={payload}
        itemId="item-1"
        alreadyCompleted={false}
        onCompleted={vi.fn()}
      />,
    );
    const bar = screen.getByTestId("annotation-label-bar");
    expect(bar.className).toContain("sticky");
    expect(bar.textContent).toContain("tracks2.annotation.pickLabel");

    fireEvent.click(screen.getByRole("button", { name: /Trigger/ }));
    expect(bar.textContent).toContain("tracks2.annotation.tapLines:Trigger");
  });
});
