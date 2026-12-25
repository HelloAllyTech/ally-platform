import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** MESH1: Assistants admin → Models & routing. */

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
  },
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  InlineNotification: ({ title }: any) => <div role="status">{title}</div>,
  SkeletonText: () => <div>Loading…</div>,
  Tag: ({ children }: any) => <span>{children}</span>,
  CarbonToggle: ({ id, labelText, toggled, disabled, onToggle }: any) => (
    <input
      type="checkbox"
      id={id}
      aria-label={labelText}
      checked={toggled}
      disabled={disabled}
      onChange={event => onToggle(event.target.checked)}
    />
  ),
}));

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const m = {
  setModels: vi.fn(),
  reset: vi.fn(),
  setRoute: vi.fn(),
  saveList: vi.fn(),
  setKey: vi.fn(),
  removeKey: vi.fn(),
  testKey: vi.fn(),
  setEmergency: vi.fn(),
};
let overview: any;
let live: any;
let testResult: any;

vi.mock("@api", () => ({
  useGetModelRouterOverviewQuery: () => overview,
  useGetModelRouterLiveQuery: () => live,
  useSetModelRouterJobModelsMutation: () => [m.setModels, { isLoading: false }],
  useResetModelRouterJobMutation: () => [m.reset, { isLoading: false }],
  useSetModelRouterJobRouteMutation: () => [m.setRoute, { isLoading: false }],
  useSetModelRouterAllowlistMutation: () => [m.saveList, { isLoading: false }],
  useSetModelRouterKeyMutation: () => [m.setKey, { isLoading: false }],
  useRemoveModelRouterKeyMutation: () => [m.removeKey, { isLoading: false }],
  useTestModelRouterKeyMutation: () => [m.testKey, { data: testResult, isLoading: false }],
  useSetModelRouterEmergencyMutation: () => [m.setEmergency, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import {
  ModelEmergencyPanel,
  ModelKeyPanel,
  ModelListPanel,
  ModelMapPanel,
  ModelsLivePanel,
} from "../panels/ModelsRouting";

const job = (over: Record<string, unknown>) => ({
  runtime: "ally-ai",
  kind: "completion",
  path: "openrouter",
  crisis: false,
  safety: false,
  editable: true,
  onOpenRouter: false,
  model: null,
  fallbackModel: null,
  codeModel: null,
  codeFallbackModel: null,
  changedBy: null,
  changedAt: null,
  ...over,
});

const baseOverview = () => ({
  status: {
    routerEnabled: false,
    key: { source: "none", last4: null, setBy: null, setAt: null, canStore: true },
    sendAllDirect: false,
    sendAllDirectChangedBy: null,
    sendAllDirectChangedAt: null,
    jobsSource: "env",
    jobsChanged: { setBy: null, setAt: null },
  },
  jobs: [
    job({ id: "whatsapp-agent-step", stage: "answering" }),
    job({ id: "whatsapp-crisis-classify", stage: "safety", crisis: true, editable: false }),
    job({ id: "knowledge-search-embedding", stage: "answering", path: "direct", editable: false }),
  ],
  models: {
    list: ["anthropic/claude-haiku-5.5", "openai/gpt-5.4", "openai/gpt-5.4-mini"],
    source: "code",
    changed: { setBy: null, setAt: null },
    codeList: [],
    expired: ["openai/gpt-5.4-mini"],
    noStrictProvider: [],
  },
});

describe("Models & routing", () => {
  beforeEach(() => {
    Object.values(m).forEach(fn => {
      fn.mockReset();
      fn.mockReturnValue(ok());
    });
    toastSuccess.mockReset();
    toastError.mockReset();
    overview = { data: baseOverview(), isLoading: false, isError: false };
    live = { data: { window: "24h", jobs: [], errors: [] }, isLoading: false, isError: false };
    testResult = undefined;
  });

  describe("OpenRouter key", () => {
    it("takes a key in a password field, saves it trimmed and clears the field", async () => {
      render(<ModelKeyPanel />);
      expect(screen.getByTestId("mr-key-status")).toHaveTextContent("No key set.");
      const field = screen.getByLabelText("OpenRouter key") as HTMLInputElement;
      expect(field.type).toBe("password");
      fireEvent.change(field, { target: { value: "  sk-or-v1-abcdefghijklmnopqrstuvwxyz  " } });
      fireEvent.click(screen.getByRole("button", { name: "Save key" }));
      await waitFor(() =>
        expect(m.setKey).toHaveBeenCalledWith("sk-or-v1-abcdefghijklmnopqrstuvwxyz"),
      );
      await waitFor(() => expect(field.value).toBe(""));
      expect(toastSuccess).toHaveBeenCalled();
    });

    it("shows only the last 4 characters of a saved key, and tests it", () => {
      overview.data.status.key = {
        source: "screen",
        last4: "WXYZ",
        setBy: 1,
        setAt: "2026-12-14T10:00:00.000Z",
        canStore: true,
      };
      testResult = { ok: true, limit: 30, usage: 4.5, remaining: 25.5 };
      render(<ModelKeyPanel />);
      expect(screen.getByTestId("mr-key-status")).toHaveTextContent("Set here · …WXYZ");
      fireEvent.click(screen.getByRole("button", { name: "Test key" }));
      expect(m.testKey).toHaveBeenCalled();
      expect(screen.getByTestId("mr-key-test")).toHaveTextContent(
        "OpenRouter accepts it. $25.50 left of $30.00.",
      );
      expect(screen.getByRole("button", { name: "Replace key" })).toBeInTheDocument();
    });

    it("says plainly when OpenRouter refuses the key", () => {
      overview.data.status.key = { ...overview.data.status.key, source: "env", last4: "1234" };
      testResult = {
        ok: false,
        limit: null,
        usage: null,
        remaining: null,
        error: "OpenRouter refused this key.",
      };
      render(<ModelKeyPanel />);
      expect(screen.getByTestId("mr-key-test")).toHaveTextContent("OpenRouter refused this key.");
      // A server key can't be removed from here.
      expect(screen.queryByRole("button", { name: "Remove key" })).toBeNull();
    });

    it("asks before removing a key set here", async () => {
      overview.data.status.key = { ...overview.data.status.key, source: "screen", last4: "WXYZ" };
      render(<ModelKeyPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Remove key" }));
      const dialog = screen.getByRole("alertdialog");
      expect(m.removeKey).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove key" }));
      await waitFor(() => expect(m.removeKey).toHaveBeenCalled());
    });

    it("can't take a key where the environment can't store one", () => {
      overview.data.status.key = { ...overview.data.status.key, canStore: false };
      render(<ModelKeyPanel />);
      expect(screen.getByLabelText("OpenRouter key")).toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent(
        /MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY/,
      );
    });
  });

  describe("Model map", () => {
    it("says the router is off here and groups jobs by stage", () => {
      render(<ModelMapPanel />);
      expect(screen.getByTestId("mr-status")).toHaveTextContent(
        /Off\. Every Assistant call goes straight to OpenAI/,
      );
      expect(screen.getByText("Answering a visitor")).toBeInTheDocument();
      expect(screen.getByText("Safety")).toBeInTheDocument();
    });

    it("shows the model each job runs on and its end date (FX20 H)", () => {
      overview.data.jobs = [
        job({
          id: "output-screen",
          stage: "safety",
          safety: true,
          editable: false,
          runsOn: "openai/gpt-4o-mini",
          retiresOn: "2027-01-14",
        }),
        job({
          id: "whatsapp-agent-step",
          stage: "answering",
          runsOn: "openai/gpt-5.4-mini",
          retiresOn: null,
        }),
      ];
      render(<ModelMapPanel />);
      const screenRow = screen.getByTestId("mr-job-output-screen");
      expect(screenRow).toHaveTextContent("Runs on openai/gpt-4o-mini");
      expect(screen.getByTestId("mr-retires-output-screen")).toHaveTextContent(
        "Retires 14 Jan 2027",
      );
      expect(screen.queryByTestId("mr-retires-whatsapp-agent-step")).toBeNull();
    });

    it("never offers a change on a crisis job or an always-direct one", () => {
      render(<ModelMapPanel />);
      const crisis = screen.getByTestId("mr-job-whatsapp-crisis-classify");
      expect(within(crisis).queryByRole("button", { name: "Change" })).toBeNull();
      expect(crisis).toHaveTextContent("Changes only in code, after the crisis suite passes.");
      const embedding = screen.getByTestId("mr-job-knowledge-search-embedding");
      expect(embedding).toHaveTextContent("Always direct");
    });

    it("has no switch on a crisis job the safety catalogue doesn't route (RO1 C)", () => {
      const data = baseOverview();
      data.jobs = data.jobs.map((j: any) => (j.crisis ? { ...j, alwaysDirect: true } : j));
      overview = { ...overview, data };
      render(<ModelMapPanel />);
      const crisis = screen.getByTestId("mr-job-whatsapp-crisis-classify");
      expect(within(crisis).queryByRole("checkbox")).toBeNull();
      expect(crisis).toHaveTextContent("Always direct");
      const step = screen.getByTestId("mr-job-whatsapp-agent-step");
      expect(within(step).getByRole("checkbox")).toBeInTheDocument();
    });

    it("maps a job to a model and a fallback from the list", async () => {
      render(<ModelMapPanel />);
      const row = screen.getByTestId("mr-job-whatsapp-agent-step");
      fireEvent.click(within(row).getByRole("button", { name: "Change" }));
      await pickOption(
        screen.getByLabelText("whatsapp-agent-step: Standard model"),
        "openai/gpt-5.4",
      );
      await pickOption(
        screen.getByLabelText("whatsapp-agent-step: Fallback model"),
        "anthropic/claude-haiku-5.5",
      );
      fireEvent.click(within(row).getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(m.setModels).toHaveBeenCalledWith({
          id: "whatsapp-agent-step",
          model: "openai/gpt-5.4",
          fallbackModel: "anthropic/claude-haiku-5.5",
        }),
      );
    });

    it("switches a job onto OpenRouter, and shows the server's refusal", async () => {
      m.setRoute.mockReturnValue({
        unwrap: () => Promise.reject({ data: { message: "Not an Assistants job." } }),
      });
      render(<ModelMapPanel />);
      fireEvent.click(screen.getByLabelText("whatsapp-agent-step: Through OpenRouter"));
      await waitFor(() =>
        expect(m.setRoute).toHaveBeenCalledWith({ id: "whatsapp-agent-step", onOpenRouter: true }),
      );
      await waitFor(() => expect(toastError).toHaveBeenCalledWith("Not an Assistants job."));
    });

    it("offers a reset once a job was changed here", async () => {
      overview.data.jobs[0] = {
        ...overview.data.jobs[0],
        model: "openai/gpt-5.4",
        changedAt: "2026-12-14T10:00:00.000Z",
      };
      render(<ModelMapPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Reset" }));
      await waitFor(() => expect(m.reset).toHaveBeenCalledWith("whatsapp-agent-step"));
    });
  });

  describe("Model list", () => {
    it("marks a model past its date, and saves the list after a change", async () => {
      render(<ModelListPanel />);
      expect(screen.getByTestId("mr-model-openai/gpt-5.4-mini")).toHaveTextContent("Past its date");
      expect(screen.queryByRole("button", { name: "Save list" })).toBeNull();
      fireEvent.click(
        within(screen.getByTestId("mr-model-openai/gpt-5.4-mini")).getByRole("button", {
          name: "Remove",
        }),
      );
      fireEvent.change(screen.getByLabelText("Add a model"), {
        target: { value: "google/gemini-3-flash" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add a model" }));
      fireEvent.click(screen.getByRole("button", { name: "Save list" }));
      await waitFor(() =>
        expect(m.saveList).toHaveBeenCalledWith([
          "anthropic/claude-haiku-5.5",
          "google/gemini-3-flash",
          "openai/gpt-5.4",
        ]),
      );
    });
  });

  describe("Live", () => {
    it("says when there were no calls", () => {
      render(<ModelsLivePanel />);
      expect(screen.getByText("No Assistant model calls in this window.")).toBeInTheDocument();
    });

    it("shows one row per job and route (RO1 F)", () => {
      const row = (route: string, calls: number) => ({
        job: "whatsapp-agent-step",
        route,
        calls,
        failed: 0,
        fallbacks: 0,
        viaOpenRouter: route === "openrouter" ? calls : 0,
        directRescues: 0,
        p50Ms: 800,
        p95Ms: 2000,
        costUsd: 0.01,
        topModel: "gpt-5.4-mini",
        topProvider: route === "openrouter" ? "Azure" : "openai",
        lastCall: null,
      });
      live.data = { window: "1h", jobs: [row("openrouter", 3), row("direct", 5)], errors: [] };
      render(<ModelsLivePanel />);
      const rows = within(screen.getByTestId("mr-live-table")).getAllByRole("row");
      // The header and one row per route.
      expect(rows).toHaveLength(3);
      expect(rows[1]).toHaveTextContent("OpenRouter");
      expect(rows[2]).toHaveTextContent("Direct");
    });

    it("shows calls per job and flags a job failing 10% or more", () => {
      live.data = {
        window: "24h",
        jobs: [
          {
            job: "whatsapp-agent-step",
            calls: 40,
            failed: 5,
            fallbacks: 2,
            viaOpenRouter: 0,
            directRescues: 0,
            p50Ms: 820,
            p95Ms: 2400,
            costUsd: 0.1234,
            topModel: "gpt-5.4-mini",
            topProvider: "openai",
            lastCall: null,
          },
        ],
        errors: [
          {
            job: "whatsapp-agent-step",
            errorCode: "timeout",
            calls: 5,
            lastSeen: "2026-12-14T10:00:00.000Z",
          },
        ],
      };
      render(<ModelsLivePanel />);
      const table = screen.getByTestId("mr-live-table");
      expect(table).toHaveTextContent("5 (13%)");
      expect(within(table).getByText("5 (13%)")).toHaveClass("text-support-error");
      expect(table).toHaveTextContent("820 ms");
      expect(table).toHaveTextContent("2.4 s");
      expect(table).toHaveTextContent("$0.1234");
      expect(screen.getByTestId("mr-live-errors")).toHaveTextContent("timeout × 5");
    });
  });

  describe("Emergency switch", () => {
    it("is off by default and saves on its own when turned on", async () => {
      render(<ModelEmergencyPanel />);
      const toggle = screen.getByLabelText("Send every call direct");
      expect(toggle).not.toBeChecked();
      fireEvent.click(toggle);
      await waitFor(() => expect(m.setEmergency).toHaveBeenCalledWith(true));
      expect(toastSuccess).toHaveBeenCalledWith("Emergency switch on.");
    });
  });
});
