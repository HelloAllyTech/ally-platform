import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, Permissions } from "@constants";

/**
 * Product updates in the Hub (chunk 10k): the old page's updates and API (`/v1/product-updates`),
 * shown in the Hub's panel and pages, for whoever could open the old page (EDIT_BLOG and the
 * product_updates toggle).
 */
type Row = Record<string, any>;
const s = vi.hoisted(() => ({
  updates: [] as Row[],
  listArgs: [] as Record<string, unknown>[],
  status: undefined as Record<string, unknown> | undefined,
  save: vi.fn(),
  run: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  opps: {} as Record<string, string>,
}));

/** The list endpoint, as ally-be answers it: filter, count, then the page. */
const answer = (args: Record<string, any>) => {
  let rows = s.updates;
  if (args.status === "live") rows = rows.filter(u => u.liveAt);
  if (args.status === "merged") rows = rows.filter(u => !u.liveAt);
  if (args.audience) rows = rows.filter(u => u.audience === args.audience);
  if (args.surface) rows = rows.filter(u => u.surfaces.includes(args.surface));
  if (args.hidden === false) rows = rows.filter(u => !u.hidden);
  if (args.search) {
    const q = String(args.search).toLowerCase();
    rows = rows.filter(u => `${u.title} ${u.summary}`.toLowerCase().includes(q));
  }
  const offset = args.offset ?? 0;
  return { updates: rows.slice(offset, offset + (args.limit ?? 25)), count: rows.length };
};

// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<object>()),
  useGetProductUpdatesQuery: (args: Record<string, unknown>, opts?: { skip?: boolean }) => {
    if (opts?.skip) return { data: undefined, isError: false, isFetching: false, refetch: vi.fn() };
    s.listArgs.push(args);
    return { data: answer(args), isError: false, isFetching: false, refetch: vi.fn() };
  },
  useGetProductUpdateQuery: (id: string, opts?: { skip?: boolean }) => {
    const found = opts?.skip ? undefined : s.updates.find(u => u.id === id);
    return {
      currentData: found,
      data: found,
      isLoading: false,
      isFetching: false,
      isError: !opts?.skip && !found,
      error: found ? undefined : { status: 404 },
      refetch: vi.fn(),
    };
  },
  useGetProductUpdatesStatusQuery: () => ({ data: s.status, isError: false }),
  useRunProductUpdatesMutation: () => [s.run, { isLoading: false }],
  useUpdateProductUpdateMutation: () => [s.save, { isLoading: false }],
  useGetDigestRecipientsQuery: () => ({
    data: { recipients: [{ id: "r1", email: "lead@example.com", addedAt: "" }] },
    isLoading: false,
  }),
  useAddDigestRecipientMutation: () => [vi.fn(), { isLoading: false }],
  useRemoveDigestRecipientMutation: () => [vi.fn()],
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: (code: string) => ({
    currentData: s.opps[code] ? { code, title: s.opps[code] } : undefined,
  }),
}));
vi.mock("sonner", () => ({ toast: s.toast }));
// The updates bell and toast (board F §2) have their own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdatesBell", () => ({ HubUpdatesBell: () => null, HubUpdateToast: () => null }));
vi.mock("../home/SinceAway", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/SinceAway")>()),
  useMissedUpdates: () => ({ missed: [] }),
}));
// Bugs in the panel (chunk 10l) has its own suite (bugs.test.tsx).
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../interviews/InterviewsList", () => ({
  InterviewsList: () => <div data-testid="mid-interviews" />,
  useCanSeeInterviews: () => true,
}));
vi.mock("../pm-agent/access", () => ({
  // The PM Agent's own gate is tested in agentsInHub.test.tsx; here the panel has no PM Agent cell.
  useHubPmAgent: () => ({ see: false, known: true }),
}));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  // Strategy's own gates are tested in strategy.test.tsx; here the panel has no Strategy cell.
  useHubStrategy: () => ({ see: false, known: true, isOwner: false, views: ["strategy"] }),
}));

const { ToolColumn } = await import("../ToolColumn");
const { useToolLinks } = await import("../HubHeader");
const { UpdatesList } = await import("../updates/UpdatesList");
const { UpdatePage, UpdatesHome, opportunityCodes } = await import("../updates/UpdatesPages");
const { resetUpdatesList } = await import("../updates/useHubUpdates");

const BLOG = Permissions.EDIT_BLOG;
const UPDATES = FeatureToggleKey.PRODUCT_UPDATES;
const HUB = FeatureToggleKey.PRODUCT_HUB;

let permissions: string[] = [];
let features: string[] = [];

