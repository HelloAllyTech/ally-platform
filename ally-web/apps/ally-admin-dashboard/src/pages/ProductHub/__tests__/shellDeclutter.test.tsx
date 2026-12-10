import React from "react";

import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubChecksRail } from "@api/productHubInterview";
import type { HubUpdate } from "@api/productHubNeedsYou";

/**
 * Board F (10 Dec): updates come to you (a toast while you're in the Hub, a bell with a dot for
 * what you missed) and never include anything that asks you to act; hints show the first times
 * only; the idea page's checks are a chip.
 */
const api = vi.hoisted(() => ({
  updates: { current: [] as unknown[] },
  readAll: vi.fn(),
}));

vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({
    data: { items: [], updates: api.updates.current, unread: 0, secondsPerCard: 30 },
  }),
  useGetHubNeedsYouCountQuery: () => ({ data: { count: 0 } }),
  useReadHubUpdatesMutation: () => [api.readAll, { isLoading: false }],
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { asksYou, missedUpdates } = await import("../home/SinceAway");
const { HubUpdatesBell, HubUpdateToast } = await import("../HubUpdatesBell");
const { useHintOnce } = await import("../home/useHintOnce");
const { ChecksChip } = await import("../home/ChecksChip");

const u = (id: string, kind: HubUpdate["kind"], over: Partial<HubUpdate> = {}): HubUpdate => ({
  id,
  kind,
  ideaId: "i-1",
  questionId: null,
  actorName: null,
  text: `update ${id}`,
  unread: true,
  createdAt: "2026-12-10T09:00:00Z",
  ...over,
});

const Where: React.FC = () => <p data-testid="where">{useLocation().pathname}</p>;

