import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import {
  decisionRulesFixture,
  hubAgentValues,
  hubRolesFixture,
  hubSettingsFixture,
} from "./fixture";
import { generatorApi } from "./generatorMock";

// The screens' data comes from one query; each write is a mutation whose result the test decides.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    settings: { current: null as unknown },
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// 12-15: the tools are Settings tabs; which ones show is each tool's own gate, set per test here.
const tools = vi.hoisted(() => ({
  current: [] as { key: string; label: string; about: string; to: string; leaves: boolean }[],
}));
vi.mock("../settings/OldRoadmap", () => ({ OldRoadmap: () => null }));
vi.mock("../HubTools", () => ({
  useToolLinks: () => tools.current,
  withToolGate: (_link: unknown, node: React.ReactNode) => node,
}));

const { HubSettings } = await import("../settings/HubSettings");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const open = (section: string, canEdit = true) => {
  api.settings.current = hubSettingsFixture({ canEdit });
  api.roles.current = hubRolesFixture({ canEdit });
  return render(
    <MemoryRouter initialEntries={[`/product-hub/settings/${section}`]}>
      <Routes>
        <Route path="/product-hub/settings/*" element={<HubSettings />} />
      </Routes>
    </MemoryRouter>,
  );
};

beforeEach(() => {
  tools.current = [];
  api.roles.current = hubRolesFixture();
  api.roles.error = undefined;
  for (const m of [api.other, api.create, api.update, api.remove, api.job]) {
    m.fn.mockReset();
    m.fn.mockReturnValue(resolved({}));
  }
});

describe("Hub Settings: tabs as the canvas draws them", () => {
  it("offers only the sections that exist: no Agents or Budget yet", () => {
    open("people");
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toBe("PeopleHow things get decidedAgentMore ▾Old Roadmap import");
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
  });

  it("the Agent tab is only for people who edit Settings", () => {
    open("people", false);
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toBe("PeopleHow things get decidedMore ▾Old Roadmap import");
  });

  it("12-15: carries the tools the person can open as tabs, after the Hub's own sections", () => {
    const link = (key: string, label: string, to: string, leaves = false) => ({
      key,
      label,
      about: "",
      to,
      leaves,
    });
    tools.current = [
      link("strategy", "Strategy", "/product-hub/strategy"),
      link("interviews", "Interviews", "/product-hub/interviews"),
      link("updates", "Updates", "/product-hub/updates"),
      link("roadmap", "Old Roadmap", "/roadmap", true),
    ];
    open("old-roadmap");
    const nav = screen.getByTestId("hub-settings-tabs");
    expect(
      within(nav)
        .getAllByRole("link")
        .map(a => a.textContent),
    ).toEqual([
      "People",
      "How things get decided",
      "Agent",
      "Strategy",
      "Interviews",
      "Updates",
      "Old Roadmap import",
    ]);
    expect(within(nav).getByRole("link", { name: "Strategy" }).getAttribute("href")).toBe(
      "/product-hub/strategy",
    );
    // 12-24: the ones opened now and then sit under More, which carries the open one's name.
    const more = within(nav).getByTestId("hub-settings-more") as HTMLDetailsElement;
    expect(
      within(more)
        .getAllByRole("link")
        .map(a => a.textContent),
    ).toEqual(["Interviews", "Updates", "Old Roadmap import"]);
    expect(more.querySelector("summary")?.textContent).toBe("Old Roadmap import ▾");
    expect(more.open).toBe(false);
    fireEvent.click(more.querySelector("summary")!);
    expect(more.open).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(more.open).toBe(false);
    // The old Roadmap itself is not a tab: its import's page links to it, as before.
    expect(within(nav).queryByRole("link", { name: /Open the old Roadmap/ })).toBeNull();
    expect(
      within(nav).getByRole("link", { name: "Old Roadmap import" }).getAttribute("aria-current"),
    ).toBe("page");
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
  it("shows each role with its people, and who can't open the Hub", () => {
    open("people");
    expect(row("hub-role-r-po").getByText("3 jobs")).toBeTruthy();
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

  it("changes who answers for a piece: add, reorder, save", async () => {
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
    await add("Add a role or person", "Opportunity leader");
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
    fireEvent.click(panel().getByRole("button", { name: "Show all 7 jobs" }));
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

describe("Hub Settings: old links (12-23)", () => {
  it.each([
    ["criteria", "hub-decision-rules"],
    ["types", "hub-decision-rules"],
    ["hub-agent", "hub-agent-settings"],
    ["models", "hub-agent-settings"],
    ["anything-else", "hub-settings-people"],
  ])("%s opens the tab that replaced it", (section, testId) => {
    generatorApi.runs.current = undefined;
    api.settings.current = hubSettingsFixture({ hubAgent: hubAgentValues } as never);
    render(
      <MemoryRouter initialEntries={[`/product-hub/settings/${section}`]}>
        <Routes>
          <Route path="/product-hub/settings/*" element={<HubSettings />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId(testId)).toBeTruthy();
  });

  it("notifications opens Home, and an old run link opens the run", () => {
    const Where = () => <div data-testid="where">{useLocation().pathname}</div>;
    const at = (path: string) => {
      api.settings.current = hubSettingsFixture({ canEdit: true });
      const view = render(
        <MemoryRouter initialEntries={[path]}>
          <Where />
          <Routes>
            <Route path="/product-hub/settings/*" element={<HubSettings />} />
          </Routes>
        </MemoryRouter>,
      );
      const where = screen.getByTestId("where").textContent;
      view.unmount();
      return where;
    };
    expect(at("/product-hub/settings/notifications")).toBe("/product-hub");
    expect(at("/product-hub/settings/hub-agent/runs/r1")).toBe(
      "/product-hub/settings/agent/runs/r1",
    );
  });
});

describe("Hub Settings: read-only mode", () => {
  it.each(["people", "decisions"])("says why in one line and offers no edit on %s", section => {
    open(section, false);
    expect(screen.getByTestId("hub-settings-read-only")).toHaveTextContent(
      "You can look at these Settings but not change them. Ask the product owner for Settings access.",
    );
    for (const name of [/add a check/i, /new piece/i, /new role/i, /^edit/i]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    // Saved values stay visible, but nothing can be changed.
    for (const control of [
      ...screen.queryAllByRole("combobox"),
      ...screen.queryAllByRole("switch"),
      ...screen.queryAllByRole("checkbox"),
    ]) {
      expect(control).toBeDisabled();
    }
  });

  it("shows no read-only line to an editor", () => {
    open("decisions", true);
    expect(screen.queryByTestId("hub-settings-read-only")).toBeNull();
  });
});

describe("Hub Settings: Home reports bugs, in Bugs (chunk 10l, moved 12-23)", () => {
  // The design-system checkbox is found by its role and visible label, not by an id.
  const box = () => screen.queryByRole("checkbox", { name: /broken typed on Home/ }) as HTMLElement;

  it("is off by default, says a bug typed on Home isn't sent, and saves only that field", async () => {
    open("decisions");
    expect(box()).not.toBeChecked();
    expect(screen.getByText(/is not sent to the Bug Hunter/)).toBeTruthy();
    api.other.fn.mockReturnValue(resolved({}));
    fireEvent.click(box());
    await waitFor(() => expect(api.other.fn).toHaveBeenCalledWith({ composerReportsBugs: true }));
  });

  it("is read-only to people who can't edit Settings", () => {
    open("decisions", false);
    expect(box()).toBeDisabled();
  });

  it("isn't on People any more", () => {
    open("people");
    expect(box()).toBeNull();
  });
});
