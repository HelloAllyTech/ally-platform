import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  data: { current: null as unknown },
  apply: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetTemplateUpgradeQuery: () => ({ data: h.data.current }),
  useApplyTemplateUpgradeMutation: () => [
    (args: unknown) => ({ unwrap: () => h.apply(args) }),
    { isLoading: false },
  ],
}));

// eslint-disable-next-line import/first
import { SS1_COPY } from "../copy/ss1";
// eslint-disable-next-line import/first
import { TemplateUpgrade, upgradeValue } from "../sections/TemplateUpgrade";

const c = SS1_COPY.upgrade;

const VIEW = {
  available: true,
  template: { id: "lib-ssi-small-steps", name: "Small steps for low mood" },
  from: 1,
  to: 3,
  changes: [
    {
      part: "session",
      label: "Guided session",
      current: null,
      next: { title: "Small steps", steps: [{}, {}, {}] },
      edited: false,
    },
    {
      part: "purpose",
      label: "What it is for",
      current: "guide",
      next: "session",
      edited: false,
    },
    {
      part: "instructions",
      label: "Instructions",
      current: "Our own words.",
      next: "Each step is sent exactly as Saathi wrote it.",
      edited: true,
    },
  ],
  notes: ['Your document "Session guide: Small steps" is kept.'],
  checkups: { add: 8, pause: 5 },
};

describe("TemplateUpgrade (SS1 S10)", () => {
  beforeEach(() => {
    h.data.current = null;
    h.apply.mockReset();
  });

  it("draws nothing when no upgrade is offered", () => {
    h.data.current = { available: false, reason: "no_template" };
    const { container } = render(<TemplateUpgrade botId="b1" live={false} />);
    expect(container.innerHTML).toBe("");
    h.data.current = undefined;
    const { container: empty } = render(<TemplateUpgrade botId="b1" live={false} />);
    expect(empty.innerHTML).toBe("");
  });

  it("lists each change beside the new text, and asks only about the edited part", () => {
    h.data.current = VIEW;
    render(<TemplateUpgrade botId="b1" live={false} />);
    expect(
      screen.getByText("A guided version of “Small steps for low mood” is ready"),
    ).toBeTruthy();
    fireEvent.click(screen.getByText(c.see));
    expect(screen.getByText("“Small steps”, 3 steps")).toBeTruthy();
    expect(screen.getByText(c.purposeSession)).toBeTruthy();
    // One question, for the part the owner wrote themselves; theirs is chosen to start with.
    expect(screen.getAllByText(c.edited)).toHaveLength(1);
    const keep = screen.getByLabelText(new RegExp(c.keepMine)) as HTMLInputElement;
    expect(keep.checked).toBe(true);
    expect(screen.getByText(/Adds 8 checkup questions/)).toBeTruthy();
    expect(screen.getByText(/Pauses 5/)).toBeTruthy();
    expect(screen.getByText(VIEW.notes[0])).toBeTruthy();
    expect(screen.getByText(c.undo)).toBeTruthy();
  });

  it("sends the owner's choice, then says what was saved and that the checkup runs", async () => {
    h.data.current = VIEW;
    h.apply.mockResolvedValue({
      upgraded: true,
      applied: [{ part: "session" }, { part: "purpose" }, { part: "instructions" }],
      kept: [],
      failed: [],
      checkups: { added: 8, paused: 5, runId: "r1" },
      notes: [],
    });
    render(<TemplateUpgrade botId="b1" live={false} />);
    fireEvent.click(screen.getByText(c.see));
    fireEvent.click(screen.getByLabelText(new RegExp(c.useNew)));
    fireEvent.click(screen.getByText(c.apply));
    await waitFor(() =>
      expect(h.apply).toHaveBeenCalledWith({ id: "b1", choices: { instructions: "new" } }),
    );
    expect(await screen.findByText(c.done)).toBeTruthy();
    expect(screen.getByText(c.checkupRunning)).toBeTruthy();
  });

  it("on a live assistant, says the changes wait for Apply, and names any part not changed", async () => {
    h.data.current = VIEW;
    h.apply.mockResolvedValue({
      upgraded: false,
      applied: [{ part: "session" }],
      kept: [],
      failed: [{ part: "purpose", label: "What it is for", message: "x" }],
      checkups: { added: 0, paused: 0, runId: null },
      notes: [],
    });
    render(<TemplateUpgrade botId="b1" live />);
    fireEvent.click(screen.getByText(c.see));
    expect(screen.getByText(c.waits)).toBeTruthy();
    fireEvent.click(screen.getByText(c.apply));
    expect(await screen.findByText(c.doneWaiting)).toBeTruthy();
    expect(screen.getByText(/What it is for/)).toBeTruthy();
  });

  it("says nothing changed when the upgrade fails", async () => {
    h.data.current = VIEW;
    h.apply.mockRejectedValue(new Error("down"));
    render(<TemplateUpgrade botId="b1" live={false} />);
    fireEvent.click(screen.getByText(c.see));
    fireEvent.click(screen.getByText(c.apply));
    expect(await screen.findByText(c.error)).toBeTruthy();
  });

  it("puts each kind of value in words", () => {
    const change = (part: string) => ({
      part,
      label: "",
      current: null,
      next: null,
      edited: false,
    });
    expect(upgradeValue(change("alwaysRead") as never, ["a", "b"])).toBe("2 documents");
    expect(upgradeValue(change("extraNever") as never, ["one", "two"])).toBe("one\ntwo");
    expect(upgradeValue(change("instructions") as never, "")).toBe(c.none);
    expect(upgradeValue(change("tone") as never, "warm")).toBe("warm");
  });
});