const renderIn = (ui: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={["/product-hub"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              {ui}
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.updates.current = [];
  api.readAll.mockReturnValue({ unwrap: () => Promise.resolve({ ok: true }) });
  window.localStorage.clear();
});

describe("which updates are news (board F §2)", () => {
  it("leaves out everything that asks you to act", () => {
    expect(asksYou(u("a", "choose_leader"))).toBe(true);
    expect(asksYou(u("b", "passed_to_you"))).toBe(true);
    expect(asksYou(u("c", "sent_back"))).toBe(true);
    expect(asksYou(u("d", "reminder"))).toBe(true);
    expect(
      asksYou(
        u("e", "opportunity", {
          text: 'Your idea "Skills" is an Opportunity: OPP-0038. Choose its leader.',
        }),
      ),
    ).toBe(true);
    expect(
      asksYou(u("f", "opportunity", { text: 'Your idea "Skills" is an Opportunity: OPP-0038.' })),
    ).toBe(false);
    expect(asksYou(u("g", "answered"))).toBe(false);
    expect(asksYou(u("h", "leading"))).toBe(false);
    expect(asksYou(u("i", "withdrawn"))).toBe(false);
  });

  it("lists unread news newest first, minus what was ✓'d here", () => {
    const list = [
      u("old", "answered", { createdAt: "2026-12-08T09:00:00Z" }),
      u("new", "leading", { createdAt: "2026-12-10T09:00:00Z" }),
      u("read", "answered", { unread: false }),
      u("ask", "passed_to_you"),
      u("ticked", "withdrawn"),
    ];
    expect(missedUpdates(list, new Set(["ticked"])).map(x => x.id)).toEqual(["new", "old"]);
    expect(missedUpdates(undefined)).toEqual([]);
  });
});

describe("the updates bell", () => {
  it("has no dot and says nothing is new when nothing was missed", () => {
    api.updates.current = [u("q", "passed_to_you"), u("l", "choose_leader")];
    renderIn(<HubUpdatesBell place="rail" />);
    const bell = screen.getByRole("button", { name: "Updates about your ideas" });
    expect(screen.queryByTestId("hub-bell-dot")).toBeNull();
    fireEvent.click(bell);
    const list = screen.getByRole("dialog", { name: "Updates" });
    expect(list.textContent).toContain("Nothing new on your ideas.");
    expect(within(list).queryByRole("button", { name: "Mark all read" })).toBeNull();
  });

  it("shows a dot and lists only news, each opening its idea or Opportunity", () => {
    api.updates.current = [
      u("a", "answered", { text: 'Sandeep answered your passed question on "Skill store"' }),
      u("o", "leading", { opportunityCode: "OPP-0999", text: "OPP-0999 is led by Sandeep" }),
      u("x", "choose_leader", { text: "Pick a leader for OPP-0038" }),
      u("y", "opportunity", { text: "… is an Opportunity: OPP-0038. Choose its leader." }),
    ];
    renderIn(<HubUpdatesBell place="rail" />);
    expect(screen.getByTestId("hub-bell-dot")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Updates you missed: 2" }));
    const list = screen.getByRole("dialog", { name: "Updates · 2 you missed" });
    const links = within(list)
      .getAllByRole("link")
      .map(a => [a.textContent, a.getAttribute("href")]);
    expect(links[0][1]).toBe("/product-hub/ideas/i-1");
    expect(links[0][0]).toContain("Skill store");
    expect(links[1]).toEqual([
      expect.stringContaining("OPP-0999 is led by"),
      "/product-hub/roadmap/OPP-0999",
    ]);
    expect(list.textContent).not.toMatch(/Pick a leader|Choose its leader/);
  });

  it("✓ hides one here and keeps it hidden; Mark all read marks every update read", async () => {
    api.updates.current = [u("a", "answered"), u("b", "withdrawn")];
    const { unmount } = renderIn(<HubUpdatesBell place="panel" />);
    fireEvent.click(screen.getByRole("button", { name: "Updates you missed: 2" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Mark as read" })[0]);
    expect(screen.getByRole("dialog", { name: "Updates · 1 you missed" })).toBeTruthy();
    expect(api.readAll).not.toHaveBeenCalled();
    unmount();

    renderIn(<HubUpdatesBell place="panel" />);
    fireEvent.click(screen.getByRole("button", { name: "Updates you missed: 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(api.readAll).toHaveBeenCalledTimes(1));
  });

  it("closes on Escape", () => {
    renderIn(<HubUpdatesBell place="rail" />);
    fireEvent.click(screen.getByRole("button", { name: "Updates about your ideas" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the update toast", () => {
  it("never toasts what was there when the Hub opened, nor a decision", () => {
    api.updates.current = [u("before", "answered")];
    const ui = () => (
      <MemoryRouter>
        <HubUpdateToast />
      </MemoryRouter>
    );
    const { rerender } = render(ui());
    expect(screen.queryByTestId("hub-update-toast")).toBeNull();

    // A question passed to me arrives: it is in Needs you, not a toast.
    api.updates.current = [u("before", "answered"), u("ask", "passed_to_you")];
    rerender(ui());
    expect(screen.queryByTestId("hub-update-toast")).toBeNull();
  });

  it("shows a new update with View (opens it) and × (dismisses)", () => {
    vi.useFakeTimers();
    try {
      api.updates.current = [];
      const ui = () => (
        <MemoryRouter initialEntries={["/product-hub"]}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <HubUpdateToast />
                  <Where />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      );
      const { rerender } = render(ui());
      api.updates.current = [
        u("prd", "leading", { opportunityCode: "OPP-0038", text: "OPP-0038 is led by you" }),
      ];
      rerender(ui());
      const toast = screen.getByTestId("hub-update-toast");
      expect(toast.getAttribute("role")).toBe("status");
      expect(toast.textContent).toContain("OPP-0038 is led by you");
      fireEvent.click(within(toast).getByRole("button", { name: "View" }));
      expect(screen.getByTestId("where").textContent).toBe("/product-hub/roadmap/OPP-0038");
      expect(screen.queryByTestId("hub-update-toast")).toBeNull();

      api.updates.current = [...api.updates.current, u("next", "answered")];
      rerender(ui());
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByTestId("hub-update-toast")).toBeNull();

      // It goes by itself after a few seconds.
      api.updates.current = [...api.updates.current, u("third", "withdrawn")];
      rerender(ui());
      expect(screen.getByTestId("hub-update-toast")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(9000);
      });
      expect(screen.queryByTestId("hub-update-toast")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useHintOnce (board F §5)", () => {
  it("shows a hint the first two uses per hint, then never again, and counts only while shown", () => {
    const { result, unmount } = renderHook(() => useHintOnce("reply"));
    expect(result.current.show).toBe(true);
    act(() => result.current.used());
    expect(result.current.show).toBe(true);
    act(() => result.current.used());
    expect(result.current.show).toBe(false);
    act(() => result.current.used());
    expect(window.localStorage.getItem("product-hub-hint-reply:anon")).toBe("2");
    unmount();

    // Remembered on the next visit; another hint has its own count.
    expect(renderHook(() => useHintOnce("reply")).result.current.show).toBe(false);
    expect(renderHook(() => useHintOnce("agent")).result.current.show).toBe(true);
  });
});

describe("the checks chip (board F §3)", () => {
  const rail: HubChecksRail = {
    settled: 9,
    total: 12,
    toConfirm: 0,
    needYou: 1,
    rows: [
      {
        piece: "Problem",
        pieceId: "p1",
        key: "who",
        label: "Names the user group it affects",
        status: "met",
      },
      {
        piece: "Problem",
        pieceId: "p1",
        key: "scope",
        label: "Requirements and scope",
        status: "needs_you",
      },
    ] as HubChecksRail["rows"],
  };

  it("says how many are settled and expands to the same list", () => {
    render(<ChecksChip rail={rail} />);
    const chip = screen.getByTestId("checks-chip");
    expect(chip.textContent).toBe("9 of 12 settled ▾");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("checks-rail")).toBeNull();
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("checks-rail").textContent).toContain(
      "Names the user group it affects",
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("checks-rail")).toBeNull();
  });
});
