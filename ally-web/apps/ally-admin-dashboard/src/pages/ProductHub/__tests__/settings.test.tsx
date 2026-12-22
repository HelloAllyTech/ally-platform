import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hubSettingsFixture } from "./fixture";

// The screens' data comes from one query; each write is a mutation whose result the test decides.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    settings: { current: null as unknown },
    people: [{ userId: 1, name: "Asha Rao" }] as { userId: number; name: string | null }[],
    saveCriteria: mutation(),
    saveMatrix: mutation(),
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
  useSaveHubCriteriaMutation: api.saveCriteria.hook,
  useSaveHubMatrixMutation: api.saveMatrix.hook,
  useUpdateHubGeneralMutation: api.other.hook,
  useSetHubDecisionMutation: api.other.hook,
  useCreateHubTagMutation: api.other.hook,
  useUpdateHubTagMutation: api.other.hook,
  useSetHubTagPeopleMutation: api.other.hook,
  useCreateHubPieceMutation: api.other.hook,
  useUpdateHubPieceMutation: api.other.hook,
}));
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
const { cellsFromGrid, gridFromSettings, typesWithoutRequired } =
  await import("../settings/TypesSettings");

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
  api.saveCriteria.fn.mockReset();
  api.saveMatrix.fn.mockReset();
  api.other.fn.mockReset();
});

