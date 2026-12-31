import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import { Permissions } from "@constants";

/**
 * The Overview (stage 7): how it's doing, from `GET :id/home/overview` (counts only, small groups
 * already held back by the server), the 30-day nudge, and "See all numbers" for staff only.
 */
const h = vi.hoisted(() => ({
  overview: vi.fn(),
  readAgain: vi.fn(),
  setStatus: vi.fn(),
  permissions: { current: [] as string[] },
  access: { current: [{ id: "e1" }] as unknown[] | undefined },
  checklist: { current: undefined as unknown },
  crisis: { current: 0 },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // UX3 (U14): the Home card reads the checklist for its problem line.
  useGetAssistantChecklistQuery: () => ({ data: h.checklist.current }),
  useGetTemplateCatalogueQuery: () => ({ data: undefined, isLoading: false, isError: false }),
  useGetTemplateOriginQuery: () => ({ data: undefined }),
  // TE1: "Here's what I'll do" has its own tests (plan.test.tsx).
  useGetAssistantPlanQuery: () => ({ data: undefined }),
  // SS1 S10: no upgrade waiting.
  useGetTemplateUpgradeQuery: () => ({ data: undefined }),
  useApplyTemplateUpgradeMutation: () => [vi.fn(), { isLoading: false }],
  useApplyDraftTemplateMutation: () => [vi.fn()],
  useGetAssistantTemplatesQuery: () => ({ data: undefined, isLoading: false, isError: false }),
  useInstallTemplateMutation: () => [vi.fn(), { isLoading: false }],
  useArchiveChatbotMutation: () => [vi.fn(), { isLoading: false }],
  useSetChatbotStatusMutation: () => [
    (args: unknown) => ({ unwrap: () => h.setStatus(args) }),
    { isLoading: false },
  ],
  useGetAccessListQuery: () => ({ data: h.access.current }),
  // FIX-14DEC 11: the live Home's safety replies this week.
  useGetScorecardQuery: () => ({ data: { thisWeek: { crisis: h.crisis.current } } }),
  useGetHomeOverviewQuery: (arg: unknown) => h.overview(arg),
  useReadSourceAgainMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(h.readAgain(args)) }),
    { isLoading: false },
  ],
}));
vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUser: () => ({ permissions: h.permissions.current }),
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("../sections/Scorecard", () => ({
  Scorecard: ({ questionsFirst }: { questionsFirst?: boolean }) => (
    <div data-testid="scorecard" data-questions-first={String(Boolean(questionsFirst))} />
  ),
}));
vi.mock("../plan/PlanCard", () => ({ PlanCard: () => <div data-testid="plan-card" /> }));
vi.mock("../../Onboarding/Screens", () => ({ Qr: () => null }));
vi.mock("../../Analytics/chartKit", () => ({
  Sparkline: ({ values, label }: { values: number[]; label?: string }) => (
    <svg data-testid="spark" data-values={values.join(",")} aria-label={label} />
  ),
}));
vi.mock("../sections/AllNumbers", () => ({
  AllNumbers: () => <div data-testid="all-numbers" />,
}));

const { OverviewSection } = await import("../sections/Overview");
const { HOME } = await import("../copy");
const { TF1_COPY } = await import("../copy/tf1");
const { OVERVIEW_COPY: o, LIVE_ACCESS_COPY: la } = await import("../copy/overview");
const t = HOME.overview;

const BOT = { id: "bot-1", status: "live" };
const LESS = { lessThan: 5 };

const DATA = {
  range: 30,
  timeZone: "Asia/Kolkata",
  from: "2026-10-25",
  to: "2026-11-23",
  conversations: 120,
  people: 80,
  days: [
    { day: "2026-11-21", conversations: 30, people: 20 },
    { day: "2026-11-22", conversations: LESS, people: LESS },
    { day: "2026-11-23", conversations: 12, people: 9 },
  ],
  answered: { share: 82, fewerThan5: false },
  handedToPerson: { count: LESS, medianWaitMinutes: null },
  ratings: { up: 14, down: LESS },
  byChannel: [],
  byLanguage: [],
  topUnanswered: [
    { kind: "question", text: "Do you open on Sunday?", count: 7 },
    { kind: "theme", theme: "no_hits", count: LESS },
  ],
};

const view = (home: Record<string, unknown> = {}, props: Record<string, unknown> = {}) =>
  render(
    <OverviewSection
      {...({
        bot: BOT,
        home: { ...home },
        canEdit: true,
        canManage: false,
        go: vi.fn(),
        ...props,
      } as never)}
    />,
  );

beforeEach(() => {
  h.overview.mockReset().mockReturnValue({ data: DATA, isError: false, refetch: vi.fn() });
  h.readAgain.mockReset().mockReturnValue({ changed: false });
  h.setStatus.mockReset().mockResolvedValue({});
  h.permissions.current = [];
  h.access.current = [{ id: "e1" }];
  h.checklist.current = undefined;
  h.crisis.current = 0;
});