const withStore = (node: React.ReactNode, path: string) => {
  const store = configureStore({ reducer: { user: () => ({ permissions, features }) } });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
    </Provider>,
  );
};

/** Updates' pages with their list beside them (revamp R1: the list left the Hub's panel). */
const renderHub = (path: string) =>
  withStore(
    <Routes>
      <Route element={<ToolColumn tool="updates" />}>
        <Route path="/product-hub/updates" element={<UpdatesHome />} />
        <Route path="/product-hub/updates/:id" element={<UpdatePage />} />
      </Route>
      <Route path="*" element={<p>elsewhere</p>} />
    </Routes>,
    path,
  );

/** The list alone: the home page's phone list (hidden on desktop) would be a second copy. */
const renderPanel = (path: string) => withStore(<UpdatesList />, path);

/** The Tools menu's entries for the signed-in person, by key. */
const ToolKeys: React.FC = () => (
  <p data-testid="tool-keys">
    {useToolLinks()
      .map(l => l.key)
      .join(",")}
  </p>
);
const toolKeys = () => {
  withStore(<ToolKeys />, "/product-hub");
  return screen.getByTestId("tool-keys").textContent;
};

const update = (id: string, extra: Row = {}): Row => ({
  id,
  slug: id,
  title: `Update ${id}`,
  summary: `Summary ${id}`,
  teamNotes: "",
  kind: "improved",
  audience: "public",
  surfaces: ["web_app"],
  area: "Roleplays",
  confidence: 0.9,
  hidden: false,
  isPublic: true,
  editedFields: [],
  firstMergedAt: "2026-12-01T10:00:00Z",
  lastMergedAt: "2026-12-02T10:00:00Z",
  liveAt: "2026-12-08T10:00:00Z",
  publishedAt: "2026-12-08T11:00:00Z",
  decisionReason: "One user-visible fix",
  model: "test-model",
  sourceCount: 1,
  sources: [
    {
      id: `${id}-s1`,
      repo: "ally-be",
      prNumber: 2412,
      prUrl: "https://github.com/example/pr/2412",
      author: "gk",
      subjects: ["fix(certificates): read the live course title"],
      mergedAt: "2026-12-01T10:00:00Z",
      liveAt: null,
      deployables: ["ally-be"],
      gatesLiveness: true,
    },
  ],
  ...extra,
});

beforeEach(() => {
  permissions = [BLOG];
  features = [UPDATES, HUB];
  s.updates = [
    update("a", {
      title:
        "Certificates show the course's current name after it is renamed, for every learner who earns one",
      kind: "fixed",
      liveAt: null,
      publishedAt: null,
      isPublic: false,
    }),
    update("b", {
      kind: "new",
      surfaces: ["mobile_app"],
      editedFields: ["title"],
    }),
    update("c", { audience: "internal", isPublic: false, hidden: true }),
  ];
  s.listArgs = [];
  s.status = {
    enabled: true,
    digestConfigured: true,
    running: false,
    sources: { pending: 3, enriched: 1, consolidated: 10, noise: 2 },
    updates: { total: 3, public: 198, waiting: 1 },
    lastRun: {
      trigger: "schedule",
      startedAt: "2026-12-09T13:00:00Z",
      finishedAt: "2026-12-09T13:05:00Z",
      ingested: 4,
      enriched: 4,
      degraded: false,
      batches: [],
      liveness: null,
      error: "GitHub rate limit hit",
    },
  };
  s.save.mockReset().mockResolvedValue({ data: {} });
  s.run.mockReset().mockResolvedValue({ data: { started: true } });
  Object.values(s.toast).forEach(f => f.mockReset());
  s.opps = {};
  resetUpdatesList();
});

const rowTitles = () => screen.getAllByTestId("hub-update-title").map(r => r.textContent);

