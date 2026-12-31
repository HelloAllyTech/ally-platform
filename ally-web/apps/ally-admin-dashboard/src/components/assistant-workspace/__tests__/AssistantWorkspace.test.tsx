import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@ally-ui-mono/design-system";

import { AssistantWorkspace, canResumeInterview, essentialsFrom } from "../AssistantWorkspace";
import { SECTION_SCREENS } from "../sections";
import { WorkspaceShellContext } from "../shell";

import type { WorkspaceShell } from "../shell";

/** A library tab switches on mouse-down (what Radix listens for), not on click. */
const pickTab = (name: string | RegExp) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

const state = vi.hoisted(() => ({
  history: [] as Record<string, unknown>[],
  undo: (() => ({ unwrap: async () => ({}) })) as unknown as (...a: unknown[]) => unknown,
}));
const undoSpy = vi.hoisted(() => ({ calls: [] as unknown[] }));
const kb = vi.hoisted(() => ({
  enabled: false,
  loading: false,
  requests: [] as unknown[],
}));

const dispatched = vi.hoisted(() => ({ actions: [] as unknown[] }));
const copilotProps = vi.hoisted(() => ({ onOpenStep: null as null | ((item: string) => void) }));
const cfg = vi.hoisted(() => ({
  groups: undefined as undefined | { id: string; label: string; question: string }[],
}));
vi.mock("react-redux", () => ({
  useSelector: () => 7,
  useDispatch: () => (action: unknown) => dispatched.actions.push(action),
}));
vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));
vi.mock("@components/assistant-copilot", () => ({
  AssistantCopilotPanel: ({
    request,
    onOpenStep,
  }: {
    request?: unknown;
    onOpenStep?: (item: string) => void;
  }) => {
    if (request) kb.requests.push(request);
    copilotProps.onOpenStep = onOpenStep ?? null;
    return <textarea aria-label="copilot message" />;
  },
}));
vi.mock("@components/knowledge-book", () => ({
  WORKING_POLL_MS: 3000,
  isBusy: () => false,
  useKnowledgeBookEnabled: () => ({ enabled: kb.enabled, loading: kb.loading, off: !kb.enabled }),
  copilotRequestFor: (chunk: { id: string }, ask: string) => ({
    id: `${chunk.id}:${ask}`,
    message: "m",
    context: { screen: "knowledge", passageId: chunk.id, ask },
  }),
  KnowledgeBook: ({
    onAskCopilot,
  }: {
    onAskCopilot?: (chunk: { id: string }, ask: string) => void;
  }) => (
    <div data-testid="knowledge-book">
      {onAskCopilot && (
        <button type="button" onClick={() => onAskCopilot({ id: "p-1" }, "misplaced")}>
          Doesn’t belong here
        </button>
      )}
    </div>
  ),
  WorkingIndicator: () => <p>Organising into chapters</p>,
}));
// The wired section screens have their own tests; here they are stubs.
vi.mock("../sections/ExactAnswersScreen", () => ({
  ExactAnswersScreen: () => <div data-testid="exact-answers-screen" />,
}));
vi.mock("../sections/GapsScreen", () => ({
  GapsScreen: () => <div data-testid="gaps-screen" />,
}));

