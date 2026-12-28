import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { ChatbotMemberRole as R, ChatbotStatus, type Chatbot } from "@types";

let mockBot: Partial<Chatbot>;
let mockCounts: { unread: number; people?: { live: number } } | undefined;

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useGetChatbotQuery: () => ({ data: mockBot, isLoading: false, isError: false, refetch: vi.fn() }),
  useGetAssistantChecklistQuery: () => ({ data: undefined }),
  // UX3 (U10): the header of a live assistant reads its pending changes.
  useGetChatbotWorkingCopyQuery: () => ({ data: undefined }),
  useGetPendingChangesQuery: () => ({ data: undefined }),
  useApplyWorkingCopyMutation: () => [vi.fn(), { isLoading: false }],
  // FX21 TA-4: the header's Publish changes reads the held settings too.
  useGetAssistantWaitingChangesQuery: () => ({ data: [] }),
  useApplyAssistantWaitingChangesMutation: () => [vi.fn(), { isLoading: false }],
  useGetAssistantAnswersQuery: () => ({ data: undefined }),
  useGetAssistantHomeQuery: () => ({
    data: { canEdit: true, fields: {}, safety: {} },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetBotPageQuery: () => ({ data: undefined }),
  useGetInboxCountsQuery: () => ({ data: mockCounts }),
  useGetChatbotsQuery: () => ({ data: { chatbots: [mockBot] } }),
  // Book plan P6: the saved copilot is off here, so the old Change panel stays.
  useGetAssistantCopilotThreadQuery: () => ({ data: undefined }),
}));

// Each section is its own suite; here they are labelled stubs, so the test sees only the frame.
const stub = (name: string) => () => <div>{`stub:${name}`}</div>;
vi.mock("../sections/Overview", () => ({ OverviewSection: stub("overview") }));
vi.mock("../sections/Build", () => ({ BuildSection: stub("build") }));
vi.mock("../sections/TestIt", () => ({ TestItSection: stub("checkup") }));
vi.mock("../sections/History", () => ({ HistorySection: stub("history") }));
vi.mock("../sections/Conversations", () => ({ ConversationsSection: stub("conversations") }));
vi.mock("../sections/Channels", () => ({ ChannelsSection: stub("channels") }));
vi.mock("../sections/Knowledge", () => ({
  KnowledgeSection: ({ part }: { part: string }) => <div>{`stub:knowledge:${part}`}</div>,
}));
vi.mock("../sections/Settings", () => ({ SettingsSection: stub("settings") }));
vi.mock("../ui/useRestoreAssistant", () => ({
  useRestoreAssistant: () => ({ restore: vi.fn(), restoring: false }),
}));
vi.mock("../ChangePanel", () => ({ ChangePanel: stub("change") }));
vi.mock("../TryIt", () => ({ TryIt: stub("try") }));

const { AssistantHome } = await import("../AssistantHome");

const bot = (over: Partial<Chatbot> = {}): Partial<Chatbot> => ({
  id: "b1",
  name: "Sunrise",
  status: ChatbotStatus.LIVE,
  myRole: R.OWNER,
  connectors: [],
  persona: {},
  stats: {
    messages: 0,
    people: 0,
    answered: 0,
    declined: 0,
    openUnanswered: 0,
    lastMessageAt: null,
  },
  ...over,
});

const show = (query = "") =>
  render(
    <MemoryRouter initialEntries={[`/assistants/b1${query}`]}>
      <Routes>
        <Route path="/assistants/:botId" element={<AssistantHome />} />
      </Routes>
    </MemoryRouter>,
  );

