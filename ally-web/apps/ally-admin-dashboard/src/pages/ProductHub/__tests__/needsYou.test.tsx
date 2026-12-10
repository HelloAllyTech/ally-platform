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
  it("lands on the question, with why you and what the owner will see", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q1");
    const card = screen.getByTestId("product-hub-held-question");
    expect(card.textContent).toMatch(/How long do notes take/);
    expect(card.textContent).toMatch(/Why you: Tagged Clinical/);
    expect(card.textContent).toMatch(/Asha Rao will see:/);
    expect(card.textContent).toMatch(/Answered by Priya, Clinical/);
    expect(screen.getByText("1 of 2 only you can answer")).toBeTruthy();
    expect(screen.getByText("About 30 seconds")).toBeTruthy();
    expect(screen.getByText("You ran the time study.")).toBeTruthy();
    // The next one is named, so the end is in sight.
    expect(screen.getByText("Second one?", { selector: "strong" })).toBeTruthy();
  });

  it("opens the card named in ?q=", () => {
    api.data.current = page([
      item(),
      item({ id: "q2", question: { ...item().question, text: "Second one?" } }),
    ]);
    renderPage("/product-hub/needs-you?q=q2");
    expect(screen.getByTestId("product-hub-held-question").textContent).toMatch(/Second one\?/);
    expect(screen.getByText("2 of 2 only you can answer")).toBeTruthy();
  });

  it("answers with a quick pick", async () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    expect(screen.getByText(/This is the last one/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Over 20 minutes/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({ questionId: "q1", answer: "Over 20 minutes" }),
    );
  });

  it("confirms Not sure, like every other action (audit #27)", async () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    const panel = screen.getByText("Anything you do know? (optional)").parentElement!;
    fireEvent.click(within(panel).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.notSure.fn).toHaveBeenCalled());
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Sent back to Asha Rao as not sure."),
    );
  });

  it("passes it on, or sends it back to whoever passed it", async () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    fireEvent.click(screen.getByRole("button", { name: "Pass on…" }));
    fireEvent.click(screen.getByRole("radio", { name: /Ravi Kumar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pass it" }));
    await waitFor(() =>
      expect(api.pass.fn).toHaveBeenCalledWith(
        expect.objectContaining({ questionId: "q1", toUserId: 9 }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send back to Asha Rao" }));
    fireEvent.click(screen.getByRole("button", { name: "Send it back" }));
    await waitFor(() =>
      expect(api.sendBack.fn).toHaveBeenCalledWith(expect.objectContaining({ questionId: "q1" })),
    );
  });

  it("hides Pass on at the end of the chain", () => {
    api.data.current = page([item({ canPassOn: false })]);
    renderPage("/product-hub/needs-you?q=q1");
    expect(screen.getByTestId("product-hub-held-question")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pass on…" })).toBeNull();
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
    expect(screen.getByTestId("needs-overview").textContent).toMatch(/1 waiting on you/);
    expect(screen.getByText("Pick a leader for OPP-9995")).toBeTruthy();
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
    expect(screen.queryByText("Pick a leader for OPP-0150")).toBeNull();
    expect(screen.getByTestId("needs-overview").textContent).toMatch(/Nothing is waiting on you/);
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

  it("with nothing open, lists what waits on you as the board groups it", () => {
    api.data.current = {
      ...page([
        item(),
        item({ id: "q3", sentBack: true, from: { userId: 4, name: "Shubham", note: null } }),
      ]),
      updates: [decision()],
    };
    renderPage();
    const all = screen.getByTestId("needs-overview");
    expect(all.textContent).toMatch(/3 waiting on you · newest first/);
    expect(screen.getByText("Questions passed to you")).toBeTruthy();
    expect(screen.getByText("Sent back to you")).toBeTruthy();
    expect(screen.getByText("Pick a leader for OPP-0150")).toBeTruthy();
    // Interviews for your expertise aren't built, so the section isn't offered.
    expect(screen.queryByText("Interviews for your expertise")).toBeNull();
    expect(screen.queryByTestId("product-hub-held-question")).toBeNull();
  });

  it("wraps long questions and updates to three lines instead of cutting them off", () => {
    // Chunk 10d: the overview follows the list's wrap rule; full text on hover.
    const long =
      "James Okafor handed you OPP-9994. You lead it now: you choose how it is built, who reviews it, and you own the result once it ships to every programme.";
    api.data.current = {
      ...page([item()]),
      updates: [decision({ id: "u-x", kind: "leading", text: long, unread: false })],
    };
    renderPage();
    for (const id of ["needs-overview-question", "needs-overview-update"]) {
      const el = screen.getByTestId(id);
      expect(el.className).toContain("line-clamp-3");
      expect(el.className).not.toContain("truncate");
      expect(el.getAttribute("title")).toBe(el.textContent);
    }
    expect(screen.getByTestId("needs-overview-update").textContent).toBe(long);
  });

  it("opens a decision by its own Opportunity code, never by its idea", async () => {
    api.data.current = { ...page([]), updates: [decision()] };
    renderPage("/product-hub/needs-you?d=u-d");
    expect(screen.getByTestId("needs-decision").textContent).toMatch(/Pick a leader for OPP-0150/);
    expect(roadmap.opened).toContain("OPP-0150");
    expect(screen.getByRole("radio", { name: /Shubham/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make Shubham the leader" }));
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
    expect(roadmap.opened).toContain("OPP-0099");
  });

  it("offers nothing on the card that it can't open yet", () => {
    api.data.current = page([item()]);
    renderPage("/product-hub/needs-you?q=q1");
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    expect(screen.queryByText(/Open the idea/)).toBeNull();
  });
});
