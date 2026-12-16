import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

import { useWorkspaceShell } from "@components/assistant-workspace";

/**
 * TE1 UI: the Create screen after the interview unlocks is one shell, as a good bot's page is: one
 * header (the way back and the name, the progress as one line, Try it, Copilot, History), the setup
 * menu, the section and ONE side panel. On a phone the menu is a Section picker.
 */
const media = vi.hoisted(() => ({ phone: false, split: false }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useGetAssistantConfigQuery: () => ({ data: undefined }),
  useGetAssistantRulesQuery: () => ({ data: undefined }),
  useGetChatbotDocumentsQuery: () => ({ data: [] }),
  useGetAssistantWaitingChangesQuery: () => ({ data: [{ id: "w1" }, { id: "w2" }] }),
  useGetGoLiveChecklistQuery: () => ({
    data: { ok: false, items: [{ item: "purpose", done: true }], languages: [] },
  }),
}));

/** A stand-in for the workspace: what the shell hands it. */
const Workspace: React.FC = () => {
  const shell = useWorkspaceShell();
  if (!shell) return <div data-testid="stand-in">no shell</div>;
  return (
    <div data-testid="stand-in">
      {`screen=${shell.screen} target=${shell.target} panel=${shell.panel} changes=${shell.changes?.open} resume=${shell.resumeInHeader} split=${shell.split} form=${shell.form} copilot=${shell.copilot}`}
      {shell.menu}
    </div>
  );
};

// eslint-disable-next-line import/first
import { BuildShell } from "../create/BuildShell";

const renderShell = (over: Partial<React.ComponentProps<typeof BuildShell>> = {}) =>
  render(
    <MemoryRouter>
      <BuildShell
        chatbotId="b1"
        name="Sunrise"
        onRename={async () => true}
        canEdit
        live={false}
        initialPanel="copilot"
        {...over}
      >
        <Workspace />
      </BuildShell>
    </MemoryRouter>,
  );
const said = () => screen.getByTestId("stand-in").textContent ?? "";

beforeEach(() => {
  media.phone = false;
  media.split = false;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("900px")
      ? media.split
      : query.includes("max-width")
        ? media.phone
        : !media.phone,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("The Create screen as one shell (TE1 UI)", () => {
  it("has one header with the name, the progress as one line, Try it, Copilot and History", () => {
    renderShell();
    const header = screen.getByTestId("build-shell-header");
    expect(header.textContent).toContain("Sunrise");
    // The progress is one line in the header.
    expect(screen.getByTestId("progress-line")).toBeTruthy();
    expect(screen.getByTestId("header-try")).toBeTruthy();
    expect(screen.getByTestId("header-copilot")).toBeTruthy();
    expect(screen.getByTestId("open-history")).toBeTruthy();
    // No second strip of steps, no pane links, no Resume while the interview can't carry on.
    expect(screen.queryByTestId("progress-strip")).toBeNull();
    expect(screen.queryByTestId("pane-form")).toBeNull();
    expect(screen.queryByTestId("resume-interview")).toBeNull();
    expect(screen.queryByTestId("open-waiting")).toBeNull();
  });

  it("opens with the Copilot, and the two buttons switch between one panel or none", () => {
    renderShell();
    expect(said()).toContain("panel=copilot");
    expect(screen.getByTestId("header-copilot")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("header-try"));
    expect(said()).toContain("panel=try");
    expect(screen.getByTestId("header-copilot")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("header-try"));
    expect(said()).toContain("panel=null");
  });

  it("lists the setup sections on the left, and a section opens in the middle", () => {
    renderShell();
    expect(screen.getByTestId("home-menu")).toBeTruthy();
    // TE1 UI (11 Dec): the menu is headed Edit your bot; no Edit button here, it is already editing.
    expect(screen.getByText("Edit your bot")).toBeTruthy();
    expect(screen.queryByTestId("header-edit")).toBeNull();
    expect(screen.queryByText("Hide setup")).toBeNull();
    expect(said()).toContain("screen=about");
    fireEvent.click(screen.getByTestId("nav-goLive"));
    expect(said()).toContain("target=goLive");
  });

  it("History opens over the section from the header; there is no Resume interview button", () => {
    renderShell({ initialPanel: "try" });
    expect(said()).toContain("resume=true");
    expect(screen.queryByTestId("resume-interview")).toBeNull();
    fireEvent.click(screen.getByTestId("open-history"));
    expect(said()).toContain("changes=history");
  });

  it("shows Waiting to go live once it is live", () => {
    renderShell({ live: true });
    fireEvent.click(screen.getByTestId("open-waiting"));
    expect(screen.getByTestId("open-waiting").textContent).toContain("(2)");
    expect(said()).toContain("changes=waiting");
  });

  it("on a phone: a Section picker for the menu, and no panel until a button opens one", () => {
    media.phone = true;
    renderShell();
    expect(screen.getByTestId("build-shell").className).toContain("ally-build-shell--phone");
    expect(screen.getByTestId("home-menu").className).toContain("ally-home-menu--phone");
    expect(said()).toContain("panel=null");
    fireEvent.click(screen.getByTestId("header-copilot"));
    expect(said()).toContain("panel=copilot");
  });

  describe("Copilot first, with room (the split)", () => {
    beforeEach(() => {
      media.split = true;
    });

    it("opens with the Copilot and the preview, no form, and a Form button instead of Try it and Copilot", () => {
      renderShell();
      expect(said()).toContain("split=true");
      expect(said()).toContain("form=false");
      expect(screen.getByTestId("header-form")).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByTestId("header-try")).toBeNull();
      // FX15 F8: one switch; Settings opens in the Copilot's place. The preview is always there.
      expect(screen.queryByTestId("header-copilot")).toBeNull();
      expect(said()).toContain("copilot=true");
      // The menu travels with the form, so the shell's own body has none.
      expect(screen.getByTestId("build-shell").getAttribute("data-split")).toBe("chat");
      expect(
        screen
          .getByTestId("build-shell")
          .querySelector(".ally-build-shell__body > .ally-home-menu"),
      ).toBeNull();
    });

    it("the Form button opens and closes the form", () => {
      renderShell();
      fireEvent.click(screen.getByTestId("header-form"));
      expect(said()).toContain("form=true");
      expect(screen.getByTestId("header-form")).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("build-shell").getAttribute("data-split")).toBe("form");
      // FX15 F8: in the Copilot's place, and the button says how to get it back.
      expect(said()).toContain("copilot=false");
      expect(screen.getByTestId("header-form")).toHaveTextContent("Back to Copilot");
      fireEvent.click(screen.getByTestId("header-form"));
      expect(said()).toContain("form=false");
    });

    it("asking for a section (a menu item) opens the form on it", () => {
      renderShell();
      fireEvent.click(screen.getByTestId("header-form"));
      fireEvent.click(screen.getByTestId("header-form"));
      expect(said()).toContain("form=false");
      fireEvent.click(screen.getByTestId("nav-goLive"));
      expect(said()).toContain("target=goLive");
      expect(said()).toContain("form=true");
    });
  });
});
