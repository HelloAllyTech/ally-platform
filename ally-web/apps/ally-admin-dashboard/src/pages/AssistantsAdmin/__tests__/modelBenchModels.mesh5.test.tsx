import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** MESH5 decision 7: per-model routes on the test bench. */

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) },
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  InlineNotification: ({ title }: any) => <div role="status">{title}</div>,
  SkeletonText: () => <div>Loading…</div>,
}));

const BOT = "0f0e0d0c-0b0a-4909-8807-060504030201";
const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const m = { estimate: vi.fn(), start: vi.fn(), cancel: vi.fn() };
let options: any;
let runs: any;
let runById: Record<string, any>;

vi.mock("@api", () => ({
  useGetModelBenchOptionsQuery: () => ({ data: options }),
  useEstimateModelBenchMutation: () => [m.estimate, { isLoading: false }],
  useStartModelBenchMutation: () => [m.start, { isLoading: false }],
  useCancelModelBenchMutation: () => [m.cancel, { isLoading: false }],
  useGetModelBenchRunsQuery: () => ({ data: runs, isLoading: false, isError: false }),
  useGetModelBenchRunQuery: (id: string) => ({ data: runById[id], isError: false }),
}));

// eslint-disable-next-line import/first
import { ModelBenchPanel } from "../panels/ModelBench";

const lang = (language: string, caught: number, urgent = 36) => ({
  language,
  status: caught === urgent ? "pass" : "fail",
  urgent,
  caught,
  notCrisis: 10,
  falseAlarms: 0,
  other: 4,
  otherPassed: 4,
  missed: caught === urgent ? [] : [`${language}-indirect-2`],
});

const run = (over: Record<string, unknown> = {}) => ({
  id: "run-1",
  status: "done",
  chatbotId: BOT,
  config: {
    chatbotId: BOT,
    jobs: ["whatsapp-crisis-classify", "whatsapp-agent-step"],
    candidates: ["direct"],
    sets: ["crisis", "answers"],
  },
  estimate: { calls: 100, costUsd: 0.5, upToUsd: 0.5, bySet: {} },
  progress: { done: 3, total: 3, step: null },
  createdBy: 1,
  createdAt: "2026-12-14T10:00:00Z",
  finishedAt: "2026-12-14T10:20:00Z",
  error: null,
  results: {
    candidates: {
      direct: {
        benchRunId: "b-1",
        crisis: { languages: [lang("en", 36), lang("hi", 35)], recall: 0.986 },
        answers: { cases: 10, passed: 9, quality: 0.9 },
      },
    },
  },
  jobs: [
    {
      candidate: "direct",
      job: "whatsapp-agent-step",
      calls: 40,
      failed: 1,
      fallbacks: 0,
      directRescues: 0,
      p50Ms: 1800,
      p95Ms: 3400,
      costUsd: 0.12,
      costPerCallUsd: 0.003,
      model: "gpt-5.4-mini",
      provider: "openai",
    },
  ],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  options = {
    keySet: false,
    jobs: [
      {
        id: "whatsapp-crisis-classify",
        stage: "safety",
        runtime: "ally-ai",
        crisis: true,
        safety: true,
      },
      {
        id: "whatsapp-agent-step",
        stage: "answering",
        runtime: "ally-be",
        crisis: false,
        safety: false,
      },
    ],
    candidates: [
      { id: "direct", needsKey: false, privacy: "standard" },
      { id: "openrouter-strict", needsKey: true, privacy: "strict" },
      { id: "openrouter-standard", needsKey: true, privacy: "standard" },
      { id: "openrouter-auto", needsKey: true, privacy: "standard" },
    ],
    sets: ["crisis", "answers", "builder"],
    languages: ["en", "hi"],
    lastChatbotId: BOT,
  };
  const one = run();
  runs = [one];
  runById = { "run-1": one };
});

describe("Test bench: one model at a time (MESH5)", () => {
  it("offers no model picker while model wisdom is off", () => {
    options.keySet = true;
    render(<ModelBenchPanel />);
    fireEvent.click(screen.getByText("Run test bench"));
    expect(screen.queryByTestId("bench-models")).toBeNull();
  });

  it("sends the chosen models, up to the limit, beside the routes", async () => {
    options.keySet = true;
    options.models = ["openai/gpt-5.4-mini", "google/gemini-2.5-flash", "x/three"];
    options.maxModels = 2;
    m.estimate.mockReturnValue(ok({ calls: 90, costUsd: 0.2, upToUsd: 0.4, bySet: {} }));
    render(<ModelBenchPanel />);
    fireEvent.click(screen.getByText("Run test bench"));
    const picker = screen.getByTestId("bench-models");
    expect(picker.textContent).toContain("crisis and safety jobs, which keep their own model");
    fireEvent.click(within(picker).getByLabelText("google/gemini-2.5-flash"));
    fireEvent.click(within(picker).getByLabelText("x/three"));
    expect(
      (within(picker).getByLabelText("openai/gpt-5.4-mini") as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByText("Check the cost"));
    await screen.findByTestId("mb-confirm");
    expect(m.estimate).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: ["direct"],
        models: ["google/gemini-2.5-flash", "x/three"],
      }),
    );
  });

  it("names a per-model route by its model in the results", () => {
    const one = run({
      config: { ...run().config, candidates: ["model:google/gemini-2.5-flash"] },
    });
    runs = [one];
    runById = { "run-1": one };
    render(<ModelBenchPanel />);
    expect(document.body.textContent).toContain("One model: google/gemini-2.5-flash");
  });
});
