import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { decisionRulesFixture, hubAgentValues, hubSettingsFixture } from "./fixture";
import { generatorApi } from "./generatorMock";

// The screens' data comes from one query; each write is a mutation whose result the test decides.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    settings: { current: null as unknown },
    people: [{ userId: 1, name: "Asha Rao" }] as { userId: number; name: string | null }[],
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
  useGetHubPeopleOptionsQuery: () => ({ data: api.people }),
  useUpdateHubGeneralMutation: api.other.hook,
  useUpdateHubModelsMutation: api.other.hook,
  useSetHubDecisionMutation: api.other.hook,
  useCreateHubTagMutation: api.other.hook,
  useUpdateHubTagMutation: api.other.hook,
  useSetHubTagPeopleMutation: api.other.hook,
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
  api.people = [{ userId: 1, name: "Asha Rao" }];
  api.other.fn.mockReset();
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

  it("leaves out the People table's columns it has no counts for", () => {
    open("people");
    expect(screen.queryByRole("columnheader", { name: "Open questions" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Leading" })).toBeNull();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
  });
});

describe("Hub Settings: decisions nobody can make (audit #9)", () => {
  const withNoOwner = (ownerAssignsLeaders = false) => {
    const base = hubSettingsFixture();
    api.settings.current = {
      ...base,
      general: { ...base.general, productOwner: null, ownerAssignsLeaders },
      decisions: [
        ...base.decisions,
        {
          key: "edit_settings",
          allowedRoles: ["product_owner"],
          holder: { kind: "role", role: "product_owner", person: null },
          backup: null,
          effectiveHolder: { kind: "role", role: "product_owner", person: null },
          updatedAt: null,
          updatedBy: null,
        },
      ],
    };
    return render(
      <MemoryRouter initialEntries={["/product-hub/settings/people"]}>
        <Routes>
          <Route path="/product-hub/settings/*" element={<HubSettings />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it("flags a decision held by the product owner, with no backup, while there is none", () => {
    withNoOwner();
    expect(screen.getByTestId("hub-decision-nobody-edit_settings").textContent).toBe(
      "No one decides this yet: pick a product owner or a backup.",
    );
    // The idea owner always exists: that row is fine.
    expect(screen.queryByTestId("hub-decision-nobody-assign_leader")).toBeNull();
    expect(screen.getByTestId("hub-owner-needed").textContent).toMatch(/1 decision below waits/);
  });

  it("flags nothing with a product owner", () => {
    open("people");
    expect(screen.queryByTestId(/hub-decision-nobody-/)).toBeNull();
    expect(screen.queryByTestId("hub-owner-needed")).toBeNull();
  });

  it("shows who really picks a leader while the old switch is still on, and offers no switch", () => {
    const base = hubSettingsFixture();
    api.settings.current = {
      ...base,
      general: { ...base.general, ownerAssignsLeaders: true },
      decisions: base.decisions.map(d =>
        d.key === "assign_leader"
          ? { ...d, effectiveHolder: { kind: "role", role: "product_owner", person: null } }
          : d,
      ),
    };
    render(
      <MemoryRouter initialEntries={["/product-hub/settings/people"]}>
        <Routes>
          <Route path="/product-hub/settings/*" element={<HubSettings />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(select("hub-decision-assign_leader").value).toBe("role:product_owner");
    expect(screen.queryByText(/Product owner picks leaders/)).toBeNull();
  });
});

const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
const bar = () => within(screen.getByTestId("hub-settings-bar"));
const change = (id: string, value: string) => fireEvent.change(select(id), { target: { value } });

describe("Hub Settings › People: one Save (12-23)", () => {
  beforeEach(() => {
    api.people = [
      { userId: 1, name: "Asha Rao" },
      { userId: 7, name: "Ravi K" },
    ];
    api.other.fn.mockReturnValue(resolved({}));
  });

  it("holds the edits until Save, then sends only what changed", async () => {
    open("people");
    expect(screen.queryByTestId("hub-settings-bar")).toBeNull();
    change("hub-reminder-days", "3");
    change("hub-build-watchers-add", "7");
    change("hub-decision-assign_leader", "person:7");
    expect(api.other.fn).not.toHaveBeenCalled();
    fireEvent.click(bar().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.other.fn).toHaveBeenCalledTimes(2));
    expect(api.other.fn).toHaveBeenNthCalledWith(1, {
      buildWatcherUserIds: [7],
      reminderWorkingDays: 3,
    });
    expect(api.other.fn).toHaveBeenNthCalledWith(2, {
      key: "assign_leader",
      holder: { kind: "person", userId: 7 },
      backup: null,
    });
  });

  it("discards, and won't save a backup who already decides", () => {
    open("people");
    change("hub-decision-assign_leader", "person:7");
    change("hub-decision-backup-assign_leader", "person:7");
    expect(bar().getByRole("button", { name: "Save" })).toBeDisabled();
    expect(bar().getByRole("alert").textContent).toMatch(/someone other than who decides/);
    fireEvent.click(bar().getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByTestId("hub-settings-bar")).toBeNull();
    expect(select("hub-decision-assign_leader").value).toBe("role:idea_owner");
  });

  it("keeps what didn't save on the page, and says why", async () => {
    open("people");
    api.other.fn.mockReturnValue(rejected({ data: { message: "No." } }));
    change("hub-reminder-days", "3");
    fireEvent.click(bar().getByRole("button", { name: "Save" }));
    expect(await screen.findByTestId("hub-people-notice")).toBeTruthy();
    expect(select("hub-reminder-days").value).toBe("3");
    expect(screen.getByTestId("hub-settings-bar")).toBeTruthy();
  });
});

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

describe("Hub Settings: two people with one name", () => {
  it("tells same-name people apart in Product owner, Decided by and Backup", () => {
    api.people = [
      { userId: 1, name: "Asha Rao" },
      { userId: 7, name: "Sandeep Malhotra" },
      { userId: 208, name: "Sandeep Malhotra" },
    ];
    open("people");
    const texts = (el: HTMLElement) =>
      within(el)
        .getAllByRole("option")
        .map(o => o.textContent);
    const owner = document.getElementById("hub-product-owner") as HTMLElement;
    expect(texts(owner)).toEqual(
      expect.arrayContaining(["Asha Rao", "Sandeep Malhotra · #7", "Sandeep Malhotra · #208"]),
    );
    expect(texts(owner)).not.toContain("Sandeep Malhotra");
    const holders = document.querySelectorAll<HTMLElement>("select[id^='hub-decision-']");
    expect(holders.length).toBeGreaterThan(0);
    holders.forEach(sel => {
      expect(texts(sel)).toEqual(
        expect.arrayContaining(["Sandeep Malhotra · #7", "Sandeep Malhotra · #208"]),
      );
    });
  });
});

describe("Hub Settings: read-only mode", () => {
  it.each(["people", "decisions"])("says why in one line and offers no edit on %s", section => {
    open(section, false);
    expect(screen.getByTestId("hub-settings-read-only")).toHaveTextContent(
      "You can look at these Settings but not change them. Ask the product owner for Settings access.",
    );
    for (const name of [/add a check/i, /new piece/i, /add a tag/i, /add a person/i, /^edit$/i]) {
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

  it("disables the Decisions controls rather than hiding what is set", () => {
    open("people", false);
    expect(select("hub-product-owner")).toBeDisabled();
    expect(select("hub-decision-assign_leader")).toBeDisabled();
  });

  it("shows no read-only line to an editor", () => {
    open("decisions", true);
    expect(screen.queryByTestId("hub-settings-read-only")).toBeNull();
  });
});

describe("Hub Settings: Home reports bugs, in Bugs (chunk 10l, moved 12-23)", () => {
  const box = () => document.getElementById("hub-composer-reports-bugs") as HTMLInputElement;

  it("is off by default, says a bug typed on Home isn't sent, and saves only that field", async () => {
    open("decisions");
    expect(box().checked).toBe(false);
    expect(screen.getByText(/is not sent to the Bug Hunter/)).toBeTruthy();
    api.other.fn.mockReturnValue(resolved({}));
    fireEvent.click(box());
    await waitFor(() => expect(api.other.fn).toHaveBeenCalledWith({ composerReportsBugs: true }));
  });

  it("is read-only to people who can't edit Settings", () => {
    open("decisions", false);
    expect(box().disabled).toBe(true);
  });

  it("isn't on People any more", () => {
    open("people");
    expect(box()).toBeNull();
  });
});
