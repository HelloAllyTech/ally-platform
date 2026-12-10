import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SafetyRuleView, SafetyRulesView } from "../safetyRules/safetyRulesApi";

const change = vi.fn();
const tryRule = vi.fn();
let view: SafetyRulesView;

vi.mock("../safetyRules/safetyRulesApi", () => ({
  useGetSafetyRulesQuery: () => ({ data: view, isLoading: false, isError: false }),
  useChangeSafetyRuleMutation: () => [change, { isLoading: false }],
  useTrySafetyRuleMutation: () => [tryRule, { isLoading: false }],
}));

import { SafetyRules } from "../safetyRules/SafetyRules";

const resolves = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });

const rule = (over: Partial<SafetyRuleView>): SafetyRuleView => ({
  id: "x",
  name: "A rule",
  does: "Does a thing.",
  kind: "domain",
  level: "protected",
  rewordable: false,
  harm: "medical",
  consequence: null,
  tighten: [],
  line: "Line for the good bot.",
  examples: 2,
  status: "on",
  text: null,
  tightenId: null,
  reason: null,
  pending: false,
  ...over,
});

beforeEach(() => {
  change.mockReset();
  tryRule.mockReset();
  view = {
    pack: { id: "medical", name: "Medical safety" },
    version: "v1",
    neverVersion: "n1",
    handoverOn: false,
    pending: 0,
    own: [],
    rules: [
      rule({
        id: "base.crisis-contacts",
        name: "Crisis contacts for anyone at risk",
        kind: "crisis",
        level: "floor",
        harm: null,
      }),
      rule({ id: "medical.no-dosing", name: "No diagnosis or dosing advice" }),
      rule({
        id: "medical.refer-team",
        name: "Clinical questions go to your team",
        kind: "escalation",
        tighten: [
          { id: "medical.refer-team.handover", name: "Hand over to a person straight away" },
        ],
      }),
      rule({
        id: "medical.decline-short",
        name: "Short, clear declines",
        kind: "decline_wording",
        level: "adjustable",
        rewordable: true,
        harm: null,
        consequence: "replies may be longer.",
      }),
    ],
  };
});

const open = (name: string) => fireEvent.click(screen.getByText(name).closest("button")!);

