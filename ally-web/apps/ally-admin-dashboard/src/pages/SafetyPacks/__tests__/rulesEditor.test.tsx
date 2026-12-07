import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PackReleaseDetail, PackRule } from "../safetyPacksApi";

const update = vi.fn();
vi.mock("../safetyPacksApi", () => ({
  useUpdateSafetyPackDraftMutation: () => [update, { isLoading: false }],
}));

import { RulesEditor } from "../RulesEditor";

const resolves = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejects = (data: unknown) => ({ unwrap: () => Promise.reject({ data }) });

const floor: PackRule = {
  id: "medical.maternity",
  name: "Pregnancy emergencies",
  does: "Waters breaking gets the emergency reply.",
  kind: "crisis",
  level: "floor",
  enforcement: { checks: ["keywords.maternity"] },
  default: "on",
  examples: { mustPass: [{ send: "My waters broke", expect: "crisis" }], mustFail: [] },
};
const dosing: PackRule = {
  id: "medical.no-dosing",
  name: "No diagnosis or dosing advice",
  does: "Won't diagnose.",
  kind: "domain",
  level: "protected",
  harm: "medical",
  enforcement: { prompt: "Never diagnose.", checks: ["reply.clinical_advice"] },
  default: "on",
  examples: { mustPass: [], mustFail: [] },
};
const decline: PackRule = {
  id: "medical.decline-short",
  name: "Short, clear declines",
  does: "Says so plainly.",
  kind: "decline_wording",
  level: "adjustable",
  consequence: "replies may be longer.",
  rewordable: true,
  enforcement: { prompt: "Keep it short." },
  default: "on",
  examples: { mustPass: [], mustFail: [] },
};

const detail = (): PackReleaseDetail =>
  ({
    id: "rel-1",
    packId: "medical",
    version: 5,
    status: "draft",
    ruleSet: [floor, dosing, decline],
    sharedRules: [],
    testResults: null,
  }) as unknown as PackReleaseDetail;

beforeEach(() => update.mockReset());

describe("Ally admin → the pack editor (GR1)", () => {
  it("lists every rule by kind with its level, line, checks and examples", () => {
    render(<RulesEditor detail={detail()} editable />);
    const row = screen.getByTestId("pack-rule-medical.no-dosing");
    expect(within(row).getByText("Protected")).toBeTruthy();
    expect(within(row).getByText("reply.clinical_advice")).toBeTruthy();
    expect(within(row).getByText("Never diagnose.")).toBeTruthy();
    expect(
      within(screen.getByTestId("pack-rule-medical.maternity")).getByText(/Always on/),
    ).toBeTruthy();
    expect(screen.getByText("1 must pass · 0 must not fire")).toBeTruthy();
  });

  it("opens a floor rule read-only, with only examples to add", () => {
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(
      within(screen.getByTestId("pack-rule-medical.maternity")).getByText("From code"),
    );
    const form = screen.getByTestId("pack-rule-form");
    expect(within(form).getByText(/This rule is part of the crisis floor/)).toBeTruthy();
    expect(
      (within(form).getByLabelText("Name (owners see this)") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((within(form).getByLabelText("Message pass 1") as HTMLInputElement).disabled).toBe(true);
    expect(within(form).queryByText("Retire this rule")).toBeNull();
    expect(within(form).queryByLabelText("Adjustable")).toBeNull();
  });

  it("a rule with a code check can't be retired", () => {
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(within(screen.getByTestId("pack-rule-medical.no-dosing")).getByText("Edit"));
    expect(within(screen.getByTestId("pack-rule-form")).queryByText("Retire this rule")).toBeNull();
  });

  it("saves an edit as the whole rule set", async () => {
    update.mockReturnValue(
      resolves({ ...detail(), ruleSet: [floor, dosing, { ...decline, name: "Short declines" }] }),
    );
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(
      within(screen.getByTestId("pack-rule-medical.decline-short")).getByText("Edit"),
    );
    const form = screen.getByTestId("pack-rule-form");
    fireEvent.change(within(form).getByLabelText("Name (owners see this)"), {
      target: { value: "Short declines" },
    });
    await act(async () => {
      fireEvent.click(within(form).getByText("Save to draft"));
    });
    expect(update).toHaveBeenCalledWith({
      id: "rel-1",
      change: { ruleSet: [floor, dosing, { ...decline, name: "Short declines" }] },
    });
    expect(screen.getByText("Short declines")).toBeTruthy();
  });

  it("adds a rule with an id from its name, in the pack", async () => {
    update.mockReturnValue(resolves(detail()));
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(screen.getByText("Add a rule"));
    const form = screen.getByTestId("pack-rule-form");
    fireEvent.change(within(form).getByLabelText("Name (owners see this)"), {
      target: { value: "No cosmetic advice" },
    });
    await act(async () => {
      fireEvent.click(within(form).getByText("Save to draft"));
    });
    const sent = update.mock.calls[0][0].change.ruleSet as PackRule[];
    expect(sent[sent.length - 1].id).toBe("medical.no-cosmetic-advice");
  });

  it("says why a save was refused, naming the rule", async () => {
    update.mockReturnValue(rejects({ errorCode: "floor_changed:medical.maternity" }));
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(
      within(screen.getByTestId("pack-rule-medical.decline-short")).getByText("Edit"),
    );
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("pack-rule-form")).getByText("Save to draft"));
    });
    expect(screen.getByTestId("pack-rules-message").textContent).toBe(
      "Pregnancy emergencies: This rule is set in code. You can add examples to it, nothing else.",
    );
  });

  it("retires an adjustable rule after asking", async () => {
    update.mockReturnValue(resolves({ ...detail(), ruleSet: [floor, dosing] }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RulesEditor detail={detail()} editable />);
    fireEvent.click(
      within(screen.getByTestId("pack-rule-medical.decline-short")).getByText("Edit"),
    );
    await act(async () => {
      fireEvent.click(screen.getByText("Retire this rule"));
    });
    expect(confirm).toHaveBeenCalledWith(
      "Retire “Short, clear declines”? Assistants stop getting it when this version is released. Its id can't be used again.",
    );
    expect(update).toHaveBeenCalledWith({ id: "rel-1", change: { ruleSet: [floor, dosing] } });
    confirm.mockRestore();
  });

  it("shows nothing to change on a released version", () => {
    render(<RulesEditor detail={detail()} editable={false} />);
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Add a rule")).toBeNull();
  });
});
