import React from "react";

import { describe, expect, it, vi } from "vitest";

import "@constants";

// Keep the same mock shape as the suite harness
const h = vi.hoisted(() => ({
  data: undefined as unknown,
  preview: vi.fn(),
  add: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantAnswersQuery: () => ({ data: h.data }),
  usePreviewAnswerRowsMutation: () => [
    (args: unknown) => ({ unwrap: () => h.preview(args) }),
    { isLoading: false },
  ],
  useAddAnswerRowsMutation: () => [
    (args: unknown) => ({ unwrap: () => h.add(args) }),
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { rowLine } from "../sections/YourAnswers";
/* eslint-enable import/first */

// Repro for: YourAnswers row time uses system timezone; renders 05:00 instead of 10:30 for +05:30 ISO time
// Expectation: the time shown should respect the ISO string's +05:30 offset

describe("rowLine timezone handling", () => {
  it("formats time using the timestamp's own offset (not the host timezone)", () => {
    expect(
      rowLine({ name: "Kitchen", starts_at: "2026-11-30T10:30:00+05:30", place: "Kitchen" }),
    ).toMatch(/^Kitchen · Mon, 30 Nov, 10:30 am$/);
  });
});
