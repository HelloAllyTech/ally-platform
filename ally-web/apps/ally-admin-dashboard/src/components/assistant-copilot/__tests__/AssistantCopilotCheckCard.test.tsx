import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const h = vi.hoisted(() => ({
  data: undefined as unknown,
  setReading: vi.fn(),
  addNotice: vi.fn(),
  unwrapping: (fn: (arg: unknown) => unknown) => (arg: unknown) => ({
    unwrap: () => Promise.resolve(fn(arg)),
  }),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotCheckQuery: () => ({ data: h.data }),
  useSetAssistantCopilotReadingMutation: () => [
    h.unwrapping(arg => h.setReading(arg)),
    { isLoading: false },
  ],
  useAddAssistantCopilotReviewNoticeMutation: () => [
    h.unwrapping(arg => h.addNotice(arg)),
    { isLoading: false },
  ],
}));

// eslint-disable-next-line import/first
import { AssistantCopilotCheckCard, AssistantCopilotQuotes } from "../AssistantCopilotCheckCard";

const S = en.assistantCopilot.check;

const status = (over: Record<string, unknown> = {}) => ({
  live: true,
  reading: "on",
  noticeSince: "2026-12-01T00:00:00Z",
  canManage: true,
  counts: { days: 7, conversations: 18, readable: 15, safety: 1, handovers: 2, unanswered: 3 },
  ...over,
});

describe("AssistantCopilotCheckCard (Good Bots phase 3)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    h.setReading.mockReset();
    h.addNotice.mockReset();
  });

  it("shows the week on a live bot and sends the check on Look into it", () => {
    h.data = status();
    const onLookInto = vi.fn();
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={onLookInto} />);
    expect(screen.getByText(S.counts(18, 3))).toBeInTheDocument();
    expect(screen.getByText(S.readingOn)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.lookInto }));
    expect(onLookInto).toHaveBeenCalled();
    expect(screen.queryByTestId("copilot-check-card")).toBeNull();
  });

  it("waits a week once dismissed", () => {
    h.data = status();
    const { unmount } = render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: S.dismiss }));
    unmount();
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    expect(screen.queryByTestId("copilot-check-card")).toBeNull();
  });

  it("is hidden on a draft", () => {
    h.data = status({ live: false });
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    expect(screen.queryByTestId("copilot-check-card")).toBeNull();
  });

  it("lets an owner add the review line when the notice lacks it", () => {
    h.data = status({ reading: "no_notice", noticeSince: null });
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    expect(screen.getByText(S.noNotice)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.addNotice }));
    expect(h.addNotice).toHaveBeenCalledWith("b1");
  });

  it("lets an owner switch reading off, with the switch reading as on while it reads", () => {
    h.data = status();
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: S.readingToggle });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(h.setReading).toHaveBeenCalledWith({ chatbotId: "b1", on: false });
  });

  it("gives a non-owner no controls", () => {
    h.data = status({ canManage: false, reading: "off" });
    render(<AssistantCopilotCheckCard chatbotId="b1" onLookInto={vi.fn()} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(S.ownerOnly)).toBeInTheDocument();
  });
});

describe("AssistantCopilotQuotes", () => {
  it("shows an excerpt by label, and says when its chat was deleted", () => {
    render(
      <AssistantCopilotQuotes
        quotes={[
          { id: "a", ref: "q1", text: "Person: is there wifi?" },
          { id: "b", ref: "q2", text: null },
        ]}
      />,
    );
    expect(screen.getByText("Person: is there wifi?")).toBeInTheDocument();
    expect(screen.getByText(S.quoteGone)).toBeInTheDocument();
  });
});