vi.mock("@api", () => {
  // `leverGroup` as the server sends it (Good Bots phase 2); undefined, as an older server's.
  const field = (name: string, value: unknown, group = "personality", leverGroup?: string) => ({
    name,
    label: name === "introduction" ? "Greeting" : name,
    group,
    leverGroup,
    value,
    version: `v-${name}`,
    staged: false,
    confirm: false,
    role: "build",
    readOnly: null,
    costRaising: false,
    affectsAnswers: true,
    hint: null,
  });
  return {
    invalidateKnowledgeBook: (id: string) => ({ type: "invalidate-book", id }),
    // Book plan P5: the essentials come from the server's interview state.
    useGetAssistantInterviewQuery: () => ({
      data: {
        enabled: true,
        state: {
          started: false,
          essentials: [
            { id: "purpose", label: "What it is for", done: true },
            { id: "audience", label: "Who it serves", done: true },
            { id: "name", label: "Name", done: true },
            { id: "language", label: "Language", done: true },
            { id: "knowledge", label: "Something it knows", done: false },
          ],
        },
      },
      refetch: () => undefined,
    }),
    useGetAssistantConfigQuery: () => ({
      data: {
        chatbotId: "bot",
        live: false,
        costLocked: false,
        isAuthor: true,
        groups: cfg.groups,
        fields: [
          field("name", "Saathi", "personality", "about"),
          field("introduction", "Hi", "personality", "about"),
          // The registry filed these elsewhere; the lever that owns each one decides.
          field("purposeNote", "Help volunteers", "personality", "answers"),
          field("languages", ["en"], "answering", "about"),
          field("audienceAge", null, "safety", "safety_privacy"),
          field("exactAnswers", [], "knowledge", "knowledge"),
          field("busyText", "Busy", "channels", "channels"),
          // From a server that sends no lever group: its older group decides.
          field("timeZone", "Asia/Kolkata", "settings"),
        ],
      },
      isLoading: false,
      refetch: () => undefined,
    }),
    useSaveAssistantConfigFieldMutation: () => [vi.fn()],
    useSetAssistantCostLockMutation: () => [vi.fn(), { isLoading: false }],
    // TE1: Ally's switch is off (the rules, prompt and check routes are 404).
    useGetAssistantRulesQuery: () => ({ data: undefined, isError: true, error: { status: 404 } }),
    useGetAssistantPromptQuery: () => ({ data: undefined, isError: true, error: { status: 404 } }),
    useGetAssistantPlanQuery: () => ({ data: undefined }),
    useCheckAssistantInstructionMutation: () => [
      () => ({ unwrap: () => Promise.reject({ status: 404 }) }),
    ],
    useSetAssistantRuleOnMutation: () => [vi.fn(), { isLoading: false }],
    useGetUserListsQuery: () => ({ data: [] }),
    useGetAssistantWaitingChangesQuery: () => ({ data: [], refetch: () => undefined }),
    useGetGoLiveChecklistQuery: () => ({
      data: { items: [{ item: "safety_terms", done: false, message: "Accept" }] },
    }),
    useGetAssistantChangeHistoryQuery: () => ({
      data: state.history,
      refetch: () => undefined,
    }),
    useUndoAssistantChangeMutation: () => [
      (arg: unknown) => {
        undoSpy.calls.push(arg);
        return { unwrap: async () => ({}) };
      },
      { isLoading: false },
    ],
    useGetBookSourcesQuery: () => ({ data: { sources: [] } }),
    useApplyAssistantWaitingChangesMutation: () => [vi.fn(), { isLoading: false }],
    useDiscardAssistantWaitingChangeMutation: () => [vi.fn(), { isLoading: false }],
    useRestoreAssistantChangeMutation: () => [vi.fn(), { isLoading: false }],
    useGetChatbotDocumentsQuery: () => ({
      data: [{ id: "d", title: "Handbook.pdf", status: "processing", archived: false }],
    }),
  };
});