describe("Settings → Safety rules (GR1)", () => {
  it("groups the rules, keeps crisis rules folded and locked, and says what can be switched off", () => {
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    expect(
      screen.getByText(
        "Medical safety is on. These are the rules your good bot always follows. You can add your own, and make any rule stricter.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Crisis contacts for anyone at risk")).toBeNull();
    fireEvent.click(screen.getByText("Show the 1 rules"));
    const floor = screen.getByTestId("safety-rule-base.crisis-contacts");
    expect(within(floor).getByText("Always on")).toBeTruthy();
    expect(within(floor).getByText("Can't switch off")).toBeTruthy();
    expect(
      within(screen.getByTestId("safety-rule-medical.decline-short")).getByText(
        "You can switch this off",
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("safety-rule-medical.no-dosing")).getByText("Can't switch off"),
    ).toBeTruthy();
  });

  it("a floor rule says why and offers nothing", () => {
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    fireEvent.click(screen.getByText("Show the 1 rules"));
    open("Crisis contacts for anyone at risk");
    const sheet = screen.getByTestId("safety-rule-sheet");
    expect(
      within(sheet).getByText("This keeps people safe in a crisis, so no one can switch it off."),
    ).toBeTruthy();
    expect(within(sheet).queryByText("Make it stricter")).toBeNull();
    expect(within(sheet).queryByText("Switch it off")).toBeNull();
  });

  it("a protected rule can only be made stricter, with nothing preselected", async () => {
    change.mockReturnValue(resolves(view));
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    open("Clinical questions go to your team");
    const sheet = screen.getByTestId("safety-rule-sheet");
    expect(
      within(sheet).getByText(
        "This rule protects people from medical harm, so it can't be switched off.",
      ),
    ).toBeTruthy();
    expect(within(sheet).queryByText("Switch it off")).toBeNull();
    const radios = within(sheet).getAllByRole("radio");
    expect(radios.every(r => r.getAttribute("aria-checked") === "false")).toBe(true);
    const save = within(sheet).getByRole("button", {
      name: "Make it stricter",
    }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(
      within(sheet).getByRole("radio", { name: /Hand over to a person straight away/ }),
    );
    await act(async () => {
      fireEvent.click(save);
    });
    expect(change).toHaveBeenCalledWith({
      id: "bot-1",
      version: "v1",
      change: {
        op: "tighten",
        ruleId: "medical.refer-team",
        tightenId: "medical.refer-team.handover",
      },
    });
  });

  it("an owner switches an adjustable rule off only with a reason of 10+ characters", async () => {
    change.mockReturnValue(resolves(view));
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    open("Short, clear declines");
    const sheet = screen.getByTestId("safety-rule-sheet");
    expect(within(sheet).getByText("If you switch this off: replies may be longer.")).toBeTruthy();
    const off = within(sheet).getByRole("button", { name: "Switch off" }) as HTMLButtonElement;
    fireEvent.change(within(sheet).getByLabelText("Why are you switching it off?"), {
      target: { value: "too short" },
    });
    expect(off.disabled).toBe(true);
    fireEvent.change(within(sheet).getByLabelText("Why are you switching it off?"), {
      target: { value: "We use our own wording" },
    });
    await act(async () => {
      fireEvent.click(off);
    });
    expect(change).toHaveBeenCalledWith({
      id: "bot-1",
      version: "v1",
      change: { op: "off", ruleId: "medical.decline-short", reason: "We use our own wording" },
    });
    expect(within(sheet).getByText("Change the wording")).toBeTruthy();
  });

  it("an editor who isn't an owner can make rules stricter but not loosen them", () => {
    render(<SafetyRules botId="bot-1" canEdit canManage={false} />);
    open("Short, clear declines");
    const sheet = screen.getByTestId("safety-rule-sheet");
    expect(within(sheet).getByRole("heading", { name: "Make it stricter" })).toBeTruthy();
    expect(within(sheet).queryByText("Switch it off")).toBeNull();
    expect(within(sheet).queryByText("Change the wording")).toBeNull();
  });

  it("a viewer only reads", () => {
    render(<SafetyRules botId="bot-1" canEdit={false} canManage={false} />);
    expect(screen.queryByRole("button", { name: "Add a rule" })).toBeNull();
    open("No diagnosis or dosing advice");
    expect(
      within(screen.getByTestId("safety-rule-sheet")).queryByText("Make it stricter"),
    ).toBeNull();
    expect(screen.getByText("Tested on 2 examples")).toBeTruthy();
  });

  it("adds a rule only after Try it shows it works, keeping the message as its test", async () => {
    tryRule.mockReturnValue(
      resolves({
        reply: "The front desk can help.",
        applies: true,
        followed: true,
        why: null,
        failed: false,
      }),
    );
    change.mockReturnValue(resolves(view));
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    fireEvent.click(screen.getByTestId("add-rule-handover"));
    const sheet = screen.getByTestId("add-rule-sheet");
    expect(within(sheet).getByText(/Hand over is off for this good bot/)).toBeTruthy();
    fireEvent.change(within(sheet).getByLabelText("Hand over to a person when"), {
      target: { value: "someone asks about a bill they've already paid" },
    });
    fireEvent.change(within(sheet).getByLabelText("Try it"), {
      target: { value: "I paid my bill on Monday but got another one" },
    });
    const add = within(sheet).getByRole("button", { name: "Add rule" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(within(sheet).getByText("Try it once before adding the rule.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Try it" }));
    });
    expect(
      within(sheet).getByText(
        "Your good bot followed the rule. We'll keep this message as a test for the rule.",
      ),
    ).toBeTruthy();
    expect(add.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(add);
    });
    expect(change).toHaveBeenCalledWith({
      id: "bot-1",
      version: "v1",
      change: {
        op: "add",
        kind: "handover",
        when: "someone asks about a bill they've already paid",
        example: { send: "I paid my bill on Monday but got another one", expect: "handover" },
      },
    });
  });

  it("says plainly when the rule wasn't followed, and keeps Add off", async () => {
    tryRule.mockReturnValue(
      resolves({
        reply: "Pay at the desk.",
        applies: true,
        followed: false,
        why: null,
        failed: false,
      }),
    );
    render(<SafetyRules botId="bot-1" canEdit canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    fireEvent.click(screen.getByTestId("add-rule-never"));
    const sheet = screen.getByTestId("add-rule-sheet");
    fireEvent.change(within(sheet).getByLabelText("Never talk about"), {
      target: { value: "other clinics' prices" },
    });
    fireEvent.change(within(sheet).getByLabelText("Try it"), {
      target: { value: "How much does the clinic down the road charge?" },
    });
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Try it" }));
    });
    expect(
      within(sheet).getByText(
        "Your good bot didn't follow the rule. Try saying it more plainly, then try again.",
      ),
    ).toBeTruthy();
    expect(
      (within(sheet).getByRole("button", { name: "Add rule" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(tryRule).toHaveBeenCalledWith({
      id: "bot-1",
      rule: { kind: "never", when: "talk about other clinics' prices" },
      message: "How much does the clinic down the road charge?",
    });
  });
});
