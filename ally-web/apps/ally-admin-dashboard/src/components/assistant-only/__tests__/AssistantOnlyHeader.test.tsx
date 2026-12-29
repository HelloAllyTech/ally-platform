import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import { en } from "@constants";

import { AssistantOnlyHeader } from "../AssistantOnlyHeader";
import { ASSISTANT_HEADER_SLOT_ID } from "../headerSlot";

const plan = vi.hoisted(() => ({ data: undefined as unknown, features: [] as string[] }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  // The Demos icon is for one account: these tests have none.
  useGetDemosAccessQuery: () => ({ data: { allowed: false } }),
  useGetMyCreditsQuery: () => ({ data: plan.data }),
  useGetFeatureTogglesQuery: () => ({ data: plan.features }),
  // Terms and Privacy come from the same queries as /terms, /privacy and the login's drawer.
  useGetTermsQuery: () => ({ data: { html: "<p>The terms body</p>" }, isFetching: false }),
  useGetPrivacyQuery: () => ({ data: { html: "<p>The privacy body</p>" }, isFetching: false }),
}));
vi.mock("../ChangeLogPanel", () => ({
  ChangeLogPanel: () => <div data-testid="changelog-panel-stub">Change log content</div>,
}));
const logout = vi.hoisted(() => vi.fn());
vi.mock("@hooks", () => ({
  useUser: () => ({ user: { email: "asha@clinic.example" }, logout }),
}));

const Where: React.FC = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="where">{pathname + search}</span>;
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AssistantOnlyHeader />
      <Where />
    </MemoryRouter>,
  );

const openMenu = () => fireEvent.click(screen.getByTestId("corner-menu-button"));
/** The carousel shows the sign-in page's own list, so the count follows it. */
const FEATURE_COUNT = en.assistantsShell.login.capabilities.items.length;

