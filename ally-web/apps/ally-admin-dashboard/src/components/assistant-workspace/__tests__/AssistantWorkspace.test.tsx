import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssistantWorkspace, essentialsOf } from "../AssistantWorkspace";

const state = vi.hoisted(() => ({
  history: [] as Record<string, unknown>[],
  undo: (() => ({ unwrap: async () => ({}) })) as unknown as (...a: unknown[]) => unknown,
}));
const undoSpy = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock("react-redux", () => ({ useSelector: () => 7 }));
vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));
vi.mock("@components/assistant-copilot", () => ({
  AssistantCopilotPanel: () => <textarea aria-label="copilot message" />,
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
    ],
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

describe("essentialsOf", () => {
  it("counts the five essentials from the registry and the sources", () => {
    const done = essentialsOf([], false).filter(e => e.done);
    expect(done).toHaveLength(0);
  });
});
