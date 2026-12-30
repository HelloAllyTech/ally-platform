import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@src/test-utils/dsPick";

import {
  decisionRulesFixture,
  hubAgentValues,
  hubRolesFixture,
  hubSettingsFixture,
} from "./fixture";
import { generatorApi } from "./generatorMock";
import { ownerApi } from "./ownerDecisionsMock";

// The screens' data comes from one query; each write is a mutation whose result the test decides.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    settings: { current: null as unknown },
    mine: { current: true },
    roles: { current: undefined as unknown, error: undefined as unknown },
    create: mutation(),
    update: mutation(),
    remove: mutation(),
    job: mutation(),
    other: mutation(),
    refetch: vi.fn(),
  };
});

vi.mock("@api/productHub", () => ({
  HUB_AGENTS: ["idea", "strategy", "prd", "design", "engineering"],
  HUB_ANSWERERS: ["idea_owner", "expertise", "piece_expertise"],
  HUB_EVIDENCE_RULES: ["answer", "source", "answer_and_source", "two_sources"],
  HUB_REQUIREMENTS: ["required", "required_if_ui", "optional", "not_used"],
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  isHubConflict: (e: { status?: number }) => e?.status === 409,
  useGetHubSettingsQuery: () => ({
    data: api.settings.current,
    isLoading: false,
    isError: false,
    refetch: api.refetch,
  }),
  useGetHubSettingsAccessQuery: () => ({
    data: { settings: api.mine.current },
    isError: false,
    refetch: api.refetch,
  }),
  useGetHubSettingsAuditQuery: () => ({ data: [] }),
  useGetHubPeopleOptionsQuery: () => ({ data: [] }),
  useGetHubRolesQuery: () => ({
    data: api.roles.current,
    error: api.roles.error,
    refetch: api.refetch,
  }),
  useCreateHubRoleMutation: api.create.hook,
  useUpdateHubRoleMutation: api.update.hook,
  useDeleteHubRoleMutation: api.remove.hook,
  useSetHubJobMutation: api.job.hook,
  useUpdateHubGeneralMutation: api.other.hook,
  useUpdateHubModelsMutation: api.other.hook,
}));
vi.mock("@api/productHubDecisionRules", async importOriginal => ({
  ...(await importOriginal<typeof import("@api/productHubDecisionRules")>()),
  useGetDecisionRulesQuery: () => ({
    data: decisionRulesFixture,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetDecisionRulesVersionsQuery: () => ({ data: [] }),
  useLazyGetDecisionRulesVersionQuery: () => [vi.fn(), { isFetching: false }],
  useSaveDecisionRulesMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHubShelf", async () => (await import("./shelfMock")).module());
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The tools sit in Settings' Tools menu; which ones show is each tool's own gate, set per test.
const tools = vi.hoisted(() => ({
  current: [] as { key: string; label: string; about: string; to: string; needsRole?: boolean }[],
}));
const role = vi.hoisted(() => ({ current: "idea" }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapMeRoleQuery: () => ({ data: { role: role.current }, isLoading: false }),
}));
vi.mock("../manual/access", () => ({ useManualAccess: () => ({ manage: false, known: true }) }));
vi.mock("../settings/OldRoadmap", () => ({ OldRoadmap: () => null }));
vi.mock("../HubTools", () => ({
  useToolLinks: () => tools.current,
  withToolGate: (_link: unknown, node: React.ReactNode) => node,
}));

const { HubSettings } = await import("../settings/HubSettings");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;
const open = (section: string) => {
  api.settings.current = hubSettingsFixture({ canEdit: true, hubAgent: hubAgentValues } as never);
  api.roles.current = hubRolesFixture();
  return render(
    <MemoryRouter initialEntries={[`/product-hub/settings/${section}`]}>
      <Where />
      <Routes>
        <Route path="/product-hub/settings/*" element={<HubSettings />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
};
const where = () => screen.getByTestId("where").textContent;

beforeEach(() => {
  tools.current = [];
  role.current = "idea";
  api.mine.current = true;
  generatorApi.runs.current = undefined;
  api.roles.current = hubRolesFixture();
  api.roles.error = undefined;
  for (const m of [api.other, api.create, api.update, api.remove, api.job]) {
    m.fn.mockReset();
    m.fn.mockReturnValue(resolved({}));
  }
});

describe("Hub Settings: its tabs, and Tools (12-25)", () => {
  const link = (key: string, label: string, needsRole = false) => ({
    key,
    label,
    about: `About ${label}`,
    to: `/product-hub/${key}`,
    needsRole,
  });
  const names = () =>
    within(screen.getByTestId("hub-settings-tabs"))
      .getAllByRole("link", { hidden: true })
      .map(a => a.getAttribute("data-testid")?.replace("hub-settings-tab-", ""));

  it("every tool link has an accessible name", () => {
    tools.current = [link("pm-agent", "PM Agent")];
    open("old-roadmap");
    const tab = within(screen.getByTestId("hub-settings-tabs")).getByTestId(
      "hub-settings-tab-pm-agent",
    );
    expect(tab).toHaveAccessibleName("PM Agent. About PM Agent");
  });

  it("one row: your tabs, then every tool in its order with the import last", () => {
    tools.current = [
      link("builder", "Builder"),
      link("updates", "Updates"),
      link("pm-agent", "PM Agent"),
      link("manual", "Manual", true),
      link("strategy", "Strategy"),
      link("interviews", "Interviews"),
      link("roadmap", "Open the old Roadmap"),
    ];
    open("old-roadmap");
    expect(names()).toEqual([
      "people",
      "opportunities",
      "agent",
      "metrics",
      "watch-list",
      "strategy",
      "manual",
      "pm-agent",
      "interviews",
      "updates",
      "builder",
      "old-roadmap",
    ]);
    // Inside a tool the menu carries its name.
    const menu = screen.getByTestId("hub-settings-tools") as HTMLDetailsElement;
    const summary = menu.querySelector("summary")!;
    expect(summary.textContent).toBe("Old Roadmap import ▾");
    expect(menu.open).toBe(false);
    fireEvent.click(summary);
    expect(menu.open).toBe(true);
    expect(within(menu).getByText("About Strategy")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu.open).toBe(false);
  });

  it("leaves out the Manual for someone with no Roadmap role", () => {
    role.current = "none";
    tools.current = [link("manual", "Manual", true), link("strategy", "Strategy")];
    open("people");
    expect(names()).not.toContain("manual");
  });

  it("someone who doesn't look after Settings sees Tools alone and lands on one; with none, on Home", () => {
    api.mine.current = false;
    tools.current = [link("interviews", "Interviews")];
    const view = open("people");
    expect(where()).toBe("/product-hub/interviews");
    view.unmount();
    tools.current = [];
    open("people");
    expect(where()).toBe("/product-hub");
  });

  it("everyone reads the metrics once the shelf is on, whoever looks after Settings (12-29)", () => {
    api.mine.current = false;
    ownerApi.shelf.current = { on: true, canDecide: false, items: [], fellOut: [] };
    open("metrics");
    expect(names()).toEqual(["metrics", "watch-list", "old-roadmap"]);
    expect(screen.getByTestId("hub-settings-metrics")).toBeTruthy();
    ownerApi.shelf.current = { on: false };
  });
});

const row = (testId: string) => within(screen.getByTestId(testId));
const panel = () => within(screen.getByRole("dialog"));
const add = async (label: string, name: string | RegExp) => {
  fireEvent.focus(panel().getByLabelText(label));
  fireEvent.click(await panel().findByRole("button", { name }));
};
const items = (list: string) =>
  within(panel().getByRole("list", { name: list }))
    .getAllByRole("listitem")
    .map(li => li.textContent);

describe("Hub Settings › People: roles, then who does what (12-25)", () => {
  it("has one row for who sees and changes Settings", () => {
    open("people");
    const row = screen.getByTestId("hub-job-look_after_settings");
    expect(within(row).getByText("Sees and changes Settings")).toBeTruthy();
    expect(within(row).getByText("Product owner")).toBeTruthy();
    expect(screen.getByText("Nobody else sees People, PRDs or Agent.")).toBeTruthy();
  });

  it("shows each role with its people, and who can't open the Hub", () => {
    open("people");
    expect(row("hub-role-r-po").getByText("4 jobs")).toBeTruthy();
    expect(row("hub-role-r-eng").getByText("Hub off")).toBeTruthy();
    expect(screen.getAllByText("Hub off")).toHaveLength(1);
  });

  it("shows the ten jobs in three groups, by name", () => {
    open("people");
    expect(
      within(screen.getByRole("region", { name: "Decides" })).getAllByRole("listitem"),
    ).toHaveLength(4);
    expect(row("hub-job-told_build").getByText("Idea owner")).toBeTruthy();
    expect(row("hub-job-answers_prd").getByText("PRD")).toBeTruthy();
  });

  it("changes who answers for a section: add, reorder, save", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit PRD" }));
    expect(panel().getByRole("button", { name: "Save" })).toBeDisabled();
    await add("Add a role or person", /^Engineering/);
    fireEvent.click(panel().getByRole("button", { name: "Move Engineering up" }));
    expect(items("Asked in this order")).toEqual(["1EngineeringRavi", "2Product ownerAsha"]);
    fireEvent.click(panel().getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.job.fn).toHaveBeenCalledWith({
        key: "answers_prd",
        holders: [
          { kind: "role", roleId: "r-eng" },
          { kind: "role", roleId: "r-po" },
        ],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("won't save a job with nobody, or only the leader, who may not exist yet", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit PRD" }));
    fireEvent.click(panel().getByRole("button", { name: "Remove Product owner" }));
    expect(panel().getByRole("alert").textContent).toMatch(/at least one person/);
    await add("Add a role or person", "PRD leader");
    expect(panel().getByRole("alert").textContent).toMatch(/may not have a leader yet/);
    expect(panel().getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("keeps the idea owner and leader on builds, and an edit through a click outside", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit When something goes to build" }));
    expect(panel().getAllByText("Always")).toHaveLength(2);
    await add("Add a role or person", "Asha Rao");
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(panel().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("creates a role with its people and jobs in one step", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "New role" }));
    fireEvent.change(panel().getByLabelText("Name"), { target: { value: "Design" } });
    await add("Add a person", /Ravi K/);
    expect(panel().getByRole("note").textContent).toMatch(/^Ravi can't open the Hub yet/);
    expect(panel().getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.click(panel().getByRole("button", { name: "Show all 8 jobs" }));
    fireEvent.click(panel().getByRole("checkbox", { name: "PRD" }));
    fireEvent.click(panel().getByRole("button", { name: "Create role" }));
    await waitFor(() =>
      expect(api.create.fn).toHaveBeenCalledWith({
        name: "Design",
        userIds: [7],
        jobs: ["answers_prd"],
      }),
    );
  });

  it("asks who takes over when a role loses its last person", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit Engineering" }));
    fireEvent.click(panel().getByRole("button", { name: "Remove Ravi K" }));
    expect(panel().getByRole("button", { name: "Save" })).toBeDisabled();
    await pickOption(select("hub-takeover-answers_engineering_doc"), "Idea owner");
    fireEvent.click(panel().getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.update.fn).toHaveBeenCalledWith({
        id: "r-eng",
        name: "Engineering",
        userIds: [],
        takeovers: [
          { job: "answers_engineering_doc", holder: { kind: "auto", auto: "idea_owner" } },
        ],
      }),
    );
  });

  it("deletes a role only once each job it did alone has someone", async () => {
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit Engineering" }));
    fireEvent.click(panel().getByRole("button", { name: "Delete role" }));
    expect(panel().getByText(/Nobody else does this job/)).toBeTruthy();
    expect(panel().getByRole("button", { name: "Delete role" })).toBeDisabled();
    await pickOption(select("hub-takeover-answers_engineering_doc"), "Product owner");
    fireEvent.click(screen.getByRole("button", { name: "Delete role" }));
    await waitFor(() =>
      expect(api.remove.fn).toHaveBeenCalledWith({
        id: "r-eng",
        takeovers: [{ job: "answers_engineering_doc", holder: { kind: "role", roleId: "r-po" } }],
      }),
    );
  });

  it("keeps the panel open when a save is refused", async () => {
    api.job.fn.mockReturnValue(rejected({ data: { message: "No." } }));
    open("people");
    fireEvent.click(screen.getByRole("button", { name: "Edit PRD" }));
    await add("Add a role or person", "Asha Rao");
    fireEvent.click(panel().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.job.fn).toHaveBeenCalled());
    expect(items("Asked in this order")).toHaveLength(2);
  });

  it("saves the wait before the next person at once", async () => {
    open("people");
    await pickOption(select("hub-reminder-days"), "3 working days");
    expect(api.other.fn).toHaveBeenCalledWith({ reminderWorkingDays: 3 });
  });

  it("tells same-name people apart", async () => {
    const base = hubRolesFixture();
    open("people");
    api.roles.current = {
      ...base,
      people: [...base.people, { userId: 208, name: "Asha Rao", hubOn: true, canPick: true }],
    };
    fireEvent.click(screen.getByRole("button", { name: "New role" }));
    fireEvent.focus(panel().getByLabelText("Add a person"));
    expect(await panel().findByRole("button", { name: "Asha Rao · #208" })).toBeTruthy();
  });

  it("says so when the server is from before roles", () => {
    api.settings.current = hubSettingsFixture();
    open("people");
    api.roles.current = undefined;
    api.roles.error = { status: 404 };
    fireEvent.click(screen.getByRole("button", { name: "New role" }));
    expect(screen.getByRole("alert").textContent).toMatch(/newest server version/);
  });
});

const select = (id: string) => document.getElementById(id) as HTMLElement;

describe("Hub Settings: old links", () => {
  it.each([
    ["decisions", "opportunities"],
    ["criteria", "opportunities"],
    ["types", "opportunities"],
    ["hub-agent", "agent"],
    ["models", "agent"],
    ["hub-agent/runs/r1", "agent/runs/r1"],
    ["anything-else", "people"],
  ])("%s opens %s", (from, to) => {
    open(from);
    expect(where()).toBe(`/product-hub/settings/${to}`);
  });

  it("notifications opens Home", () => {
    open("notifications");
    expect(where()).toBe("/product-hub");
  });
});