const media = { matches: true, byQuery: null as null | ((query: string) => boolean) };
beforeEach(() => {
  media.matches = true;
  media.byQuery = null;
  state.history = [];
  undoSpy.calls = [];
  kb.enabled = false;
  kb.loading = false;
  kb.requests = [];
  dispatched.actions = [];
  copilotProps.onOpenStep = null;
  cfg.groups = undefined;
  window.localStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      get matches() {
        return media.byQuery ? media.byQuery(query) : media.matches;
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

const show = () =>
  render(
    <AssistantWorkspace
      chatbotId="bot"
      canEdit
      live={false}
      testPane={<p>test pane</p>}
      knowledge={<p>sources</p>}
      todoCount={3}
      hasSources
      askTest={() => true}
      onConfigChanged={() => undefined}
    />,
    { wrapper: ToastProvider },
  );

/** In the menu layout (a narrower window) the Setup menu belongs to Edit by hand: switch first. */
const byHand = () => pickTab("Edit by hand");

describe("AssistantWorkspace (book plan P6, OX1 shell)", () => {
  it("starts with the copilot and the test open, and the form hidden (Good Bots phase 3)", () => {
    show();
    expect(screen.getByTestId("pane-copilot").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("pane-test").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("pane-form").getAttribute("aria-pressed")).toBe("false");
    // The form pane (the setup navigator and its section) stays mounted, hidden.
    expect(screen.getByTestId("form-pane").closest("[hidden]")).not.toBeNull();
    expect(screen.getByTestId("setup-navigator")).toBeTruthy();
    expect(screen.queryByTestId("form-strip")).toBeNull();
  });

  it("keeps at least one pane open (Good Bots phase 3)", () => {
    show();
    fireEvent.click(screen.getByTestId("pane-test"));
    expect(screen.getByTestId("pane-test").getAttribute("aria-pressed")).toBe("false");
    // The copilot is now the only open pane: its toggle can't hide it.
    expect((screen.getByTestId("pane-copilot") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("pane-form"));
    expect(screen.getByTestId("form-pane").closest("[hidden]")).toBeNull();
    expect((screen.getByTestId("pane-copilot") as HTMLButtonElement).disabled).toBe(false);
  });

  it("a section in the navigator opens Edit by hand with that group's fields only", () => {
    show();
    fireEvent.click(screen.getByTestId("nav-about"));
    // Asking for a section opens the form pane beside the copilot.
    expect(screen.getByTestId("pane-form").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("pane-copilot").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("nav-about").getAttribute("aria-current")).toBe("page");
    const form = screen.getByTestId("registry-form");
    expect(form.textContent).toContain("Greeting");
    // Grouped by the lever that owns each field, not the registry's older group.
    expect(form.textContent).toContain("languages");
    expect(form.textContent).not.toContain("purposeNote");
    expect(form.querySelector("nav")).toBeNull();
    // The group's name heads it, with the one question it answers under it.
    expect(screen.getByRole("heading", { level: 2, name: "About the bot" })).toBeTruthy();
    expect(screen.getByText("Who is it, and who is it for?")).toBeTruthy();
    // Its toggle hides the form again.
    fireEvent.click(screen.getByTestId("pane-form"));
    expect(screen.getByTestId("form-pane").closest("[hidden]")).not.toBeNull();
  });

  it("shows the Working indicator while a document is read", () => {
    show();
    expect(screen.getByText(/Reading Handbook\.pdf/)).toBeTruthy();
  });

  it("gives a phone bottom tabs Setup · Copilot · Test, on the copilot", () => {
    media.matches = false;
    show();
    expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual([
      "Setup",
      "Copilot",
      "Test",
    ]);
    expect(screen.getByRole("tabpanel", { name: "Copilot" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Setup" }));
    fireEvent.click(screen.getByTestId("nav-safety_privacy"));
    expect(screen.getByRole("tabpanel", { name: "Setup" })).toBeTruthy();
    expect(screen.getByTestId("edit-by-hand").getAttribute("data-section")).toBe("safety_privacy");
  });

  it("toasts a change made elsewhere with Undo and notes it in the test pane", () => {
    const { rerender } = show();
    state.history = [
      {
        id: "e9",
        at: "2026-11-29T10:00:00Z",
        area: "setting",
        origin: "copilot",
        actor: "copilot",
        who: null,
        field: "introduction",
        label: "Greeting",
        before: "Hi",
        after: "Hello",
        summary: "Greeting updated",
        state: "live",
        badge: null,
        undone: false,
        action: "undo",
      },
    ];
    act(() => {
      rerender(
        <AssistantWorkspace
          chatbotId="bot"
          canEdit
          live={false}
          testPane={<p>test pane</p>}
          todoCount={3}
          hasSources
          askTest={() => true}
          onConfigChanged={() => undefined}
        />,
      );
    });
    // The library toast, in its viewport, with the Undo button.
    expect(screen.getAllByText("Greeting updated.").length).toBeGreaterThan(0);
    expect(screen.getByTestId("preview-note").textContent).toContain("Greeting updated");
    // RX1 E5: a sentence, not a label: never in an all-capitals badge.
    expect(screen.getByTestId("preview-note").querySelector(".ally-badge")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undoSpy.calls).toEqual([{ chatbotId: "bot", eventId: "e9" }]);
  });
});

describe("AssistantWorkspace with the knowledge book (P3 in P6)", () => {
  const openForm = () => fireEvent.click(screen.getByTestId("nav-knowledge"));

  it("without the book: the caller's sources list in the knowledge slot and the old indicator", () => {
    show();
    openForm();
    const slot = screen.getByTestId("workspace-knowledge-slot");
    expect(slot.textContent).toBe("sources");
    expect(screen.queryByTestId("workspace-book-working")).toBeNull();
  });

  it("with the book on: the book replaces the sources list and the header uses its steps", () => {
    kb.enabled = true;
    show();
    openForm();
    const slot = screen.getByTestId("workspace-knowledge-slot");
    expect(slot.querySelector("[data-testid=knowledge-book]")).toBeTruthy();
    expect(slot.textContent).not.toContain("sources");
    expect(screen.getByTestId("workspace-book-working").textContent).toContain(
      "Organising into chapters",
    );
    expect(screen.queryByText(/Reading Handbook\.pdf/)).toBeNull();
  });

  it("while the flag is not known yet: neither the book nor the old list flashes", () => {
    kb.loading = true;
    show();
    openForm();
    expect(screen.queryByTestId("workspace-knowledge-slot")).toBeNull();
  });

  it("a passage's Doesn’t belong here hands the copilot the passage", () => {
    kb.enabled = true;
    show();
    openForm();
    fireEvent.click(screen.getByRole("button", { name: "Doesn’t belong here" }));
    expect(kb.requests.at(-1)).toMatchObject({
      context: { screen: "knowledge", passageId: "p-1", ask: "misplaced" },
    });
  });
});

describe("AssistantWorkspace polish (book P8)", () => {
  const knowledgeRow = {
    id: "k1",
    at: "2026-11-29T10:00:00Z",
    area: "knowledge",
    origin: "upload",
    actor: "system",
    who: null,
    field: "knowledge.source_chaptered",
    label: "Source",
    before: null,
    after: null,
    summary: "Sorted “Guide” into chapters",
    state: "live",
    badge: "live_now",
    undone: false,
    action: null,
  };

  it("fills the window below where it starts, never shorter than its minimum", () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ top: 120 } as DOMRect);
    vi.stubGlobal("innerHeight", 900);
    show();
    expect(screen.getByTestId("assistant-workspace").style.height).toBe(`${900 - 120 - 16}px`);
    rect.mockRestore();
  });

  it("the drawer's title follows its tab: History, not Waiting to go live", () => {
    render(
      <AssistantWorkspace
        chatbotId="bot"
        canEdit
        live
        testPane={<p>test pane</p>}
        todoCount={0}
        hasSources
        askTest={() => true}
        onConfigChanged={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("open-waiting"));
    const drawer = screen.getByTestId("workspace-drawer");
    expect(drawer.querySelector("h2")?.textContent).toBe("Waiting to go live");
    pickTab("History");
    expect(drawer.querySelector("h2")?.textContent).toBe("History");
    expect(screen.getByTestId("open-history").getAttribute("aria-pressed")).toBe("true");
  });

  it("has no History or Waiting buttons where the home carries them as a tab", () => {
    render(
      <AssistantWorkspace
        chatbotId="bot"
        canEdit
        live
        changeCentre={false}
        testPane={<p>test pane</p>}
        todoCount={0}
        hasSources
        askTest={() => true}
        onConfigChanged={() => undefined}
      />,
    );
    expect(screen.queryByTestId("open-history")).toBeNull();
    expect(screen.queryByTestId("open-waiting")).toBeNull();
  });

  it("a knowledge change from elsewhere makes the book and its Working indicator read again", () => {
    const { rerender } = show();
    expect(dispatched.actions).toEqual([]);
    state.history = [knowledgeRow];
    act(() => {
      rerender(
        <AssistantWorkspace
          chatbotId="bot"
          canEdit
          live={false}
          testPane={<p>test pane</p>}
          todoCount={3}
          hasSources
          askTest={() => true}
          onConfigChanged={() => undefined}
        />,
      );
    });
    expect(dispatched.actions).toContainEqual({ type: "invalidate-book", id: "bot" });
  });
});

describe("AssistantWorkspace shell (OX1 §1)", () => {
  it("at 1280 the navigator is a menu button that opens it", () => {
    media.byQuery = q => !q.includes("1360");
    show();
    expect(screen.queryByTestId("setup-navigator")).toBeNull();
    // No menu button on the copilot's screen; it comes with Edit by hand.
    expect(screen.queryByRole("button", { name: "Open setup menu" })).toBeNull();
    byHand();
    fireEvent.click(screen.getByRole("button", { name: "Open setup menu" }));
    expect(screen.getByTestId("setup-menu")).toBeTruthy();
    fireEvent.click(screen.getByTestId("nav-channels"));
    expect(screen.queryByTestId("setup-menu")).toBeNull();
    expect(screen.getByTestId("edit-by-hand").getAttribute("data-section")).toBe("channels");
  });

  it("Hide setup folds the navigator to icons and remembers it for this person", () => {
    show();
    fireEvent.click(screen.getByTestId("pane-form"));
    fireEvent.click(screen.getByRole("button", { name: "Hide setup" }));
    expect(window.localStorage.getItem("ally.workspace.nav.7")).toBe("1");
    expect(screen.getByRole("button", { name: "Show setup" })).toBeTruthy();
  });

  it("a section with its own screen shows it; exact answers opens its own screen", () => {
    show();
    fireEvent.click(screen.getByTestId("nav-exactAnswers"));
    expect(screen.getByTestId("exact-answers-screen")).toBeTruthy();
    expect(screen.queryByTestId("registry-form")).toBeNull();
    const own = SECTION_SCREENS.answers;
    SECTION_SCREENS.answers = ({ chatbotId }) => <p data-testid="own-screen">{chatbotId}</p>;
    try {
      fireEvent.click(screen.getByTestId("nav-answers"));
      expect(screen.getByTestId("own-screen").textContent).toBe("bot");
      expect(screen.queryByTestId("registry-form")).toBeNull();
    } finally {
      SECTION_SCREENS.answers = own;
    }
  });

  it("Safety and privacy carries Before you go live", () => {
    render(
      <AssistantWorkspace
        chatbotId="bot"
        canEdit
        live={false}
        testPane={<p>test pane</p>}
        goLive={<p data-testid="go-live">go live</p>}
        todoCount={3}
        hasSources
        askTest={() => true}
        onConfigChanged={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("nav-about"));
    expect(screen.queryByTestId("go-live")).toBeNull();
    fireEvent.click(screen.getByTestId("nav-safety_privacy"));
    expect(screen.getByTestId("go-live")).toBeTruthy();
  });
});

describe("AssistantWorkspace in the eight groups (Good Bots phase 2)", () => {
  it("leaves a group with nothing to show out of the navigator", () => {
    show();
    // No field of Conversations or Actions is offered in this good bot.
    expect(screen.queryByTestId("nav-conversations")).toBeNull();
    expect(screen.queryByTestId("nav-actions")).toBeNull();
    // Knowledge has its slot, and Running it the Author's cost lock, beside their fields.
    expect(screen.getByTestId("nav-knowledge")).toBeTruthy();
    expect(screen.getByTestId("nav-running")).toBeTruthy();
    expect(screen.getByTestId("nav-exactAnswers")).toBeTruthy();
  });

  it("files a field from a server without lever groups by its older group", () => {
    show();
    fireEvent.click(screen.getByTestId("nav-running"));
    const form = screen.getByTestId("registry-form");
    expect(form.textContent).toContain("timeZone");
    expect(form.textContent).toContain("Only Authors change cost settings");
  });

  it("uses the group names and questions the settings carry", () => {
    cfg.groups = [
      { id: "about", label: "The bot", question: "Who is it?" },
      { id: "knowledge", label: "What it knows", question: "What does it know?" },
    ];
    show();
    expect(screen.getByTestId("nav-about").textContent).toContain("The bot");
    fireEvent.click(screen.getByTestId("nav-about"));
    expect(screen.getByRole("heading", { level: 2, name: "The bot" })).toBeTruthy();
    expect(screen.getByText("Who is it?")).toBeTruthy();
  });

  it("Before you go live opens the first group that needs you", () => {
    show();
    act(() => copilotProps.onOpenStep?.("safety_terms"));
    expect(screen.getByTestId("edit-by-hand").getAttribute("data-section")).toBe("safety_privacy");
  });
});

describe("essentialsFrom", () => {
  it("takes the essentials, labels and order from the server's interview state", () => {
    expect(essentialsFrom(null)).toEqual([]);
    expect(
      essentialsFrom({
        essentials: [
          {
            id: "name",
            label: "Name",
            stage: "essentials",
            done: true,
            later: false,
            skipped: false,
          },
        ],
      } as never),
    ).toEqual([{ id: "name", label: "Name", done: true }]);
  });
});

describe("AssistantWorkspace in a good bot's page shell (TE1 UI)", () => {
  const shellOf = (over: Partial<WorkspaceShell> = {}): WorkspaceShell => ({
    screen: "about",
    target: null,
    openScreen: vi.fn(),
    panel: null,
    setPanel: vi.fn(),
    docked: true,
    phone: false,
    openHistory: vi.fn(),
    attach: vi.fn(() => () => undefined),
    ...over,
  });
  const inShell = (shell: WorkspaceShell) =>
    render(
      <WorkspaceShellContext.Provider value={shell}>
        <AssistantWorkspace
          chatbotId="bot"
          canEdit
          live={false}
          testPane={<p>test pane</p>}
          knowledge={<p>sources</p>}
          goLive={<p>before you go live</p>}
          todoCount={3}
          hasSources
          askTest={() => true}
          onConfigChanged={() => undefined}
          changeCentre={false}
        />
      </WorkspaceShellContext.Provider>,
    );

  it("shows only the section the page's menu chose: no panes, step bar, navigator or tabs", () => {
    const shell = shellOf({ screen: "about" });
    inShell(shell);
    expect(screen.getByTestId("assistant-workspace").dataset.layout).toBe("shell");
    expect(screen.getByTestId("edit-by-hand").dataset.section).toBe("about");
    for (const id of ["progress-strip", "setup-navigator", "pane-copilot", "tab-setup"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByRole("tab", { name: "Edit by hand" })).toBeNull();
    expect(shell.attach).toHaveBeenCalled();
  });

  it("keeps the side panel closed until the header opens it, with both kept mounted", () => {
    inShell(shellOf());
    expect(screen.getByTestId("workspace-side")).toHaveAttribute("hidden");
    expect(screen.getByLabelText("copilot message")).toBeTruthy();
    expect(screen.getByText("test pane")).toBeTruthy();
  });

  it("shows Try it or the Copilot, never both, with a close and History in the Copilot", () => {
    const shell = shellOf({ panel: "copilot" });
    const { rerender } = inShell(shell);
    const side = screen.getByTestId("workspace-side");
    expect(side).not.toHaveAttribute("hidden");
    expect(side).toHaveAttribute("aria-label", "Copilot");
    expect(screen.getByLabelText("copilot message").closest("[hidden]")).toBeNull();
    expect(screen.getByText("test pane").closest("[hidden]")).not.toBeNull();
    fireEvent.click(screen.getByTestId("side-history"));
    expect(shell.openHistory).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(shell.setPanel).toHaveBeenCalledWith(null);

    rerender(
      <WorkspaceShellContext.Provider value={{ ...shell, panel: "try" }}>
        <AssistantWorkspace
          chatbotId="bot"
          canEdit
          live={false}
          testPane={<p>test pane</p>}
          todoCount={3}
          hasSources
          askTest={() => true}
          onConfigChanged={() => undefined}
          changeCentre={false}
        />
      </WorkspaceShellContext.Provider>,
    );
    expect(screen.getByTestId("workspace-side")).toHaveAttribute("aria-label", "Try it");
    expect(screen.getByText("test pane").closest("[hidden]")).toBeNull();
    expect(screen.queryByTestId("side-history")).toBeNull();
  });

  it("lays the panel over the page below the wide layout, and as a sheet on a phone", () => {
    const { unmount } = inShell(shellOf({ panel: "try", docked: false }));
    expect(screen.getByTestId("workspace-side").className).toContain("ally-ws__side--over");
    unmount();
    inShell(shellOf({ panel: "try", docked: false, phone: true }));
    expect(screen.getByTestId("workspace-side").className).toContain("ally-ws__side--sheet");
  });

  it("on the Create screen, draws History and Waiting over the section when the header opens them", () => {
    const set = vi.fn();
    render(
      <WorkspaceShellContext.Provider value={shellOf({ changes: { open: "history", set } })}>
        <AssistantWorkspace
          chatbotId="bot"
          canEdit
          live
          testPane={<p>test pane</p>}
          todoCount={0}
          hasSources
          askTest={() => true}
          onConfigChanged={() => undefined}
        />
      </WorkspaceShellContext.Provider>,
    );
    const drawer = screen.getByTestId("workspace-drawer");
    expect(drawer.querySelector("h2")?.textContent).toBe("History");
    pickTab("Waiting to go live");
    expect(set).toHaveBeenCalledWith("waiting");
    fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    expect(set).toHaveBeenCalledWith(null);
  });

  it("draws no History over the section where the page has a History of its own", () => {
    inShell(shellOf({ changes: { open: "history", set: vi.fn() } }));
    expect(screen.queryByTestId("workspace-drawer")).toBeNull();
  });

  it("offers Resume interview while the interview can carry on, for an editor", () => {
    const next = { id: "q" } as never;
    expect(canResumeInterview({ started: true, next } as never, true)).toBe(true);
    expect(canResumeInterview({ started: true, next } as never, false)).toBe(false);
    expect(canResumeInterview({ started: false } as never, true)).toBe(false);
    expect(
      canResumeInterview({ started: true, finished: true, stage: "done" } as never, true),
    ).toBe(false);
  });

  it("hands section changes to the page, which records them in the address", () => {
    const shell = shellOf();
    inShell(shell);
    copilotProps.onOpenStep?.("safety_terms");
    expect(shell.openScreen).toHaveBeenCalledWith("safety_privacy", "goLive");
  });
});
