import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { WA_C } from "../copy/waC";
import { sectionFromUrl } from "../sections";
import { CampaignForm, detailCount } from "../sections/whatsapp/CampaignForm";
import { CampaignPreview, costLine, creditsCover } from "../sections/whatsapp/CampaignPreview";
import { CampaignResults } from "../sections/whatsapp/CampaignResults";
import { CampaignsPart } from "../sections/whatsapp/CampaignsPart";
import { todayIn } from "../userLists/format";

const api = vi.hoisted(() => ({
  campaigns: { data: undefined as unknown, isLoading: false, isError: false },
  templates: { data: [] as unknown },
  results: { data: undefined as unknown, isError: false },
  target: { data: undefined as unknown },
  create: vi.fn(),
  update: vi.fn(),
  preview: vi.fn(),
  test: vi.fn(),
  send: vi.fn(),
  resume: vi.fn(),
  pause: vi.fn(),
  resend: vi.fn(),
}));

vi.mock("@api", () => ({
  useGetCampaignsQuery: vi.fn(() => api.campaigns),
  useGetCampaignResultsQuery: vi.fn(() => api.results),
  useGetCampaignRecipientsQuery: vi.fn(() => ({ data: [] })),
  useGetCampaignTestTargetQuery: vi.fn(() => api.target),
  useCreateCampaignMutation: vi.fn(() => [api.create, { isLoading: false }]),
  useUpdateCampaignMutation: vi.fn(() => [api.update, { isLoading: false }]),
  useDeleteCampaignMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useDescribeCampaignMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  usePreviewCampaignMutation: vi.fn(() => [api.preview, { isLoading: false }]),
  useTestCampaignMutation: vi.fn(() => [api.test, { isLoading: false }]),
  useSendCampaignMutation: vi.fn(() => [api.send, { isLoading: false }]),
  usePauseCampaignMutation: vi.fn(() => [api.pause, { isLoading: false }]),
  useResumeCampaignMutation: vi.fn(() => [api.resume, { isLoading: false }]),
  useCancelCampaignMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useResendCampaignMutation: vi.fn(() => [api.resend, { isLoading: false }]),
  useGetMessageTemplatesQuery: vi.fn(() => api.templates),
  useGetContactTagsQuery: vi.fn(() => ({ data: [{ tag: "volunteers", count: 40 }] })),
  useGetUserListsQuery: vi.fn(() => ({ data: [] })),
}));

const ok = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) });

const campaign = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  name: "Saturday drive",
  status: "draft",
  audience: { tags: ["volunteers"] },
  template: { name: "event_update", language: "en", id: "t1" },
  variables: {},
  scheduledAt: null,
  startedAt: null,
  finishedAt: null,
  pausedAt: null,
  pausedReason: null,
  preview: null,
  parentCampaignId: null,
  draftedFrom: null,
  createdAt: "2026-12-01T10:00:00Z",
  ...over,
});

const PREVIEW = {
  audience: 43,
  willSend: 40,
  waitForQuietHours: 0,
  quietUntil: null,
  skipped: { opted_out: 2, at_risk: 1 },
  category: "MARKETING",
  templateProblem: null,
  costUsdMicros: 472_000,
  costInr: 40,
  inrPerUsd: 85,
  credits: { available: true, remainingUsd: 10 },
  overDailyLimit: 0,
  at: "2026-12-01T10:00:00Z",
};

const marketing = {
  id: "t1",
  name: "event_update",
  language: "en",
  category: "MARKETING",
  status: "approved",
  content: { body: "Hi {{1}}, the drive is on {{2}}." },
};

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.templates = { data: [marketing] };
  api.target = {
    data: { last4: "2222", countryCode: "91", hasNumber: true, timeZone: "Asia/Kolkata" },
  };
});

