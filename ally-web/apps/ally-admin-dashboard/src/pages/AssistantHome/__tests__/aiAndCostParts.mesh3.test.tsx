import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  switches: { recipe: true, wallet: true, router: true } as unknown,
  recipe: undefined as unknown,
  error: false,
  estimate: undefined as unknown,
  start: vi.fn(),
  /** The options of the last call that passed any (the list's own query; each block calls it bare). */
  recipeOptions: undefined as unknown,
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetPlatformSwitchesQuery: () => ({ data: h.switches }),
  useGetRecipeQuery: (_id: string, options?: unknown) => {
    // Only the group's own call carries polling; each part's block asks without it.
    if (options && "pollingInterval" in (options as object)) h.recipeOptions = options;
    return { data: h.recipe, isError: h.error };
  },
  useStageRecipeMutation: () => [vi.fn(), { isLoading: false }],
  useGetRereadEstimateQuery: () => ({ data: h.estimate }),
  useStartRereadMutation: () => [h.start, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AiAndCostParts } from "../sections/AiAndCostParts";

const part = (over: Record<string, unknown>) => ({
  ref: "knowledge",
  screenPart: "knowledge",
  label: null,
  hasModel: true,
  locked: false,
  setting: null,
  effective: { model: "openai/gpt-5.4-mini", source: "ally" },
  costPerReplyMicros: 1_200,
  pricedOn: "2026-12-16",
  ...over,
});

const EMBEDDING = {
  model: "text-embedding-3-small",
  job: null,
};

const JOB = {
  id: "j1",
  model: "text-embedding-3-large",
  state: "running",
  done: 10,
  total: 40,
  failureReason: null,
  startedAt: "2026-12-16T10:00:00Z",
  finishedAt: null,
};

const view = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  readOnly: false,
  parts: [
    part({}),
    part({ ref: "tables:orders", screenPart: "lists", label: "Orders" }),
    part({
      ref: "safety:whatsapp-crisis-classify",
      screenPart: "safety",
      label: "whatsapp-crisis-classify",
      locked: true,
      costPerReplyMicros: null,
    }),
  ],
  bot: { time_s: null, maxTimeS: 45, minTimeS: 8 },
  embedding: EMBEDDING,
  models: [{ model: "openai/gpt-5.4-mini", costPerReplyMicros: 1_200 }],
  ...over,
});

const ESTIMATE = {
  model: "text-embedding-3-large",
  current: "text-embedding-3-small",
  documents: 2,
  passages: 40,
  tokens: 20_000,
  costMicros: 2_600,
  pricedOn: "2026-12-16",
  allowed: true,
  reason: null,
};

const bot = { id: "b1" } as never;
const props = { bot } as never;

beforeEach(() => {
  h.switches = { recipe: true, wallet: true, router: true };
  vi.clearAllMocks();
  h.recipe = view();
  h.error = false;
  h.estimate = ESTIMATE;
  h.start.mockReturnValue({ unwrap: () => Promise.resolve({ jobId: "j1" }) });
});

