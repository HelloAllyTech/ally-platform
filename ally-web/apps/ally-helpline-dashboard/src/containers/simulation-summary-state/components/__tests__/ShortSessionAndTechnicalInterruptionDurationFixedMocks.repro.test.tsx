import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ShortSessionUI } from "../ShortSessionUI";
import { TechnicalInterruptionUI } from "../TechnicalInterruptionUI";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@ally-ui-mono/ui-shared/index", () => ({
  CustomImage: ({ alt }: { alt: string }) => <img alt={alt} />,
  RichTextRenderer: () => null,
}));

vi.mock("@ally-ui-mono/design-system", async importOriginal => ({
  ...(await importOriginal<typeof import("@ally-ui-mono/design-system")>()),
  SimulationDetailsDialog: () => null,
}));

vi.mock("@assets", async importOriginal => ({
  ...(await importOriginal<typeof import("@assets")>()),
  HourGlass: () => <div data-testid="hourglass" />,
  InfoIcon: () => <div data-testid="info-icon" />,
  SimulationWarningIllustration: () => <div data-testid="warning-illustration" />,
}));

vi.mock("@components", async importOriginal => ({
  ...(await importOriginal<typeof import("@components")>()),
  Button: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<typeof import("@constants")>()),
}));

vi.mock("@utils", () => ({
  getFormattedDateTime: () => "Jan 01, 2025 10:00 AM",
  getFormattedTimeFromDuration: (seconds: number) => `formatted-${seconds}`,
}));

describe("short-session and technical-interruption duration display", () => {
  it.each([
    ["short session", ShortSessionUI],
    ["technical interruption", TechnicalInterruptionUI],
  ])("renders seconds without dividing by 1000 for %s summaries", (_label, Component) => {
    const summaryData = {
      startedAt: "2025-01-01T10:00:00.000Z",
      scenario: {
        title: "Scenario title",
        coverImageUrl: "https://example.com/cover.png",
      },
      metadata: {
        sessionName: "SESSION-1",
      },
      details: {
        callDuration: 25,
      },
    } as any;

    render(<Component summaryData={summaryData} />);

    expect(screen.getByText("25 sec")).toBeInTheDocument();
  });
});
