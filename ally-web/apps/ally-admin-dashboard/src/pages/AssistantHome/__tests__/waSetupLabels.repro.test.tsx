import React from "react";

import { render, screen } from "@testing-library/react";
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
  it("still offers the connect button label for an in-progress setup", () => {
    render(<WhatsAppNumbers bot={{ id: "bot-1" } as never} canManage />);

    expect(screen.getByRole("button", { name: "Connect a WhatsApp number" })).toBeInTheDocument();
  });
});
