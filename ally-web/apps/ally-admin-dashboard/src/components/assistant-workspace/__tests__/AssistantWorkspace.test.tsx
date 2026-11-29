import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssistantWorkspace, essentialsFrom } from "../AssistantWorkspace";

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
vi.mock("react-redux", () => ({
  useSelector: () => 7,
  useDispatch: () => (action: unknown) => dispatched.actions.push(action),
}));
vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));
vi.mock("@components/assistant-copilot", () => ({
  AssistantCopilotPanel: ({ request }: { request?: unknown }) => {
    if (request) kb.requests.push(request);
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
vi.mock("@api", () => {
  const field = (name: string, value: unknown, group = "personality") => ({
    name,
    label: name === "introduction" ? "Greeting" : name,
    group,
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
        fields: [
          field("name", "Saathi"),
          field("introduction", "Hi"),
          field("purposeNote", "Help volunteers"),
          field("languages", ["en"], "answering"),
          field("audienceAge", null, "safety"),
        ],
      },
      isLoading: false,
      refetch: () => undefined,
    }),
    useSaveAssistantConfigFieldMutation: () => [vi.fn()],
    useSetAssistantCostLockMutation: () => [vi.fn(), { isLoading: false }],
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

const media = { matches: true };
beforeEach(() => {
  media.matches = true;
  state.history = [];
  undoSpy.calls = [];
  kb.enabled = false;
  kb.loading = false;
  kb.requests = [];
  dispatched.actions = [];
  window.localStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      get matches() {
        return media.matches;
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
  );

describe("AssistantWorkspace (book plan P6)", () => {
  it("starts a new author on copilot and test, with the form as a strip", () => {
    show();
    expect(screen.getByRole("region", { name: "Copilot" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Test" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Form" })).toBeNull();
    const strip = screen.getByTestId("form-strip");
    expect(strip.textContent).toContain("4 of 5 essentials done");
    expect(strip.textContent).toContain("3 things left to add");
    expect(strip.textContent).toContain("Before you go live (1)");
  });

  it("Open form adds the form as a third pane and remembers it for this person", () => {
    show();
    fireEvent.click(screen.getByTestId("open-form"));
    expect(screen.getByRole("region", { name: "Form" })).toBeTruthy();
    expect(screen.queryByTestId("form-strip")).toBeNull();
    expect(JSON.parse(window.localStorage.getItem("ally.workspace.open.7") as string)).toEqual([
      "form",
      "copilot",
      "test",
    ]);
  });

  it("shows the Working indicator while a document is read", () => {
    show();
    expect(screen.getByText(/Reading Handbook\.pdf/)).toBeTruthy();
  });

  it("gives a phone tabs, copilot first", () => {
    media.matches = false;
    show();
    expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual(["Copilot", "Test", "Form"]);
    expect(screen.getByRole("tabpanel", { name: "Copilot" })).toBeTruthy();
  });

  it("toasts a change made elsewhere with Undo, chips it in the strip and notes it in the test pane", () => {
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
    expect(screen.getByTestId("change-toast").textContent).toContain("Greeting updated");
    expect(screen.getByTestId("preview-note").textContent).toContain("Greeting updated");
    expect(screen.getByRole("button", { name: "Greeting updated" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undoSpy.calls).toEqual([{ chatbotId: "bot", eventId: "e9" }]);
  });
});

describe("AssistantWorkspace with the knowledge book (P3 in P6)", () => {
  const openForm = () => fireEvent.click(screen.getByTestId("open-form"));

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
    fireEvent.click(screen.getByRole("radio", { name: "History" }));
    expect(drawer.querySelector("h2")?.textContent).toBe("History");
    expect(screen.getByTestId("open-history").getAttribute("aria-pressed")).toBe("true");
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
