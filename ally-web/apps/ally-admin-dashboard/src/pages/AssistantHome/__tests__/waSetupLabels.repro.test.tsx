import React from "react";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const setupData = {
  setup: {
    id: "setup-1",
    chatbotId: "bot-1",
    route: null,
    status: "started",
    screen: "q2",
    answers: {},
    steps: {},
    displayPhoneNumber: null,
    verifiedName: null,
    businessNumberId: null,
    startedAt: "2026-12-03T10:00:00.000Z",
    updatedAt: "2026-12-03T10:00:00.000Z",
  },
};

vi.mock("@api", () => ({
  useBindConnectorMutation: () => [vi.fn(), { isLoading: false }],
  useCheckWaNumberMutation: () => [vi.fn()],
  useGetWaSetupQuery: () => ({ data: setupData }),
}));

vi.mock("../../WhatsAppBot/NumberTab", () => ({
  ConnectWhatsAppFlow: () => null,
  useWaNumbers: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));

vi.mock("../sections/whatsapp/GupshupOwnSetup", () => ({
  ReplaceGupshupKey: () => null,
  gupshupSecretWarning: () => null,
}));

vi.mock("../sections/whatsapp/WhatsAppSetup", () => ({
  WhatsAppSetup: () => <div data-testid="wa-setup" />,
}));

const { WhatsAppNumbers } = await import("../sections/PeopleLists");

describe("WhatsAppNumbers setup entry labels", () => {
  // FX20 T20-21: this test pinned the bug. The resume button carried the aria-label "Connect a
  // WhatsApp number" while it read "Continue setting up" (label-in-name, WCAG 2.5.3). The e2e
  // fixture opens a setup in progress by `wa-setup-resume`, so it needs no borrowed name.
  it("names the resume button by the words on it", () => {
    render(<WhatsAppNumbers bot={{ id: "bot-1" } as never} canManage />);

    const resume = within(screen.getByTestId("wa-setup-resume")).getByRole("button");
    expect(resume).toHaveAccessibleName("Continue setting up");
    expect(resume.textContent).toBe("Continue setting up");
    expect(screen.queryByRole("button", { name: "Connect a WhatsApp number" })).toBeNull();
  });
});
