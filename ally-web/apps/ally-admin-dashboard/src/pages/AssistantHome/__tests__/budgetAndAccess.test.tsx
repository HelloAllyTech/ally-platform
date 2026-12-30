import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  page: undefined as unknown,
  budget: undefined as unknown,
  entries: [] as unknown[],
  topUp: vi.fn(),
  setBudget: vi.fn(),
  sharing: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // UX3: copying or sharing the link ticks the checklist.
  useMarkChecklistMutation: () => [vi.fn()],
  useGetChatbotBudgetQuery: () => ({ data: h.budget, isError: false }),
  useTopUpChatbotBudgetMutation: () => [h.topUp],
  useSetChatbotBudgetMutation: () => [h.setBudget],
  useSetChatbotSharingMutation: () => [h.sharing, { isLoading: false }],
  useGetAccessListQuery: () => ({ data: h.entries, isError: false }),
  useAddAccessEntriesMutation: () => [h.add, { isLoading: false }],
  useRemoveAccessEntryMutation: () => [h.remove],
  useUpdateChatbotMutation: () => [h.update],
  useGetBotPageQuery: () => ({ data: h.page }),
  // FX1 N4: the organisation-only switch saves the page's access through the home field.
  useSaveHomeFieldMutation: () => [() => ({ unwrap: () => Promise.resolve({}) })],
  chatbotsApi: { util: { updateQueryData: vi.fn(() => ({ type: "patched" })) } },
}));
vi.mock("react-redux", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDispatch: () => vi.fn(),
}));

// eslint-disable-next-line import/first
import { BudgetLimits } from "../sections/BudgetLimits";
// eslint-disable-next-line import/first
import { WhoMayChat, normalisePhone, parseEntries } from "../sections/WhoMayChat";

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const props = (over: Record<string, unknown> = {}) =>
  ({
    bot: { id: "b1", accessMode: "listed", connectors: [] },
    home: {},
    canEdit: true,
    canManage: true,
    go: vi.fn(),
    ...over,
  }) as never;

const BUDGET = {
  chatbotId: "b1",
  hasBudget: true,
  setAsideUsd: 4,
  spentUsd: 1,
  reservedUsd: 0,
  remainingUsd: 3,
  freeBalanceUsd: 8,
  reserveUsd: 5,
};

/** CR4: $50 shared by 10 invited people (80%), 20% kept as the pool. */
const SHARING = {
  poolPercent: 20,
  poolPercentSet: 20,
  defaultReason: "mixed",
  locked: false,
  visitorCapUsd: 0.5,
  visitorCapPeriod: "day",
  invitedCount: 10,
  shareUsd: 4,
  invitedPartUsd: 40,
  poolUsd: 10,
  poolUsedUsd: 2.5,
  totalUsedUsd: 9.25,
  setAsideUsd: 50,
  people: [
    { name: "Asha Rao", pctUsed: 62.7, usedUp: false },
    { name: "r***@example.com", pctUsed: 100, usedUp: true },
  ],
  removedSpent: false,
};

beforeEach(() => {
  Object.values(h).forEach(
    v => typeof v === "function" && (v as ReturnType<typeof vi.fn>).mockReset?.(),
  );
  h.budget = BUDGET;
  h.entries = [];
  h.page = undefined;
});

