import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import type { AssistantSeatsView, MyPlan, PlanSeat, PublishUse } from "@api";

import { SeatsBlock } from "../../AssistantHome/sections/Seats";
import { ShareScreen } from "../../Onboarding/screens/Share";
import { compactCount, fullCount, levelOf, shortDay, usd } from "../format";
import { planLimitMessage } from "../limits";
import { MyPlanBody } from "../MyPlan";

/**
 * CR1 Part C, the owner side: Plan and usage, Share → People's seats and publishing. Customers and
 * owners never see dollars (chunk-cr1 "Customers never see dollars"), so none of these screens may
 * draw a "$", whatever ally-be sends.
 */

const bar = (used: number, limit: number | null) => ({ used, limit, resetsOn: "2026-12-01" });

const seat = (over: Partial<PlanSeat>): PlanSeat => ({
  id: "s1",
  kind: "included",
  typeKey: "basic",
  typeName: "Basic",
  assigneeEmail: "meera@sunrise.example",
  startDate: "2026-11-01",
  nextRenewal: null,
  status: "active",
  messages: bar(120, 500),
  ...over,
});

const SEATS = [
  seat({ id: "s1" }),
  seat({ id: "s2", assigneeEmail: "ravi@sunrise.example", messages: bar(460, 500) }),
  seat({ id: "s3", assigneeEmail: null, messages: bar(0, 500) }),
  seat({
    id: "s4",
    kind: "extra",
    typeKey: "premium",
    typeName: "Premium",
    assigneeEmail: "asha@sunrise.example",
    nextRenewal: "2026-11-24",
    status: "expiring",
    messages: bar(900, 3000),
  }),
];

const PLAN_VIEW: MyPlan = {
  isCreator: true,
  plan: {
    key: "free",
    name: "Free",
    maxPublished: 3,
    published: 2,
    line: "Free · 2 of 3 assistants published",
    status: "active",
  },
  period: { start: "2026-11-01", end: "2026-12-01" },
  ownerRuns: bar(84, 100),
  assistants: [
    {
      chatbotId: "b1",
      name: "Sunrise Mind",
      status: "live",
      seats: SEATS,
      seatSummary: "3 included · 1 extra Premium",
      unassigned: 1,
      customers: bar(312, 1000),
    },
  ],
  alerts: [{ what: "Setup and checkup runs", percent: 84 }],
};

const SEATS_VIEW: AssistantSeatsView = {
  chatbotId: "b1",
  name: "Sunrise Mind",
  published: true,
  seatsRequired: true,
  seats: SEATS,
  seatSummary: "3 included · 1 extra Premium",
  unassigned: 1,
  customers: bar(312, 1000),
  people: [
    { email: "meera@sunrise.example", role: "owner", hasSeat: true },
    { email: "ravi@sunrise.example", role: "editor", hasSeat: true },
    { email: "asha@sunrise.example", role: "invited", hasSeat: true },
    { email: "kiran@sunrise.example", role: "invited", hasSeat: false },
  ],
};

const shareView = { draft: { access: { mode: "invite", emails: ["kiran@sunrise.example"] } } };

const noDollars = (container: HTMLElement) => expect(container.textContent).not.toContain("$");