describe("WA-C: the Campaigns part", () => {
  it("opens from the URL", () => {
    expect(sectionFromUrl(new URLSearchParams("section=channels&part=campaigns"))).toMatchObject({
      section: "channels",
      part: "campaigns",
    });
  });

  it("says to connect a number first when the good bot has none", () => {
    api.campaigns = { data: [], isLoading: false, isError: false };
    api.target = {
      data: { last4: null, countryCode: null, hasNumber: false, timeZone: "Asia/Kolkata" },
    };
    render(<CampaignsPart botId="b1" canEdit />);
    expect(screen.getByTestId("wa-campaign-no-number").textContent).toBe(WA_C.noNumber);
  });

  it("lists campaigns with the one status set", () => {
    api.campaigns = {
      data: [
        campaign(),
        campaign({ id: "c2", name: "Camp moved", status: "paused", pausedReason: "failures" }),
        campaign({ id: "c3", name: "Last week", status: "done" }),
      ],
      isLoading: false,
      isError: false,
    };
    render(<CampaignsPart botId="b1" canEdit />);
    const rows = screen.getAllByTestId("wa-campaign-row");
    expect(within(rows[0]).getByText(WA_C.status.draft)).toBeTruthy();
    expect(within(rows[1]).getByText(WA_C.status.paused)).toBeTruthy();
    expect(within(rows[2]).getByText(WA_C.status.done)).toBeTruthy();
  });
});

describe("WA-C: the form", () => {
  it("counts a template's details", () => {
    expect(detailCount("Hi {{1}}, the drive is on {{2}}.")).toBe(2);
    expect(detailCount("No details")).toBe(0);
  });

  it("offers only approved Marketing templates, and fills each detail", async () => {
    api.templates = {
      data: [
        marketing,
        { ...marketing, id: "t2", name: "appointment_reminder", category: "UTILITY" },
      ],
    };
    api.create.mockReturnValue(ok(campaign()));
    const onSaved = vi.fn();
    render(<CampaignForm botId="b1" onSaved={onSaved} onDeleted={() => undefined} />);
    fireEvent.change(screen.getByTestId("wa-campaign-name"), {
      target: { value: "Saturday drive" },
    });
    expect(screen.queryByText("appointment_reminder (en)")).toBeNull();
    fireEvent.click(screen.getByTestId("wa-campaign-next"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(campaign(), true));
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", name: "Saturday drive" }),
    );
  });

  it("says when there is no approved Marketing template", () => {
    api.templates = { data: [] };
    render(<CampaignForm botId="b1" onSaved={() => undefined} onDeleted={() => undefined} />);
    expect(screen.getByTestId("wa-campaign-no-templates").textContent).toBe(WA_C.form.noTemplates);
  });
});