describe("Tools: Updates", () => {
  it("is in the Tools menu after Interviews, with its list beside its pages", () => {
    expect(toolKeys()).toBe("interviews,updates");
    cleanup();
    renderHub("/product-hub/updates/b");
    expect(
      within(screen.getByTestId("hub-tool-list")).getByTestId("hub-updates-list"),
    ).toBeTruthy();
  });

  it.each([
    ["without blog editing", [], [UPDATES, HUB]],
    ["without the product_updates toggle", [BLOG], [HUB]],
  ])("is absent %s, and its pages say so", (_name, perms, feats) => {
    permissions = perms as string[];
    features = feats as string[];
    expect(toolKeys()).not.toContain("updates");
    cleanup();
    renderHub("/product-hub/updates");
    expect(screen.queryByTestId("hub-updates-list")).toBeNull();
    // Someone with no permissions at all is still loading theirs: a spinner, not the message.
    if ((perms as string[]).length) expect(screen.getByText(/aren't open to you/)).toBeTruthy();
  });
});

describe("Updates list", () => {
  it("lists visible updates with full titles, chips and the meta line; hidden ones stay off", () => {
    renderPanel("/product-hub/updates");
    expect(rowTitles()).toEqual([
      "Certificates show the course's current name after it is renamed, for every learner who earns one",
      "Update b",
    ]);
    const [a, b] = screen.getAllByTestId("hub-update-row");
    expect(a.textContent).toContain("Fixed");
    expect(a.textContent).toContain("Waiting");
    expect(a.textContent).toContain("Public · Web app");
    expect(b.textContent).toContain("New");
    expect(b.textContent).toContain("Live");
    expect(b.textContent).toContain("Edited");
    expect(b.textContent).toContain("Public · Mobile app · 8 Dec");
    // Titles wrap: never truncated or clamped.
    expect(screen.getAllByTestId("hub-update-title")[0].className).not.toMatch(
      /truncate|line-clamp/,
    );
    expect(screen.getByTestId("hub-updates-count").textContent).toBe("2");
    expect(s.listArgs.every(a => a.hidden === false)).toBe(true);
  });

  it("picks Live or Waiting on release from the picker, each with its count", () => {
    renderPanel("/product-hub/updates");
    fireEvent.focus(screen.getByTestId("hub-updates-field"));
    const options = screen.getAllByRole("option");
    expect(options.map(o => o.textContent)).toEqual([
      "All updates2",
      "Live1",
      "Waiting on release1",
    ]);
    fireEvent.click(options[2]);
    expect(rowTitles()).toHaveLength(1);
    expect(s.listArgs.at(-1)).toMatchObject({ status: "merged" });
    expect(screen.getByTestId("hub-updates-field").getAttribute("placeholder")).toBe(
      "Waiting on release",
    );
  });

  it("searches when the typed text names no list", async () => {
    renderPanel("/product-hub/updates");
    const field = screen.getByTestId("hub-updates-field");
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "Update b" } });
    expect(screen.getByText(/No list by that name/)).toBeTruthy();
    await waitFor(() => expect(rowTitles()).toEqual(["Update b"]), { timeout: 2000 });
    expect(s.listArgs.at(-1)).toMatchObject({ search: "Update b" });
  });

  it("filters by audience, surface, kind and hidden, counts them on the button, and clears", () => {
    renderPanel("/product-hub/updates");
    fireEvent.click(screen.getByTestId("hub-updates-filters"));
    const panel = screen.getByTestId("hub-updates-filter-panel");
    fireEvent.click(within(panel).getByLabelText("Show hidden", { exact: false }));
    expect(rowTitles()).toHaveLength(3);
    fireEvent.click(within(panel).getByLabelText("Internal (team only)"));
    expect(rowTitles()).toEqual(["Update c"]);
    expect(s.listArgs.at(-1)).toMatchObject({ audience: "internal" });
    expect(s.listArgs.at(-1)).not.toHaveProperty("hidden");
    expect(screen.getByTestId("hub-updates-filter-count").textContent).toBe("2");

    // Kind narrows what is loaded (the API has no kind filter).
    fireEvent.click(within(panel).getAllByLabelText("Any")[0]);
    fireEvent.click(within(panel).getByLabelText("New"));
    expect(rowTitles()).toEqual(["Update b"]);

    fireEvent.click(within(panel).getAllByLabelText("Mobile app")[0]);
    expect(s.listArgs.at(-1)).toMatchObject({ surface: "mobile_app" });
    expect(screen.getByTestId("hub-updates-filter-count").textContent).toBe("3");

    fireEvent.click(within(panel).getByRole("button", { name: "Clear" }));
    expect(screen.queryByTestId("hub-updates-filter-count")).toBeNull();
    expect(rowTitles()).toHaveLength(2);
  });

  it("is the page itself on a phone (hidden beside the desktop panel)", () => {
    renderHub("/product-hub/updates");
    const home = screen.getByTestId("hub-updates-home");
    expect(within(home).getByTestId("hub-updates-list")).toBeTruthy();
    expect(within(home).getByText(/Pick an update on the left/)).toBeTruthy();
  });

  it("loads more past the first 100", () => {
    s.updates = Array.from({ length: 130 }, (_, i) => update(`u${i}`));
    renderPanel("/product-hub/updates");
    expect(rowTitles()).toHaveLength(100);
    expect(screen.getByTestId("hub-updates-count").textContent).toBe("130");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(rowTitles()).toHaveLength(130);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });
});

