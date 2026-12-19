import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  limits: undefined as unknown,
  limitsError: false,
  usage: undefined as unknown,
  ownKey: undefined as unknown,
  ownKeyError: false,
  setLimit: vi.fn(),
  saveKey: vi.fn(),
  testKey: vi.fn(),
  removeKey: vi.fn(),
  setFunding: vi.fn(),
  setModels: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAccountLimitsQuery: () => ({ data: h.limits, isError: h.limitsError }),
  useSetAccountLimitMutation: () => [h.setLimit, { isLoading: false }],
  useGetUsageQuery: () => ({ data: h.usage, isError: false }),
  useGetOwnKeyQuery: () => ({ data: h.ownKey, isError: h.ownKeyError }),
  useSaveOwnKeyMutation: () => [h.saveKey, { isLoading: false }],
  useTestOwnKeyMutation: () => [h.testKey, { isLoading: false }],
  useRemoveOwnKeyMutation: () => [h.removeKey],
  useSetFundingMutation: () => [h.setFunding],
  useSetOwnModelsMutation: () => [h.setModels],
}));

// eslint-disable-next-line import/first
import { WalletCards } from "../WalletCards";

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const refused = (message: string) => ({
  unwrap: () => Promise.reject({ status: 400, data: { message } }),
});

const FAKE_KEY = "sk-or-v1-FAKEKEYforTESTSonly0000000000000000wxyz";

const STATUS = {
  available: true,
  fundingMode: "ally_credits",
  fundingChangedAt: null,
  key: null,
  allowlist: null,
  allyModels: ["openai/gpt-5.4-mini", "anthropic/claude-haiku-5-5"],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.limits = {
    month: { capMicros: 50_000_000, usedMicros: 12_500_000, periodStart: "2026-12-01" },
    quarter: { capMicros: null, usedMicros: 30_000_000, periodStart: "2026-10-01" },
    timeZone: "Asia/Kolkata",
  };
  h.limitsError = false;
  h.usage = {
    from: "2026-12-01",
    to: "2026-12-15",
    totalMicros: 9_000_000,
    ownKeyMicros: 0,
    byGroup: [
      { group: "answering", micros: 6_000_000 },
      { group: "voice_and_search", micros: 2_000_000 },
      { group: "whatsapp", micros: 1_000_000 },
      { group: "safety", micros: 0 },
    ],
    byBot: [],
    byDay: [],
    biggest: { chatbotId: "b1", name: "Nanhe Kadam", group: "answering", micros: 5_500_000 },
  };
  h.ownKey = { ...STATUS };
  h.ownKeyError = false;
});

describe("MESH2 Credits cards", () => {
  it("draw nothing while the wallet is off (every route 404)", () => {
    h.limitsError = true;
    h.usage = undefined;
    h.ownKeyError = true;
    render(<WalletCards />);
    expect(screen.queryByTestId("credits-account-limits")).toBeNull();
    expect(screen.queryByTestId("credits-usage")).toBeNull();
    expect(screen.queryByTestId("credits-own-key")).toBeNull();
  });

  it("Account limits: shows what is used and saves a limit in dollars", async () => {
    h.setLimit.mockReturnValue(ok(h.limits));
    render(<WalletCards />);
    expect(screen.getByTestId("account-limit-month-progress").textContent).toBe(
      "$12.50 of $50.00 this month",
    );
    expect(screen.queryByTestId("account-limit-quarter-progress")).toBeNull();
    fireEvent.change(screen.getByLabelText("Quarterly limit"), { target: { value: "$120" } });
    fireEvent.submit(screen.getByTestId("account-limit-quarter"));
    await waitFor(() => expect(h.setLimit).toHaveBeenCalledWith({ period: "quarter", usd: 120 }));
    expect((await screen.findByTestId("account-limit-quarter-note")).textContent).toBe("Saved.");
  });

  it("Account limits: an empty box clears the limit; the server's refusal is shown", async () => {
    h.setLimit.mockReturnValue(
      refused("Set a limit of at least $0.05: a lower one would stop even one reply."),
    );
    render(<WalletCards />);
    fireEvent.change(screen.getByLabelText("Monthly limit"), { target: { value: "0.01" } });
    fireEvent.submit(screen.getByTestId("account-limit-month"));
    expect((await screen.findByTestId("account-limit-month-note")).textContent).toContain(
      "at least $0.05",
    );
    fireEvent.change(screen.getByLabelText("Monthly limit"), { target: { value: "" } });
    fireEvent.submit(screen.getByTestId("account-limit-month"));
    await waitFor(() =>
      expect(h.setLimit).toHaveBeenLastCalledWith({ period: "month", usd: null }),
    );
  });

  it("Account limits: below this month's spend, asks with the server's sentence before saving (FX17 A4)", async () => {
    const sentence =
      "This month's spend is already $0.14. With a $0.05 limit, this account's bots stop answering now, except crisis replies.";
    h.setLimit.mockImplementation((body: { acceptBelowSpend?: boolean }) =>
      body.acceptBelowSpend
        ? ok(h.limits)
        : {
            unwrap: () =>
              Promise.reject({
                status: 409,
                data: { errorCode: "limit_below_spend", message: sentence },
              }),
          },
    );
    render(<WalletCards />);
    fireEvent.change(screen.getByLabelText("Monthly limit"), { target: { value: "0.05" } });
    fireEvent.submit(screen.getByTestId("account-limit-month"));
    expect(await screen.findByText(sentence)).toBeTruthy();
    // Nothing is "Saved." until the builder says yes.
    expect(screen.queryByText("Saved.")).toBeNull();
    fireEvent.click(screen.getByText("Save the limit"));
    await waitFor(() =>
      expect(h.setLimit).toHaveBeenLastCalledWith({
        period: "month",
        usd: 0.05,
        acceptBelowSpend: true,
      }),
    );
    expect((await screen.findByTestId("account-limit-month-note")).textContent).toBe("Saved.");
  });

  it("Usage: names the biggest bot and group, and the groups with spend", () => {
    render(<WalletCards />);
    expect(screen.getByTestId("credits-usage-biggest").textContent).toBe(
      "Most of this month went to Nanhe Kadam: Answering, $5.50.",
    );
    const table = screen.getByTestId("credits-usage-groups").textContent ?? "";
    expect(table).toContain("Voice and search");
    expect(table).toContain("WhatsApp message fees");
    expect(table).not.toContain("Safety checks");
    expect(screen.queryByTestId("credits-usage-own-key")).toBeNull();
  });

  it("Usage: says what the own key paid, and when nothing is used yet", () => {
    h.usage = { ...(h.usage as object), ownKeyMicros: 4_000_000 };
    const { unmount } = render(<WalletCards />);
    expect(screen.getByTestId("credits-usage-own-key").textContent).toBe(
      "Paid with your own key: $4.00 (not taken from credits).",
    );
    unmount();
    h.usage = { ...(h.usage as object), totalMicros: 0, biggest: null };
    render(<WalletCards />);
    expect(screen.getByTestId("credits-usage-empty").textContent).toBe(
      "Nothing used yet this month.",
    );
  });
});

