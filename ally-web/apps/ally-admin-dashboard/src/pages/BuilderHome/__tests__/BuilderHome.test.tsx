import React from "react";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { ASSISTANT_HEADER_SLOT_ID } from "@components/assistant-only/headerSlot";

import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotKnowledgeSource,
  ChatbotMemberRole,
  ChatbotStatus,
  type Chatbot,
} from "@types";

const bot = (over: Partial<Chatbot> = {}): Chatbot => ({
  id: "bot-1",
  name: "Policy helper",
  description: null,
  status: ChatbotStatus.LIVE,
  accessMode: ChatbotAccessMode.LISTED,
  answerMode: ChatbotAnswerMode.DOCUMENTS_ONLY,
  knowledgeSource: ChatbotKnowledgeSource.SELECTED,
  persona: { displayName: "Ava" },
  model: null,
  myRole: ChatbotMemberRole.OWNER,
  connectors: [],
  documentCount: 3,
  readyDocumentCount: 3,
  audienceCount: 1,
  memberCount: 1,
  stats: {
    messages: 5,
    people: 2,
    answered: 4,
    declined: 1,
    openUnanswered: 0,
    lastMessageAt: null,
  },
  lastTestedAt: null,
  createdAt: "2026-11-04T00:00:00Z",
  updatedAt: "2026-11-04T00:00:00Z",
  ...over,
});

let mockList: { chatbots: Chatbot[]; canCreate: boolean } | undefined;
let mockLoading = false;
let mockSummaries: unknown = undefined;
let mockArchived: { chatbots: Chatbot[] };
const mockArchive = vi.fn((_id: string) => ({ unwrap: () => Promise.resolve() }));
const mockRestore = vi.fn((_id: string) => ({ unwrap: () => Promise.resolve() }));
const archivedCalls = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useGetChatbotsQuery: () => ({ data: mockList, isLoading: mockLoading, isError: false }),
  useGetMyCreditsQuery: () => ({ data: undefined }),
  useGetTemplateCatalogueQuery: () => ({ data: undefined }),
  // FIX-14DEC (UI4): a template's "What you get".
  useGetTemplatePreviewQuery: (id: string) => ({
    data: {
      template: { id, name: "Helpline and crisis support" },
      gone: false,
      added: {
        lists: [{ key: "callback_requests", name: "Callback requests", line: "Offer a callback." }],
        answers: { n: 0, names: [] },
        checkups: { n: 7, at_risk: true },
        pack: "Mental health safety",
      },
      behaves: [{ text: "It asks one question at a time.", chip: "rule" }],
      aims: [],
      later: "",
      not_on: false,
      asks: ["Who is this helpline for, in your own words?", "What number can people call?"],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  // UX3 (U12, U14): each card's checklist count.
  useGetChecklistSummariesQuery: () => ({ data: mockSummaries }),
  // Book plan P6: the saved copilot is off here, so the 1280px floor stays.
  useGetAssistantCopilotStatusQuery: () => ({ data: undefined, isLoading: false }),
  useArchiveChatbotMutation: () => [mockArchive, { isLoading: false }],
  useRestoreChatbotMutation: () => [mockRestore, { isLoading: false }],
  useGetArchivedChatbotsQuery: (_arg: unknown, options?: { skip?: boolean }) => {
    if (!options?.skip) archivedCalls();
    return {
      data: options?.skip ? undefined : mockArchived,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
}));
const { BuilderHome } = await import("../BuilderHome");

/** Where the router ended up, so a test can see an automatic open. */
const Where: React.FC = () => {
  const { pathname, search } = useLocation();
  return <div data-testid="where">{`${pathname}${search}`}</div>;
};

const setWidth = (px: number) => {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min ? px >= Number(min[1]) : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  }) as unknown as typeof window.matchMedia;
};

/** The home opens on Create new bot; the bots list is `?tab=bots`. */
const BOTS = "/assistants?tab=bots";

const renderHome = (path = "/assistants") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/assistants" element={<BuilderHome />} />
        <Route path="*" element={<div data-testid="elsewhere" />} />
      </Routes>
    </MemoryRouter>,
  );

