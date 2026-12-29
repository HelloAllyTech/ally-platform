import React from "react";

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

import ThreadCard from "../ThreadCard";

vi.mock("@assets", () => ({
  Arrow: ({ className }: any) => <div data-testid="arrow-icon" className={className} />,
}));

// Prevent the real @constants barrel from loading — common.ts imports Carousel1 from @assets
// which is mocked without it, causing a module evaluation error
vi.mock("@constants", () => ({}));

// Mock @components barrel — ThreadCard imports CommentCard from the barrel.
// Without this mock, the barrel loads CommentCard → @api → baseAPI → @constants (TAG_TYPES) cascade.
vi.mock("@components", () => ({
  CommentCard: ({ comment }: any) => (
    <div data-testid={`comment-card-${comment.id}`}>
      <span data-testid="comment-content">{comment.content}</span>
      <span data-testid="comment-author">{comment.createdBy.name}</span>
    </div>
  ),
}));

describe("ThreadCard hidden comment count copy", () => {
  const mockCommentBase = {
    createdBy: {
      id: 1,
      name: "John Doe",
      profileImage: "https://example.com/john.jpg",
    },
    createdAt: "2024-01-15T10:00:00Z",
    reactions: {},
    replyCount: 0,
  };

  const mockThreadWithTwoComments = {
    id: "1",
    selection: {
      text: "selected text here",
      startIndex: 0,
      endIndex: 18,
      messageId: 100,
    },
    comments: [
      { ...mockCommentBase, id: "1", content: "First comment" },
      { ...mockCommentBase, id: "2", content: "Second comment" },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows singular copy when exactly one hidden comment remains", () => {
    render(<ThreadCard thread={mockThreadWithTwoComments} />);

    expect(screen.getByText("1 more comment")).toBeInTheDocument();
  });
});