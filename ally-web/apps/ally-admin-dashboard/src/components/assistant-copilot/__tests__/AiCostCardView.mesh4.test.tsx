import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";
import type { AiCardCost, AiCostCard } from "@types";

const h = vi.hoisted(() => ({
  polled: undefined as unknown,
  pollArgs: [] as unknown[],
  run: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetCopilotAiCardQuery: (args: unknown, options: unknown) => {
    h.pollArgs.push(options);
    return { data: h.polled };
  },
  useRunCopilotAiCardMutation: () => [h.run, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { moneyMicros } from "../../../pages/Credits/format";
// eslint-disable-next-line import/first
import { AiCostCardView } from "../AiCostCardView";

const base = {
  id: "card-1",
  chatbotId: "b1",
  messageId: "m1",
  part: { ref: "knowledge", screenPart: "knowledge", label: null },
  at: "2026-12-17T10:00:00Z",
};

const cost = (over: Partial<AiCardCost> = {}): AiCardCost => ({
  perReplyMicros: 1_200,
  perMonthMicros: 600_000,
  basis: { replies: 500, days: 30, enough: true },
  pricedOn: "2026-12-16",
  ...over,
});

const options = (over: Record<string, unknown> = {}): AiCostCard =>
  ({
    ...base,
    kind: "options",
    current: { model: "openai/gpt-5.4-mini", source: "ally" },
    pickReason: null,
    models: [
      {
        model: "openai/gpt-5.4-mini",
        current: true,
        available: true,
        reason: null,
        cost: cost(),
        bench: { score: 0.82, set: "answers", on: "2026-12-10" },
      },
      {
        model: "openai/gpt-5.4",
        current: false,
        available: true,
        reason: null,
        cost: cost({ perReplyMicros: 6_000, perMonthMicros: 3_000_000 }),
        bench: null,
      },
    ],
    ...over,
  }) as AiCostCard;

const test = (testOver: Record<string, unknown>): AiCostCard =>
  ({
    ...base,
    kind: "test",
    a: { model: "openai/gpt-5.4-mini", limits: {}, change: {} },
    b: { model: "openai/gpt-5.4-mini", limits: { steps: 2 }, change: { steps: 2 } },
    test: {
      status: "needs_confirm",
      reason: null,
      plan: { chats: 10, costMicros: 120_000, gate: "confirm" },
      rows: [],
      counts: null,
      verdict: null,
      spentMicros: null,
      ...testOver,
    },
  }) as AiCostCard;

beforeEach(() => {
  h.polled = undefined;
  h.pollArgs = [];
  h.run.mockReset();
});

describe("MESH4 model options card", () => {
  it("shows each model's figures from the server, the basis, and the bench or its absence", () => {
    render(<AiCostCardView card={options()} chatbotId="b1" />);
    expect(screen.getByText("Model options for Knowledge")).toBeTruthy();
    expect(
      screen.getByText(`${moneyMicros(1_200)} a reply · ${moneyMicros(600_000)} a month`),
    ).toBeTruthy();
    expect(
      screen.getByText("Test bench: passed 82% of answer questions (10 Dec 2026)"),
    ).toBeTruthy();
    expect(screen.getByText("No test-bench score yet")).toBeTruthy();
    expect(
      screen.getByText("Based on 500 replies in the last 30 days. Prices from 16 Dec 2026."),
    ).toBeTruthy();
  });

  it("shows no month with too few replies, and says why", () => {
    const few = cost({ perMonthMicros: null, basis: { replies: 4, days: 30, enough: false } });
    const card = options();
    if (card.kind === "options") card.models = card.models.map(m => ({ ...m, cost: few }));
    render(<AiCostCardView card={card} chatbotId="b1" />);
    expect(screen.queryByText(/a reply · .* a month/)).toBeNull();
    expect(
      screen.getByText("Too few replies in the last 30 days to work out a month."),
    ).toBeTruthy();
  });

  it("says why nothing can be chosen while routing is off, and offers no test", () => {
    const onAsk = vi.fn();
    render(
      <AiCostCardView card={options({ pickReason: "router_off" })} chatbotId="b1" onAsk={onAsk} />,
    );
    expect(screen.getByText("Models can change once Ally turns on model routing.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try it on past chats" })).toBeNull();
  });

  it("asks the copilot to try another model on past chats", () => {
    const onAsk = vi.fn();
    render(<AiCostCardView card={options()} chatbotId="b1" onAsk={onAsk} />);
    fireEvent.click(screen.getByRole("button", { name: "Try it on past chats" }));
    expect(onAsk).toHaveBeenCalledWith("Try it on past chats: openai/gpt-5.4");
  });
});

describe("MESH4 costs card", () => {
  const costs = (byPart: unknown) =>
    ({
      ...base,
      kind: "costs",
      periodStart: "2026-12-01T00:00:00Z",
      through: "2026-12-17T00:00:00Z",
      totalMicros: 2_500_000,
      byGroup: [
        { group: "answering", micros: 2_000_000 },
        { group: "safety", micros: 500_000 },
      ],
      byPart,
      biggest: { group: "answering", micros: 2_000_000 },
    }) as AiCostCard;

  it("falls back to the grouped line while the call log has no part", () => {
    render(<AiCostCardView card={costs(null)} chatbotId="b1" />);
    expect(
      screen.getByText("Answering: knowledge, instructions, lists and sessions together"),
    ).toBeTruthy();
    expect(screen.getByText("Biggest cost: Answering")).toBeTruthy();
    expect(screen.getByTestId("copilot-ai-cost-total").textContent).toBe(moneyMicros(2_500_000));
  });

  it("lists spend by part once the call log has it", () => {
    render(
      <AiCostCardView
        card={costs([{ ref: "knowledge", label: null, micros: 1_500_000 }])}
        chatbotId="b1"
      />,
    );
    expect(screen.getByText(`Knowledge: ${moneyMicros(1_500_000)}`)).toBeTruthy();
    expect(screen.queryByTestId("copilot-ai-cost-grouped")).toBeNull();
  });
});

describe("MESH4 cost preview card", () => {
  it("shows before and after, with the same model named as new limits", () => {
    render(
      <AiCostCardView
        card={
          {
            ...base,
            kind: "preview",
            before: { model: "openai/gpt-5.4-mini", limits: {}, cost: cost() },
            after: {
              model: "openai/gpt-5.4-mini",
              limits: { steps: 2 },
              cost: cost({ perReplyMicros: 900, perMonthMicros: 450_000 }),
            },
          } as AiCostCard
        }
        chatbotId="b1"
      />,
    );
    expect(screen.getByTestId("copilot-ai-cost-after").textContent).toContain(
      "Same model, new limits",
    );
    expect(screen.getByText("Up to 2 steps")).toBeTruthy();
  });
});

describe("MESH4 test on past chats card", () => {
  it("shows the cost first and runs only when Run it is clicked", async () => {
    h.run.mockReturnValue({
      unwrap: () => Promise.resolve(test({ status: "running" })),
    });
    render(<AiCostCardView card={test({})} chatbotId="b1" />);
    expect(
      screen.getByText(
        `This test uses 10 past chats and costs about ${moneyMicros(120_000)}, from this bot's credits.`,
      ),
    ).toBeTruthy();
    expect(h.run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Run it" }));
    await waitFor(() => expect(screen.getByText("Running on 10 chats…")).toBeTruthy());
    expect(h.run).toHaveBeenCalledWith({ chatbotId: "b1", messageId: "m1", cardId: "card-1" });
  });

  it("asks for a running test until it ends", () => {
    render(<AiCostCardView card={test({ status: "running" })} chatbotId="b1" />);
    expect(h.pollArgs.at(-1)).toMatchObject({ skip: false, pollingInterval: 3000 });
  });

  it("never asks for a test that isn't running", () => {
    render(<AiCostCardView card={test({})} chatbotId="b1" />);
    expect(h.pollArgs.at(-1)).toMatchObject({ skip: true });
  });

  it("gives the verdict counted on the server, the counts and what it spent", () => {
    render(
      <AiCostCardView
        card={test({
          status: "done",
          counts: { better: 2, same: 6, worse: 1, changed: 1, notJudged: 0 },
          verdict: "mixed",
          spentMicros: 18_000,
          rows: [{ question: "When do you open?", a: "At 9.", b: "At 9 am.", verdict: "same" }],
        })}
        chatbotId="b1"
      />,
    );
    expect(screen.getByText("Some replies got better and some got worse.")).toBeTruthy();
    expect(screen.getByText("3 better · 6 the same · 1 worse · 0 not rated")).toBeTruthy();
    expect(screen.getByTestId("copilot-ai-cost-spent").textContent).toContain(moneyMicros(18_000));
    expect(screen.getAllByTestId("copilot-ai-cost-row")).toHaveLength(1);
  });

  it("says why a test was refused: routing off, or over $1", () => {
    const { unmount } = render(
      <AiCostCardView card={test({ status: "refused", reason: "router_off" })} chatbotId="b1" />,
    );
    expect(screen.getByText("Models can change once Ally turns on model routing.")).toBeTruthy();
    unmount();
    render(
      <AiCostCardView
        card={test({
          status: "refused",
          reason: "too_costly",
          plan: { chats: 20, costMicros: 1_400_000, gate: "refuse" },
        })}
        chatbotId="b1"
      />,
    );
    expect(
      screen.getByText(
        `This test would cost about ${moneyMicros(1_400_000)}, more than $1. Try fewer chats.`,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Run it" })).toBeNull();
  });

  it("says when there are no past chats", () => {
    render(<AiCostCardView card={test({ status: "no_chats" })} chatbotId="b1" />);
    expect(
      screen.getByText(
        "No past chats to test on yet. The test-bench questions can be run instead.",
      ),
    ).toBeTruthy();
  });

  it("offers no Run it to someone who can only read", () => {
    render(<AiCostCardView card={test({})} chatbotId="b1" readOnly />);
    expect(screen.queryByRole("button", { name: "Run it" })).toBeNull();
  });
});

describe("MESH5 designer: the test card with a drafted part", () => {
  const designed = (crisis: unknown) =>
    ({
      ...test({
        status: "done",
        rows: [],
        counts: { better: 1, changed: 0, same: 1, worse: 0, notJudged: 0 },
        verdict: "better",
        spentMicros: 900,
      }),
      part: null,
      designed: { title: "Waitlist", kind: "list" },
      crisis,
    }) as AiCostCard;

  it("names the part and shows the crisis check per language, Ally paying", () => {
    render(
      <AiCostCardView
        card={designed({
          status: "done",
          languages: [
            { language: "en", status: "pass", passed: 48, total: 48 },
            { language: "hi", status: "fail", passed: 46, total: 48 },
          ],
        })}
        chatbotId="b1"
      />,
    );
    expect(screen.getByTestId("copilot-ai-cost-designed").textContent).toBe(
      'Tested with the new part "Waitlist"',
    );
    const rows = screen.getAllByTestId("copilot-ai-cost-crisis-language").map(n => n.textContent);
    expect(rows).toEqual([
      "English: 48 of 48 passed",
      "Hindi: 46 of 48 passed. Don't publish this part yet.",
    ]);
    expect(screen.getByText("Ally pays for the crisis checks.")).toBeTruthy();
  });

  it("says the crisis check comes after the test while it waits", () => {
    render(<AiCostCardView card={designed({ status: "waiting", languages: [] })} chatbotId="b1" />);
    expect(screen.getByText("The crisis checks run after the test on past chats.")).toBeTruthy();
  });
});
