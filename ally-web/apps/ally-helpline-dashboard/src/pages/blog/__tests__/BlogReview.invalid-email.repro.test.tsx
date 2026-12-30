import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BlogPost } from "@api";

const { mockQuery, mockCreate } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockCreate: vi.fn(),
}));

vi.mock("@ally-ui-mono/design-system", async importOriginal => ({
  ...(await importOriginal<typeof import("@ally-ui-mono/design-system")>()),
  RichText: ({ content }: { content?: string | null }) => (
    <div data-testid="rich" dangerouslySetInnerHTML={{ __html: content ?? "" }} />
  ),
}));

vi.mock("@api", () => ({
  useGetBlogReviewQuery: () => mockQuery(),
  useCreateBlogReviewSuggestionMutation: () => [mockCreate, { isLoading: false }],
}));

vi.mock("../BlogHeader", () => ({ BlogHeader: () => <header /> }));
vi.mock("../ShareActions", () => ({ ShareActions: () => <span /> }));

import { BlogReview } from "../BlogReview";

const post = (overrides: Partial<BlogPost> = {}): BlogPost => ({
  id: "1",
  title: "Hello draft",
  slug: "hello",
  tldr: "Short",
  body: "<p>Body text here</p>",
  tags: [],
  coverColor: "",
  authorName: "Asha",
  authorEmail: "[email]",
  status: "DRAFT",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  ...overrides,
});

const loaded = (status: "DRAFT" | "PUBLISHED" = "DRAFT", p = post()) =>
  mockQuery.mockReturnValue({
    data: { status, slug: "hello", expiresAt: "2026-12-01T00:00:00Z", post: p },
    isLoading: false,
    isError: false,
  });

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/blog/review/tok"]}>
      <Routes>
        <Route path="/blog/review/:token" element={<BlogReview />} />
        <Route path="/blog/:slug" element={<div>Public post page</div>} />
        <Route path="/blog" element={<div>Blog home</div>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mockCreate.mockReturnValue({ unwrap: () => Promise.resolve({ success: true }) });
});

describe("BlogReview invalid email repro", () => {
  it("rejects invalid email and does not call mutation", () => {
    loaded();
    renderPage();

    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ravi" } });
    fireEvent.change(screen.getByLabelText("Email (optional, so the author can reply)"), {
      target: { value: "invalid-email-address" },
    });
    fireEvent.change(screen.getByLabelText("Your comment"), { target: { value: "Fix the typo" } });
    fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));

    expect(mockCreate).not.toHaveBeenCalled();
  });
});