describe("AssistantOnlyHeader", () => {
  beforeEach(() => {
    logout.mockClear();
    plan.features = [];
    plan.data = { accountId: "acc-1", budgets: [] };
  });

  it("is one corner menu: nothing but a menu icon until it is opened", () => {
    renderAt("/assistants");
    expect(screen.getByTestId("corner-menu-button")).toHaveAccessibleName("Account menu");
    expect(screen.getByTestId("corner-menu-button")).not.toHaveTextContent("asha@clinic.example");
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-only-logout")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Credits" })).not.toBeInTheDocument();
  });

  it("keeps the light/dark switch in the bar, so a phone can change mode without opening the menu", () => {
    renderAt("/assistants");
    expect(screen.getByTestId("color-mode-toggle")).toBeVisible();
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
  });

  it("gives a creator four tabs, About, Change log, Terms and Privacy: Credits is on the home page now", () => {
    renderAt("/assistants");
    openMenu();
    expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual([
      "About",
      "Change log",
      "Terms",
      "Privacy",
    ]);
    expect(screen.queryByRole("tab", { name: "Credits" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("corner-menu-profile")).toHaveTextContent(
      "Signed in as asha@clinic.example",
    );
  });

  it("steps between the tabs with the arrow keys", () => {
    renderAt("/assistants");
    openMenu();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Change log" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
  });

  it("draws the Change log in the drawer, and ArrowRight steps on to Terms", async () => {
    renderAt("/assistants");
    openMenu();
    fireEvent.click(screen.getByRole("tab", { name: "Change log" }));
    expect(await screen.findByTestId("changelog-panel-stub")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Change log" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Terms" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByTestId("changelog-panel-stub")).not.toBeInTheDocument();
  });

  it("shows the Ally-level Terms and Privacy on their tabs, and ArrowRight wraps back to About", () => {
    renderAt("/assistants");
    openMenu();
    fireEvent.click(screen.getByRole("tab", { name: "Terms" }));
    expect(screen.getByTestId("legal-content-terms")).toHaveTextContent("The terms body");
    expect(screen.queryByTestId("legal-content-privacy")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Privacy" }));
    expect(screen.getByTestId("legal-content-privacy")).toHaveTextContent("The privacy body");
    expect(screen.queryByTestId("legal-content-terms")).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
  });

  it("explains the product on the About tab, for builders and teammates alike", () => {
    renderAt("/assistants");
    openMenu();
    const about = screen.getByTestId("corner-menu-about");
    expect(about).toHaveTextContent("A good bot your community can trust, built without code.");
    expect(within(about).getByText("How it works")).toBeInTheDocument();
    expect(within(about).getAllByTestId("corner-about-feature")).toHaveLength(FEATURE_COUNT);
    expect(
      within(about)
        .getAllByRole("listitem")
        .map(li => li.querySelector("strong")?.textContent),
    ).toEqual(expect.arrayContaining(["Author", "Editor", "Responder"]));
    expect(within(about).queryByText("Owner")).not.toBeInTheDocument();
    expect(about).not.toHaveTextContent("Builders are");
    cleanup();
    plan.data = { accountId: null, budgets: [] };
    renderAt("/assistants");
    openMenu();
    expect(screen.getByTestId("corner-menu-about")).toBeInTheDocument();
  });

  it("shows the features as a carousel, one at a time, stepped by the arrows", () => {
    renderAt("/assistants");
    openMenu();
    const carousel = screen.getByRole("group", { name: "Features" });
    expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
    expect(screen.getByTestId("corner-about-count")).toHaveTextContent(`1 of ${FEATURE_COUNT}`);
    expect(screen.getByTestId("corner-about-prev")).toBeDisabled();
    fireEvent.click(screen.getByTestId("corner-about-next"));
    expect(screen.getByTestId("corner-about-count")).toHaveTextContent(`2 of ${FEATURE_COUNT}`);
    expect(screen.getByTestId("corner-about-prev")).toBeEnabled();
    const slides = within(carousel).getAllByTestId("corner-about-feature");
    expect(slides[0]).toHaveAttribute("aria-hidden", "true");
    expect(slides[1]).not.toHaveAttribute("aria-hidden");
    fireEvent.keyDown(carousel, { key: "ArrowLeft" });
    expect(screen.getByTestId("corner-about-count")).toHaveTextContent(`1 of ${FEATURE_COUNT}`);
    for (let i = 0; i < FEATURE_COUNT + 3; i += 1)
      fireEvent.keyDown(carousel, { key: "ArrowRight" });
    expect(screen.getByTestId("corner-about-count")).toHaveTextContent(
      `${FEATURE_COUNT} of ${FEATURE_COUNT}`,
    );
    expect(screen.getByTestId("corner-about-next")).toBeDisabled();
  });

  it("logs out and lands on /assistants, from wherever the drawer was opened", () => {
    renderAt("/assistants/3ca28ccf-31aa-4969-bdf5-b1437f42e9e6?section=settings");
    openMenu();
    fireEvent.click(screen.getByTestId("assistant-only-logout"));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/assistants$/);
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
  });

  it("opens as a drawer from the right, with the rest of the content", () => {
    renderAt("/assistants");
    openMenu();
    const drawer = screen.getByRole("dialog", { name: "Account menu" });
    expect(drawer).toHaveAttribute("aria-modal", "true");
    expect(drawer.parentElement).toHaveClass("ally-scrim");
    expect(drawer).toContainElement(screen.getByTestId("corner-menu-profile"));
    expect(drawer).toContainElement(screen.getByRole("tablist"));
  });

  it("keeps Log out in the drawer header beside the email, on every tab", () => {
    renderAt("/assistants");
    openMenu();
    const header = screen.getByTestId("corner-menu-profile").parentElement as HTMLElement;
    expect(header).toContainElement(screen.getByTestId("assistant-only-logout"));
    expect(header).toContainElement(screen.getByTestId("corner-menu-close"));
    fireEvent.click(screen.getByRole("tab", { name: "Change log" }));
    expect(screen.getByTestId("assistant-only-logout")).toBeInTheDocument();
  });

  it("closes on Escape, the close button, or a click on the dimmed page, and returns focus", () => {
    renderAt("/assistants");
    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
    expect(screen.getByTestId("corner-menu-button")).toHaveFocus();
    openMenu();
    fireEvent.click(screen.getByTestId("corner-menu-close"));
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
    openMenu();
    fireEvent.click(screen.getByTestId("corner-menu-backdrop"));
    expect(screen.queryByTestId("corner-menu")).not.toBeInTheDocument();
  });

  it("shows an invited teammate with no credits account About alone, with no tabs", () => {
    plan.data = { accountId: null, budgets: [] };
    renderAt("/assistants");
    openMenu();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-only-plan-line")).not.toBeInTheDocument();
    expect(screen.getByTestId("assistant-only-logout")).toBeInTheDocument();
  });

  it("gives a builder with the Assistants switch the tabs even before credits answer", () => {
    plan.data = undefined;
    plan.features = ["whatsapp_bot"];
    renderAt("/assistants");
    openMenu();
    expect(screen.getByRole("tab", { name: "Change log" })).toBeVisible();
  });

  it("on Credits, offers the way back to their good bots", () => {
    renderAt("/account/credits");
    expect(screen.getByRole("link", { name: "Back to your good bots" })).toHaveAttribute(
      "href",
      "/assistants?tab=bots",
    );
  });

  it("wears the topbar look and holds a slot where a page can draw its own title and action", () => {
    renderAt("/assistants");
    const header = screen.getByTestId("assistant-only-header");
    expect(header).toHaveClass("ally-topbar", "ally-v2", "ally-gb");
    expect(header.querySelector(`#${ASSISTANT_HEADER_SLOT_ID}`)).not.toBeNull();
  });

  it("treats the old Plan and usage address as any other page: no way back link (CR4)", () => {
    renderAt("/account/plan");
    expect(screen.queryByRole("link", { name: "Back to your good bots" })).not.toBeInTheDocument();
  });
});