describe("The status strip", () => {
  it("shows the old strip with the last run's error, and Run now starts a run", async () => {
    renderHub("/product-hub/updates");
    const strip = screen.getByTestId("product-updates-status");
    expect(strip.textContent).toContain("Schedule");
    expect(strip.textContent).toContain("On");
    expect(strip.textContent).toContain("Merges still being processed");
    expect(strip.textContent).toContain("4");
    expect(strip.textContent).toContain("198");
    expect(strip.textContent).toContain("Waiting on release");
    expect(strip.textContent).toContain("GitHub rate limit hit");
    fireEvent.click(within(strip).getByRole("button", { name: "Run now" }));
    await waitFor(() => expect(s.run).toHaveBeenCalledTimes(1));
    expect(s.toast.success).toHaveBeenCalledWith("Run started");
  });

  it("opens the daily email recipients from the strip", () => {
    renderHub("/product-hub/updates");
    expect(screen.queryByTestId("digest-recipients")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Daily email" }));
    expect(screen.getByTestId("digest-recipients").textContent).toContain("lead@example.com");
  });
});

describe("An update", () => {
  it("shows the update to correct, its merges and what the automation decided", () => {
    renderHub("/product-hub/updates/a");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toMatch(/^Certificates/);
    expect((screen.getByLabelText("Public summary") as HTMLTextAreaElement).value).toBe(
      "Summary a",
    );
    expect((screen.getByLabelText("Kind") as HTMLSelectElement).value).toBe("fixed");
    expect(screen.getByLabelText("Hide from the public changelog")).not.toBeChecked();
    const merges = screen.getByTestId("hub-update-merges");
    expect(merges.textContent).toContain("ally-be #2412");
    expect(merges.textContent).toContain("waiting on ally-be");
    const facts = screen.getByTestId("hub-update-automation");
    expect(facts.textContent).toContain("One user-visible fix");
    expect(facts.textContent).toContain("never rewritten");
    // The row is lit.
    expect(screen.getAllByTestId("hub-update-row")[0].getAttribute("aria-current")).toBe("page");
    expect(screen.queryByTestId("hub-update-linked")).toBeNull();
  });

  it("sends only the changed fields on Save, and Cancel puts the saved values back", async () => {
    renderHub("/product-hub/updates/b");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  Faster sign-in  " } });
    fireEvent.click(screen.getByLabelText("Hide from the public changelog"));
    fireEvent.click(save);
    await waitFor(() => expect(s.save).toHaveBeenCalledTimes(1));
    expect(s.save).toHaveBeenCalledWith({
      id: "b",
      data: { title: "Faster sign-in", hidden: true },
    });
    expect(s.toast.success).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Something else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Update b");
  });

  it("keeps the old limits: no empty title, summary or surfaces, nothing over the limit", () => {
    renderHub("/product-hub/updates/b");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "x".repeat(91) } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("Title must be 90 characters or fewer.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: " " } });
    expect(screen.getByText("A title is required.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Fine" } });
    fireEvent.click(screen.getByLabelText("Mobile app"));
    expect(screen.getAllByText("Pick at least one surface.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("says so when the save fails", async () => {
    s.save.mockResolvedValueOnce({ error: { status: 500 } });
    renderHub("/product-hub/updates/b");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.toast.error).toHaveBeenCalledWith("Could not save this update."));
  });

  it("links the Opportunities its merges name", () => {
    s.updates[1].sources[0].subjects = ["feat: bulk assign [OPP-1004]", "chore: opp-42 tidy"];
    s.opps = { "OPP-1004": "Bulk-assign courses" };
    renderHub("/product-hub/updates/b");
    const linked = screen.getByTestId("hub-update-linked");
    const links = within(linked).getAllByRole("link");
    expect(links.map(l => l.textContent)).toEqual(["OPP-0042", "OPP-1004 · Bulk-assign courses"]);
    expect(links[1].getAttribute("href")).toBe("/product-hub/roadmap/OPP-1004");
  });

  it("says when an update isn't there", () => {
    renderHub("/product-hub/updates/zzz");
    expect(screen.getByText(/isn't here/)).toBeTruthy();
  });
});

describe("opportunityCodes", () => {
  it("finds OPP codes in commit subjects, normalised and once each", () => {
    expect(
      opportunityCodes([
        { subjects: ["fix: x (OPP-0142)", "OPP-142 again"] },
        { subjects: ["nothing here", "OPPORTUNITY-9"] },
      ] as never),
    ).toEqual(["OPP-0142"]);
  });
});