describe("Hub Settings: tabs as the canvas draws them", () => {
  it("offers only the sections that exist: no Agents or Budget yet", () => {
    open("people");
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toBe(
      "People & decisionsNotificationsPieces & criteriaTypesHub agentModelsOld Roadmap import",
    );
    expect(within(nav).getAllByRole("link")).toHaveLength(7);
  });

  it("chunk 13g, 12-17: the Hub agent and Models tabs are only for people who edit Settings", () => {
    open("people", false);
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toBe(
      "People & decisionsNotificationsPieces & criteriaTypesOld Roadmap import",
    );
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
      "People & decisions",
      "Notifications",
      "Pieces & criteria",
      "Types",
      "Hub agent",
      "Models",
      "Strategy",
      "Interviews",
      "Updates",
      "Old Roadmap import",
    ]);
    expect(within(nav).getByRole("link", { name: "Strategy" }).getAttribute("href")).toBe(
      "/product-hub/strategy",
    );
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

  it("says which control decides the leader: the switch wins while it is on", () => {
    withNoOwner();
    expect(screen.getByText(/below decides/)).toBeTruthy();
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

describe("Hub Settings: one name per piece (audit #13)", () => {
  it("names a piece as the rest of the Hub does, with its Settings name beside it", () => {
    open("criteria");
    expect(screen.getAllByText("Problem & evidence (Opportunity case)").length).toBeGreaterThan(0);
  });
});

describe("Hub Settings: read-only mode", () => {
  it.each(["people", "criteria", "types"])(
    "says why in one line and offers no edit on %s",
    section => {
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
    },
  );

  it("disables the Decisions controls rather than hiding what is set", () => {
    open("people", false);
    // Chunk 10f adds "The Hub reads each message" beside "Product owner picks leaders".
    for (const sw of screen.getAllByRole("switch")) expect(sw).toBeDisabled();
    expect(screen.getByRole("combobox", { hidden: true, name: "Product owner" })).toBeDisabled();
  });

  it("shows no read-only line to an editor", () => {
    open("criteria", true);
    expect(screen.queryByTestId("hub-settings-read-only")).toBeNull();
  });
});

describe("Hub Settings: criteria editor", () => {
  it("shows the piece's version and who last edited it", () => {
    open("criteria");
    expect(screen.getByTestId("hub-piece-version")).toHaveTextContent(
      "Version 3 · edited by Asha Rao · 4 Dec",
    );
    const list = screen.getByRole("list", { name: "Pieces" });
    expect(within(list).getByRole("button", { name: /Opportunity case/ })).toHaveTextContent("2");
  });

  it("says before saving that ideas being interviewed keep their version, then saves the whole list", async () => {
    api.saveCriteria.fn.mockReturnValue(resolved({ version: 4, created: true }));
    open("criteria");
    fireEvent.click(screen.getByRole("button", { name: "Move down: Names who it affects" }));
    expect(screen.getByTestId("hub-criteria-version-note")).toHaveTextContent(
      "Ideas already being interviewed keep the version they started with.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save as a new version" }));
    await waitFor(() =>
      expect(
        screen.getByText(
          /Saved as version 4\. Ideas already being interviewed keep the version they started with\./,
        ),
      ).toBeInTheDocument(),
    );
    const sent = api.saveCriteria.fn.mock.calls[0][0];
    expect(sent.pieceId).toBe("piece-case");
    expect(sent.baseVersion).toBe(3);
    // Keys travel with each check, so they carry over to the new version, in the new order.
    expect(sent.criteria.map((c: { key: string }) => c.key)).toEqual([
      "evidence",
      "who_it_affects",
    ]);
  });

  it("says nothing changed when the server made no new version", async () => {
    api.saveCriteria.fn.mockReturnValue(resolved({ version: 3, created: false }));
    open("criteria");
    fireEvent.click(screen.getByRole("button", { name: "Move down: Names who it affects" }));
    fireEvent.click(screen.getByRole("button", { name: "Save as a new version" }));
    expect(
      await screen.findByText("Nothing changed, so no new version was made."),
    ).toBeInTheDocument();
  });

  it("keeps the edits and explains a version saved by someone else meanwhile", async () => {
    api.saveCriteria.fn.mockReturnValue(rejected({ status: 409 }));
    open("criteria");
    fireEvent.click(screen.getByRole("button", { name: "Move down: Names who it affects" }));
    fireEvent.click(screen.getByRole("button", { name: "Save as a new version" }));
    expect(
      await screen.findByText(/Someone else saved a change while you were editing/),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Unsaved changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load the latest" }));
    expect(api.refetch).toHaveBeenCalled();
  });

  it("will not save a list with no required check", () => {
    open("criteria");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    expect(screen.getByText("At least one check must be required.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save as a new version" })).toBeDisabled();
  });

  it("lists which types need the piece, in plain words, linking to Types", () => {
    open("criteria");
    const detail = screen.getByTestId("hub-piece-detail");
    expect(within(detail).getByText("Feature · required")).toBeInTheDocument();
    expect(within(detail).getByText("Bug · not used")).toBeInTheDocument();
    expect(within(detail).getByRole("link", { name: "Edit in Types" })).toHaveAttribute(
      "href",
      "/product-hub/settings/types",
    );
  });
});

describe("Hub Settings: Types matrix editor", () => {
  it("shows the four values in plain words", () => {
    open("types");
    const cell = screen.getByRole("combobox", { name: "PRD for Feature" });
    expect(
      within(cell)
        .getAllByRole("option")
        .map(o => o.textContent),
    ).toEqual(["Required", "Required if it has screens", "Optional", "Not used"]);
    expect(cell).toHaveValue("required_if_ui");
  });

  it("saves a new version with only the stored cells", async () => {
    api.saveMatrix.fn.mockReturnValue(resolved({ version: 3, created: true }));
    open("types");
    fireEvent.change(screen.getByRole("combobox", { name: "PRD for Bug" }), {
      target: { value: "optional" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save as a new version" }));
    expect(await screen.findByText(/Saved as version 3\./)).toBeInTheDocument();
    const sent = api.saveMatrix.fn.mock.calls[0][0];
    expect(sent.baseVersion).toBe(2);
    expect(sent.cells).toEqual(
      expect.arrayContaining([
        { typeId: "type-bug", pieceId: "piece-prd", requirement: "optional" },
      ]),
    );
    expect(sent.cells.some((c: { requirement: string }) => c.requirement === "not_used")).toBe(
      false,
    );
  });

  it("names a type left without a Required piece and blocks the save", () => {
    open("types");
    fireEvent.change(screen.getByRole("combobox", { name: "Opportunity case for Bug" }), {
      target: { value: "required_if_ui" },
    });
    expect(screen.getByText("Bug needs at least one Required piece.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save as a new version" })).toBeDisabled();
  });

  it("reads read-only cells as words, not controls", () => {
    open("types", false);
    const table = screen.getByTestId("hub-matrix");
    expect(within(table).queryByRole("combobox")).toBeNull();
    expect(within(table).getAllByText("Required if it has screens")).toHaveLength(1);
  });

  it("builds the grid from the full answer and back to stored cells", () => {
    const settings = hubSettingsFixture();
    const grid = gridFromSettings(settings);
    expect(grid["type-bug"]["piece-prd"]).toBe("not_used");
    expect(cellsFromGrid(grid)).toHaveLength(3);
    expect(typesWithoutRequired(settings, grid)).toEqual([]);
  });
});

describe("Hub Settings: Home reports bugs (chunk 10l)", () => {
  it("is off by default, says what off means, and saves only that field when switched on", async () => {
    open("people");
    const toggle = document.getElementById("hub-composer-reports-bugs") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(
      screen.getByText(/Off: every message is read as an idea, a question or a request/),
    ).toBeTruthy();
    api.other.fn.mockReturnValue(resolved({}));
    fireEvent.click(toggle);
    await waitFor(() => expect(api.other.fn).toHaveBeenCalledWith({ composerReportsBugs: true }));
  });

  it("is read-only to people who can't edit Settings", () => {
    open("people", false);
    const toggle = document.getElementById("hub-composer-reports-bugs") as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
  });
});

describe("Hub Settings: Research may search the web (chunk 10o)", () => {
  it("is on unless turned off, says what on costs, and saves only that field when switched off", async () => {
    open("people");
    const toggle = document.getElementById("hub-research-web-search") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByText(/At most 3 Google searches an interview pass, about \$0\.035 each/),
    ).toBeTruthy();
    api.other.fn.mockReturnValue(resolved({}));
    fireEvent.click(toggle);
    await waitFor(() => expect(api.other.fn).toHaveBeenCalledWith({ researchWebSearch: false }));
  });

  it("is read-only to people who can't edit Settings", () => {
    open("people", false);
    const toggle = document.getElementById("hub-research-web-search") as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
  });
});
