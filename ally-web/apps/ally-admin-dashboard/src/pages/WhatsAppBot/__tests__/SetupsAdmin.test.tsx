import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";
import type { WaBusinessNumber } from "@types";

const SETUPS = [
  {
    id: "s1",
    chatbotId: "bot-1",
    chatbotName: "Sukoon Clinic",
    route: "ask_ally",
    status: "waiting",
    screen: "checklist",
    answers: {},
    steps: {},
    displayPhoneNumber: null,
    verifiedName: null,
    businessNumberId: null,
    startedAt: "2026-12-03T10:00:00.000Z",
    updatedAt: "2026-12-03T10:00:00.000Z",
    waitingOn: {
      step: "business",
      state: "waiting",
      reason: "ally_team",
      since: "2026-12-03T10:00:00.000Z",
    },
    askAlly: {
      number: "+91 78350 39205",
      callTime: "morning",
      note: "Ask for Dr Mehta",
      sentAt: "2026-12-03T10:00:00.000Z",
    },
    lastError: null,
  },
  {
    id: "s2",
    chatbotId: "bot-2",
    chatbotName: "Sahara Shelter",
    route: "gupshup",
    status: "waiting",
    screen: "checklist",
    answers: {},
    steps: {},
    displayPhoneNumber: "+91 98765 43210",
    verifiedName: null,
    businessNumberId: null,
    startedAt: "2026-12-03T09:00:00.000Z",
    updatedAt: "2026-12-03T09:00:00.000Z",
    waitingOn: {
      step: "display_name",
      state: "needs_you",
      reason: "display_name_rejected",
      since: "2026-12-03T09:30:00.000Z",
    },
    askAlly: null,
    lastError: "Gupshup rejected the new app (HTTP 500): boom",
  },
  {
    id: "s3",
    chatbotId: "bot-3",
    chatbotName: "Asha Physio",
    route: "gupshup_own",
    status: "waiting",
    screen: "checklist",
    answers: {},
    steps: {},
    displayPhoneNumber: "+91 91234 56789",
    verifiedName: null,
    businessNumberId: null,
    startedAt: "2026-12-04T09:00:00.000Z",
    updatedAt: "2026-12-04T09:00:00.000Z",
    waitingOn: null,
    askAlly: null,
    lastError: null,
  },
];
const readWallet = vi.fn();
let walletData: unknown = undefined;

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useGetWaSetupsAdminQuery: () => ({
    data: SETUPS,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useLazyGetGupshupWalletQuery: () => [readWallet, { data: walletData }],
}));

const { SetupsAdmin } = await import("../SetupsAdmin");
const { resumeScreen } = await import("../../AssistantHome/sections/whatsapp/WhatsAppSetup");

const number = (provider: "meta" | "gupshup") =>
  ({ id: `n-${provider}`, provider }) as unknown as WaBusinessNumber;

/** WA-G §3: Ally admins' list of setups, and the Gupshup wallet on demand. */
describe("SetupsAdmin", () => {
  it("lists each setup with its route, the step it waits on, and what Ask Ally sent", () => {
    render(<SetupsAdmin numbers={[number("meta")]} />);
    expect(screen.getByText("Sukoon Clinic")).toBeTruthy();
    expect(screen.getByText("Ally sets it up")).toBeTruthy();
    expect(
      screen.getByText("Asked Ally: call +91 78350 39205, Morning. Note: Ask for Dr Mehta"),
    ).toBeTruthy();
    expect(screen.getByText("Through Gupshup")).toBeTruthy();
    // WA-G2: a number on the organisation's own Gupshup account.
    expect(screen.getByText("Own Gupshup account")).toBeTruthy();
    expect(screen.getByText("Display name approved · Needs you")).toBeTruthy();
    expect(screen.getByText(/Last problem: Gupshup rejected the new app/)).toBeTruthy();
    // No Gupshup number: no wallet.
    expect(screen.queryByTestId("gupshup-wallet")).toBeNull();
  });

  it("reads the Gupshup wallet only when asked", () => {
    walletData = { wallet: { currency: "USD", balance: 42.5 } };
    render(<SetupsAdmin numbers={[number("gupshup")]} />);
    expect(readWallet).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
    expect(readWallet).toHaveBeenCalledWith("n-gupshup");
    expect(screen.getByText("USD 42.50")).toBeTruthy();
  });
});

describe("resumeScreen", () => {
  const base = { status: "started", route: null, screen: null } as never;
  it("carries on where the person was, and starts afresh with no setup", () => {
    expect(resumeScreen(null)).toBe("start");
    expect(resumeScreen({ ...(base as object), screen: "q2" } as never)).toBe("q2");
    expect(resumeScreen({ ...(base as object), route: "gupshup" } as never)).toBe("checklist");
    expect(resumeScreen(base)).toBe("q1");
    expect(resumeScreen({ ...(base as object), screen: "nonsense" } as never)).toBe("q1");
    expect(
      resumeScreen({ ...(base as object), status: "connected", screen: "test" } as never),
    ).toBe("done");
  });
});
