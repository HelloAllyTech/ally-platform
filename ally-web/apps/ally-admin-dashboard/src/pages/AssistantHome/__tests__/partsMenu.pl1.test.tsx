import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PartsMenu } from "../ui/PartsMenu";

vi.mock("@api", () => ({
  // MESH5: the shelf is off here; its slot has its own test.
  useGetPlatformSwitchesQuery: () => ({ data: { recipe: true, wallet: false, router: false } }),
  useGetShelfQuery: () => ({ data: undefined }),
  useGetCopilotModelPartsQuery: () => ({
    data: {
      enabled: false,
      parts: [
        {
          ref: "knowledge",
          screenPart: "knowledge",
          screen: "knowledge",
          label: null,
          hasModel: true,
        },
        {
          ref: "tables:donors",
          screenPart: "lists",
          screen: "lists:donors",
          label: "Donors",
          hasModel: true,
        },
        { ref: "safety", screenPart: "safety", screen: "safety", label: null, hasModel: false },
      ],
    },
  }),
  useGetAssistantChecklistQuery: () => {
    const ITEMS = [
      "name",
      "answers",
      "sources",
      "learned",
      "lists",
      "safety",
      "safety_test",
      "try_it",
      "common_questions",
      "turn_on",
      "who",
      "share",
      "first_chat",
    ];
    return {
      data: {
        items: ITEMS.map(id => ({
          id,
          stage: "about",
          state: id === "answers" ? "done" : "todo",
          counts: {},
        })),
        done: 1,
        total: 13,
        next: "sources",
        ready: false,
      },
    };
  },
}));

const setup = (extra: Partial<React.ComponentProps<typeof PartsMenu>> = {}) => {
  const props = {
    chatbotId: "bot-1",
    screen: "safety_privacy",
    section: "build" as const,
    part: null,
    phone: false,
    onScreen: vi.fn(),
    onPage: vi.fn(),
    onTry: vi.fn(),
    ...extra,
  };
  render(<PartsMenu {...props} />);
  return props;
};

describe("PL1 PartsMenu: the bot page's setup group as the part list", () => {
  it("shows the checklist's count and marks the open part", () => {
    setup();
    expect(screen.getByTestId("part-list-count").textContent).toBe("12 left to do");
    expect(screen.getByTestId("part-row-safety").getAttribute("aria-current")).toBe("page");
    expect(screen.getByTestId("part-row-lists").textContent).toContain("Lists (1)");
  });

  it("opens each part where it lives today", () => {
    const p = setup();
    fireEvent.click(screen.getByTestId("part-row-instructions"));
    fireEvent.click(screen.getByTestId("part-row-people"));
    fireEvent.click(screen.getByTestId("part-row-settings"));
    expect(p.onScreen.mock.calls.map(c => c[0])).toEqual(["answers", "actions", "running"]);
    fireEvent.click(screen.getByTestId("part-row-lists"));
    expect(p.onPage).toHaveBeenCalledWith("knowledge", "lists");
    fireEvent.click(screen.getByTestId("part-row-preview"));
    expect(p.onTry).toHaveBeenCalled();
  });

  it("offers no Preview to someone who can't use Try it", () => {
    setup({ onTry: undefined });
    expect(screen.queryByTestId("part-row-preview")).toBeNull();
  });

  it("marks Lists open on What it knows' lists", () => {
    setup({ screen: null, section: "knowledge", part: "lists" });
    expect(screen.getByTestId("part-row-lists").getAttribute("aria-current")).toBe("page");
  });
});
