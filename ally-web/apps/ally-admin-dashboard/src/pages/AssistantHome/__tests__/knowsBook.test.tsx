import React from "react";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The knowledge book replaces the Documents list on What it knows, and only when the server says it
 * is on for this assistant. Off, the section is exactly what it was.
 */
let bookOn = false;
vi.mock("@components/knowledge-book", () => ({
  KnowledgeBook: ({ onAskCopilot }: { onAskCopilot?: unknown }) => (
    <div data-testid="knowledge-book" data-ask={onAskCopilot ? "yes" : "no"}>
      book
    </div>
  ),
  useKnowledgeBookEnabled: () => ({ enabled: bookOn, loading: false, off: !bookOn }),
}));
vi.mock("@api", () => ({
  useCorrectFactMutation: () => [vi.fn(), {}],
  useCreatePrivateChatbotDocumentMutation: () => [vi.fn()],
  useGetChatbotDocumentQuery: () => ({ data: undefined }),
  useGetChatbotDocumentsQuery: () => ({ data: [] }),
  useUpdateChatbotDocumentMutation: () => [vi.fn()],
}));
vi.mock("../sections/DocumentsList", () => ({
  DocumentsList: () => <div data-testid="legacy-documents">documents</div>,
}));
vi.mock("../sections/Sources", () => ({
  SourcesList: () => <div data-testid="legacy-pages">pages</div>,
}));
// UX2: What it reads from sits at the top of What it knows; its own suite covers it.
vi.mock("../sections/ReadsFrom", () => ({
  ReadsFrom: () => <div data-testid="reads-from" />,
}));
vi.mock("../sections/Scorecard", () => ({
  UnansweredList: () => <div data-testid="unanswered" />,
}));

const { KnowsSection } = await import("../sections/Knows");

const props = {
  bot: { id: "bot-1" },
  home: { facts: [] },
  canEdit: true,
  canManage: true,
  go: vi.fn(),
} as unknown as React.ComponentProps<typeof KnowsSection>;

beforeEach(() => {
  bookOn = false;
});

describe("What it knows with the knowledge book", () => {
  it("off: the Documents list and everything else are as before, and no book renders", () => {
    render(<KnowsSection {...props} />);
    expect(screen.getByTestId("legacy-documents")).toBeInTheDocument();
    expect(screen.getByTestId("legacy-pages")).toBeInTheDocument();
    expect(screen.queryByTestId("knowledge-book")).toBeNull();
  });

  it("on: the book takes the Documents list's place, and the pages list, notes and unanswered stay", () => {
    bookOn = true;
    render(<KnowsSection {...props} />);
    expect(screen.getByTestId("knowledge-book")).toBeInTheDocument();
    expect(screen.queryByTestId("legacy-documents")).toBeNull();
    expect(screen.getByTestId("legacy-pages")).toBeInTheDocument();
    expect(screen.getByTestId("knows-notes")).toBeInTheDocument();
    expect(screen.getByTestId("unanswered")).toBeInTheDocument();
  });

  it("hands the copilot wire to the book only when the home gives one", () => {
    bookOn = true;
    const { unmount } = render(<KnowsSection {...props} />);
    expect(screen.getByTestId("knowledge-book")).toHaveAttribute("data-ask", "no");
    unmount();
    render(<KnowsSection {...props} askCopilot={vi.fn()} />);
    expect(screen.getByTestId("knowledge-book")).toHaveAttribute("data-ask", "yes");
  });
});
