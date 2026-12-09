import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** UX3 (U6, U7, U17): adding where the checklist sends you, a website that failed, files in plain words. */
const h = vi.hoisted(() => ({
  sources: undefined as unknown,
  forget: vi.fn(),
  add: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetSourcesQuery: () => ({ data: [], refetch: vi.fn() }),
  useGetChatbotWorkingCopyQuery: () => ({ data: { draftId: "d1" } }),
  useGetAssistantChecklistQuery: () => ({ data: undefined }),
  useGetBotDraftSourcesQuery: () => ({ data: h.sources }),
  useForgetFailedSiteMutation: () => [h.forget, { isLoading: false }],
  useAddBotDraftSourcesMutation: () => [(args: unknown) => ({ unwrap: () => h.add(args) })],
  useCreateChatbotDocumentUploadUrlMutation: () => [vi.fn()],
}));
vi.mock("../useHomeList", () => ({
  useHomeList: () => ({ items: [], refetch: vi.fn(), change: vi.fn() }),
}));

/* eslint-disable import/first */
import { ReadsFrom, fileProblem, plainReason } from "../sections/ReadsFrom";
import { targetBlock, targetOf } from "../ui/ChecklistRail";
/* eslint-enable import/first */

const site = (status: string) => ({
  crawl: {
    status,
    domain: "sahara-shelter-nagpur-nonexistent.org",
    pagesRead: 0,
    failure: { errorCode: "crawl_unreachable", message: "x" },
  },
  queue: [],
  pendingDocumentIds: [],
  live: false,
});

describe("What it reads from (UX3)", () => {
  it("a website that couldn't be reached has its own row, with Try again and Remove", () => {
    h.sources = site("failed");
    render(<ReadsFrom botId="b1" facts={[]} canEdit />);
    const row = screen.getByTestId("reads-from-site-failed");
    expect(row.textContent).toContain("sahara-shelter-nagpur-nonexistent.org");
    expect(row.textContent).toContain("Couldn't reach it");
    expect(row.textContent).toContain("We couldn't reach that website.");
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(h.forget).toHaveBeenCalledWith("b1");
    h.add.mockResolvedValue({ failure: null });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.add).toHaveBeenCalledWith({
      id: "d1",
      addresses: ["sahara-shelter-nagpur-nonexistent.org"],
    });
  });

  it("no row when the website was read; the add panel is at the top for editors only", () => {
    h.sources = site("done");
    const { rerender } = render(<ReadsFrom botId="b1" facts={[]} canEdit />);
    expect(screen.queryByTestId("reads-from-site-failed")).toBeNull();
    expect(screen.getByTestId("reads-from-add")).toBeTruthy();
    rerender(<ReadsFrom botId="b1" facts={[]} canEdit={false} />);
    expect(screen.queryByTestId("reads-from-add")).toBeNull();
  });

  it("says what's wrong with a file in its own name, before sending it", () => {
    const file = (name: string, size: number) =>
      Object.defineProperty(new File(["x"], name), "size", { value: size }) as File;
    expect(fileProblem(file("empty-file.pdf", 0))).toBe(
      "empty-file.pdf is empty (0 bytes). Choose another file.",
    );
    expect(fileProblem(file("big.pdf", 60 * 1024 * 1024))).toBe(
      "big.pdf is over 50 MB. Choose a smaller file.",
    );
    expect(fileProblem(file("photo.png", 10))).toBe("photo.png isn't a PDF or Word file.");
    expect(fileProblem(file("sahara-shelter.pdf", 2000))).toBeNull();
    expect(plainReason("Could not open the PDF (Invalid PDF structure.)")).toBe(
      "It couldn't be opened. It may be damaged.",
    );
    expect(plainReason("Scanned pages only")).toBe("Scanned pages only");
  });
});

describe("targetBlock (UX3, U8)", () => {
  it("safety settings missing only the terms open the terms", () => {
    const safety = (missing: string[]) => ({
      id: "safety" as const,
      stage: "safe" as const,
      state: "needs" as const,
      counts: { done: 4 - missing.length, total: 4, missing },
    });
    expect(targetBlock(safety(["safety_terms"]), "safety")).toBe("safety-terms");
    expect(targetBlock(safety(["audience_age", "safety_terms"]), "safety")).toBe("safety");
    expect(targetBlock(undefined, "lists")).toBe("lists");
    // SS1 S7: a session for people under 18 missing only the consent opens its confirm.
    expect(targetBlock(safety(["session_consent"]), "safety")).toBe("session-consent");
  });
});

describe("targetOf (UX3, U8)", () => {
  const turnOn = (state: "todo" | "done" | "needs") => ({
    id: "turn_on" as const,
    stage: "on" as const,
    state,
    counts: {},
  });
  it("Turn it on opens Before you turn it on, then the On / Pause switch once it's on or paused", () => {
    expect(targetOf("turn_on", turnOn("todo"))).toMatchObject({
      section: "build",
      block: "before-you-turn-on",
    });
    expect(targetOf("turn_on", turnOn("done"))).toEqual({ section: "overview", block: "status" });
    expect(targetOf("turn_on", turnOn("needs"))).toEqual({ section: "overview", block: "status" });
    expect(targetOf("try_it", undefined)).toBe("try");
  });
});
