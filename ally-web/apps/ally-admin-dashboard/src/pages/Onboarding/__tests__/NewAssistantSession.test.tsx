import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  wc: { data: undefined as { buildMode: string | null } | undefined, isLoading: false },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetWorkingCopyQuery: () => h.wc,
}));
vi.mock("../flow/OnboardingFlow", () => ({
  OnboardingFlow: () => <div data-testid="seven-screens" />,
}));
vi.mock("../OnboardingSession", () => ({
  OnboardingSession: () => <div data-testid="copilot-screen" />,
}));

// eslint-disable-next-line import/first
import { NewAssistantSession } from "../NewAssistantSession";

const renderAt = (search = "") =>
  render(
    <MemoryRouter initialEntries={[`/assistants/new/d1${search}`]}>
      <Routes>
        <Route path="/assistants/new/:draftId" element={<NewAssistantSession />} />
      </Routes>
    </MemoryRouter>,
  );

describe("/assistants/new/:draftId: which screen a setup opens on", () => {
  beforeEach(() => {
    h.wc = { data: { buildMode: null }, isLoading: false };
  });

  it("opens the copilot screen for a draft that has a build mode, on every visit", () => {
    h.wc = { data: { buildMode: "copilot" }, isLoading: false };
    renderAt();
    expect(screen.getByTestId("copilot-screen")).toBeInTheDocument();
  });

  it("opens it on the first visit of a picked template, before anything is read", () => {
    h.wc = { data: undefined, isLoading: true };
    renderAt("?template=helpline");
    expect(screen.getByTestId("copilot-screen")).toBeInTheDocument();
  });

  it("opens it for ?classic", () => {
    renderAt("?classic");
    expect(screen.getByTestId("copilot-screen")).toBeInTheDocument();
  });

  it("keeps the one-question-per-screen setup for a draft with no build mode", () => {
    renderAt();
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
    expect(screen.queryByTestId("copilot-screen")).toBeNull();
  });

  it("shows neither while it reads the draft, so the wrong one never flashes", () => {
    h.wc = { data: undefined, isLoading: true };
    renderAt();
    expect(screen.queryByTestId("seven-screens")).toBeNull();
    expect(screen.queryByTestId("copilot-screen")).toBeNull();
  });

  it("falls back to the setup, which handles a missing draft itself, when the read fails", () => {
    h.wc = { data: undefined, isLoading: false };
    renderAt();
    expect(screen.getByTestId("seven-screens")).toBeInTheDocument();
  });
});
