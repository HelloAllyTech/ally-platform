import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  seats: undefined as unknown,
  page: undefined as unknown,
  budget: undefined as unknown,
  entries: [] as unknown[],
  topUp: vi.fn(),
  setBudget: vi.fn(),
  limits: vi.fn(),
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
  useSetChatbotUserLimitsMutation: () => [h.limits],
  useGetAccessListQuery: () => ({ data: h.entries, isError: false }),
  useAddAccessEntriesMutation: () => [h.add, { isLoading: false }],
  useRemoveAccessEntryMutation: () => [h.remove],
  useUpdateChatbotMutation: () => [h.update],
  useGetAssistantSeatsQuery: () => ({ data: h.seats }),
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
  userLimits: { dailyUsd: 1, weeklyUsd: null, monthlyUsd: 10 },
};

beforeEach(() => {
  Object.values(h).forEach(
    v => typeof v === "function" && (v as ReturnType<typeof vi.fn>).mockReset?.(),
  );
  h.budget = BUDGET;
  h.entries = [];
  h.seats = undefined;
  h.page = undefined;
});

describe("Budget and limits", () => {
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

  it("saves per-person limits, empty meaning none", async () => {
    h.limits.mockReturnValue(ok());
    render(<BudgetLimits {...props()} />);
    fireEvent.change(screen.getByLabelText("Per day ($)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Per week ($)"), { target: { value: "3.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save limits" }));
    await waitFor(() =>
      expect(h.limits).toHaveBeenCalledWith({
        id: "b1",
        dailyUsd: null,
        weeklyUsd: 3.5,
        monthlyUsd: 10,
      }),
    );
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

  it("counts places where they get used, warns at the last one, and names who has none (UX2, P16)", () => {
    h.entries = [
      { id: "e1", chatbotId: "b1", kind: "email", value: "asha@example.com", everMatched: false },
      { id: "e2", chatbotId: "b1", kind: "email", value: "ravi@example.com", everMatched: false },
    ];
    const seat = (id: string, assigneeEmail: string | null) => ({
      id,
      kind: "included",
      status: "active",
      assigneeEmail,
    });
    h.seats = {
      seatsRequired: true,
      seatsEnforced: true,
      seats: [seat("s1", "asha@example.com"), seat("s2", null)],
      people: [
        { email: "asha@example.com", role: "invited", hasSeat: true },
        { email: "ravi@example.com", role: "invited", hasSeat: false },
      ],
    };
    render(<WhoMayChat {...props()} />);
    expect(screen.getByTestId("access-places")).toHaveTextContent(
      "Places for invited people: 1 of 2 used",
    );
    expect(screen.getByTestId("access-last-place")).toHaveTextContent("This uses your last place");
    expect(screen.getByTestId("access-no-seat")).toHaveTextContent(
      "Can't chat yet: no place left · Ask Ally for more",
    );
    expect(screen.getByText("Can chat · send them the link")).toBeInTheDocument();
  });

  it("shows no places while they aren't checked", () => {
    h.seats = { seatsRequired: true, seatsEnforced: false, seats: [], people: [] };
    render(<WhoMayChat {...props()} />);
    expect(screen.queryByTestId("access-places")).toBeNull();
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
      "People who help run this assistant",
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