// FIX-14DEC 11: a live bot's Home leads with who needs you: people waiting, then safety replies,
// then the NEXT card, then the questions it couldn't answer and the numbers; the plan is in Settings.
describe("a live bot's Home", () => {
  const order = () =>
    Array.from(
      document.querySelectorAll(
        '[data-testid="overview-needs-you"], [data-testid="next"], [data-testid="scorecard"], [data-testid="plan-card"]',
      ),
    ).map(el => el.getAttribute("data-testid"));

  it("leads with people waiting and safety replies, each opening the Inbox", () => {
    h.crisis.current = 5;
    const go = vi.fn();
    view({}, { bot: { ...BOT, waitingForPerson: 3 }, go, nextCard: <div data-testid="next" /> });
    expect(screen.getByTestId("overview-needs-waiting").textContent).toContain(
      "3 · Waiting for you",
    );
    expect(screen.getByTestId("overview-needs-safety").textContent).toContain("5 · Safety replies");
    expect(order()).toEqual(["overview-needs-you", "next", "scorecard"]);
    expect(screen.getByTestId("scorecard").dataset.questionsFirst).toBe("true");
    expect(screen.getAllByRole("button", { name: "Open the Inbox" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Open the Inbox" }));
    expect(go).toHaveBeenCalledWith("conversations");
  });

  it("says nothing there when nobody waits and no safety reply went out", () => {
    view({}, { bot: { ...BOT, waitingForPerson: 0 } });
    expect(screen.queryByTestId("overview-needs-you")).toBeNull();
  });

  it("a draft keeps the plan, and the numbers after it", () => {
    view({}, { bot: { ...BOT, status: "draft" } });
    expect(screen.queryByTestId("overview-needs-you")).toBeNull();
    expect(order()).toEqual(["plan-card", "scorecard"]);
    expect(screen.getByTestId("scorecard").dataset.questionsFirst).toBe("false");
  });
});

/** TE1 UI audit (W4): the problem line never repeats the NEXT card right above it. */
describe("the problem line", () => {
  const failing = (next: string) => ({
    next,
    items: [{ id: "safety_test", state: "failed", counts: {} }],
  });

  it("is left out when the NEXT card names the same item", () => {
    h.checklist.current = failing("safety_test");
    view();
    expect(screen.queryByTestId("overview-problem")).toBeNull();
  });

  it("still shows when the NEXT card is about something else", () => {
    h.checklist.current = failing("who");
    view();
    expect(screen.getByTestId("overview-problem")).toBeTruthy();
  });

  it("still shows for someone who can't edit (they have no NEXT card)", () => {
    h.checklist.current = failing("safety_test");
    view({}, { canEdit: false });
    expect(screen.getByTestId("overview-problem")).toBeTruthy();
  });
});

describe("the live line", () => {
  it("says it is live for the people on the Who may chat list, never for everyone", () => {
    view();
    const status = screen.getByTestId("overview-status").textContent ?? "";
    expect(status).toContain(la.live);
    expect(status).not.toContain("WhatsApp");
  });

  it("says nobody can chat yet when the list is empty, with a link to Channels", () => {
    h.access.current = [];
    // SV3-15: the checklist's "who" item is the one answer.
    h.checklist.current = { items: [{ id: "who", state: "todo" }] } as never;
    const go = vi.fn();
    view({}, { go });
    expect(screen.getByTestId("overview-status").textContent).toContain(la.nobody);
    fireEvent.click(screen.getByRole("button", { name: la.link }));
    // UX3 (U8): straight to the Who can use it block.
    expect(go).toHaveBeenCalledWith("channels", undefined, "who-can-use-it");
  });

  it("never says nobody can chat when the page is open to anyone with the link (SV3-15, E-28)", () => {
    h.access.current = [];
    h.checklist.current = { items: [{ id: "who", state: "done" }] } as never;
    view();
    expect(screen.getByTestId("overview-status").textContent).not.toContain(la.nobody);
  });
});

describe("how it's doing", () => {
  it("shows plain totals and 'Fewer than 5' exactly as the server sent them", () => {
    view();
    expect(screen.getByTestId("ov-conversations").textContent).toContain("120");
    expect(screen.getByTestId("ov-people").textContent).toContain("80");
  });

  it("doesn't repeat This week's numbers, which disagreed with them (FIX-14DEC 5)", () => {
    view();
    for (const id of ["ov-answered", "ov-handed", "ov-ratings", "ov-unanswered"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it("draws a day under 5 at the bottom and says so", () => {
    view();
    const [conversations] = screen.getAllByTestId("spark");
    expect(conversations.getAttribute("data-values")).toBe("30,0,12");
    expect(screen.getByText(o.lowDaysNote)).toBeTruthy();
  });

  it("is stacked cards, laid out by the phone-first class (no fixed widths in the markup)", () => {
    view();
    const cards = screen.getByTestId("overview-cards");
    expect(cards.className).toContain("ally-overview__cards");
    expect(cards.querySelectorAll(".ally-overview__card").length).toBe(1);
    expect(cards.querySelector("[style*='width']")).toBeNull();
  });

  it("asks for the range chosen", () => {
    view();
    expect(h.overview).toHaveBeenLastCalledWith({ id: "bot-1", range: 30 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: o.last90 }));
    expect(h.overview).toHaveBeenLastCalledWith({ id: "bot-1", range: 90 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: o.last7 }));
    expect(h.overview).toHaveBeenLastCalledWith({ id: "bot-1", range: 7 });
  });

  it("says nobody has chatted yet instead of a wall of zeros", () => {
    h.overview.mockReturnValue({
      data: { ...DATA, conversations: 0, people: 0, days: [] },
      isError: false,
    });
    const go = vi.fn();
    view({}, { go });
    expect(screen.getByText(o.empty)).toBeTruthy();
    expect(screen.queryByTestId("overview-cards")).toBeNull();
    // UX2 (§7): an empty state gives the one action that fills it.
    fireEvent.click(screen.getByRole("button", { name: o.emptyAction }));
    expect(go).toHaveBeenCalledWith("channels");
  });

  it("offers a retry when the numbers fail to load", () => {
    const refetch = vi.fn();
    h.overview.mockReturnValue({ data: undefined, isError: true, refetch });
    view();
    fireEvent.click(screen.getByRole("button", { name: o.retry }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe("the 30-day nudge", () => {
  const stale = {
    knowledgeStaleNudge: true,
    knowledgeStaleDays: 41,
    knowledgeStaleDocumentId: "doc-1",
  };

  it("says when it was last read and reads again on a click", async () => {
    view(stale);
    expect(screen.getByTestId("overview-stale").textContent).toContain("Last read 41 days ago");
    fireEvent.click(screen.getByRole("button", { name: o.readAgain }));
    await waitFor(() =>
      expect(h.readAgain).toHaveBeenCalledWith({ id: "bot-1", documentId: "doc-1" }),
    );
    await screen.findByText(o.readDone);
  });

  it("is not shown when sources are fresh, or to someone who can't edit", () => {
    view({ knowledgeStaleNudge: false, knowledgeStaleDays: 3 });
    expect(screen.queryByTestId("overview-stale")).toBeNull();
  });

  it("is hidden from a viewer", () => {
    view(stale, { canEdit: false });
    expect(screen.queryByTestId("overview-stale")).toBeNull();
  });
});

describe("See all numbers", () => {
  it("is for staff only, and opens in place", () => {
    view();
    expect(screen.queryByRole("button", { name: t.seeAllNumbers })).toBeNull();
    expect(screen.queryByTestId("all-numbers")).toBeNull();
  });

  it("opens for staff, and an old usage link arrives with it open", () => {
    h.permissions.current = [Permissions.SYSTEM_ACCESS];
    const { unmount } = view();
    expect(screen.queryByTestId("all-numbers")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.seeAllNumbers }));
    expect(screen.getByTestId("all-numbers")).toBeTruthy();
    unmount();
    view({}, { openAllNumbers: true });
    expect(screen.getByTestId("all-numbers")).toBeTruthy();
  });

  it("an old usage link does not open it for a builder", () => {
    view({}, { openAllNumbers: true });
    expect(screen.queryByTestId("all-numbers")).toBeNull();
  });
});

// TF1 S1: "Turn on" on a never-published assistant got a silent 409.
describe("the one switch", () => {
  it("sends a never-published assistant to Build, where the checklist and Go live are", () => {
    const go = vi.fn();
    view({}, { bot: { id: "bot-1", status: "draft" }, go });
    fireEvent.click(screen.getByRole("button", { name: TF1_COPY.overview.finishToGoLive }));
    // UX3 (U8): straight to "Before you turn it on".
    expect(go).toHaveBeenCalledWith("build", undefined, "before-you-turn-on");
    expect(h.setStatus).not.toHaveBeenCalled();
  });

  it("says why turning a paused assistant on was refused", async () => {
    h.setStatus.mockReturnValue(
      Promise.reject({ status: 409, data: { message: "Finish the checklist first." } }),
    );
    view({}, { bot: { id: "bot-1", status: "paused" } });
    fireEvent.click(screen.getByRole("button", { name: t.turnOn }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Finish the checklist first."),
    );
    expect(h.setStatus).toHaveBeenCalledWith({ id: "bot-1", status: "live" });
  });
});
