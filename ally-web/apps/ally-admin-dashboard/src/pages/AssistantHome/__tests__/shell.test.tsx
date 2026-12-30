import React, { useEffect } from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

import { useWorkspaceShell } from "@components/assistant-workspace";
import { ChatbotMemberRole as R, ChatbotStatus, type Chatbot } from "@types";

/**
 * TE1 UI: with the copilot on, an editor's good bot page is one shell: one header (Try it,
 * Copilot, ···), one menu on the left (Edit your bot's sections, Go live, then More), one section and one
 * side panel. Nothing that was reachable from the tabs becomes unreachable.
 */
const mockBot: Partial<Chatbot> = {
  id: "b1",
  name: "Sunrise",
  status: ChatbotStatus.DRAFT,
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
};
const copilot = vi.hoisted(() => ({ enabled: true }));
const goLiveItems = vi.hoisted(() => ({
  items: [{ item: "safety_terms", done: false, message: "Accept" }] as {
    item: string;
    done: boolean;
    message: string;
  }[],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useGetChatbotQuery: () => ({ data: mockBot, isLoading: false, isError: false, refetch: vi.fn() }),
  useGetAssistantChecklistQuery: () => ({ data: undefined }),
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
  useGetBotPageQuery: () => ({ data: { saved: true } }),
  useGetInboxCountsQuery: () => ({ data: { unread: 2, people: { live: 0 } } }),
  useGetChatbotsQuery: () => ({ data: { chatbots: [mockBot] } }),
  useGetAssistantCopilotThreadQuery: () => ({
    data: copilot.enabled ? { enabled: true } : undefined,
  }),
  useGetAssistantConfigQuery: () => ({ data: undefined }),
  useGetAssistantRulesQuery: () => ({ data: undefined }),
  useGetGoLiveChecklistQuery: () => ({
    data: { ok: false, items: goLiveItems.items },
  }),
}));

vi.mock("../sections/Overview", () => ({ OverviewSection: () => <div>overview</div> }));
// Edit: a stand-in for the workspace that shows what the page's shell hands it.
vi.mock("../sections/Build", () => ({
  BuildSection: () => {
    const shell = useWorkspaceShell();
    const attach = shell?.attach;
    useEffect(() => attach?.(), [attach]);
    return (
      <div data-testid="workspace-stand-in">
        {shell ? `screen=${shell.screen} target=${shell.target} panel=${shell.panel}` : "no shell"}
      </div>
    );
  },
}));
vi.mock("../sections/Conversations", () => ({ ConversationsSection: () => <div>inbox</div> }));
vi.mock("../sections/Channels", () => ({ ChannelsSection: () => <div>share</div> }));
vi.mock("../sections/Knowledge", () => ({ KnowledgeSection: () => <div>knows</div> }));
vi.mock("../sections/Settings", () => ({ SettingsSection: () => <div>settings</div> }));
vi.mock("../sections/History", () => ({ HistorySection: () => <div>history</div> }));
vi.mock("../sections/TestIt", () => ({ TestItSection: () => <div>checkup</div> }));
vi.mock("../ui/useRestoreAssistant", () => ({
  useRestoreAssistant: () => ({ restore: vi.fn(), restoring: false }),
}));
vi.mock("../ChangePanel", () => ({ ChangePanel: () => <div>change-panel</div> }));
vi.mock("../TryIt", () => ({ TryIt: () => <div>try-panel</div> }));
vi.mock("@components/assistant-workspace/HomeCopilotPanel", () => ({
  HomeCopilotPanel: () => <div>home-copilot</div>,
}));

const { AssistantHome } = await import("../AssistantHome");

