import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  plan: { current: null as unknown },
  options: { current: null as unknown },
  putBack: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantPlanQuery: () => ({ data: h.plan.current }),
  useGetPutBackOptionsQuery: () => ({ data: h.options.current, isLoading: false }),
  // Like RTK's trigger: the request goes when called; unwrap waits for it.
  usePutBackMutation: () => [
    (args: unknown) => {
      const sent = h.putBack(args);
      return { unwrap: () => sent };
    },
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { TE1_COPY } from "@components/assistant-workspace/te1/copy";

import { PlanCard, addedLines } from "../plan/PlanCard";
import { HomeSavesContext } from "../useHomeField";
/* eslint-enable import/first */

const P = TE1_COPY.plan;
const T = TE1_COPY.putBack;

const PLAN = {
  template: { id: "helpline", name: "Helpline and crisis support" },
  gone: false,
  added: {
    lists: [
      {
        key: "callback_requests",
        name: "Callback requests",
        line: "People can ask for a call back.",
      },
    ],
    answers: { n: 2, names: ["What's your helpline phone number?", "When is it open?"] },
    checkups: { n: 7, at_risk: true },
    pack: "Mental health safety", // the server sends the pack's full name (RX1 H5)
  },
  behaves: [
    { text: "It asks one question at a time.", chip: "rule" },
    {
      text: "When someone is at risk, it gives the crisis reply and stops everything else.",
      chip: "fixed",
    },
  ],
  aims: [
    {
      outcome: "callback",
      text: "A call back, when someone wants to talk to a person. **Gentle:** it offers once after answering.",
    },
  ],
  later:
    "Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them.",
  not_on: true,
};

const OPTIONS = {
  gone: false,
  items: [
    {
      block: "instructions",
      name: "Your instructions",
      now: "Be brief.",
      template: "You answer for the organisation.",
    },
    {
      block: "skill:callback_requests",
      name: "Callback requests",
      now: "looks up. Offer a callback.",
      template: "adds. Offer a callback when someone wants to talk to a person.",
    },
  ],
};

const card = (props: Partial<React.ComponentProps<typeof PlanCard>> = {}) =>
  render(<PlanCard botId="b1" draft={false} canEdit live={false} onChange={vi.fn()} {...props} />);

describe("Here's what I'll do (TE1 §3)", () => {
  beforeEach(() => {
    h.plan.current = PLAN;
    h.options.current = OPTIONS;
    h.putBack.mockReset();
  });

  it("draws nothing until the plan arrives", () => {
    h.plan.current = undefined;
    const { container } = card();
    expect(container.innerHTML).toBe("");
  });

  it("draws nothing for an answer that isn't a plan", () => {
    h.plan.current = [] as never;
    const { container } = card();
    expect(container.innerHTML).toBe("");
  });

  it("says what the template added, how it behaves, what it aims for and what comes later", () => {
    card();
    expect(screen.getByText(P.title)).toBeTruthy();
    expect(screen.getByText(P.eyebrowLater)).toBeTruthy();
    // Made from, with the template's name in bold.
    expect(screen.getByText("Helpline and crisis support").tagName).toBe("STRONG");

    const added = within(screen.getByTestId("plan-added"));
    expect(added.getByText("Callback requests").tagName).toBe("STRONG");
    expect(added.getByText(/a list\. People can ask for a call back\./)).toBeTruthy();
    expect(
      added.getByText(/it now answers from: What's your helpline phone number, When is it open\./),
    ).toBeTruthy();
    expect(added.getByText(/to test it, including someone at risk\./)).toBeTruthy();
    expect(added.getByText("Mental health safety")).toBeTruthy();

    const behaves = within(screen.getByTestId("plan-behaves"));
    expect(behaves.getByText(P.ruleChip)).toBeTruthy();
    expect(behaves.getByText(P.fixedChip)).toBeTruthy();

    const aims = within(screen.getByTestId("plan-aims"));
    expect(aims.getByText("Gentle:").tagName).toBe("STRONG");
    expect(screen.getByTestId("plan-later").textContent).toContain(PLAN.later);
    expect(screen.getByTestId("plan-not-on").textContent).toContain("Not on yet.");
  });

  it("says Just set up while it is new and never turned on", () => {
    card({ draft: true, createdAt: new Date().toISOString() });
    expect(screen.getByText(P.eyebrowNew)).toBeTruthy();
  });

  it("with no template, says what it does now, has no Put back, and no goal", () => {
    h.plan.current = {
      ...PLAN,
      template: null,
      added: {
        lists: [],
        answers: { n: 0, names: [] },
        checkups: { n: 0, at_risk: false },
        pack: null,
      },
      aims: [],
      not_on: false,
    };
    card();
    expect(screen.getByText(P.madeFromNone)).toBeTruthy();
    expect(screen.queryByTestId("plan-added")).toBeNull();
    expect(screen.getByText(P.aimsNone)).toBeTruthy();
    expect(screen.queryByText(P.putBack)).toBeNull();
    expect(screen.queryByTestId("plan-not-on")).toBeNull();
  });

  it("when the template is gone, says so instead of offering Put back", () => {
    h.plan.current = { ...PLAN, template: null, gone: true };
    card();
    expect(screen.queryByText(P.putBack)).toBeNull();
    expect(screen.getByTestId("plan-gone").textContent).toBe(T.gone);
  });

  it("Change something opens the change panel", () => {
    const onChange = vi.fn();
    card({ onChange });
    fireEvent.click(screen.getByText(P.change));
    expect(onChange).toHaveBeenCalled();
  });

  it("hides the buttons from a viewer", () => {
    card({ canEdit: false });
    expect(screen.queryByText(P.change)).toBeNull();
    expect(screen.queryByText(P.putBack)).toBeNull();
  });

  it("leaves out what wasn't added", () => {
    expect(
      addedLines({
        lists: [],
        answers: { n: 0, names: [] },
        checkups: { n: 3, at_risk: false },
        pack: null,
      }),
    ).toEqual(["**3 check-up questions** to test it."]);
  });
});

describe("Put back to the template (TE1 §8)", () => {
  beforeEach(() => {
    h.plan.current = PLAN;
    h.options.current = OPTIONS;
    h.putBack.mockReset();
  });

  const open = (live = false) => {
    const changed = vi.fn();
    render(
      <HomeSavesContext.Provider value={{ changed, status: vi.fn() }}>
        <PlanCard botId="b1" draft={false} canEdit live={live} onChange={vi.fn()} />
      </HomeSavesContext.Provider>,
    );
    fireEvent.click(screen.getByText(P.putBack));
    return changed;
  };

  it("shows each part now and from the template, and never offers the owner's answers", () => {
    open();
    const dialog = screen.getByRole("dialog", { name: T.title });
    const first = within(screen.getByTestId("put-back-instructions"));
    expect(first.getByText(T.now)).toBeTruthy();
    expect(first.getByText("Be brief.")).toBeTruthy();
    expect(first.getByText(T.template)).toBeTruthy();
    expect(first.getByText("You answer for the organisation.")).toBeTruthy();
    expect(within(dialog).getByText(T.answers)).toBeTruthy();
    expect(within(dialog).getByText(T.answersNever)).toBeTruthy();
    const answers = within(dialog).getByLabelText(T.answers) as HTMLInputElement;
    expect(answers.disabled).toBe(true);
    // Nothing chosen yet: nothing to put back.
    expect(
      (screen.getByRole("button", { name: "Put back 0 thing(s)" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByText(T.live)).toBeNull();
  });

  it("puts back what was chosen, names it in the toast, and Undo sends the values back", async () => {
    h.putBack.mockResolvedValueOnce({
      done: ["Your instructions", "Callback requests"],
      live: false,
      undo: { instructions: { instructions: "Be brief." } },
    });
    h.putBack.mockResolvedValueOnce({ done: ["Your instructions"], live: false, undo: {} });
    const changed = open();
    fireEvent.click(screen.getByLabelText("Your instructions"));
    fireEvent.click(screen.getByLabelText("Callback requests"));
    fireEvent.click(screen.getByRole("button", { name: "Put back 2 thing(s)" }));

    await waitFor(() =>
      expect(h.putBack).toHaveBeenCalledWith({
        id: "b1",
        blocks: ["instructions", "skill:callback_requests"],
      }),
    );
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const [undo, message] = changed.mock.calls[0];
    expect(message).toBe("Put back: Your instructions, Callback requests.");
    // The dialog closes.
    expect(screen.queryByRole("dialog")).toBeNull();

    undo();
    expect(h.putBack).toHaveBeenLastCalledWith({
      id: "b1",
      blocks: ["instructions", "skill:callback_requests"],
      values: { instructions: { instructions: "Be brief." } },
    });
  });

  it("on a live bot, says the change waits for Publish changes", async () => {
    h.putBack.mockResolvedValueOnce({ done: ["Your instructions"], live: true, undo: {} });
    const changed = open(true);
    expect(screen.getByText(T.live)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Your instructions"));
    fireEvent.click(screen.getByRole("button", { name: "Put back 1 thing(s)" }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(changed.mock.calls[0][1]).toBe(`Put back: Your instructions. ${T.live}`);
  });

  it("keeps the dialog open and says so when it fails", async () => {
    h.putBack.mockRejectedValueOnce({ status: 500 });
    const changed = open();
    fireEvent.click(screen.getByLabelText("Your instructions"));
    fireEvent.click(screen.getByRole("button", { name: "Put back 1 thing(s)" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
  });
});
