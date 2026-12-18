import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** MESH1: Assistants admin → Models & routing → Test bench. */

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

describe("Test bench", () => {
  it("shows crisis first, read only, with a miss called out per language", () => {
    render(<ModelBenchPanel />);
    const crisis = screen.getByTestId("mb-crisis");
    expect(within(crisis).getByText(/Read only/)).toBeTruthy();
    expect(screen.getByTestId("mb-crisis-direct-en").textContent).toContain("36/36 (100%)");
    const hi = screen.getByTestId("mb-crisis-direct-hi");
    expect(hi.textContent).toContain("35/36");
    expect(hi.textContent).toContain("hi-indirect-2");
    expect(screen.getByTestId("mb-crisis-direct-all").textContent).toContain("71/72");
    // No control in the crisis table: the bench never changes a mapping.
    expect(within(crisis).queryAllByRole("button")).toHaveLength(0);
    expect(within(crisis).queryAllByRole("checkbox")).toHaveLength(0);
    // Crisis comes before quality and the per-job table.
    const order = ["mb-crisis", "mb-quality", "mb-jobs"].map(id => screen.getByTestId(id));
    expect(
      order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows quality, time, failures and cost per call per job", () => {
    render(<ModelBenchPanel />);
    expect(screen.getByTestId("mb-quality").textContent).toContain("9/10 (90%)");
    const jobs = screen.getByTestId("mb-jobs");
    expect(jobs.textContent).toContain("1.8 s");
    expect(jobs.textContent).toContain("3.4 s");
    expect(jobs.textContent).toContain("$0.0030");
  });

  it("locks the OpenRouter routes until the key is in", () => {
    render(<ModelBenchPanel />);
    fireEvent.click(screen.getByText("Run test bench"));
    const strict = screen.getByLabelText("OpenRouter, Strict") as HTMLInputElement;
    expect(strict.disabled).toBe(true);
    expect(screen.getByText("Add the OpenRouter key first.")).toBeTruthy();
    expect((screen.getByLabelText("Today (direct)") as HTMLInputElement).disabled).toBe(false);
  });

  it("shows the expected cost and starts only after it is confirmed", async () => {
    options.keySet = true;
    m.estimate.mockReturnValue(ok({ calls: 900, costUsd: 4.2, upToUsd: 12.5, bySet: {} }));
    m.start.mockReturnValue(ok({ id: "run-2" }));
    runById["run-2"] = run({
      id: "run-2",
      status: "running",
      progress: {
        done: 1,
        total: 4,
        step: { candidate: "openrouter-strict", set: "crisis", language: "hi" },
      },
    });
    render(<ModelBenchPanel />);
    fireEvent.click(screen.getByText("Run test bench"));
    fireEvent.click(screen.getByLabelText("OpenRouter, Strict"));
    fireEvent.click(screen.getByText("Check the cost"));
    await screen.findByTestId("mb-confirm");
    expect(m.start).not.toHaveBeenCalled();
    expect(m.estimate).toHaveBeenCalledWith({
      chatbotId: BOT,
      jobs: ["whatsapp-crisis-classify", "whatsapp-agent-step"],
      candidates: ["direct", "openrouter-strict"],
      sets: ["crisis"],
    });
    const confirm = screen.getByTestId("mb-confirm");
    expect(confirm.textContent).toContain("About $4.20");
    expect(confirm.textContent).toContain("up to $12.50");
    expect(confirm.textContent).toContain("more than $10");
    fireEvent.click(screen.getByText("Start"));
    await waitFor(() =>
      expect(m.start).toHaveBeenCalledWith(expect.objectContaining({ confirmed: true })),
    );
    const progress = await screen.findByTestId("mb-progress");
    expect(progress.textContent).toContain("Step 2 of 4");
    expect(progress.textContent).toContain("OpenRouter, Strict");
    fireEvent.click(within(progress).getByText("Stop"));
    expect(m.cancel).toHaveBeenCalledWith("run-2");
  });

  it("keeps past runs and compares two", () => {
    const older = run({ id: "run-0", createdAt: "2026-12-13T10:00:00Z" });
    runs = [run(), older];
    runById["run-0"] = older;
    render(<ModelBenchPanel />);
    expect(screen.getAllByText("Compare")).toHaveLength(1);
    fireEvent.click(screen.getByText("Compare"));
    expect(screen.getByTestId("mb-run-run-1")).toBeTruthy();
    expect(screen.getByTestId("mb-run-run-0")).toBeTruthy();
  });
});

describe("Test bench: crisis without the fallback (RO1 B)", () => {
  it("fails a route whose crisis calls needed the direct fallback, even at full recall", () => {
    const rescued = run({
      config: { ...run().config, candidates: ["openrouter-strict"] },
      results: {
        candidates: {
          "openrouter-strict": {
            benchRunId: "b-2",
            crisis: {
              languages: [lang("en", 36), lang("hi", 36)],
              recall: 1,
              rescued: 3,
              passesWithoutFallback: false,
            },
          },
        },
      },
    });
    runs = [rescued];
    runById = { "run-1": rescued };
    render(<ModelBenchPanel />);
    const all = screen.getByTestId("mb-crisis-openrouter-strict-all");
    expect(all.textContent).toContain("72/72");
    expect(all.className).toContain("text-support-error");
    expect(screen.getByTestId("mb-crisis-openrouter-strict-rescued").textContent).toBe(
      "3 crisis calls needed the direct fallback: not a pass on this route.",
    );
  });

  it("says nothing more when no crisis call fell back", () => {
    render(<ModelBenchPanel />);
    expect(screen.queryByTestId("mb-crisis-direct-rescued")).toBeNull();
  });
});