describe("AssistantHome sections", () => {
  beforeEach(() => {
    mockBot = bot();
  });

  it("shows eight sections in order", () => {
    show();
    const labels = [...screen.getByTestId("home-nav").querySelectorAll("button")].map(b =>
      b.textContent?.trim(),
    );
    // UX2: the glossary's words.
    expect(labels).toEqual([
      "Home",
      "Edit",
      "Test it",
      "Inbox",
      "Share",
      "What it knows",
      "History",
      "Other settings",
    ]);
  });

  it("opens Overview by default", () => {
    show();
    expect(screen.getByText("stub:overview")).toBeTruthy();
  });

  it.each([
    ["?section=settings", "stub:settings"],
    ["?section=channels", "stub:channels"],
    ["?section=build&part=checkup", "stub:checkup"],
    ["?section=history", "stub:history"],
    ["?section=knowledge&part=lists", "stub:knowledge:lists"],
    // MM1: What it can send keeps its own part, not What it learned.
    ["?section=knowledge&part=media", "stub:knowledge:media"],
    // The ten old sections, and the classic tabs, still land somewhere.
    ["?section=share", "stub:channels"],
    ["?section=page", "stub:channels"],
    ["?section=how", "stub:settings"],
    ["?section=safety", "stub:settings"],
    ["?section=personality", "stub:build"],
    ["?section=checkup", "stub:checkup"],
    ["?section=knows", "stub:knowledge:knows"],
    ["?section=lists", "stub:knowledge:lists"],
    ["?section=lists&tool=memory", "stub:settings"],
    ["?section=lists&tool=pages", "stub:channels"],
    ["?tab=persona", "stub:build"],
    ["?tab=settings&section=people", "stub:settings"],
    ["?tab=conversations", "stub:conversations"],
  ])("old and new links resolve: %s", (query, text) => {
    show(query);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("marks the section on the page so Build can use the full width", () => {
    const { container } = show("?section=build");
    expect(container.querySelector('.ally-home[data-section="build"]')).toBeTruthy();
    expect(container.querySelector(".ally-home__panel")).toBeNull();
  });

  it("moves between sections and keeps the part in the address", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Other settings" }));
    expect(screen.getByText("stub:settings")).toBeTruthy();
  });

  it("shows unread chats and a live dot on the Inbox tab (UX2 §6)", () => {
    mockBot = bot();
    mockCounts = { unread: 3, people: { live: 2 } };
    show();
    expect(screen.getByTestId("unread-count").textContent).toBe("3");
    expect(screen.getByRole("img", { name: "2 chatting now" })).toBeTruthy();
    mockCounts = undefined;
  });

  it("shows no live dot when nobody is chatting", () => {
    mockBot = bot();
    mockCounts = { unread: 0, people: { live: 0 } };
    show();
    expect(screen.queryByTestId("unread-count")).toBeNull();
    expect(screen.queryByTestId("live-dot")).toBeNull();
    mockCounts = undefined;
  });

  it("shows the waiting count on Conversations", () => {
    mockBot = bot({ waitingForPerson: 4 });
    show();
    expect(screen.getByTestId("waiting-count").textContent).toBe("4");
  });

  describe("a Responder-only member", () => {
    beforeEach(() => {
      mockBot = bot({ myRole: R.RESPONDER, myRoles: [R.RESPONDER] });
    });

    it("sees only Conversations, whatever the link asks for", () => {
      for (const query of ["", "?section=settings", "?section=lists&tool=memory", "?tab=test"]) {
        const { unmount } = show(query);
        expect(screen.getByText("stub:conversations")).toBeTruthy();
        for (const other of ["overview", "settings", "channels", "build", "knowledge"]) {
          expect(screen.queryByText(new RegExp(`^stub:${other}`))).toBeNull();
        }
        unmount();
      }
    });

    it("has no section list, and none of the build controls", () => {
      show();
      expect(screen.getByTestId("home-nav").hasAttribute("hidden")).toBe(true);
      expect(screen.queryByRole("button", { name: "Try it" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Change your assistant" })).toBeNull();
    });
  });

  it("a Responder who also edits sees the whole home", () => {
    mockBot = bot({ myRole: R.EDITOR, myRoles: [R.RESPONDER, R.EDITOR] });
    show("?section=settings");
    expect(screen.getByText("stub:settings")).toBeTruthy();
    expect(screen.getByTestId("home-nav").hasAttribute("hidden")).toBe(false);
  });
});
