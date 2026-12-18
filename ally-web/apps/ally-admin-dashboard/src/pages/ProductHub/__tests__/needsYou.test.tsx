import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    data: { current: undefined as unknown },
    answer: mutation(),
    notSure: mutation(),
    pass: mutation(),
    sendBack: mutation(),
    read: mutation(),
  };
});

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ data: undefined }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Me", initials: "M", userId: 3 }),
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: api.data.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAnswerHeldQuestionMutation: api.answer.hook,
  useNotSureHeldQuestionMutation: api.notSure.hook,
  usePassHubQuestionMutation: api.pass.hook,
  useSendBackHubQuestionMutation: api.sendBack.hook,
  useReadHubUpdatesMutation: api.read.hook,
  useGetHubPassPeopleQuery: () => ({
    data: {
      people: [
        { userId: 9, name: "Ravi Kumar", tags: ["Finance"], suggested: true, counts: "all" },
      ],
    },
    isLoading: false,
  }),
}));
const roadmap = vi.hoisted(() => ({
  opened: [] as string[],
  choose: vi.fn(),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: (code: string, o?: { skip?: boolean }) => {
    if (!o?.skip) roadmap.opened.push(code);
    return {
      data: o?.skip
        ? undefined
        : {
            code,
            title: "Quiz scores for funder reports",
            lockedAt: null,
            case: "Programme managers rebuild quiz results by hand.",
            leader: {
              current: null,
              chosenBy: null,
              chosenAt: null,
              canChoose: true,
              asBackup: false,
              decider: { userId: 1, name: "Asha Rao", reason: "idea_owner" },
            },
            documents: [
              {
                pieceKey: "case",
                name: "Opportunity case",
                state: "locked",
                met: 7,
                total: 7,
                lockedAt: null,
              },
            ],
          },
      isLoading: false,
      isError: false,
    };
  },
  useGetHubLeaderOptionsQuery: () => ({
    data: {
      people: [
        {
          userId: 5,
          name: "Shubham",
          suggested: true,
          why: "wrote the engineering doc",
          current: false,
        },
        { userId: 6, name: "Priya", suggested: false, why: null, current: false },
      ],
    },
    isLoading: false,
  }),
  useChooseHubLeaderMutation: () => [roadmap.choose, { isLoading: false }] as const,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { NeedsYouPage } = await import("../needs-you/NeedsYouPage");

const ok = () => ({ unwrap: () => Promise.resolve({}) });

const item = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  ideaId: "i1",
  ideaTitle: "Faster session notes",
  owner: { userId: 1, name: "Asha Rao" },
  question: {
    text: "How long do notes take after a session today?",
    why: "The case doesn't yet say how big the problem is.",
    researchNote: null,
    format: "choice",
    options: [{ label: "Under 10 minutes" }, { label: "Over 20 minutes" }],
  },
  checks: [{ key: "size", label: "How big it is" }],
  from: { userId: 1, name: "Asha Rao", note: "You ran the time study." },
  sentBack: false,
  chain: ["Asha Rao"],
  passes: 1,
  canPassOn: true,
  sendBackTo: { userId: 1, name: "Asha Rao" },
  whyYou: "Tagged Clinical, which this check asks for",
  counts: "all",
  credit: "Answered by Priya, Clinical",
  heldSince: null,
  piece: {
    name: "Opportunity case",
    state: "open",
    met: 2,
    total: 8,
    checks: [
      { key: "who", label: "Who it affects", verdict: "met", yours: false, quote: "Counsellors" },
      { key: "size", label: "How big it is", verdict: "missing", yours: true, quote: null },
    ],
  },
  otherPieces: [],
  related: [],
  ...over,
});

const page = (items: unknown[]) => ({ items, secondsPerCard: 30, updates: [], unread: 0 });

const renderPage = (path = "/product-hub/needs-you") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <NeedsYouPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  roadmap.opened = [];
  roadmap.choose.mockReturnValue(ok());
  for (const m of [api.answer, api.notSure, api.pass, api.sendBack, api.read])
    m.fn.mockReturnValue(ok());
});

