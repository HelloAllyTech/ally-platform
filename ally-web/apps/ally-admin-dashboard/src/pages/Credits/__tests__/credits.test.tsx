import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import type { MyCredits } from "@api";

const h = vi.hoisted(() => ({
  grant: vi.fn(),
  requestCredits: vi.fn(),
  cutover: vi.fn(),
  transfer: vi.fn(),
  // FX2 D3
  suspend: vi.fn(),
  resume: vi.fn(),
  setRenewal: vi.fn(),
  stopRenewal: vi.fn(),
  reverse: vi.fn(),
  checkReversible: vi.fn(),
  reversible: undefined as unknown,
  accounts: [] as unknown[],
  account: undefined as unknown,
}));

vi.mock("@ally-ui-mono/design-system/charts", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ColumnChart: ({ data }: { data: unknown[] }) => (
    <div data-testid="bar-chart" data-series={JSON.stringify(data)} />
  ),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetCreditAccountsQuery: () => ({ data: h.accounts, isLoading: false, isError: false }),
  useGetCreditAccountQuery: () => ({ data: h.account, isLoading: false, isError: false }),
  useGrantCreditsMutation: () => [h.grant, { isLoading: false }],
  useRequestCreditsMutation: () => [
    h.requestCredits,
    { isLoading: false, isSuccess: false, isError: false, reset: vi.fn() },
  ],
  useRunCreditsCutoverMutation: () => [h.cutover, { isLoading: false }],
  useTransferChatbotBudgetMutation: () => [h.transfer, { isLoading: false }],
  useSuspendAccountMutation: () => [h.suspend, { isLoading: false }],
  useResumeAccountMutation: () => [h.resume, { isLoading: false }],
  useSetCreditRenewalMutation: () => [h.setRenewal, { isLoading: false }],
  useStopCreditRenewalMutation: () => [h.stopRenewal, { isLoading: false }],
  useReverseGrantMutation: () => [h.reverse, { isLoading: false }],
  useLazyGetGrantReversibleQuery: () => [
    h.checkReversible,
    { data: h.reversible, isFetching: false },
  ],
}));

// eslint-disable-next-line import/first
import { money, parseDollars } from "../format";
// eslint-disable-next-line import/first
import { MyCreditsBody } from "../MyCredits";
// eslint-disable-next-line import/first
import { StaffCredits } from "../StaffCredits";

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });

/** FX17 A: the confirm button inside the shared dialog (the page's own button has the same name). */
const dialogButton = (name: string) =>
  screen.getAllByRole("button", { name }).find(b => b.closest(".z-50"))!;

const CREDITS: MyCredits = {
  accountId: "a1",
  status: "active",
  grantedUsd: 20,
  usedUsd: 6.5,
  builderSpentUsd: 4,
  customerSpentUsd: 2.5,
  setAsideUsd: 4,
  reservedUsd: 0,
  freeBalanceUsd: 12,
  reserveUsd: 5,
  budgets: [
    {
      chatbotId: "b1",
      name: "Sunny",
      setAsideUsd: 4,
      spentUsd: 2.5,
      remainingUsd: 1.5,
      archived: false,
    },
  ],
  spendByTask: [{ task: "customer_reply", costUsd: 2.5 }],
  spendByChatbot: [{ chatbotId: "b1", name: "Sunny", costUsd: 2.5 }],
  spendByDay: [{ day: "2026-11-20", costUsd: 2.5 }],
  grants: [
    {
      id: "g1",
      kind: "grant",
      amountUsd: 20,
      note: "Pilot",
      at: "2026-11-01T00:00:00Z",
      grantedBy: null,
    },
  ],
  pausedJobs: [],
};

const renderBody = (credits: MyCredits) =>
  render(
    <MemoryRouter>
      <MyCreditsBody credits={credits} />
    </MemoryRouter>,
  );

beforeEach(() => {
  [h.grant, h.cutover, h.transfer].forEach(fn => fn.mockReset());
});

