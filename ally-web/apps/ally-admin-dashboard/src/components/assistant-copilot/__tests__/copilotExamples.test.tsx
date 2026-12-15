import { configureStore } from "@reduxjs/toolkit";

import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

import { CHECKLIST_COPY } from "../../../pages/AssistantHome/copy/checklist";
import { CopilotExamplesContext, copilotExamples } from "../examples";

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@hooks/useAssistantCopilotStream", () => ({
  useAssistantCopilotStream: () => ({
    messages: [],
    isStreaming: false,
    send: vi.fn(),
    stop: vi.fn(),
    retry: vi.fn(),
    hydrate: vi.fn(),
  }),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotCheckQuery: () => ({ data: undefined }),
  useSetAssistantCopilotReadingMutation: () => [vi.fn(), { isLoading: false }],
  useAddAssistantCopilotReviewNoticeMutation: () => [vi.fn(), { isLoading: false }],
  useGetAssistantCopilotThreadQuery: () => ({
    data: {
      sessionId: "s1",
      chatbotId: "b1",
      enabled: true,
      readOnly: false,
      isAuthor: true,
      costLocked: false,
      firstVisit: false,
      lastVisitAt: null,
      messages: [],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useUndoAssistantChangeMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerAssistantCopilotConfirmationMutation: () => [vi.fn(), { isLoading: false }],
  useLazyGetAssistantCopilotCatchUpQuery: () => [vi.fn(), { isFetching: false }],
}));

// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const BASE = en.assistantCopilot.examples.items;
const ACTIONS = CHECKLIST_COPY.nextCard.action;

/** FIX-14DEC (UI16): the example asks follow what the bot still needs. */
describe("the copilot's example asks", () => {
  it("names the next step the copilot can do, and never the fixed opening-hours ask", () => {
    expect(copilotExamples("lists", ACTIONS, BASE)).toEqual([
      "What should I do next?",
      ACTIONS.lists,
      "Why did it answer that?",
    ]);
    expect(copilotExamples("sources", ACTIONS, BASE)).toContain(ACTIONS.sources);
  });

  it.each(["turn_on", "share", "first_chat", null])(
    "with nothing the copilot can do next (%s), offers the greeting",
    next => {
      const asks = copilotExamples(next, ACTIONS, BASE);
      expect(asks).toEqual([
        "What should I do next?",
        "Change the greeting",
        "Why did it answer that?",
      ]);
      expect(asks).not.toContain("Add our opening hours");
    },
  );

  it("the panel shows the screen's asks when it gives them", () => {
    const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
    render(
      <Provider store={store}>
        <CopilotExamplesContext.Provider value={copilotExamples("lists", ACTIONS, BASE)}>
          <AssistantCopilotPanel chatbotId="b1" context={{ screen: "workspace" }} />
        </CopilotExamplesContext.Provider>
      </Provider>,
    );
    const group = screen.getByTestId("copilot-examples");
    expect(
      within(group)
        .getAllByRole("button")
        .map(b => b.textContent),
    ).toEqual(["What should I do next?", ACTIONS.lists, "Why did it answer that?"]);
  });
});