describe("MESH3 AI and cost, every part", () => {
  it("draws nothing while the server says the recipe is off (MESH3-FX D)", () => {
    h.switches = { recipe: false, wallet: true, router: true };
    h.recipe = undefined;
    const { container } = render(<AiAndCostParts {...props} />);
    expect(container.innerHTML).toBe("");
  });

  it("lists each part by name, and safety once, locked", () => {
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("ai-and-cost-part-knowledge")).toHaveTextContent("Knowledge");
    expect(screen.getByTestId("ai-and-cost-part-tables:orders")).toHaveTextContent("Orders");
    expect(screen.getByTestId("ai-and-cost-safety")).toHaveAttribute("data-locked", "true");
    expect(screen.queryByTestId("ai-and-cost-part-safety:whatsapp-crisis-classify")).toBeNull();
  });

  it("offers the re-read with its one-time cost, and starts it", async () => {
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("knowledge-reading-current")).toHaveTextContent(
      "text-embedding-3-small",
    );
    expect(screen.getByTestId("knowledge-reading-cost")).toHaveTextContent("40 passages");
    fireEvent.click(screen.getByTestId("knowledge-reading-start"));
    await waitFor(() =>
      expect(h.start).toHaveBeenCalledWith({ id: "b1", model: "text-embedding-3-large" }),
    );
  });

  it("says why a bot reading the organisation's library can't change", () => {
    h.estimate = { ...ESTIMATE, allowed: false, reason: "organisation_library" };
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("knowledge-reading-blocked")).toHaveTextContent(
      "organisation's whole library",
    );
    expect(screen.queryByTestId("knowledge-reading-start")).toBeNull();
  });

  it("shows progress in passages while re-reading, and asks for it again until it ends", () => {
    h.recipe = view({ embedding: { ...EMBEDDING, job: JOB } });
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("knowledge-reading-progress")).toHaveTextContent(
      "Re-reading… 10 of 40 passages",
    );
    expect(screen.queryByTestId("knowledge-reading-start")).toBeNull();
    expect(h.recipeOptions).toEqual(expect.objectContaining({ pollingInterval: 3_000 }));
  });

  it("says plainly when a re-read stopped, and offers it again (MESH3-FX B)", async () => {
    h.recipe = view({
      embedding: {
        ...EMBEDDING,
        job: { ...JOB, state: "failed", failureReason: "lease_expired", done: 0 },
      },
    });
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("knowledge-reading-failed")).toHaveTextContent(
      "The re-read stopped. It still reads with text-embedding-3-small.",
    );
    expect(screen.queryByTestId("knowledge-reading-progress")).toBeNull();
    // S-168: why it stopped, and the approved "Try again" (TEXTS-MESH3 embed.retry, embed.reason.*).
    expect(screen.getByTestId("knowledge-reading-reason")).toHaveTextContent(
      "It was interrupted before it finished.",
    );
    expect(screen.getByTestId("knowledge-reading-retry")).toHaveTextContent("Try again");
    // One way to start again, not two.
    expect(screen.queryByTestId("knowledge-reading-start")).toBeNull();
    expect(h.recipeOptions).toEqual(expect.objectContaining({ pollingInterval: 0 }));
    fireEvent.click(screen.getByTestId("knowledge-reading-retry"));
    await waitFor(() =>
      expect(h.start).toHaveBeenCalledWith({ id: "b1", model: "text-embedding-3-large" }),
    );
  });

  it("S-168: each reason reads as approved, and none shows when there is none", () => {
    const cases: [string | null, string | null][] = [
      ["documents_failed", "Some documents couldn't be read."],
      ["interrupted", "It was interrupted before it finished."],
      ["error", "Something went wrong on our side."],
      [null, null],
    ];
    for (const [failureReason, text] of cases) {
      h.recipe = view({
        embedding: { ...EMBEDDING, job: { ...JOB, state: "failed", failureReason, done: 0 } },
      });
      const { unmount } = render(<AiAndCostParts {...props} />);
      const reason = screen.queryByTestId("knowledge-reading-reason");
      if (text) expect(reason).toHaveTextContent(text);
      else expect(reason).toBeNull();
      unmount();
    }
  });

  it("says when a re-read finished", () => {
    h.recipe = view({
      embedding: {
        model: "text-embedding-3-large",
        job: { ...JOB, state: "succeeded", done: 40, finishedAt: "2026-12-16T10:05:00Z" },
      },
    });
    render(<AiAndCostParts {...props} />);
    expect(screen.getByTestId("knowledge-reading-done")).toHaveTextContent(
      "It now reads with text-embedding-3-large",
    );
  });

  it("only the creator may re-read", () => {
    h.recipe = view({ readOnly: true });
    render(<AiAndCostParts {...props} />);
    expect(screen.queryByTestId("knowledge-reading-start")).toBeNull();
    expect(screen.getByTestId("knowledge-reading")).toHaveTextContent(
      "Only the person who made this bot can change this.",
    );
  });
});