describe("BuilderHome", () => {
  beforeEach(() => {
    mockList = { chatbots: [bot(), bot({ id: "bot-2", name: "Second" })], canCreate: true };
    mockArchived = { chatbots: [] };
    archivedCalls.mockClear();
    setWidth(1440);
  });
  afterEach(() => {
    // @ts-expect-error jsdom has no matchMedia by default
    delete window.matchMedia;
  });

  it("has three tabs, and opens on Manage your bots for someone with bots, no hero (FIX-14DEC 8)", () => {
    renderHome();
    const tabs = screen.getByRole("tablist", { name: "Good Bots" });
    expect(
      within(tabs).getByRole("tab", { name: "Manage your bots" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByTestId("bots-search")).toBeTruthy();
    expect(document.querySelector(".ally-gb-hero")).toBeNull();
  });

  it("has three tabs, Create new bot, Manage your bots and Credits, and opens on Create new bot with no bots yet", () => {
    mockList = { chatbots: [], canCreate: true };
    renderHome();
    expect(document.querySelector(".ally-gb-hero")).not.toBeNull();
    const tabs = screen.getByRole("tablist", { name: "Good Bots" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map(tab => tab.textContent),
    ).toEqual(["Create new bot", "Manage your bots", "Credits"]);
    expect(
      within(tabs).getByRole("tab", { name: "Create new bot" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByTestId("builder-create")).toBeTruthy();
    expect(screen.queryByTestId("bots-search")).toBeNull();
    expect(screen.getByTestId("choice-open")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make a bot" })).toBeNull();
  });

  it("opens Manage your bots from ?tab=bots, and keeps that tab while the views change", () => {
    renderHome(BOTS);
    expect(
      within(screen.getByRole("tablist", { name: "Good Bots" }))
        .getByRole("tab", { name: "Manage your bots" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByTestId("bots-search")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /^Drafts/ }));
    expect(screen.getByTestId("where").textContent).toBe("/assistants?tab=bots&view=drafts");
    fireEvent.click(screen.getByRole("tab", { name: /^All/ }));
    // FIX-14DEC 8: the list is the default for someone with bots, so All is the bare address.
    expect(screen.getByTestId("where").textContent).toBe("/assistants");
    expect(screen.getByTestId("bots-search")).toBeTruthy();
  });

  it("opens a link to a view (?view=, or the old ?archived=1) on Manage your bots, not Create", () => {
    renderHome("/assistants?view=drafts");
    expect(screen.getByTestId("bots-search")).toBeTruthy();
    cleanup();
    renderHome("/assistants?archived=1");
    expect(screen.getByTestId("bots-search")).toBeTruthy();
    expect(screen.queryByTestId("builder-create")).toBeNull();
  });

  it("goes back to the bare address when the default tab is chosen again", () => {
    renderHome(BOTS);
    fireEvent.click(screen.getByRole("tab", { name: "Create new bot" }));
    expect(screen.getByTestId("where").textContent).toBe("/assistants?tab=create");
    expect(screen.getByTestId("builder-create")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Manage your bots" }));
    expect(screen.getByTestId("where").textContent).toBe("/assistants");
  });

  it("keeps its title in the shell's top bar, for screen readers only, when there is one, ", () => {
    const slot = document.createElement("div");
    slot.id = ASSISTANT_HEADER_SLOT_ID;
    document.body.appendChild(slot);
    try {
      renderHome();
      expect(slot.querySelector("h1")?.textContent).toBe("Good Bots");
      const page = screen.getByTestId("builder-home");
      expect(page.querySelector("h1")).toBeNull();
    } finally {
      slot.remove();
    }
  });

  it("shows an illustration when there is no chatbot to open, and not when there are some", () => {
    mockList = { chatbots: [], canCreate: true };
    renderHome(BOTS);
    expect(screen.getByTestId("empty-chatbots-art")).toBeTruthy();
    cleanup();
    mockList = { chatbots: [bot()], canCreate: true };
    renderHome(BOTS);
    expect(screen.queryByTestId("empty-chatbots-art")).toBeNull();
  });

  it("has only the three tabs: Inbox, Connectors, Defaults and Library are gone, and an unknown ?tab= is ignored", () => {
    renderHome("/assistants?tab=defaults");
    expect(
      within(screen.getByRole("tablist", { name: "Good Bots" }))
        .getAllByRole("tab")
        .map(tab => tab.textContent),
    ).toEqual(["Create new bot", "Manage your bots", "Credits"]);
    for (const name of ["Inbox", "Connectors", "Channels", "Defaults", "Knowledge library"]) {
      expect(screen.queryByRole("tab", { name })).toBeNull();
    }
    // An unknown tab falls back to the default one: their bots (FIX-14DEC 8).
    expect(screen.getByTestId("bots-search")).toBeTruthy();
  });

  // UX3 (U12, U14): the card's checklist count and its first problem, in the checklist's words.
  it("shows each card's checklist count and first problem", () => {
    mockSummaries = [
      {
        id: "bot-1",
        done: 3,
        total: 13,
        next: "sources",
        problem: {
          id: "sources",
          stage: "about",
          state: "noted",
          counts: { pages: 0, documents: 1, failed: 1, websiteFailed: 0, held: 0, reading: 0 },
        },
      },
    ];
    // A draft's card counts what's done; a live one says Live (FIX-14DEC 8).
    mockList = { chatbots: [bot({ status: ChatbotStatus.DRAFT })], canCreate: true };
    renderHome(BOTS);
    expect(screen.getByTestId("card-progress").textContent).toContain("3 of 13 done · Open");
    expect(screen.getByTestId("card-problem").textContent).toBe(
      "! What it reads from: 1 document · 1 couldn't be read",
    );
    mockSummaries = undefined;
  });

  it("lists the chatbots as cards with status and activity", () => {
    renderHome(BOTS);
    expect(screen.getByText("Policy helper")).toBeTruthy();
    // UX3 (U13): one set of status words everywhere; TE1 UI (11 Dec): a live bot says "Live".
    const badges = document.querySelectorAll(".ally-list-page__status--live");
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0].textContent).toBe("Live");
    expect(screen.queryByText("On shift")).toBeNull();
    expect(screen.getAllByText("5 messages, last 30 days").length).toBeGreaterThan(0);
  });

  it("hides Create from someone who cannot create", () => {
    mockList = { chatbots: [bot(), bot({ id: "bot-2", name: "Second" })], canCreate: false };
    renderHome();
    expect(screen.queryByRole("button", { name: "Make a bot" })).toBeNull();
    expect(screen.getByText("Second")).toBeTruthy();
  });

  it("opens straight in when the person is on exactly one chatbot and cannot create", async () => {
    mockList = { chatbots: [bot()], canCreate: false };
    renderHome();
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/assistants/bot-1"));
  });

  it("does not open straight in when the person can create, or is on several", () => {
    mockList = { chatbots: [bot()], canCreate: true };
    const first = renderHome();
    expect(screen.getByTestId("where").textContent).toBe("/assistants");
    first.unmount();
    mockList = { chatbots: [bot(), bot({ id: "bot-2" })], canCreate: false };
    renderHome();
    expect(screen.getByTestId("where").textContent).toBe("/assistants");
  });

  it("opens straight in with replace, so Back does not return to the home and bounce again", async () => {
    mockList = { chatbots: [bot()], canCreate: false };
    render(
      <MemoryRouter initialEntries={["/before", "/assistants"]} initialIndex={1}>
        <Where />
        <Routes>
          <Route path="/assistants" element={<BuilderHome />} />
          <Route path="*" element={<div />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/assistants/bot-1"));
  });

  it("leaves blank, untouched drafts out of the grid and of the open-straight count", async () => {
    mockList = {
      chatbots: [
        bot({ id: "keep", name: "Real one" }),
        bot({
          id: "blank-1",
          name: "Blank draft",
          status: ChatbotStatus.DRAFT,
          setupDraftId: "d1",
          documentCount: 0,
          readyDocumentCount: 0,
          stats: {
            messages: 0,
            people: 0,
            answered: 0,
            declined: 0,
            openUnanswered: 0,
            lastMessageAt: null,
          },
        }),
        bot({ id: "blank-2", name: "Flagged blank", blank: true }),
      ],
      canCreate: false,
    };
    renderHome();
    // One real chatbot is left, so it opens straight in; the blanks never counted.
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/assistants/keep"));
  });

  // UX3 (U12): the setup's working copy stays after setup, so a card always opens the home.
  it("keeps a draft that has content, and opens its home with the checklist", () => {
    mockList = {
      chatbots: [
        bot({ status: ChatbotStatus.DRAFT, setupDraftId: "draft-1", documentCount: 2 }),
        bot({ id: "bot-2", name: "Second" }),
      ],
      canCreate: true,
    };
    renderHome("/assistants?view=drafts");
    expect(screen.getByText("Policy helper")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Policy helper" }));
    expect(screen.getByTestId("where").textContent).toBe("/assistants/bot-1");
  });

  // UX3 (U12, U13): no "Unfinished": every draft is Not on yet.
  it("says Not on yet for every draft, whatever its setup", () => {
    mockList = {
      chatbots: [
        bot({
          id: "u1",
          name: "Half done",
          status: ChatbotStatus.DRAFT,
          setupDraftId: "draft-1",
          documentCount: 2,
        }),
        bot({ id: "d2", name: "Built, not live", status: ChatbotStatus.DRAFT }),
      ],
      canCreate: true,
    };
    renderHome("/assistants?view=drafts");
    expect(screen.queryByText("Unfinished")).toBeNull();
    expect(screen.getAllByText("Still learning")).toHaveLength(2);
  });

  it("does not show a blank draft's card", () => {
    mockList = {
      chatbots: [
        bot({ id: "a", name: "Real one" }),
        bot({ id: "b", name: "Blank flagged", blank: true }),
      ],
      canCreate: true,
    };
    renderHome(BOTS);
    expect(screen.queryByText("Blank flagged")).toBeNull();
  });

  describe("the waiting count", () => {
    it("shows on cards for people who can respond, edit or own", () => {
      mockList = {
        chatbots: [
          bot({ id: "own", name: "Mine", waitingForPerson: 3 }),
          bot({
            id: "rsp",
            name: "Resp",
            myRole: ChatbotMemberRole.RESPONDER,
            waitingForPerson: 2,
          }),
          bot({ id: "edt", name: "Edit", myRole: ChatbotMemberRole.EDITOR, waitingForPerson: 1 }),
        ],
        canCreate: true,
      };
      renderHome(BOTS);
      expect(screen.getByTestId("waiting-own").textContent).toContain("3");
      expect(screen.getByTestId("waiting-rsp").textContent).toContain("2");
      expect(screen.getByTestId("waiting-edt").textContent).toContain("1");
    });

    it("is hidden from a viewer, and when nothing waits, and when the API does not send it", () => {
      mockList = {
        chatbots: [
          bot({ id: "v", name: "View", myRole: ChatbotMemberRole.VIEWER, waitingForPerson: 4 }),
          bot({ id: "z", name: "Zero", waitingForPerson: 0 }),
          bot({ id: "u", name: "Unsent" }),
        ],
        canCreate: true,
      };
      renderHome(BOTS);
      expect(screen.queryByTestId("waiting-v")).toBeNull();
      expect(screen.queryByTestId("waiting-z")).toBeNull();
      expect(screen.queryByTestId("waiting-u")).toBeNull();
    });
  });

  describe("Your bots: Live / Drafts / Archived views", () => {
    const old = () => bot({ id: "bot-9", name: "Old helper", archivedAt: "2026-11-10T09:00:00Z" });
    const draft = () => bot({ id: "bot-7", name: "Half built", status: ChatbotStatus.DRAFT });
    const selected = () =>
      within(screen.getByRole("tablist", { name: "Show good bots" }))
        .getAllByRole("tab")
        .find(tab => tab.getAttribute("aria-selected") === "true")
        ?.textContent?.replace(/\d+$/, "");

    it("has the four views, opens on All, and Live shows the live bots but not drafts", () => {
      mockList = { chatbots: [bot(), draft()], canCreate: true };
      renderHome(BOTS);
      expect(
        within(screen.getByRole("tablist", { name: "Show good bots" }))
          .getAllByRole("tab")
          .map(tab => tab.textContent),
      ).toEqual(["All2", "Live1", "Drafts1", "Archived0"]); // each with its count
      expect(selected()).toBe("All");
      expect(screen.getByText("Half built")).toBeTruthy();
      fireEvent.click(screen.getByRole("tab", { name: /^Live/ }));
      expect(selected()).toBe("Live");
      expect(screen.getByText("Policy helper")).toBeTruthy();
      expect(screen.queryByText("Half built")).toBeNull();
    });

    it("shows no counts while the bots load, never All 0 · Live 0 (RX1 K18)", () => {
      mockList = undefined;
      mockLoading = true;
      try {
        renderHome(BOTS);
        expect(
          within(screen.getByRole("tablist", { name: "Show good bots" }))
            .getAllByRole("tab")
            .map(tab => tab.textContent),
        ).toEqual(["All", "Live", "Drafts", "Archived0"]);
      } finally {
        mockLoading = false;
      }
    });

    it("searches every view and its counts, like the template gallery", () => {
      mockList = { chatbots: [bot(), draft()], canCreate: true };
      renderHome(BOTS);
      fireEvent.change(screen.getByTestId("bots-search"), { target: { value: "half" } });
      expect(screen.getByText("Half built")).toBeTruthy();
      expect(screen.queryByText("Policy helper")).toBeNull();
      expect(screen.getByRole("tab", { name: /^All/ }).textContent).toBe("All1");
      fireEvent.change(screen.getByTestId("bots-search"), { target: { value: "zzz" } });
      expect(screen.getByTestId("bots-none")).toBeTruthy();
    });

    it("Drafts shows only the bots still being set up, and does not load the archived ones", () => {
      mockList = { chatbots: [bot(), draft()], canCreate: true };
      mockArchived = { chatbots: [old()] };
      renderHome(BOTS);
      archivedCalls.mockClear();
      fireEvent.click(screen.getByRole("tab", { name: /^Drafts/ }));
      expect(selected()).toBe("Drafts");
      expect(screen.getByText("Half built")).toBeTruthy();
      expect(screen.queryByText("Policy helper")).toBeNull();
      expect(archivedCalls).not.toHaveBeenCalled();
    });

    it("says so when a view is empty but the person has other bots", () => {
      renderHome("/assistants?view=drafts");
      expect(screen.getByTestId("drafts-empty")).toBeTruthy();
      cleanup();
      mockList = { chatbots: [draft()], canCreate: true };
      renderHome("/assistants?view=active");
      expect(screen.getByTestId("active-empty")).toBeTruthy();
    });

    it("Archived shows only the removed chatbots, to open and read", () => {
      mockArchived = { chatbots: [old()] };
      renderHome(BOTS);
      fireEvent.click(screen.getByRole("tab", { name: /^Archived/ }));
      expect(selected()).toBe("Archived");
      expect(screen.getByText("Old helper")).toBeTruthy();
      expect(screen.queryByText("Policy helper")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "More for Old helper" }));
      expect(screen.queryByRole("menuitem", { name: "Remove good bot" })).toBeNull();
    });

    it("moves between the views with the arrow keys", () => {
      renderHome(BOTS);
      fireEvent.keyDown(screen.getByRole("tab", { name: /^All/ }), { key: "ArrowRight" });
      expect(selected()).toBe("Live");
      fireEvent.keyDown(screen.getByRole("tab", { name: /^Live/ }), { key: "ArrowLeft" });
      expect(selected()).toBe("All");
    });

    it("keeps the old ?archived=1 link working: it opens on Archived", () => {
      mockArchived = { chatbots: [old()] };
      renderHome("/assistants?archived=1");
      expect(selected()).toBe("Archived");
      expect(screen.getByText("Old helper")).toBeTruthy();
    });

    it("lets an author restore, and gives no menu to someone who does not own it", async () => {
      mockArchived = {
        chatbots: [
          old(),
          bot({
            id: "bot-8",
            name: "Not mine",
            myRole: ChatbotMemberRole.VIEWER,
            archivedAt: "2026-11-10T09:00:00Z",
          }),
        ],
      };
      mockRestore.mockClear();
      renderHome("/assistants?view=archived");
      expect(screen.queryByRole("button", { name: "More for Not mine" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "More for Old helper" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Restore good bot" }));
      await waitFor(() => expect(mockRestore).toHaveBeenCalledWith("bot-9"));
    });

    it("says when nothing has been archived", () => {
      renderHome("/assistants?view=archived");
      expect(screen.getByTestId("archived-empty").textContent).toContain("Nothing archived");
    });

    it("shows one empty state when there are no bots at all", () => {
      mockList = { chatbots: [], canCreate: true };
      renderHome(BOTS);
      expect(screen.getByText("You don't have any good bots yet.")).toBeTruthy();
    });
  });

  describe("Create new bot tab", () => {
    it("shows every template and Start from scratch", () => {
      renderHome();
      fireEvent.click(screen.getByRole("tab", { name: "Create new bot" }));
      expect(screen.getByTestId("builder-create")).toBeTruthy();
      expect(screen.getByTestId("flow-scratch")).toBeTruthy();
    });

    // UX3 Part 2: the new onboarding works on a phone and makes nothing until the first answer.
    it("opens the setup with the pick made, at any width, a phone too", () => {
      setWidth(390);
      renderHome("/assistants?tab=create");
      fireEvent.click(screen.getByTestId("flow-scratch"));
      expect(screen.getByTestId("where").textContent).toBe("/assistants/new?start=scratch&go=1");
      expect(screen.queryByTestId("narrow-note")).toBeNull();
    });

    // FIX-14DEC (UI4): a template shows what it gives before any bot is made.
    it("opens What you get on a template; Use this template starts it, Back makes nothing", () => {
      renderHome("/assistants?tab=create");
      fireEvent.click(screen.getByTestId("flow-template-helpline"));
      const sheet = screen.getByTestId("template-preview");
      expect(within(sheet).getByText("What you get")).toBeTruthy();
      expect(within(sheet).getByText(/Callback requests/)).toBeTruthy();
      expect(within(sheet).getByText("It asks one question at a time.")).toBeTruthy();
      expect(
        within(screen.getByTestId("template-preview-asks"))
          .getAllByRole("listitem")
          .map(li => li.textContent),
      ).toEqual(["Who is this helpline for, in your own words?", "What number can people call?"]);
      // FX15 D-17: the choice comes before the details, not under them.
      expect(
        screen
          .getByTestId("template-preview-use")
          .compareDocumentPosition(screen.getByTestId("template-preview-asks")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Nothing is made yet.
      expect(screen.getByTestId("where").textContent).toBe("/assistants?tab=create");
      fireEvent.click(within(sheet).getByRole("button", { name: "Back to templates" }));
      expect(screen.queryByTestId("template-preview")).toBeNull();
      fireEvent.click(screen.getByTestId("flow-template-helpline"));
      fireEvent.click(screen.getByTestId("template-preview-use"));
      expect(screen.getByTestId("where").textContent).toBe("/assistants/new?start=helpline&go=1");
    });

    it("is the empty state's way in", () => {
      mockList = { chatbots: [], canCreate: true };
      renderHome(BOTS);
      fireEvent.click(screen.getByRole("button", { name: "Make your first good bot" }));
      // Create new bot is the default tab, so it is the bare address.
      expect(screen.getByTestId("where").textContent).toBe("/assistants");
      expect(screen.getByTestId("builder-create")).toBeTruthy();
    });

    it("is hidden, with Credits, from someone who cannot create", () => {
      mockList = { chatbots: [bot(), bot({ id: "bot-2", name: "Second" })], canCreate: false };
      renderHome("/assistants?tab=credits");
      expect(screen.queryByRole("tab", { name: "Create new bot" })).toBeNull();
      expect(screen.queryByRole("tab", { name: "Credits" })).toBeNull();
      expect(screen.getByText("Policy helper")).toBeTruthy();
    });
  });

  it("lets an author remove a chatbot from its menu", async () => {
    mockArchive.mockClear();
    renderHome(BOTS);
    fireEvent.click(screen.getByRole("button", { name: "More for Policy helper" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove good bot" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(mockArchive).toHaveBeenCalledWith("bot-1");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("gives no menu to someone who does not own the chatbot", () => {
    mockList = {
      chatbots: [bot({ myRole: ChatbotMemberRole.EDITOR }), bot({ id: "bot-2", name: "Second" })],
      canCreate: true,
    };
    renderHome(BOTS);
    expect(screen.queryByRole("button", { name: "More for Policy helper" })).toBeNull();
  });

  it("tells a member with nothing to open who to ask", () => {
    mockList = { chatbots: [], canCreate: false };
    renderHome();
    expect(screen.getByText(/Ask your Ally contact/)).toBeTruthy();
  });
});

describe("bots list cards (FIX-14DEC 8)", () => {
  beforeEach(() => setWidth(1440));
  it("a live bot shows Live and its problem, not a done count; people waiting are a badge by it", () => {
    mockSummaries = [
      {
        id: "bot-1",
        done: 8,
        total: 13,
        next: "sources",
        problem: null,
      },
    ] as never;
    mockList = { chatbots: [bot({ waitingForPerson: 1 } as never)], canCreate: true };
    mockArchived = { chatbots: [] };
    renderHome(BOTS);
    expect(screen.queryByTestId("card-progress")).toBeNull();
    const waiting = screen.getByTestId("waiting-bot-1");
    expect(waiting.closest(".ally-list-page__badges")).not.toBeNull();
    mockSummaries = undefined;
  });
});