const Where = () => <p data-testid="where">{useLocation().search}</p>;
const show = (query = "") =>
  render(
    <MemoryRouter initialEntries={[`/assistants/b1${query}`]}>
      <Routes>
        <Route
          path="/assistants/:botId"
          element={
            <>
              <AssistantHome />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const width = { px: 1440 };
beforeEach(() => {
  copilot.enabled = true;
  width.px = 1440;
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => {
      const min = /min-width:\s*(\d+)/.exec(query);
      const max = /max-width:\s*(\d+)/.exec(query);
      // These tests are of the menu | section | one-panel shell; the copilot-first split (from
      // 900px) is its own screen, so it is switched off here.
      if (min && Number(min[1]) === 900) {
        return {
          matches: false,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        };
      }
      return {
        matches: min ? width.px >= Number(min[1]) : max ? width.px <= Number(max[1]) : false,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("AssistantHome as one shell (TE1 UI)", () => {
  it("has four header tabs and one menu: Edit your bot's sections, Go live, then More", () => {
    show("?section=build");
    // FIX-14DEC 2 (UI2): Home, Inbox (with its count), Edit and Settings are tabs in the header.
    const tabs = screen.getByTestId("home-nav");
    expect(tabs).not.toHaveAttribute("hidden");
    expect(
      within(tabs)
        .getAllByRole("button")
        .map(b => b.textContent),
    ).toEqual(["Home", "Inbox2", "Edit", "Settings"]);
    expect(within(tabs).getByTestId("unread-count")).toHaveTextContent("2");
    expect(within(tabs).getByText("Edit")).toHaveAttribute("aria-current", "page");
    const menu = screen.getByTestId("home-menu");
    expect(within(menu).getByTestId("setup-navigator")).toBeInTheDocument();
    expect(within(menu).getByTestId("nav-goLive")).toBeInTheDocument();
    // The rest stay under More; the tabs' pages aren't repeated there.
    for (const id of ["checkup", "channels", "knowledge", "history"]) {
      expect(within(menu).getByTestId(`menu-${id}`)).toBeInTheDocument();
    }
    for (const id of ["overview", "conversations", "settings", "build"]) {
      expect(within(menu).queryByTestId(`menu-${id}`)).toBeNull();
    }
  });

  it("opens a setup section in the address and hands it to the workspace", () => {
    show("?section=build");
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("screen=about");
    fireEvent.click(screen.getByTestId("nav-answers"));
    expect(screen.getByTestId("where")).toHaveTextContent("section=build&screen=answers");
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("screen=answers");
  });

  it("Go live opens Before you go live, in Safety and privacy", () => {
    show("?section=overview");
    fireEvent.click(screen.getByTestId("nav-goLive"));
    expect(screen.getByTestId("where")).toHaveTextContent("screen=safety_privacy");
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("target=goLive");
  });

  it("Go live opens Before you go live even when another section needs you first (RX1 E3)", () => {
    goLiveItems.items = [
      { item: "human_contact", done: false, message: "Add a way to reach a person" },
      { item: "safety_terms", done: false, message: "Accept" },
    ];
    try {
      show("?section=overview");
      fireEvent.click(screen.getByTestId("nav-goLive"));
      // Never a silent jump to Actions: the list that says what is left, and where, opens.
      expect(screen.getByTestId("where")).toHaveTextContent("screen=safety_privacy");
      expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("target=goLive");
    } finally {
      goLiveItems.items = [{ item: "safety_terms", done: false, message: "Accept" }];
    }
  });

  it("More's pages and the header's tabs open the page's own sections", () => {
    show("?section=build");
    fireEvent.click(screen.getByTestId("menu-channels"));
    expect(screen.getByText("share")).toBeInTheDocument();
    expect(screen.getByTestId("menu-channels")).toHaveAttribute("aria-current", "page");
    fireEvent.click(within(screen.getByTestId("home-nav")).getByText("Inbox"));
    expect(screen.getByText("inbox")).toBeInTheDocument();
  });

  it("on Edit the header's Try it and Copilot open the workspace's one panel", () => {
    show("?section=build");
    fireEvent.click(screen.getByTestId("header-copilot"));
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("panel=copilot");
    expect(screen.queryByText("home-copilot")).toBeNull();
    fireEvent.click(screen.getByTestId("header-try"));
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("panel=try");
    expect(screen.queryByText("try-panel")).toBeNull();
    // A second press closes it.
    fireEvent.click(screen.getByTestId("header-try"));
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("panel=null");
  });

  it("elsewhere the header's Copilot opens the page's copilot panel", () => {
    show("?section=overview");
    fireEvent.click(screen.getByTestId("header-copilot"));
    expect(screen.getByText("home-copilot")).toBeInTheDocument();
  });

  it("History is in the ··· menu", () => {
    show("?section=build");
    fireEvent.click(screen.getByRole("button", { name: "More for Sunrise" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "History" }));
    expect(screen.getByText("history")).toBeInTheDocument();
  });

  it("on a phone the menu is one Section picker", () => {
    width.px = 390;
    show("?section=build&screen=answers");
    expect(screen.queryByTestId("setup-navigator")).toBeNull();
    expect(screen.getByTestId("home-menu-picker")).toBeInTheDocument();
  });

  it("heads the setup group Edit your bot (TE1 UI, 11 Dec)", () => {
    show("?section=overview");
    const menu = screen.getByTestId("home-menu");
    expect(within(menu).getByText("Edit your bot")).toBeInTheDocument();
    expect(within(menu).queryByText("Setup")).toBeNull();
  });

  it("the header's Edit tab opens the setup (no second Edit button beside Try it)", () => {
    show("?section=conversations");
    expect(screen.queryByTestId("header-edit")).toBeNull();
    fireEvent.click(within(screen.getByTestId("home-nav")).getByText("Edit"));
    expect(screen.getByTestId("where")).toHaveTextContent("section=build");
    expect(screen.getByTestId("workspace-stand-in")).toBeInTheDocument();
  });

  it("What it can send, right after What it knows, opens the media part and marks itself", () => {
    show("?section=overview");
    const menu = screen.getByTestId("home-menu");
    const items = within(menu)
      .getAllByRole("button")
      .map(b => b.getAttribute("data-testid"));
    expect(items.indexOf("menu-knowledge-media")).toBe(items.indexOf("menu-knowledge") + 1);
    const media = within(menu).getByTestId("menu-knowledge-media");
    expect(media).toHaveTextContent("What it can send");
    fireEvent.click(media);
    expect(screen.getByTestId("where")).toHaveTextContent("section=knowledge&part=media");
    expect(screen.getByTestId("assistant-home")).toHaveAttribute("data-part", "media");
    expect(within(menu).getByTestId("menu-knowledge-media")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(menu).getByTestId("menu-knowledge")).not.toHaveAttribute("aria-current");
    // What it knows itself marks What it knows, not What it can send.
    fireEvent.click(within(menu).getByTestId("menu-knowledge"));
    expect(within(menu).getByTestId("menu-knowledge")).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByTestId("menu-knowledge-media")).not.toHaveAttribute("aria-current");
  });

  it("on a phone the picker offers What it can send too", () => {
    width.px = 390;
    show("?section=knowledge&part=media");
    const picker = screen.getByTestId("home-menu-picker");
    expect(within(picker).getByRole("combobox")).toHaveValue("What it can send");
  });

  it("with the copilot switch off, the tabs stay and there is no menu", () => {
    copilot.enabled = false;
    show("?section=build");
    expect(screen.getByTestId("home-nav")).not.toHaveAttribute("hidden");
    expect(screen.queryByTestId("home-menu")).toBeNull();
    expect(screen.getByTestId("workspace-stand-in")).toHaveTextContent("no shell");
    // The tabs already hold Edit: no second one in the header.
    expect(screen.queryByTestId("header-edit")).toBeNull();
  });
});

describe("the Inbox on a wide screen (FIX-14DEC 1)", () => {
  const split = { on: true };
  beforeEach(() => {
    split.on = true;
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => {
        const min = /min-width:\s*(\d+)/.exec(query);
        const max = /max-width:\s*(\d+)/.exec(query);
        return {
          matches: min ? 1440 >= Number(min[1]) : max ? 1440 <= Number(max[1]) : false,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        };
      }),
    );
  });

  it("gets the page beside the menu, not a slot between the Copilot and the preview", () => {
    show("?section=conversations");
    expect(screen.getByText("inbox")).toBeInTheDocument();
    expect(screen.queryByTestId("workspace-stand-in")).not.toBeInTheDocument();
    expect(screen.getByTestId("nav-about")).toBeInTheDocument();
  });

  it("Edit keeps the split workspace; Home gets the page like the Inbox (FIX-14DEC 2)", () => {
    show("?section=build");
    expect(screen.getByTestId("workspace-stand-in")).toBeInTheDocument();
  });

  // FIX-14DEC 12 (UI5): the middle is never empty.
  // FX15 F8: two columns, never three. One button: Settings opens in the Copilot's place, and
  // "Back to Copilot" brings it back (it replaced Hide Copilot and Hide settings).
  it("Show settings puts Settings in the Copilot's place, and Back to Copilot brings it back", () => {
    show("?section=build");
    expect(screen.queryByTestId("header-copilot")).toBeNull();
    const settings = screen.getByTestId("header-form");
    expect(settings).toHaveAttribute("aria-expanded", "false");
    expect(settings).toHaveTextContent("Show settings");
    fireEvent.click(settings);
    expect(settings).toHaveAttribute("aria-expanded", "true");
    expect(settings).toHaveTextContent("Back to Copilot");
    fireEvent.click(settings);
    expect(settings).toHaveAttribute("aria-expanded", "false");
  });

  // FIX-14DEC 11: a live bot opens on Home, where people waiting are; a draft on the Copilot.
  it("a live bot opens on Home, a draft on Edit", () => {
    const view = show();
    expect(screen.getByTestId("workspace-stand-in")).toBeInTheDocument();
    view.unmount();
    mockBot.status = ChatbotStatus.LIVE;
    try {
      show();
      expect(screen.getByText("overview")).toBeInTheDocument();
      expect(screen.queryByTestId("workspace-stand-in")).not.toBeInTheDocument();
    } finally {
      mockBot.status = ChatbotStatus.DRAFT;
    }
  });

  it("Home shows on its tab even when the workspace's form is hidden", () => {
    show("?section=overview");
    expect(screen.getByText("overview")).toBeInTheDocument();
    expect(screen.queryByTestId("workspace-stand-in")).not.toBeInTheDocument();
  });
});