describe("NeedsYouPage", () => {
  it("lists what waits as one Decisions list, each row naming its kind (HP11)", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage();
    const rows = screen.getAllByTestId("hub-decision-row");
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain("Second one?");
    expect(rows[0].textContent).toMatch(/Passed to you by Asha Rao/);
    expect(rows[0].getAttribute("data-kind")).toBe("question");
    expect(within(rows[0]).getByRole("link", { name: "Answer" }).getAttribute("href")).toBe(
      "/product-hub/needs-you?q=q1",
    );
    expect(screen.getByText("2 things wait on you")).toBeTruthy();
    // No cards in the list: each opens on its own.
    expect(screen.queryByTestId("product-hub-held-question")).toBeNull();
  });

  it("shows a question on its own, with why you and what the owner will see", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q1");
    const cards = screen
      .getAllByTestId("product-hub-held-question")
      .filter(c => !c.closest("[hidden]"));
    expect(cards).toHaveLength(1);
    const card = cards[0];
    expect(within(card).getByTestId("decision-kind").textContent).toBe("Question");
    expect(card.textContent).toMatch(/Asha Rao passed you a question/);
    expect(card.textContent).toMatch(/How long do notes take/);
    expect(card.textContent).toMatch(/Why you: Tagged Clinical/);
    expect(card.textContent).toMatch(/Asha Rao will see:/);
    expect(card.textContent).toMatch(/Answered by Priya, Clinical/);
    expect(card.textContent).toMatch(/Asha: “You ran the time study.”/);
    // The bar says where you are; the next one waits on the right.
    expect(screen.getByTestId("needs-bar").textContent).toContain("Question 1 of 2");
    expect(screen.getByTestId("needs-up-next").textContent).toContain("2 · Second one?");
  });

  it("a ?q= link opens its card on its own, lit, with Back and Skip", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
      item({ id: "q3", question: { ...item().question, text: "Third one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q2");
    const lit = document.getElementById("needs-q2")!;
    expect(lit.textContent).toMatch(/Second one\?/);
    expect(lit.className).toContain("border-l-primary-500");
    expect(lit.closest("[hidden]")).toBeNull();
    expect(document.getElementById("needs-q1")!.closest("[hidden]")).not.toBeNull();
    const bar = screen.getByTestId("needs-bar");
    expect(bar.textContent).toContain("Question 2 of 3");
    expect(within(bar).getByRole("link", { name: "Back to the list" }).getAttribute("href")).toBe(
      "/product-hub/needs-you",
    );
    expect(within(bar).getByRole("link", { name: "Skip to next →" }).getAttribute("href")).toBe(
      "/product-hub/needs-you?q=q3",
    );
  });

  it("answering one moves you to the next", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getAllByRole("radio", { name: /Over 20 minutes/ })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Confirm" })[0]);
    expect(screen.getByTestId("decision-answered").textContent).toMatch(/Over 20 minutes/);
    expect(screen.getByTestId("needs-bar").textContent).toContain("Question 1 of 1");
    expect(document.getElementById("needs-q2")!.closest("[hidden]")).toBeNull();
  });

  it("answers with an option; the card folds to Answered with Undo, then sends", async () => {
    api.data.current = page([item()]);
    const { unmount } = renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getByRole("radio", { name: /Over 20 minutes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(screen.getByTestId("decision-answered").textContent).toMatch(/Over 20 minutes/);
    // The last one: back to the list, which has nothing left in it.
    expect(screen.queryByTestId("hub-decision-row")).toBeNull();
    expect(api.answer.fn).not.toHaveBeenCalled();
    unmount();
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({ questionId: "q1", answer: "Over 20 minutes" }),
    );
  });

  it("Undo brings the question back and sends nothing", () => {
    api.data.current = page([item()]);
    const { unmount } = renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getByRole("radio", { name: /Under 10 minutes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.queryByTestId("decision-answered")).toBeNull();
    // Back in the list, where it waits again.
    expect(screen.getByTestId("hub-decision-row").textContent).toMatch(/How long do notes take/);
    unmount();
    expect(api.answer.fn).not.toHaveBeenCalled();
  });

  it("own words in the box answer it too", async () => {
    api.data.current = page([item()]);
    const { unmount } = renderPage("/product-hub/needs-you?q=q1");
    fireEvent.change(screen.getByLabelText("Something else, or correct it"), {
      target: { value: "About 15 minutes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    unmount();
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({ questionId: "q1", answer: "About 15 minutes" }),
    );
  });

  it("Not sure sends the box as its note", async () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    fireEvent.change(screen.getByLabelText("Something else, or correct it"), {
      target: { value: "Ask the clinic leads" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    await waitFor(() =>
      expect(api.notSure.fn).toHaveBeenCalledWith({
        questionId: "q1",
        note: "Ask the clinic leads",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Sent back to Asha Rao as not sure."),
    );
  });

  it("passes it on, or sends it back to whoever passed it", async () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getByRole("button", { name: "Pass on…" }));
    const pass = screen.getByTestId("product-hub-pass");
    // The suggested person is Recommended and already picked.
    expect(
      within(pass)
        .getByRole("radio", { name: /Ravi Kumar/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(within(pass).getByRole("button", { name: "Pass to Ravi Kumar" }));
    await waitFor(() =>
      expect(api.pass.fn).toHaveBeenCalledWith(
        expect.objectContaining({ questionId: "q1", toUserId: 9 }),
      ),
    );
    fireEvent.change(screen.getAllByLabelText("Something else, or correct it")[0], {
      target: { value: "Not my area" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send back to Asha Rao" }));
    await waitFor(() =>
      expect(api.sendBack.fn).toHaveBeenCalledWith({ questionId: "q1", reason: "Not my area" }),
    );
  });

  it("hides Pass on at the end of the chain", () => {
    api.data.current = page([item({ canPassOn: false })]);
    renderPage("/product-hub/needs-you?q=q1");
    expect(screen.getByTestId("product-hub-held-question")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pass on…" })).toBeNull();
  });

  it("links the idea a passed question is about, for context (12-14)", () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    expect(screen.getByTestId("held-question-idea").getAttribute("href")).toBe(
      "/product-hub/ideas/i1",
    );
  });

  it("says you're all clear when nothing waits", () => {
    api.data.current = page([]);
    renderPage();
    expect(screen.getByTestId("product-hub-all-clear").textContent).toMatch(/You're all clear/);
    expect(screen.queryByTestId("product-hub-held-question")).toBeNull();
  });

  it("says an old link to a decision already made isn't waiting any more (hub-fixes 12-10)", () => {
    api.data.current = page([]);
    renderPage("/product-hub/needs-you?d=leader-OPP-0999");
    expect(screen.getByTestId("product-hub-decision-gone").textContent).toBe(
      "This decision isn't waiting on you any more.",
    );
    // A link to a decision that does wait shows no such line.
    expect(screen.getByTestId("product-hub-all-clear")).toBeTruthy();
  });

  it("lists a leader choice that waits on me with no update written (audit #1)", () => {
    api.data.current = {
      ...page([]),
      leaderDecisions: [
        {
          code: "OPP-9995",
          ideaId: "i5",
          title: "Cohort reports",
          text: 'OPP-9995 "Cohort reports" needs a leader. You choose it.',
          since: new Date().toISOString(),
        },
      ],
    };
    renderPage();
    expect(screen.queryByTestId("product-hub-all-clear")).toBeNull();
    expect(screen.getByText("1 thing waits on you")).toBeTruthy();
    expect(screen.getByTestId("hub-decision-row").textContent).toContain("Who leads OPP-9995?");
  });

  it("shows a made choice's old update as news, not as a decision", () => {
    api.data.current = {
      ...page([]),
      leaderDecisions: [],
      updates: [
        {
          id: "u-old",
          kind: "choose_leader",
          ideaId: "i9",
          questionId: null,
          actorName: null,
          opportunityId: "opp-2",
          opportunityCode: "OPP-0150",
          text: 'OPP-0150 "Quiz scores" needs a leader. You choose it.',
          unread: false,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    renderPage();
    expect(screen.queryByText("Who leads OPP-0150?")).toBeNull();
    expect(screen.queryByTestId("needs-list")).toBeNull();
  });

  const decision = (over: Record<string, unknown> = {}) => ({
    id: "u-d",
    kind: "choose_leader",
    ideaId: "i9",
    questionId: null,
    actorName: null,
    opportunityId: "opp-2",
    opportunityCode: "OPP-0150",
    text: 'OPP-0150 "Quiz scores for funder reports" needs a leader. You choose it.',
    unread: true,
    createdAt: new Date().toISOString(),
    ...over,
  });

  it("lists every waiting item oldest first, then the updates", () => {
    api.data.current = {
      ...page([
        item({ heldSince: "2026-12-08T01:00:00Z" }),
        item({
          id: "q3",
          sentBack: true,
          heldSince: "2026-12-09T01:00:00Z",
          from: { userId: 4, name: "Shubham", note: null },
        }),
      ]),
      updates: [decision({ createdAt: "2026-12-10T01:00:00Z" })],
    };
    renderPage();
    const all = screen.getByTestId("needs-overview");
    expect(screen.getByText("3 things wait on you")).toBeTruthy();
    const titles = screen
      .getAllByTestId("hub-decision-row")
      .map(r => r.querySelector('[data-testid="hub-decision-title"]')?.textContent);
    expect(titles).toEqual([
      "How long do notes take after a session today?",
      "How long do notes take after a session today?",
      "Who leads OPP-0150?",
    ]);
    expect(all.textContent).toMatch(/Shubham sent back the question you passed them/);
    // 12-14: nothing new, no Updates box.
    expect(screen.queryByTestId("needs-updates")).toBeNull();
  });

  it("folds an update that only asks for a leader into the decision (board B)", () => {
    api.data.current = {
      ...page([]),
      updates: [
        decision(),
        decision({
          id: "u-opp",
          kind: "opportunity",
          unread: true,
          text: 'Your idea "Quiz scores" is an Opportunity: OPP-0150. Choose its leader.',
        }),
        decision({ id: "u-news", kind: "leading", text: "You lead OPP-0001 now.", unread: true }),
      ],
    };
    renderPage();
    expect(screen.getAllByTestId("hub-decision-row")).toHaveLength(1);
    const updates = screen.getAllByTestId("needs-overview-update").map(u => u.textContent);
    expect(updates).toEqual(["You lead OPP-0001 now."]);
  });

  it("an update is one line: ✓ marks it read in place, Mark all read clears them", () => {
    api.data.current = {
      ...page([]),
      updates: [
        decision({ id: "u1", kind: "leading", text: "You lead OPP-0001 now." }),
        decision({ id: "u2", kind: "leading", text: "You lead OPP-0002 now." }),
      ],
    };
    renderPage();
    expect(screen.getByText("Updates · 2")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Mark as read" })[0]);
    expect(screen.getAllByTestId("needs-overview-update").map(u => u.textContent)).toEqual([
      "You lead OPP-0002 now.",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(api.read.fn).toHaveBeenCalled();
    expect(screen.queryByTestId("needs-overview-update")).toBeNull();
  });

  it("chooses a leader in place: people as options, the suggested one Recommended", async () => {
    api.data.current = { ...page([]), updates: [decision()] };
    const { unmount } = renderPage("/product-hub/needs-you?d=u-d");
    const card = screen.getByTestId("needs-decision");
    expect(within(card).getByTestId("decision-question").textContent).toBe("Who leads OPP-0150?");
    const shubham = within(card).getByRole("radio", { name: /Shubham/ });
    expect(shubham.getAttribute("aria-checked")).toBe("true");
    expect(within(shubham).getByText("Recommended")).toBeTruthy();
    // Context opens the Opportunity's summary in the card, by its own code.
    fireEvent.click(within(card).getByRole("button", { name: "Context ›" }));
    expect(roadmap.opened).toContain("OPP-0150");
    expect(card.textContent).toMatch(/Programme managers rebuild quiz results by hand/);
    fireEvent.click(within(card).getByRole("button", { name: "Make Shubham the leader" }));
    expect(screen.getByTestId("decision-answered").textContent).toMatch(/Shubham/);
    unmount();
    await waitFor(() =>
      expect(roadmap.choose).toHaveBeenCalledWith({ code: "OPP-0150", leaderUserId: 5 }),
    );
  });

  it("reads the code from the text for a decision written before ally-be named it", () => {
    api.data.current = {
      ...page([]),
      updates: [
        decision({
          opportunityId: null,
          opportunityCode: null,
          text: 'OPP-0099 "About OPP-0001" needs a leader. You choose it.',
        }),
      ],
    };
    renderPage("/product-hub/needs-you?d=u-d");
    expect(screen.getByText("Who leads OPP-0099?")).toBeTruthy();
  });

  it("offers nothing on the card that it can't open yet", () => {
    api.data.current = page([item()]);
    renderPage();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    expect(screen.queryByText(/Open the idea/)).toBeNull();
  });
});