describe("Budget and sharing", () => {
  it("shows what is set aside, used, left and the free balance", () => {
    render(<BudgetLimits {...props()} />);
    expect(screen.getByTestId("budget-set-aside")).toHaveTextContent("$4.00");
    expect(screen.getByTestId("budget-used")).toHaveTextContent("$1.00");
    expect(screen.getByTestId("budget-left")).toHaveTextContent("$3.00");
    expect(screen.getByTestId("budget-free")).toHaveTextContent("$8.00");
    expect(screen.queryByTestId("budget-none")).toBeNull();
    expect(screen.queryByTestId("budget-out")).toBeNull();
  });

  it("TF1 round 2, N-12: shows what replies in progress hold, so the line adds up", () => {
    h.budget = { ...BUDGET, setAsideUsd: 2, spentUsd: 0.05, reservedUsd: 0.29, remainingUsd: 1.66 };
    render(<BudgetLimits {...props()} />);
    expect(screen.getByText("Held for replies in progress")).toBeInTheDocument();
    expect(screen.getByTestId("budget-held")).toHaveTextContent("$0.29");
    expect(screen.getByTestId("budget-left")).toHaveTextContent("$1.66");
  });

  it("FX21 TA-28: a small budget shows every figure at four decimals, adding up", () => {
    h.budget = {
      ...BUDGET,
      setAsideUsd: 0.02,
      spentUsd: 0.0145,
      reservedUsd: 0.0012,
      remainingUsd: 0.0043,
    };
    render(<BudgetLimits {...props()} />);
    expect(screen.getByTestId("budget-set-aside")).toHaveTextContent("$0.0200");
    expect(screen.getByTestId("budget-used")).toHaveTextContent("$0.0145");
    // Held under half a cent showed nowhere before, so Set aside − Used didn't give Left.
    expect(screen.getByTestId("budget-held")).toHaveTextContent("$0.0012");
    expect(screen.getByTestId("budget-left")).toHaveTextContent("$0.0043");
  });

  it("FX21 TA-28: Left is Set aside − Used − Held as shown", () => {
    h.budget = {
      ...BUDGET,
      setAsideUsd: 5,
      spentUsd: 1.234,
      reservedUsd: 0.333,
      remainingUsd: 3.433,
    };
    render(<BudgetLimits {...props()} />);
    expect(screen.getByTestId("budget-used")).toHaveTextContent("$1.23");
    expect(screen.getByTestId("budget-held")).toHaveTextContent("$0.33");
    expect(screen.getByTestId("budget-left")).toHaveTextContent("$3.44");
  });

  it("shows no held line when nothing is held", () => {
    h.budget = { ...BUDGET, reservedUsd: 0 };
    render(<BudgetLimits {...props()} />);
    expect(screen.queryByTestId("budget-held")).toBeNull();
  });

  it("explains 'no budget yet' with the fixed crisis notification", () => {
    h.budget = {
      ...BUDGET,
      hasBudget: false,
      setAsideUsd: 0,
      remainingUsd: 0,
      freeBalanceUsd: null,
    };
    render(<BudgetLimits {...props()} />);
    expect(screen.getByTestId("budget-none")).toHaveTextContent(
      "fixed notification with crisis information",
    );
  });

  it("says 'out of credits' when the budget is used up", () => {
    h.budget = { ...BUDGET, spentUsd: 4, remainingUsd: 0 };
    render(<BudgetLimits {...props()} />);
    expect(screen.getByTestId("budget-out")).toHaveTextContent("Out of credits");
  });

  it("tops up from the free balance and warns when that leaves under the reserve", async () => {
    h.topUp.mockReturnValue(ok({ ...BUDGET, clamped: false, warning: null }));
    render(<BudgetLimits {...props()} />);
    fireEvent.change(screen.getByLabelText("Add from your free balance"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add credits" }));
    await waitFor(() => expect(h.topUp).toHaveBeenCalledWith({ id: "b1", amountUsd: 5 }));
    expect(await screen.findByTestId("budget-note")).toHaveTextContent("under $5.00");
  });

  it("refuses a top-up bigger than the free balance, without calling the server", () => {
    render(<BudgetLimits {...props()} />);
    fireEvent.change(screen.getByLabelText("Add from your free balance"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add credits" }));
    expect(screen.getByTestId("budget-note")).toHaveTextContent("only have $8.00");
    expect(h.topUp).not.toHaveBeenCalled();
  });

  it("is titled Budget and sharing and has no per-person limit any more (CR4)", () => {
    render(<BudgetLimits {...props()} />);
    expect(screen.getByText("Budget and sharing")).toBeInTheDocument();
    expect(screen.queryByText("Limit per person")).toBeNull();
    expect(screen.queryByLabelText("Per day ($)")).toBeNull();
    // No sharing from an older server: nothing of it is drawn.
    expect(screen.queryByTestId("budget-sharing")).toBeNull();
    expect(screen.queryByTestId("budget-used-by")).toBeNull();
  });

  describe("sharing (CR4, creator)", () => {
    beforeEach(() => {
      h.budget = { ...BUDGET, setAsideUsd: 50, sharing: SHARING };
    });

    it("shows the pool, each invited person's share and the per-visitor cap", async () => {
      render(<BudgetLimits {...props()} />);
      expect(screen.getByLabelText("Kept for everyone else (pool)")).toHaveValue("20");
      expect(screen.getByTestId("sharing-share")).toHaveTextContent(
        "Each invited person's share: $4.00 (10 people). It changes as soon as you add or remove someone.",
      );
      expect(screen.getByLabelText("Limit per visitor (optional)")).toHaveValue("0.5");
      const period = screen.getByRole("combobox", { name: "Per" });
      expect(period).toHaveTextContent("a day");
      await userEvent.click(period);
      expect(screen.getByRole("option", { name: "a day" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "a month" })).toBeInTheDocument();
      expect(screen.queryByTestId("sharing-locked")).toBeNull();
      expect(screen.queryByTestId("sharing-list-only")).toBeNull();
    });

    it("lists people by name with a percentage, never dollars; totals in dollars", () => {
      render(<BudgetLimits {...props()} />);
      const rows = screen.getAllByTestId("used-by-person");
      expect(rows.map(r => r.textContent)).toEqual(["Asha Rao62% used", "r***@example.comUsed up"]);
      rows.forEach(r => expect(r.textContent).not.toMatch(/\$/));
      expect(screen.getByTestId("used-by-pool")).toHaveTextContent(
        "Everyone else (pool): $2.50 of $10.00",
      );
      expect(screen.getByTestId("used-by-total")).toHaveTextContent("Total used: $9.25 of $50.00");
      expect(screen.queryByTestId("used-by-nobody")).toBeNull();
      expect(screen.queryByTestId("used-by-removed")).toBeNull();
    });

    it("says nobody has used it yet, and notes a removed person's unspent share", () => {
      h.budget = {
        ...BUDGET,
        sharing: { ...SHARING, people: [], poolUsedUsd: 0, totalUsedUsd: 0, removedSpent: true },
      };
      render(<BudgetLimits {...props()} />);
      expect(screen.getByTestId("used-by-nobody")).toHaveTextContent("Nobody has used it yet.");
      expect(screen.queryByTestId("used-by-people")).toBeNull();
      expect(screen.getByTestId("used-by-removed")).toHaveTextContent(
        "When someone is taken off the list, what they didn't use is shared among the people still on it.",
      );
    });

    it("locks the pool at 100% when nobody is invited", () => {
      h.budget = {
        ...BUDGET,
        sharing: {
          ...SHARING,
          locked: true,
          poolPercent: 100,
          poolPercentSet: null,
          defaultReason: "nobody_invited",
          invitedCount: 0,
          shareUsd: 0,
        },
      };
      render(<BudgetLimits {...props()} />);
      const pool = screen.getByLabelText("Kept for everyone else (pool)");
      expect(pool).toBeDisabled();
      expect(pool).toHaveValue("100");
      expect(screen.getByTestId("sharing-locked")).toHaveTextContent(
        "Nobody is invited by name, so everyone draws from the whole budget.",
      );
      expect(screen.queryByTestId("sharing-share")).toBeNull();
    });

    it("explains a 0% default when the list is the only way in", () => {
      h.budget = {
        ...BUDGET,
        sharing: { ...SHARING, poolPercent: 0, poolPercentSet: null, defaultReason: "list_only" },
      };
      render(<BudgetLimits {...props()} />);
      expect(screen.getByTestId("sharing-list-only")).toHaveTextContent(
        "Only the people you invited can reach this good bot",
      );
    });

    it("saves the pool and cap, empty cap meaning no limit", async () => {
      h.sharing.mockReturnValue(ok({ sharing: SHARING }));
      render(<BudgetLimits {...props()} />);
      fireEvent.change(screen.getByLabelText("Kept for everyone else (pool)"), {
        target: { value: "30" },
      });
      fireEvent.change(screen.getByLabelText("Limit per visitor (optional)"), {
        target: { value: "" },
      });
      await userEvent.click(screen.getByRole("combobox", { name: "Per" }));
      await userEvent.click(await screen.findByRole("option", { name: "a month" }));
      fireEvent.click(screen.getByRole("button", { name: "Save sharing" }));
      await waitFor(() =>
        expect(h.sharing).toHaveBeenCalledWith({
          id: "b1",
          poolPercent: 30,
          visitorCapUsd: null,
          visitorCapPeriod: "month",
        }),
      );
      expect(await screen.findByTestId("sharing-note")).toHaveTextContent("Saved.");
    });

    it("keeps the default pool when the owner doesn't touch it", async () => {
      h.budget = { ...BUDGET, sharing: { ...SHARING, poolPercentSet: null } };
      h.sharing.mockReturnValue(ok({ sharing: SHARING }));
      render(<BudgetLimits {...props()} />);
      fireEvent.click(screen.getByRole("button", { name: "Save sharing" }));
      await waitFor(() =>
        expect(h.sharing).toHaveBeenCalledWith({
          id: "b1",
          poolPercent: null,
          visitorCapUsd: 0.5,
          visitorCapPeriod: "day",
        }),
      );
    });

    it("refuses a pool outside 0-100 or a negative cap before calling the server", () => {
      render(<BudgetLimits {...props()} />);
      const pool = screen.getByLabelText("Kept for everyone else (pool)");
      fireEvent.change(pool, { target: { value: "120" } });
      fireEvent.click(screen.getByRole("button", { name: "Save sharing" }));
      expect(screen.getByTestId("sharing-note")).toHaveTextContent(
        "Enter a percentage from 0 to 100.",
      );
      fireEvent.change(pool, { target: { value: "25" } });
      fireEvent.change(screen.getByLabelText("Limit per visitor (optional)"), {
        target: { value: "-1" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save sharing" }));
      expect(screen.getByTestId("sharing-note")).toHaveTextContent(
        "Enter $0 or more, or leave it empty for no limit.",
      );
      expect(h.sharing).not.toHaveBeenCalled();
    });

    it("shows the server's own words when it refuses", async () => {
      h.sharing.mockReturnValue({
        unwrap: () =>
          Promise.reject({
            status: 403,
            data: {
              errorCode: "only_creator",
              message: "Only Asha can change this good bot's budget.",
            },
          }),
      });
      render(<BudgetLimits {...props()} />);
      fireEvent.click(screen.getByRole("button", { name: "Save sharing" }));
      expect(await screen.findByTestId("sharing-note")).toHaveTextContent(
        "Only Asha can change this good bot's budget.",
      );
    });
  });

  it("hides the controls from someone who can't manage", () => {
    render(<BudgetLimits {...props({ canManage: false })} />);
    expect(screen.queryByRole("button", { name: "Add credits" })).toBeNull();
    expect(screen.getByTestId("budget-current")).toBeInTheDocument();
  });
});

describe("Who may chat", () => {
  it("parses phones to E.164 and emails to lower case, and names the first bad entry", () => {
    expect(normalisePhone("+91 98123-45678")).toBe("+919812345678");
    expect(normalisePhone("12")).toBeNull();
    expect(parseEntries("+91 98123 45678, Asha@Example.com\n+44 20 7946 0958")).toEqual({
      entries: [
        { kind: "phone", value: "+919812345678" },
        { kind: "email", value: "asha@example.com" },
        { kind: "phone", value: "+442079460958" },
      ],
      bad: null,
    });
    expect(parseEntries("asha@example.com, nonsense").bad).toBe("nonsense");
  });

  it("is only people I add, says an empty list means nobody can chat, and adds emails", async () => {
    h.add.mockReturnValue(ok({ added: 2, skipped: 1 }));
    render(<WhoMayChat {...props()} />);
    expect(screen.getByLabelText(/Only people I add/)).toBeChecked();
    // UX2: Public is hidden until it exists.
    expect(screen.queryByTestId("access-public")).toBeNull();
    expect(screen.getByTestId("access-empty")).toHaveTextContent("nobody can chat");
    fireEvent.change(screen.getByLabelText("Add their email or phone"), {
      target: { value: "ravi@example.com, Asha@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(h.add).toHaveBeenCalledWith({
        id: "b1",
        entries: [
          { kind: "email", value: "ravi@example.com" },
          { kind: "email", value: "asha@example.com" },
        ],
      }),
    );
    expect(await screen.findByTestId("access-message")).toHaveTextContent("Added 2, 1 already");
  });

  it("names a second invite and says how many can use it now, never just 'Added 1' (RX1 K29)", async () => {
    h.entries = [{ id: "e1", kind: "email", value: "asha@example.com" }];
    h.add.mockReturnValue(ok({ added: 1, skipped: 0 }));
    render(<WhoMayChat {...props()} />);
    fireEvent.change(screen.getByLabelText("Add their email or phone"), {
      target: { value: "ravi@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByTestId("access-message")).toHaveTextContent(
      "Added ravi@example.com. 2 people can use it now.",
    );
  });

  it("takes phones again, with a name, signed in by WhatsApp on the chat page (WA-C §4)", async () => {
    h.add.mockReturnValue(ok({ added: 3, skipped: 0 }));
    render(<WhoMayChat {...props()} />);
    fireEvent.change(screen.getByLabelText("Add their email or phone"), {
      target: { value: "asha@example.com, +91 98123 45678\nRohan Mehta 98111 12222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(h.add).toHaveBeenCalledWith({
        id: "b1",
        entries: [
          { kind: "email", value: "asha@example.com" },
          { kind: "phone", value: "+919812345678" },
          { kind: "phone", value: "+919811112222", label: "Rohan Mehta" },
        ],
      }),
    );
  });

  it("FX1 N4: organisation only refuses an outside email with the server's reason", async () => {
    const reason =
      "Only people in your organisation can use it. Switch to 'Only people I add' to invite outside people.";
    h.add.mockReturnValue({
      unwrap: () => Promise.reject({ status: 400, data: { message: reason } }),
    });
    render(
      <WhoMayChat {...props({ home: { fields: { pageAccess: { value: "organisation" } } } })} />,
    );
    fireEvent.change(screen.getByLabelText("Add their email or phone"), {
      target: { value: "outsider@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByTestId("access-message")).toHaveTextContent(reason);
  });

  it("FX1 N4: an outside email never says 'Can chat' while the page is organisation only", () => {
    h.entries = [
      {
        id: "e1",
        chatbotId: "b1",
        kind: "email",
        value: "outsider@gmail.com",
        everMatched: false,
        outsideOrganisation: true,
      },
    ];
    const { unmount } = render(
      <WhoMayChat {...props({ home: { fields: { pageAccess: { value: "organisation" } } } })} />,
    );
    expect(screen.getByTestId("access-outside")).toHaveTextContent(
      "Can't chat · not in your organisation",
    );
    expect(screen.queryByText("Can chat · send them the link")).toBeNull();
    unmount();
    // Only the people on this list: the same entry can chat.
    render(<WhoMayChat {...props()} />);
    expect(screen.getByText("Can chat · send them the link")).toBeInTheDocument();
  });

  it("rejects a bad entry before calling the server", () => {
    render(<WhoMayChat {...props()} />);
    fireEvent.change(screen.getByLabelText("Add their email or phone"), {
      target: { value: "nonsense" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByTestId("access-message")).toHaveTextContent(
      '"nonsense" doesn\'t look like an email or a phone number',
    );
    expect(h.add).not.toHaveBeenCalled();
  });

  it("says each invited person gets an equal share, with no seat or place lines (CR4 B19)", () => {
    h.entries = [
      { id: "e1", chatbotId: "b1", kind: "email", value: "asha@example.com", everMatched: false },
    ];
    render(<WhoMayChat {...props()} />);
    expect(screen.getByTestId("access-share-note")).toHaveTextContent(
      "Each person you invite gets an equal share of this good bot's budget.",
    );
    expect(screen.queryByTestId("access-places")).toBeNull();
    expect(screen.queryByTestId("access-last-place")).toBeNull();
    expect(screen.queryByTestId("access-no-place")).toBeNull();
    expect(screen.queryByTestId("access-no-seat")).toBeNull();
    expect(screen.queryByText(/place|seat/i)).toBeNull();
    expect(screen.getByText("Can chat · send them the link")).toBeInTheDocument();
  });

  it("puts Copy link and Share on WhatsApp next to the list, and points to the team", () => {
    h.page = { saved: true, link: "https://ally.example/chat/abc" };
    render(
      <WhoMayChat {...props({ bot: { id: "b1", name: "Ghar Ki Roti", accessMode: "listed" } })} />,
    );
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByTestId("access-share-whatsapp").getAttribute("href")).toBe(
      `https://wa.me/?text=${encodeURIComponent(
        "Hi, you can now chat with Ghar Ki Roti: https://ally.example/chat/abc",
      )}`,
    );
    expect(screen.getByTestId("access-team-pointer")).toHaveTextContent(
      "People who help run this good bot",
    );
  });

  it("lists entries, notes phone-only invitees need the chatbot's own WhatsApp number, and removes after a confirm", async () => {
    h.remove.mockReturnValue(ok());
    h.entries = [
      { id: "e1", chatbotId: "b1", kind: "phone", value: "+919812345678" },
      { id: "e2", chatbotId: "b1", kind: "email", value: "asha@example.com", everMatched: false },
    ];
    render(<WhoMayChat {...props()} />);
    expect(screen.getAllByTestId("access-entry")).toHaveLength(2);
    // WA-C §4: a phone signs in on the chat page with one WhatsApp message.
    expect(screen.getByTestId("access-whatsapp-note")).toHaveTextContent("Continue with WhatsApp");
    expect(screen.getByText("Phone · signs in with WhatsApp")).toBeInTheDocument();
    expect(screen.getByText("Can chat · send them the link")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove +919812345678" }));
    // Nobody goes on one click: a Remove / Cancel asks first.
    expect(h.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove +919812345678" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith({ id: "b1", entryId: "e1" }));
  });

  it("gives each invited phone its own Share invite on WhatsApp and Copy link (WA-C §4)", () => {
    h.page = { saved: true, link: "https://ally.example/chat/abc" };
    h.entries = [
      {
        id: "e1",
        chatbotId: "b1",
        kind: "phone",
        value: "+919811112222",
        label: "Rohan Mehta",
      },
    ];
    render(
      <WhoMayChat {...props({ bot: { id: "b1", name: "Ghar Ki Roti", accessMode: "listed" } })} />,
    );
    expect(screen.getByTestId("access-invite-whatsapp").getAttribute("href")).toBe(
      `https://wa.me/919811112222?text=${encodeURIComponent(
        "Hi Rohan, you can now chat with Ghar Ki Roti: https://ally.example/chat/abc Open it and tap Continue with WhatsApp.",
      )}`,
    );
    const invite = screen.getByTestId("access-phone-invite");
    expect(within(invite).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("is read-only for a viewer", () => {
    h.entries = [{ id: "e1", chatbotId: "b1", kind: "email", value: "asha@example.com" }];
    render(<WhoMayChat {...props({ canEdit: false })} />);
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });
});
