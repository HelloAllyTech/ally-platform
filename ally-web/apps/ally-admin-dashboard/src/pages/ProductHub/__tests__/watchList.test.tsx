import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  data: { current: undefined as unknown },
  failed: { current: false },
  options: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  look: vi.fn(),
}));
const mutation = (fn: ReturnType<typeof vi.fn>) => () => [
  (arg: unknown) => ({ unwrap: () => Promise.resolve(fn(arg)) }),
];
vi.mock("@api/productHubWatchList", () => ({
  useGetHubWatchListQuery: (_: unknown, options: unknown) => {
    api.options(options);
    return {
      data: api.failed.current ? undefined : api.data.current,
      isLoading: false,
      isError: api.failed.current,
      refetch: vi.fn(),
    };
  },
  useAddHubWatchMutation: mutation(api.add),
  useRemoveHubWatchMutation: mutation(api.remove),
  useLookHubWatchMutation: mutation(api.look),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { WatchListSettings } = await import("../settings/WatchList");

const change = (id: string, day: string, text: string, big = false) => ({
  id,
  day,
  big,
  text,
  sources: [{ url: "https://garden.example/news", title: "garden.example" }],
});
const item = (over = {}) => ({
  id: "i1",
  name: "Garden Co",
  kind: "competitor",
  url: "https://garden.example",
  why: "Similar.",
  byAgent: true,
  addedByName: null,
  checkedAt: "2026-12-28T06:00:00Z",
  changes: [change("c1", "2026-12-20", "It cut its price.", true)],
  dives: [],
  ...over,
});
const list = (over = {}) => ({ canEdit: true, on: true, items: [item()], ...over });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const openItem = () =>
  fireEvent.click(within(screen.getAllByTestId("hub-watch-item")[0]).getAllByRole("button")[0]);

beforeEach(() => {
  for (const f of [api.add, api.remove, api.look, api.options]) f.mockReset();
  api.failed.current = false;
  api.data.current = list();
});

describe("Settings › Watch list (12-30)", () => {
  it("shows what changed lately first, the newest on top, each with its page", () => {
    api.data.current = list({
      items: [
        item(),
        item({
          id: "i2",
          name: "Shed Co",
          changes: [change("c2", "2026-12-22", "It opened a shop.")],
        }),
      ],
    });
    render(<WatchListSettings />);
    const rows = within(screen.getByTestId("hub-watch-lately")).getAllByRole("listitem");
    expect(rows.map(r => r.querySelector("strong")!.textContent)).toEqual(["Shed Co", "Garden Co"]);
    expect(within(rows[1]).getByText("Big")).toBeTruthy();
    const link = within(rows[0]).getByRole("link", { name: "garden.example" });
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getAllByText("Competitor · Looked at on 28 Dec 2026 · 1 change")).toHaveLength(2);
  });

  it("adds one, with only what was filled in", async () => {
    render(<WatchListSettings />);
    press("Add to the list");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: " Shed Co " } });
    fireEvent.click(screen.getByLabelText("Partner"));
    press("Save");
    await waitFor(() => expect(api.add).toHaveBeenCalledWith({ name: "Shed Co", kind: "partner" }));
  });

  it("asks for a closer look, and warns that the question leaves Ally", async () => {
    render(<WatchListSettings />);
    openItem();
    press("Look closer");
    expect(screen.getByText(/goes to Google Search/)).toBeTruthy();
    press("Look");
    await waitFor(() => expect(api.look).toHaveBeenCalledWith({ id: "i1" }));
  });

  it("while it looks, reads often and doesn't offer a second look", () => {
    const dive = {
      id: "d1",
      status: "working",
      question: "Price?",
      text: "",
      sources: [],
      askedByName: null,
      createdAt: "2026-12-30T06:00:00Z",
    };
    api.data.current = list({ items: [item({ dives: [dive] })] });
    render(<WatchListSettings />);
    openItem();
    expect(screen.getByTestId("hub-watch-dive").textContent).toContain("The agent's own");
    expect(
      (screen.getByRole("button", { name: "Look closer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(api.options).toHaveBeenLastCalledWith(
      expect.objectContaining({ pollingInterval: 5000 }),
    );
  });

  it("says a look found nothing it could back, instead of leaving it empty", () => {
    const dive = {
      id: "d1",
      status: "failed",
      question: "Price?",
      text: "",
      sources: [],
      askedByName: "Asha",
      createdAt: "2026-12-30T06:00:00Z",
    };
    api.data.current = list({ items: [item({ dives: [dive] })] });
    render(<WatchListSettings />);
    openItem();
    expect(screen.getByText(/found nothing it could back/)).toBeTruthy();
    expect(screen.getByText("Asked by Asha, 30 Dec 2026")).toBeTruthy();
  });

  it("takes one off after saying what that means", async () => {
    render(<WatchListSettings />);
    openItem();
    press("Take off the list");
    expect(screen.getByText(/won't add it again/)).toBeTruthy();
    press("Take it off");
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith("i1"));
  });

  it("someone who can't change it only reads", () => {
    api.data.current = list({ canEdit: false, on: false });
    render(<WatchListSettings />);
    openItem();
    expect(screen.getByText("The weekly checks are off.")).toBeTruthy();
    for (const name of ["Add to the list", "Look closer", "Take off the list"])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("says who fills an empty list, and when it didn't load", () => {
    api.data.current = list({ items: [] });
    const view = render(<WatchListSettings />);
    expect(screen.getByTestId("hub-watch-empty").textContent).toContain("adds a few each month");
    view.unmount();
    api.failed.current = true;
    render(<WatchListSettings />);
    expect(screen.getByText("The watch list didn't load.")).toBeTruthy();
  });
});