describe("MESH2 own-key card", () => {
  it("is hidden wherever the router is off", () => {
    h.ownKey = { ...STATUS, available: false };
    render(<WalletCards />);
    expect(screen.queryByTestId("credits-own-key")).toBeNull();
  });

  it("says the key covers model calls only", () => {
    render(<WalletCards />);
    expect(screen.getByTestId("credits-own-key").textContent).toContain(
      "Crisis and safety checks, voice notes, search and WhatsApp fees still come from your Ally credits.",
    );
  });

  it("sends the pasted key once, clears it, and never shows it again", async () => {
    h.saveKey.mockReturnValue(
      ok({ test: { ok: true, limit: null, usage: 0, remaining: null }, status: STATUS }),
    );
    render(<WalletCards />);
    const input = screen.getByTestId("own-key-input") as HTMLInputElement;
    expect(input.type).toBe("password");
    fireEvent.change(input, { target: { value: FAKE_KEY } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() => expect(h.saveKey).toHaveBeenCalledWith({ apiKey: FAKE_KEY }));
    expect((await screen.findByTestId("own-key-note")).textContent).toBe("This key works.");
    expect(input.value).toBe("");
    expect(document.body.innerHTML).not.toContain(FAKE_KEY);
  });

  it("shows OpenRouter's reason when the key is refused", async () => {
    h.saveKey.mockReturnValue(
      ok({
        test: {
          ok: false,
          limit: null,
          usage: null,
          remaining: null,
          error: "OpenRouter didn't accept this key: This key has no credit left on OpenRouter.",
        },
        status: STATUS,
      }),
    );
    render(<WalletCards />);
    fireEvent.change(screen.getByTestId("own-key-input"), { target: { value: FAKE_KEY } });
    fireEvent.submit(screen.getByTestId("own-key-input").closest("form") as HTMLFormElement);
    expect((await screen.findByTestId("own-key-note")).textContent).toBe(
      "OpenRouter didn't accept this key: This key has no credit left on OpenRouter.",
    );
  });

  it("asks before paying with the own key, and only then switches", async () => {
    h.ownKey = {
      ...STATUS,
      key: { last4: "wxyz", setAt: "2026-12-14T10:00:00Z", testedAt: null, failingSince: null },
    };
    h.setFunding.mockReturnValue(ok(STATUS));
    render(<WalletCards />);
    expect(screen.getByTestId("own-key-saved").textContent).toBe(
      "Key ending …wxyz, saved 14 Dec. We never show it again.",
    );
    fireEvent.click(screen.getByTestId("own-key-pay-own"));
    expect(h.setFunding).not.toHaveBeenCalled();
    expect(screen.getByTestId("own-key-confirm").textContent).toContain("Continue?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("own-key-confirm")).toBeNull();
    expect(h.setFunding).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("own-key-pay-own"));
    fireEvent.click(
      screen.getAllByRole("button", { name: "My OpenRouter key" }).at(-1) as HTMLElement,
    );
    await waitFor(() => expect(h.setFunding).toHaveBeenCalledWith({ mode: "own_key" }));
  });

  it("says when OpenRouter refused the key", () => {
    h.ownKey = {
      ...STATUS,
      fundingMode: "own_key",
      key: {
        last4: "wxyz",
        setAt: "2026-12-14T10:00:00Z",
        testedAt: null,
        failingSince: "2026-12-15T08:00:00Z",
      },
    };
    render(<WalletCards />);
    expect(screen.getByTestId("own-key-failing").textContent).toBe(
      "OpenRouter refused this key on 15 Dec. Your bots are paused until it works again.",
    );
  });
});