describe("WA-C: the preview, the one step before Send", () => {
  it("shows who gets it, who won't and why, the cost in rupees, and Send", async () => {
    api.preview.mockReturnValue(ok(PREVIEW));
    api.send.mockReturnValue(ok(campaign({ status: "sending" })));
    const onSent = vi.fn();
    render(
      <CampaignPreview
        botId="b1"
        campaign={campaign() as never}
        onBack={() => undefined}
        onSent={onSent}
      />,
    );
    expect((await screen.findByTestId("wa-campaign-will-send")).textContent).toBe(
      "40 people will get it",
    );
    const skipped = screen.getByTestId("wa-campaign-skipped");
    expect(within(skipped).getByText(`${WA_C.preview.skipped.opted_out}: 2`)).toBeTruthy();
    expect(screen.getByTestId("wa-campaign-cost").textContent).toBe("Estimated cost: about ₹40");
    expect(screen.getByText(WA_C.preview.creditsOk)).toBeTruthy();
    // No other amount anywhere: money only in the cost estimate.
    expect(document.body.textContent).not.toMatch(/US\$|\$10/);
    expect(screen.getByTestId("wa-campaign-test").textContent).toBe(
      "Send a test to my number (+91 ••••2222)",
    );
    fireEvent.click(screen.getByTestId("wa-campaign-send"));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(api.send).toHaveBeenCalledWith({ id: "b1", campaignId: "c1" });
  });

  it("schedules a wall time on the good bot's clock", async () => {
    // The app schedules the next day once 09:00 has passed on the good bot's clock, so the test
    // runs at 06:30 IST (01:00 UTC): only Date is faked, so waitFor and timers keep working.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-30T01:00:00Z"));
    api.preview.mockReturnValue(ok(PREVIEW));
    api.send.mockReturnValue(ok(campaign({ status: "scheduled" })));
    render(
      <CampaignPreview
        botId="b1"
        campaign={campaign() as never}
        onBack={() => undefined}
        onSent={() => undefined}
      />,
    );
    await screen.findByTestId("wa-campaign-will-send");
    fireEvent.click(screen.getByText(WA_C.preview.later));
    expect(screen.getByText("In the good bot's time zone (Asia/Kolkata).")).toBeTruthy();
    // Choose today in the calendar, then 09:00 in the time field.
    const at = within(screen.getByTestId("wa-campaign-at"));
    fireEvent.click(at.getByRole("button", { name: /^Choose a date/ }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.change(at.getByLabelText(/^Time/), { target: { value: "09:00" } });
    fireEvent.click(screen.getByTestId("wa-campaign-send"));
    await waitFor(() =>
      expect(api.send).toHaveBeenCalledWith({
        id: "b1",
        campaignId: "c1",
        // "Today" in the calendar is the browser's date, which differs from Kolkata's for part of each day.
        scheduledLocal: `${todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)}T09:00`,
      }),
    );
  });

  it("doesn't offer a day that has already passed on the good bot's clock", async () => {
    // 20:00 UTC on 30 Dec is 01:30 on 31 Dec in Asia/Kolkata: the runner and the good bot are on
    // different dates, and the calendar follows the good bot's.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-30T20:00:00Z"));
    api.preview.mockReturnValue(ok(PREVIEW));
    render(
      <CampaignPreview
        botId="b1"
        campaign={campaign() as never}
        onBack={() => undefined}
        onSent={() => undefined}
      />,
    );
    await screen.findByTestId("wa-campaign-will-send");
    fireEvent.click(screen.getByText(WA_C.preview.later));
    fireEvent.click(
      within(screen.getByTestId("wa-campaign-at")).getByRole("button", { name: /^Choose a date/ }),
    );
    const day = (iso: string) => document.querySelector<HTMLButtonElement>(`[data-day="${iso}"]`);
    expect(day("2026-12-30")?.disabled).toBe(true);
    expect(day("2026-12-31")?.disabled).toBe(false);
  });

  it("can't send when the credits don't cover it, or nobody can get it", async () => {
    api.preview.mockReturnValue(
      ok({ ...PREVIEW, credits: { available: true, remainingUsd: 0.1 } }),
    );
    render(
      <CampaignPreview
        botId="b1"
        campaign={campaign() as never}
        onBack={() => undefined}
        onSent={() => undefined}
      />,
    );
    await screen.findByTestId("wa-campaign-will-send");
    expect(screen.getByText(WA_C.preview.creditsShort)).toBeTruthy();
    expect((screen.getByTestId("wa-campaign-send") as HTMLButtonElement).disabled).toBe(true);
  });

  it("says how to add a phone when the owner has none", async () => {
    api.preview.mockReturnValue(ok(PREVIEW));
    api.target = {
      data: { last4: null, countryCode: null, hasNumber: true, timeZone: "Asia/Kolkata" },
    };
    render(
      <CampaignPreview
        botId="b1"
        campaign={campaign() as never}
        onBack={() => undefined}
        onSent={() => undefined}
      />,
    );
    await screen.findByTestId("wa-campaign-will-send");
    expect(screen.queryByTestId("wa-campaign-test")).toBeNull();
    expect(screen.getByText(WA_C.preview.noPhone)).toBeTruthy();
  });

  it("shows dollars only when no rupee rate is set", () => {
    expect(costLine({ ...PREVIEW, costInr: null, inrPerUsd: null } as never)).toBe(
      "Estimated cost: about US$0.47",
    );
    expect(creditsCover(PREVIEW as never)).toBe(true);
  });
});

describe("WA-C: results", () => {
  it("a paused campaign says why, with Resume", () => {
    api.results = {
      data: {
        recipients: 40,
        sent: 30,
        delivered: 25,
        read: 12,
        replied: 4,
        optedOut: 1,
        failed: 5,
        waiting: 10,
        skipped: {},
        failedReasons: [{ reason: "x", count: 5 }],
        costUsdMicros: 0,
      },
      isError: false,
    };
    api.resume.mockReturnValue(ok(campaign({ status: "sending" })));
    render(
      <CampaignResults
        botId="b1"
        campaign={campaign({ status: "paused", pausedReason: "failures" }) as never}
        canEdit
        onResent={() => undefined}
      />,
    );
    expect(screen.getByTestId("wa-campaign-paused").textContent).toContain(WA_C.paused.failures);
    fireEvent.click(screen.getByTestId("wa-campaign-resume"));
    expect(api.resume).toHaveBeenCalledWith({ id: "b1", campaignId: "c1" });
    const counts = screen.getByTestId("wa-campaign-counts");
    expect(within(counts).getByText("12")).toBeTruthy();
    // 30 sent - 12 read - 5 failed = 13 who haven't read it.
    expect(screen.getByText("Makes a new draft for the 13 who haven't read it yet.")).toBeTruthy();
  });
});