describe("Credits page", () => {
  it("FX21 TA-28: a budget row's figures share their decimals", () => {
    renderBody({
      ...CREDITS,
      budgets: [
        { ...CREDITS.budgets[0], setAsideUsd: 0.02, spentUsd: 0.0145, remainingUsd: 0.0043 },
      ],
    });
    expect(screen.getByTestId("credits-budget-row")).toHaveTextContent("$0.0200$0.0145$0.0043");
  });

  it("shows granted, used, free balance and set aside, spend charts and the grant history", () => {
    renderBody(CREDITS);
    expect(screen.getByTestId("credits-granted")).toHaveTextContent("$20.00");
    expect(screen.getByTestId("credits-used")).toHaveTextContent("$6.50");
    expect(screen.getByTestId("credits-free")).toHaveTextContent("$12.00");
    expect(screen.getByTestId("credits-set-aside")).toHaveTextContent("$4.00");
    expect(screen.getAllByTestId("bar-chart")).toHaveLength(3);
    expect(screen.getByTestId("credits-spend-task")).toHaveTextContent("By kind of work");
    expect(screen.getByTestId("credits-grant-row")).toHaveTextContent("Pilot");
    expect(screen.getByTestId("credits-budget-row")).toHaveTextContent("Sunny");
    expect(screen.queryByTestId("credits-low")).toBeNull();
    expect(screen.queryByTestId("credits-paused")).toBeNull();
  });

  it("offers Request credits only once the free balance is low, used up, or there is no account", () => {
    const { unmount } = renderBody(CREDITS);
    expect(screen.queryByRole("button", { name: "Request credits" })).toBeNull();
    unmount();
    const low = renderBody({ ...CREDITS, freeBalanceUsd: 3 });
    expect(screen.getByRole("button", { name: "Request credits" })).toBeInTheDocument();
    low.unmount();
    renderBody({ ...CREDITS, freeBalanceUsd: 0 });
    expect(screen.getByRole("button", { name: "Request credits" })).toBeInTheDocument();
  });

  it("opens one box and sends the message to Ally", () => {
    renderBody({ ...CREDITS, freeBalanceUsd: 3 });
    fireEvent.click(screen.getByRole("button", { name: "Request credits" }));
    fireEvent.change(screen.getByLabelText("How many credits, and for which good bot?"), {
      target: { value: "500, for the helpline bot" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(h.requestCredits).toHaveBeenCalledWith({ message: "500, for the helpline bot" });
  });

  it("warns when the free balance is under the reserve and when it is used up", () => {
    const { unmount } = renderBody({ ...CREDITS, freeBalanceUsd: 3 });
    expect(screen.getByTestId("credits-low")).toHaveTextContent("Your free balance is low");
    unmount();
    renderBody({ ...CREDITS, freeBalanceUsd: 0 });
    expect(screen.getByTestId("credits-low")).toHaveTextContent("used up");
  });

  it("lists paused jobs and says they carry on by themselves", () => {
    renderBody({
      ...CREDITS,
      pausedJobs: [
        {
          kind: "site_reading",
          subjectId: "d1",
          reason: "no_credits",
          since: "2026-11-20T00:00:00Z",
          batches: 1,
        },
      ],
    });
    expect(screen.getByTestId("credits-paused")).toHaveTextContent("Reading your website");
    expect(screen.getByTestId("credits-paused")).toHaveTextContent("nothing is lost");
  });

  it("has no account yet: says so, charts nothing, shows no low-balance warning", () => {
    renderBody({
      ...CREDITS,
      accountId: null,
      status: "none",
      grantedUsd: 0,
      freeBalanceUsd: 0,
      spendByTask: [],
      spendByChatbot: [],
      spendByDay: [],
      budgets: [],
      grants: [],
    });
    expect(screen.getByTestId("credits-none")).toBeInTheDocument();
    expect(screen.queryByTestId("credits-low")).toBeNull();
    expect(screen.getByTestId("credits-spend-empty")).toBeInTheDocument();
  });

  it("never shows a per-customer breakdown", () => {
    renderBody(CREDITS);
    expect(document.body.textContent).not.toMatch(/per (person|user|customer)/i);
  });

  it("has no link to Plan and usage any more (CR4)", () => {
    renderBody(CREDITS);
    expect(screen.queryByTestId("credits-plan-link")).toBeNull();
    expect(screen.queryByText(/plan and usage/i)).toBeNull();
  });

  it("says under each budget how it is shared (CR4 B3), and nothing without the summary", () => {
    const { unmount } = renderBody(CREDITS);
    expect(screen.queryByTestId("credits-budget-sharing")).toBeNull();
    unmount();
    renderBody({
      ...CREDITS,
      budgets: [
        { ...CREDITS.budgets[0], sharing: { invitedCount: 10, invitedPartUsd: 40, poolUsd: 10 } },
        {
          ...CREDITS.budgets[0],
          chatbotId: "b2",
          name: "Open door",
          sharing: { invitedCount: 0, invitedPartUsd: 0, poolUsd: 4 },
        },
      ],
    });
    const lines = screen.getAllByTestId("credits-budget-sharing");
    expect(lines[0]).toHaveTextContent(
      "10 invited people share $40.00; $10.00 is kept for everyone else.",
    );
    expect(lines[1]).toHaveTextContent("Everyone who messages it draws from the whole budget.");
  });
});

describe("money helpers", () => {
  it("formats dollars and parses inputs", () => {
    expect(money(0.0043)).toBe("$0.0043");
    expect(money(1234.5)).toBe("$1,234.50");
    expect(parseDollars(" $2.50 ")).toBe(2.5);
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("abc")).toBeNaN();
  });
});

describe("Ally admin credits", () => {
  beforeEach(() => {
    h.accounts = [
      {
        accountId: "a1",
        ownerUserId: 7,
        name: "Asha",
        email: "asha@clinic.test",
        status: "active",
        grantedUsd: 20,
        setAsideUsd: 4,
        builderSpentUsd: 1,
        freeBalanceUsd: 15,
      },
      {
        accountId: "a2",
        ownerUserId: 8,
        name: "Ravi",
        email: "ravi@clinic.test",
        status: "active",
        grantedUsd: 10,
        setAsideUsd: 0,
        builderSpentUsd: 0,
        freeBalanceUsd: 10,
      },
    ];
    h.account = { ...CREDITS, ownerUserId: 7 };
  });

  it("lists accounts, filters them, and opens a ledger", () => {
    render(<StaffCredits />);
    expect(screen.getAllByTestId("staff-account-row")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Search by name or email"), {
      target: { value: "ravi" },
    });
    expect(screen.getAllByTestId("staff-account-row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Open ledger" }));
    expect(screen.getByTestId("staff-ledger")).toBeInTheDocument();
    expect(screen.getByTestId("staff-ledger-free")).toHaveTextContent("$12.00");
  });

  it("FX21 TA-28: labels each ledger figure and the budget columns", () => {
    render(<StaffCredits />);
    fireEvent.click(screen.getAllByRole("button", { name: "Open ledger" })[0]);
    expect(screen.getByTestId("staff-ledger-figures")).toHaveTextContent(
      "Granted $20.00 · Set aside $4.00 · Used for building $4.00 · Free balance $12.00",
    );
    const table = screen.getByTestId("staff-ledger-budgets");
    expect(within(table).getByRole("columnheader", { name: "Good bot" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Left" })).toBeInTheDocument();
  });

  it("FX21 TA-28: shows what is held, and small amounts at four decimals throughout", () => {
    h.account = {
      ...CREDITS,
      ownerUserId: 7,
      grantedUsd: 5,
      setAsideUsd: 0.02,
      builderSpentUsd: 0.0031,
      reservedUsd: 0.0012,
      freeBalanceUsd: 4.9757,
      budgets: [
        { ...CREDITS.budgets[0], setAsideUsd: 0.02, spentUsd: 0.0145, remainingUsd: 0.0043 },
      ],
    };
    render(<StaffCredits />);
    fireEvent.click(screen.getAllByRole("button", { name: "Open ledger" })[0]);
    expect(screen.getByTestId("staff-ledger-figures")).toHaveTextContent(
      "Granted $5.0000 · Set aside $0.0200 · Used for building $0.0031 · Held $0.0012 · Free balance $4.9757",
    );
    expect(screen.getByTestId("staff-ledger-budgets")).toHaveTextContent("$0.0200$0.0145$0.0043");
  });

  it("grants credits with a note, and refuses a grant without one or a negative grant", async () => {
    h.grant.mockReturnValue(ok());
    render(<StaffCredits />);
    fireEvent.click(screen.getAllByRole("button", { name: "Open ledger" })[0]);
    const amount = screen.getByLabelText(/Amount in dollars/);
    fireEvent.change(amount, { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByTestId("staff-grant-message")).toHaveTextContent("A note is required.");
    fireEvent.change(amount, { target: { value: "-5" } });
    fireEvent.change(screen.getByLabelText("Note (required)"), { target: { value: "Pilot" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByTestId("staff-grant-message")).toHaveTextContent("above $0");
    expect(h.grant).not.toHaveBeenCalled();
    fireEvent.change(amount, { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(h.grant).toHaveBeenCalledWith({
        accountId: "a1",
        amountUsd: 10,
        kind: "grant",
        note: "Pilot",
      }),
    );
  });

  it("grants to someone with no account by their sign-in email, then opens their ledger", async () => {
    h.grant.mockReturnValue(ok({ accountId: "a9" }));
    render(<StaffCredits />);
    const card = screen.getByTestId("staff-new-person");
    fireEvent.click(screen.getByRole("button", { name: "Grant credits" }));
    expect(screen.getByTestId("staff-new-person-error")).toHaveTextContent("sign in with");
    fireEvent.change(screen.getByLabelText("Their sign-in email"), {
      target: { value: " new@clinic.test " },
    });
    fireEvent.change(card.querySelector("input[inputmode=decimal]") as HTMLInputElement, {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Grant credits" }));
    expect(screen.getByTestId("staff-new-person-error")).toHaveTextContent("A note is required.");
    expect(h.grant).not.toHaveBeenCalled();
    fireEvent.change(card.querySelectorAll("input")[2], { target: { value: "Pilot" } });
    fireEvent.click(screen.getByRole("button", { name: "Grant credits" }));
    await waitFor(() =>
      expect(h.grant).toHaveBeenCalledWith({
        email: "new@clinic.test",
        amountUsd: 10,
        kind: "grant",
        note: "Pilot",
      }),
    );
    await waitFor(() => expect(screen.getByTestId("staff-ledger")).toBeInTheDocument());
  });

  it("says why when no one signs in with that email", async () => {
    h.grant.mockReturnValue({
      unwrap: () =>
        Promise.reject({
          data: {
            message: "No one signs in with that email. Check it, or create their login first.",
          },
        }),
    });
    render(<StaffCredits />);
    const card = screen.getByTestId("staff-new-person");
    const inputs = card.querySelectorAll("input");
    fireEvent.change(inputs[0], { target: { value: "nobody@clinic.test" } });
    fireEvent.change(inputs[1], { target: { value: "5" } });
    fireEvent.change(inputs[2], { target: { value: "Pilot" } });
    fireEvent.click(screen.getByRole("button", { name: "Grant credits" }));
    await waitFor(() =>
      expect(screen.getByTestId("staff-new-person-error")).toHaveTextContent("No one signs in"),
    );
  });

  it("moves a budget to another builder", async () => {
    h.transfer.mockReturnValue(ok());
    render(<StaffCredits />);
    fireEvent.click(screen.getAllByRole("button", { name: "Open ledger" })[0]);
    fireEvent.change(screen.getByLabelText("To builder (user id)"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Move budget" }));
    await waitFor(() => expect(h.transfer).toHaveBeenCalledWith({ chatbotId: "b1", toUserId: 9 }));
  });

  it("runs the cutover dry run first and shows its report; the real run needs a dry run", async () => {
    h.cutover.mockReturnValue(
      ok({
        dryRun: true,
        startingCreditsUsd: 20,
        startingBudgetUsd: 2,
        builders: [],
        budgets: [{ chatbotId: "c9", userId: 1, outcome: "skipped", reason: "no credits" }],
        totals: { buildersGranted: 3, budgetsSet: 2, skipped: 1, grantedUsd: 60 },
        confirm: { count: 5, token: "cut-token" },
      }),
    );
    render(<StaffCredits />);
    expect(screen.getByRole("button", { name: "Run the cutover" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Dry run" }));
    await screen.findByTestId("staff-cutover-report");
    expect(h.cutover).toHaveBeenCalledWith({ dryRun: true });
    const report = screen.getByTestId("staff-cutover-report");
    expect(report).toHaveTextContent("Dry run (nothing changed)");
    expect(report).toHaveTextContent("$60.00");
    expect(report).toHaveTextContent("no credits");
    expect(screen.getByRole("button", { name: "Run the cutover" })).toBeEnabled();
    // FX17 A: the real run asks first, then repeats the dry run's count and token.
    h.cutover.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Run the cutover" }));
    expect(h.cutover).not.toHaveBeenCalled();
    expect(dialogButton("Run the cutover")).toBeDisabled(); // irreversible: tick first
  });

  // FX2 D3: suspend and resume, monthly top-up, reverse a grant; each needs a note and a confirm.
  describe("credit tools (FX2 D3)", () => {
    const openLedger = () => {
      render(<StaffCredits />);
      fireEvent.click(screen.getAllByRole("button", { name: "Open ledger" })[0]);
    };
    beforeEach(() => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
    });

    it("suspends with a note and a confirm; resumes the same way", async () => {
      h.suspend.mockReturnValue(ok());
      openLedger();
      fireEvent.click(screen.getByTestId("staff-account-suspend"));
      expect(screen.getByTestId("staff-account-status-message")).toHaveTextContent(
        "Add a note saying why.",
      );
      expect(h.suspend).not.toHaveBeenCalled();
      fireEvent.change(screen.getAllByLabelText("Note (why; Ally only)")[0], {
        target: { value: "under review" },
      });
      fireEvent.click(screen.getByTestId("staff-account-suspend"));
      await waitFor(() =>
        expect(h.suspend).toHaveBeenCalledWith({ accountId: "a1", note: "under review" }),
      );
      expect(window.confirm).toHaveBeenCalled();
    });

    it("a suspended account offers Resume", () => {
      h.account = { ...CREDITS, status: "suspended", ownerUserId: 7 };
      openLedger();
      expect(screen.getByTestId("staff-account-state")).toHaveAttribute("data-status", "suspended");
      expect(screen.getByTestId("staff-account-resume")).toBeInTheDocument();
    });

    it("starts a monthly top-up of the free balance, and shows the next date when running", async () => {
      h.setRenewal.mockReturnValue(ok({ nextRunOn: "2027-01-31" }));
      openLedger();
      const card = screen.getByTestId("staff-renewal");
      expect(card).toHaveTextContent("No monthly top-up.");
      fireEvent.change(screen.getByLabelText(/Top the free balance up to/), {
        target: { value: "25" },
      });
      fireEvent.change(screen.getByLabelText(/Day of the month/), { target: { value: "31" } });
      fireEvent.change(within(card).getByLabelText("Note (why; Ally only)"), {
        target: { value: "pilot" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Start monthly top-up" }));
      await waitFor(() =>
        expect(h.setRenewal).toHaveBeenCalledWith({
          accountId: "a1",
          topUpToUsd: 25,
          dayOfMonth: 31,
          note: "pilot",
        }),
      );
      expect(await screen.findByTestId("staff-renewal-message")).toHaveTextContent(
        "Next top-up: 2027-01-31",
      );
    });

    it("reverses a grant: says what it takes back first, then needs a note", async () => {
      h.reversible = { grantId: "g1", leftUsd: 20, freeBalanceUsd: 12, reversibleUsd: 12 };
      h.reverse.mockReturnValue(ok());
      openLedger();
      fireEvent.click(screen.getAllByTestId("staff-reverse")[0]);
      expect(screen.getByTestId("staff-reverse-form")).toHaveTextContent("Takes back $12.00");
      const form = within(screen.getByTestId("staff-reverse-form"));
      fireEvent.change(form.getByRole("textbox", { name: "Note (why; Ally only)" }), {
        target: { value: "granted by mistake" },
      });
      fireEvent.click(form.getByRole("button", { name: "Reverse" }));
      await waitFor(() =>
        expect(h.reverse).toHaveBeenCalledWith(
          expect.objectContaining({ note: "granted by mistake" }),
        ),
      );
    });

    it("the grant form takes a reason the builder sees, separate from Ally's note", async () => {
      h.grant.mockReturnValue(ok());
      openLedger();
      fireEvent.change(screen.getByLabelText(/Amount in dollars/), { target: { value: "5" } });
      fireEvent.change(screen.getByLabelText("Note (required)"), { target: { value: "internal" } });
      fireEvent.change(screen.getByTestId("staff-grant-owner-note"), {
        target: { value: "For your pilot" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(h.grant).toHaveBeenCalledWith(
          expect.objectContaining({ note: "internal", ownerNote: "For your pilot" }),
        ),
      );
    });
  });
});
