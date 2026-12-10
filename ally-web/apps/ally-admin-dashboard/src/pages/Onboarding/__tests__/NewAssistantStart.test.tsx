import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  copilot: { data: { enabled: true } as { enabled: boolean } | undefined, isLoading: false },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotStatusQuery: () => h.copilot,
  useGetTemplateCatalogueQuery: () => ({
    data: {
      suggested: null,
      groups: [
        {
          id: "organisations",
          name: "For organisations",
          templates: [{ id: "helpline", group: "organisations", name: "Helpline", one_liner: "x" }],
        },
      ],
    },
    isLoading: false,
  }),
}));
vi.mock("../flow/OnboardingFlow", () => ({
  OnboardingFlow: () => <div data-testid="seven-screens" />,
}));
vi.mock("../TemplateLanding", () => ({
  TemplateLanding: ({ templateId }: { templateId: string }) => (
    <div data-testid="copilot-landing">{templateId}</div>
  ),
}));

// eslint-disable-next-line import/first
import { NewAssistantStart } from "../NewAssistantStart";

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/assistants/new${search}`]}>
      <NewAssistantStart />
    </MemoryRouter>,
  );

describe("/assistants/new: which screen a pick opens", () => {
  beforeEach(() => {
    h.copilot = { data: { enabled: true }, isLoading: false };
  });

  it("goes straight to the copilot screen for a template, with the copilot on", () => {
    renderAt("?start=helpline&go=1");
    expect(screen.getByTestId("copilot-landing").textContent).toBe("helpline");
    expect(screen.queryByTestId("seven-screens")).toBeNull();
  });

  it("keeps the one-question-per-screen setup for Start from scratch", () => {
    renderAt("?start=scratch&go=1");
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
  });

  it("keeps it when the copilot is off", () => {
    h.copilot = { data: { enabled: false }, isLoading: false };
    renderAt("?start=helpline&go=1");
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
  });

  it("keeps it for an id that is not on offer, and when nothing was picked", () => {
    const { unmount } = renderAt("?start=nope&go=1");
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
    unmount();
    renderAt("");
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
  });

  it("a pick without go stays on the choosing screen, as before", () => {
    renderAt("?start=helpline");
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
  });

  it("shows neither screen while it asks whether the copilot is on", () => {
    h.copilot = { data: undefined, isLoading: true };
    renderAt("?start=helpline&go=1");
    expect(screen.queryByTestId("copilot-landing")).toBeNull();
    expect(screen.queryByTestId("seven-screens")).toBeNull();
  });
});
