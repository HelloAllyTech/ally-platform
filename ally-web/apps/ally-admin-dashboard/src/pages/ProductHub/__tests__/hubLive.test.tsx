import React from "react";

import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  HUB_SETTLE_MS,
  HUB_WATCH_MS,
  HubQueryState,
  hubWatch,
  useHeldValue,
  useSettling,
} from "../hubLive";
import { DetailSelect } from "../roadmap/OpportunityStage";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

// Audit 12-10: the Hub's shared ways of keeping a screen current and saying how a read went.

afterEach(() => vi.useRealTimers());

describe("hubWatch", () => {
  it("reads again on focus always, and polls slowly only while watching", () => {
    expect(hubWatch(false)).toMatchObject({ refetchOnFocus: true, pollingInterval: 0 });
    expect(hubWatch(true)).toMatchObject({
      refetchOnFocus: true,
      pollingInterval: HUB_WATCH_MS,
      skipPollingIfUnfocused: true,
    });
    expect(hubWatch(true, 120_000).pollingInterval).toBe(120_000);
  });
});

describe("useSettling", () => {
  it("is true for a while after working goes from true to false, then false", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ w }) => useSettling(w), {
      initialProps: { w: false },
    });
    expect(result.current).toBe(false);
    rerender({ w: true });
    expect(result.current).toBe(false);
    rerender({ w: false });
    expect(result.current).toBe(true);
    act(() => {
      vi.advanceTimersByTime(HUB_SETTLE_MS);
    });
    expect(result.current).toBe(false);
  });

  it("is never true on a first read that isn't working", () => {
    const { result } = renderHook(() => useSettling(false));
    expect(result.current).toBe(false);
  });

  it("stops settling at once when work starts again", () => {
    const { result, rerender } = renderHook(({ w }) => useSettling(w), {
      initialProps: { w: true },
    });
    rerender({ w: false });
    expect(result.current).toBe(true);
    rerender({ w: true });
    expect(result.current).toBe(false);
  });
});

describe("useHeldValue", () => {
  it("shows the picked value while saving, then Saved once the read catches up", async () => {
    let finish: (ok: boolean) => void = () => {};
    const { result, rerender } = renderHook(({ saved }) => useHeldValue(saved), {
      initialProps: { saved: "a" },
    });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.hold("b", () => new Promise<boolean>(r => (finish = r)));
    });
    expect(result.current.value).toBe("b");
    expect(result.current.saving).toBe(true);
    await act(async () => {
      finish(true);
      await done;
    });
    // The save went through but the read hasn't come back: still "b", not a jump back to "a".
    expect(result.current.value).toBe("b");
    rerender({ saved: "b" });
    expect(result.current.saving).toBe(false);
    expect(result.current.saved).toBe(true);
  });

  it("goes back to the saved value at once when the save is refused", async () => {
    const { result } = renderHook(() => useHeldValue("a"));
    await act(async () => {
      await result.current.hold("b", async () => false);
    });
    expect(result.current.value).toBe("a");
    expect(result.current.saving).toBe(false);
  });
});

describe("HubQueryState", () => {
  const q = (over: Record<string, unknown> = {}) => ({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...over,
  });

  it("says it's loading, never empty, while the first read runs", () => {
    render(
      <HubQueryState query={q({ isLoading: true })} loading="Loading people…">
        <p>Nobody yet</p>
      </HubQueryState>,
    );
    // The design-system loading line is itself a status inside the outer one; the words are in both.
    const statuses = screen.getAllByRole("status");
    expect(statuses[0].textContent).toMatch(/Loading people…/);
    expect(screen.queryByText("Nobody yet")).toBeNull();
  });

  it("says a failed read failed, with Retry, never empty or 'you can't'", () => {
    const query = q({ isError: true, error: { status: 500 } });
    render(
      <HubQueryState query={query} failed="Couldn't load the comments.">
        <p>No comments yet.</p>
      </HubQueryState>,
    );
    expect(screen.getByRole("alert").textContent).toMatch(/Couldn't load the comments\./);
    expect(screen.queryByText("No comments yet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(query.refetch).toHaveBeenCalled();
  });

  it("shows its not-found line on a 404 when it has one", () => {
    render(
      <HubQueryState query={q({ isError: true, error: { status: 404 } })} notFound={<p>Gone</p>}>
        <p>data</p>
      </HubQueryState>,
    );
    expect(screen.getByText("Gone")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps data already on screen when a later read fails", () => {
    render(
      <HubQueryState query={q({ data: [1], isError: true })}>
        <p>the data</p>
      </HubQueryState>,
    );
    expect(screen.getByText("the data")).toBeTruthy();
  });
});

// #16: the Opportunity's goal, month and size keep what was picked while they save.
describe("DetailSelect", () => {
  const options = [
    { value: "", label: "None" },
    { value: "m", label: "M" },
  ];

  it("holds the pick while it saves, and says Saved when the read agrees", async () => {
    let finish: (ok: boolean) => void = () => {};
    const onChange = vi.fn(() => new Promise<boolean>(r => (finish = r)));
    const { rerender } = render(
      <DetailSelect id="s" label="Size" value="" options={options} onChange={onChange} />,
    );
    const select = screen.getByRole("combobox", { name: "Size" });
    await pickOption(select, "M");
    expect(onChange).toHaveBeenCalledWith("m");
    expect(select.textContent).toBe("M");
    expect(screen.getByRole("status").textContent).toBe("Saving…");
    await act(async () => finish(true));
    rerender(<DetailSelect id="s" label="Size" value="m" options={options} onChange={onChange} />);
    expect(select.textContent).toBe("M");
    expect(screen.getByRole("status").textContent).toBe("Saved");
  });

  it("goes back when the save is refused", async () => {
    render(
      <DetailSelect id="s" label="Size" value="" options={options} onChange={async () => false} />,
    );
    const select = screen.getByRole("combobox", { name: "Size" });
    await pickOption(select, "M");
    await act(async () => {});
    expect(select.textContent).toBe("None");
  });
});