describe("Plan and usage", () => {
  it("shows the plan line, this month's runs, seats in words and the alert, with no tokens and no dollars", () => {
    const { container } = render(
      <MemoryRouter>
        <MyPlanBody plan={PLAN_VIEW} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Free · 2 of 3 assistants published")).toBeTruthy();
    expect(screen.queryByTestId("plan-tokens")).toBeNull();
    expect(container.textContent).not.toMatch(/tokens/i);
    // UX2: places, numbered; these differ, so each says its own allowance.
    expect(screen.getByText("Place 1 · Basic · 500 messages a month")).toBeTruthy();
    expect(screen.getByText("Place 4 · Premium · 3,000 messages a month")).toBeTruthy();
    expect(screen.getByTestId("plan-places-line").textContent).toContain(
      "Each person you add to Who can use it uses one of your places.",
    );
    expect(screen.getByTestId("plan-owner-runs").textContent).toContain("84 of 100");
    expect(screen.getByTestId("plan-customers").textContent).toContain("312 of 1,000");
    expect(screen.getByTestId("plan-alerts").textContent).toContain("84% used");
    expect(screen.getAllByTestId("seat-row")).toHaveLength(4);
    fireEvent.click(screen.getByTestId("plan-upgrade"));
    expect(screen.getByRole("note").textContent).toContain("ask your Ally contact");
    noDollars(container);
  });

  it("says a user who never created an assistant has no plan, and nothing else", () => {
    const { container } = render(
      <MemoryRouter>
        <MyPlanBody plan={{ isCreator: false }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("plan-not-creator")).toBeTruthy();
    expect(screen.queryByTestId("plan-assistants")).toBeNull();
    noDollars(container);
  });

  it("shows the monthly usage allowance in dollars, and that assistants stop when it is used up", () => {
    render(
      <MemoryRouter>
        <MyPlanBody
          plan={{ ...PLAN_VIEW, monthlyUsage: { used: 6.2, limit: 10, resetsOn: "2026-12-01" } }}
        />
      </MemoryRouter>,
    );
    const usage = screen.getByTestId("plan-monthly-usage");
    expect(usage.textContent).toContain("$6.20 of $10.00");
    expect(usage.textContent).toContain("Resets 1 Dec");
    expect(screen.getByTestId("plan-usage-note").textContent).toContain(
      "When this is used up, your assistants stop answering until it resets.",
    );
    // The allowance is the only money on the page: no plan or seat price.
    expect(screen.getByTestId("plan-assistants").textContent).not.toContain("$");
    expect(screen.getByTestId("plan-line").textContent).not.toContain("$");
  });

  it("says so once the monthly usage is used up", () => {
    render(
      <MemoryRouter>
        <MyPlanBody
          plan={{
            ...PLAN_VIEW,
            capReached: true,
            monthlyUsage: { used: 10.6, limit: 10, resetsOn: "2026-12-01" },
            alerts: [{ what: "Monthly usage", percent: 100 }],
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("plan-alerts").textContent).toContain("Monthly usage: used up");
    expect(screen.getByTestId("plan-monthly-usage").textContent).toContain("$10.60 of $10.00");
    expect(screen.getByTestId("plan-usage-note").textContent).toContain(
      "This month's usage is used up",
    );
  });

  it("shows no monthly usage card to a creator with no allowance set", () => {
    render(
      <MemoryRouter>
        <MyPlanBody plan={{ ...PLAN_VIEW, monthlyUsage: null }} />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("plan-usage")).toBeNull();
  });

  it("reads unlimited limits as Unlimited, with no bar", () => {
    render(
      <MemoryRouter>
        <MyPlanBody plan={{ ...PLAN_VIEW, ownerRuns: bar(40, null), alerts: [] }} />
      </MemoryRouter>,
    );
    const runs = screen.getByTestId("plan-owner-runs");
    expect(runs.textContent).toContain("Unlimited");
    expect(runs.querySelector('[role="progressbar"]')).toBeNull();
  });
});

describe("Share → People → Seats", () => {
  it("lets an owner give a free seat to someone without one, and move a seat", () => {
    const onAssign = vi.fn();
    const { container } = render(
      <SeatsBlock view={SEATS_VIEW} canManage busy={false} error={null} onAssign={onAssign} />,
    );
    // UX2 (P16): a seat is a place for an invited person, counted plainly.
    expect(screen.getByTestId("seat-summary").textContent).toBe(
      "Places for invited people: 3 of 4 used",
    );
    fireEvent.click(screen.getByTestId("give-seat"));
    expect(onAssign).toHaveBeenCalledWith("s3", "kiran@sunrise.example");
    fireEvent.change(screen.getByTestId("seat-assign-s1"), {
      target: { value: "kiran@sunrise.example" },
    });
    expect(onAssign).toHaveBeenLastCalledWith("s1", "kiran@sunrise.example");
    noDollars(container);
  });

  it("is read-only for editors and viewers", () => {
    render(
      <SeatsBlock
        view={SEATS_VIEW}
        canManage={false}
        busy={false}
        error={null}
        onAssign={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("give-seat")).toBeNull();
    expect(screen.queryByTestId("seat-assign-s1")).toBeNull();
  });

  it("one allowance for every place is said once, not on each (UX2)", () => {
    const same = SEATS.map(s => ({ ...s, messages: bar(10, 500) }));
    render(
      <MemoryRouter>
        <MyPlanBody
          plan={{ ...PLAN_VIEW, assistants: [{ ...PLAN_VIEW.assistants![0], seats: same }] }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("plan-places-line").textContent).toContain(
      "Each place includes 500 messages a month for that person.",
    );
    expect(screen.getByText("Place 1")).toBeTruthy();
  });

  it("shows no places while they aren't checked (UX2)", () => {
    render(
      <MemoryRouter>
        <MyPlanBody plan={{ ...PLAN_VIEW, seatsEnforced: false }} />
      </MemoryRouter>,
    );
    expect(screen.queryAllByTestId("seat-row")).toHaveLength(0);
    expect(screen.getByTestId("plan-places-line").textContent).toContain("don't use anything up");
  });

  it("FX2 D1: with credits on, shows places but no message, conversation or run counts", () => {
    const view: MyPlan = {
      ...PLAN_VIEW,
      seatsEnforced: true,
      ownerRuns: null,
      monthlyUsage: null,
      alerts: [],
      assistants: PLAN_VIEW.assistants?.map(bot => ({
        ...bot,
        customers: null,
        seats: bot.seats.map(s => ({ ...s, messages: null })),
      })),
    };
    const { container } = render(
      <MemoryRouter>
        <MyPlanBody plan={view} />
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId("seat-row")).toHaveLength(4);
    expect(screen.getByText("Place 1")).toBeTruthy();
    expect(screen.queryByTestId("plan-owner-runs")).toBeNull();
    expect(screen.queryByTestId("plan-customers")).toBeNull();
    expect(screen.queryByTestId("plan-monthly-usage")).toBeNull();
    expect(container.textContent).not.toMatch(/messages a month/);
    noDollars(container);
  });

  it("says invited people need no seat on Ally's internal plan", () => {
    render(
      <SeatsBlock
        view={{ ...SEATS_VIEW, seatsRequired: false }}
        canManage
        busy={false}
        error={null}
        onAssign={vi.fn()}
      />,
    );
    expect(screen.getByTestId("seats-not-required")).toBeTruthy();
  });
});

describe("Publish", () => {
  const use = (over: Partial<PublishUse>): PublishUse => ({
    planName: "Free",
    maxPublished: 3,
    published: 2,
    wouldUse: 3,
    canPublish: true,
    message: null,
    ...over,
  });

  it('says "This uses 3 of your 3 assistants" before publishing', () => {
    const { container } = render(
      <ShareScreen
        view={shareView as never}
        publicAllowed={false}
        publishing={false}
        onPublish={vi.fn()}
        publishUse={use({})}
      />,
    );
    expect(screen.getByTestId("publish-use").textContent).toBe("This uses 3 of your 3 assistants.");
    noDollars(container);
  });

  it("shows the plan's refusal and switches publishing off when there is no room", () => {
    const onPublish = vi.fn();
    const { container } = render(
      <ShareScreen
        view={shareView as never}
        publicAllowed={false}
        publishing={false}
        onPublish={onPublish}
        publishUse={use({
          published: 3,
          wouldUse: 4,
          canPublish: false,
          message: "Free publishes up to 3 assistants. Ask Ally about Pro.",
        })}
      />,
    );
    expect(screen.getByTestId("publish-limit").textContent).toContain("Ask Ally about Pro");
    expect(screen.queryByTestId("publish-use")).toBeNull();
    const button = screen.getAllByRole("button").find(b => b.textContent?.includes("Publish"));
    expect(button?.hasAttribute("disabled")).toBe(true);
    noDollars(container);
  });

  it("says nothing on a plan with no publishing limit", () => {
    render(
      <ShareScreen
        view={shareView as never}
        publicAllowed={false}
        publishing={false}
        onPublish={vi.fn()}
        publishUse={use({ maxPublished: null })}
      />,
    );
    expect(screen.queryByTestId("publish-use")).toBeNull();
  });
});

describe("format and limits", () => {
  it("formats big numbers compactly and counts exactly", () => {
    expect(compactCount(1_200_000)).toBe("1.2M");
    expect(compactCount(2_000_000)).toBe("2M");
    expect(compactCount(950_000)).toBe("950K");
    expect(compactCount(312)).toBe("312");
    expect(fullCount(1000)).toBe("1,000");
    expect(shortDay("2026-12-01")).toBe("1 Dec");
    expect(usd(6.2)).toBe("$6.20");
    expect(usd(1234.5)).toBe("$1,234.50");
  });

  it("warns at 80% and is full at the limit", () => {
    expect(levelOf(79, 100)).toBe("ok");
    expect(levelOf(80, 100)).toBe("high");
    expect(levelOf(100, 100)).toBe("full");
    expect(levelOf(5000, null)).toBe("ok");
  });

  it("passes the plan's own refusal through, and nothing else", () => {
    const message = "Your account has reached this month's usage limit. Ask Ally to raise it.";
    expect(
      planLimitMessage({ status: 403, data: { errorCode: "USAGE_CAP_REACHED", message } }),
    ).toBe(message);
    expect(planLimitMessage({ errorCode: "PLAN_OWNER_RUNS_USED_UP", message: "x" })).toBe("x");
    expect(planLimitMessage({ data: { errorCode: "other", message: "nope" } })).toBeNull();
    expect(planLimitMessage(undefined)).toBeNull();
  });
});
