import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** UX3 Part 2, screen 7 (approved 2 Dec): who can chat first, then the link to share. */
const h = vi.hoisted(() => ({ list: [] as unknown[], add: vi.fn() }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAccessListQuery: () => ({ data: h.list }),
  useAddAccessEntriesMutation: () => [
    (args: unknown) => ({ unwrap: () => h.add(args) }),
    { isLoading: false },
  ],
  useGetBotPageQuery: () => ({ data: { saved: true, link: "http://localhost:8081/chat/abc" } }),
  usePublishBotDraftMutation: () => [vi.fn(), { isLoading: false }],
  useMarkChecklistMutation: () => [vi.fn()],
}));
vi.mock("../../screens/Live", () => ({ Qr: () => <div data-testid="qr" /> }));

/* eslint-disable import/first */
import { ReadyScreen } from "../Ready";
/* eslint-enable import/first */

const flow = (over: Record<string, unknown> = {}) =>
  ({ state: { screen: 7, liveAt: "2026-12-02T10:00:00Z", ...over }, update: vi.fn() }) as never;

describe("ReadyScreen, once it's on", () => {
  it("asks who can chat under the note, and shares the link only once someone is added", () => {
    h.list = [];
    render(
      <ReadyScreen
        flow={flow()}
        draftId="d1"
        chatbotId="b1"
        name="Sahara"
        onBack={vi.fn()}
        onHome={vi.fn()}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe("Only people you add can chat.");
    expect(screen.getByLabelText("Who can chat?")).toBeTruthy();
    expect(screen.queryByTestId("flow-share")).toBeNull();
  });

  it("Enter adds one or more emails on the access list, and doesn't go home", async () => {
    h.list = [];
    h.add.mockResolvedValue({ added: 2, skipped: 0 });
    const home = vi.fn();
    render(
      <ReadyScreen
        flow={flow()}
        draftId="d1"
        chatbotId="b1"
        name="Sahara"
        onBack={vi.fn()}
        onHome={home}
      />,
    );
    const box = screen.getByLabelText("Who can chat?");
    fireEvent.change(box, { target: { value: "Meera@Example.com, arjun@example.com" } });
    fireEvent.submit(box.closest("form")!);
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(h.add).toHaveBeenCalledWith({
        id: "b1",
        entries: [
          { kind: "email", value: "meera@example.com" },
          { kind: "email", value: "arjun@example.com" },
        ],
      }),
    );
    expect(home).not.toHaveBeenCalled();
  });

  it("turns a phone number away kindly, as the home does", () => {
    h.list = [];
    h.add.mockClear();
    render(
      <ReadyScreen
        flow={flow()}
        draftId="d1"
        chatbotId="b1"
        name="Sahara"
        onBack={vi.fn()}
        onHome={vi.fn()}
      />,
    );
    const box = screen.getByLabelText("Who can chat?");
    fireEvent.change(box, { target: { value: "+91 98220 00000" } });
    fireEvent.submit(box.closest("form")!);
    expect(screen.getByRole("alert").textContent).toContain("add their email");
    expect(h.add).not.toHaveBeenCalled();
  });

  it("with someone on the list: the link, Copy link, Share on WhatsApp and the QR code", () => {
    h.list = [{ id: "e1", kind: "email", value: "meera@example.com" }];
    render(
      <ReadyScreen
        flow={flow()}
        draftId="d1"
        chatbotId="b1"
        name="Sahara"
        onBack={vi.fn()}
        onHome={vi.fn()}
      />,
    );
    expect(screen.getByTestId("flow-share").textContent).toContain(
      "http://localhost:8081/chat/abc",
    );
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Share on WhatsApp" })).toBeTruthy();
    expect(screen.getByTestId("flow-people").textContent).toBe("meera@example.com");
  });
});
