import { expect, test } from "@playwright/test";

import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";
import { mockInbox } from "./inbox.fixture";
import { mockLists } from "./lists.fixture";
import { mockOnboardingApi } from "./onboarding.mocks";

import type { Page } from "@playwright/test";

/**
 * Dark mode, the screens that matter most, at 1440 and 390 (the two projects). The mode is the
 * one the app reads at start-up: the design system's remembered choice, set before the page loads,
 * so `html.dark` and `data-theme` are on from the first paint, as for a returning dark-mode user.
 *
 * Light-only today (their light baselines live in the other files, there is no dark run yet):
 * sign-in (no browser test), onboarding's other screens, the other assistant-home sections, the
 * inbox chat and memory views, the live steps, the templates screens. The bot page and the widget
 * take their look from the owner's chosen preset, not from the dark mode, so they have no dark run
 * of this kind; the look screens (look.e2e.ts) and WhatsApp setup (waSetup.e2e.ts) already run
 * light and dark themselves. These shots do not run axe: the assistant page has contrast issues of
 * its own in dark mode (see waSetup.e2e.ts).
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ally-color-mode", "dark"));
});

const ready = async (page: Page) => {
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.evaluate(() => document.fonts.ready);
};

test("dark: the assistant home overview", async ({ page }) => {
  await mockAssistantHome(page);
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=overview`);
  await expect(page.getByTestId("section-overview")).toBeVisible();
  await ready(page);
  await expect(page).toHaveScreenshot("dark-home-overview.png", { fullPage: true });
});

test("dark: the inbox list", async ({ page }) => {
  await mockInbox(page);
  await page.goto("/dev/inbox");
  await expect(page.getByTestId("inbox-list")).toBeVisible();
  await expect(page.getByText("Waiting for you · Asked for a person")).toBeVisible();
  await ready(page);
  await expect(page).toHaveScreenshot("dark-inbox-list.png", { fullPage: true });
});

test("dark: a list's table, its entry form with a refusal, and the ready-made list dialog", async ({
  page,
}) => {
  await mockAssistantHome(page);
  await mockLists(page, { start: "booked" });
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=knowledge&part=lists`);
  await expect(page.getByTestId("section-knowledge")).toBeVisible();
  await ready(page);
  await page.getByRole("tab", { name: /Appointments/ }).click();
  await expect(page.getByText("By your good bot").first()).toBeVisible();
  await expect(page).toHaveScreenshot("dark-lists-table.png", { fullPage: true });

  await page.getByRole("button", { name: "Add an entry" }).click();
  const form = page.getByTestId("entry-form");
  await form.getByLabel(/^Slot/).click();
  await page.getByRole("option").nth(3).click();
  await form.getByRole("button", { name: "Add it" }).click();
  await expect(form.getByText("That slot is already taken.")).toBeVisible();
  await expect(page).toHaveScreenshot("dark-lists-refusal.png");
});

test("dark: the lists empty state and the ready-made list picker", async ({ page }) => {
  await mockAssistantHome(page);
  await mockLists(page, { start: "empty" });
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=knowledge&part=lists`);
  await expect(page.getByTestId("lists-empty")).toBeVisible();
  await ready(page);
  await expect(page).toHaveScreenshot("dark-lists-empty.png", { fullPage: true });
  await page
    .getByRole("button", { name: /Start from a ready-made list/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Start from a ready-made list" })).toBeVisible();
  await expect(page).toHaveScreenshot("dark-lists-ready-made.png");
});

for (const screen of ["question-1", "make"]) {
  test(`dark: onboarding ${screen}`, async ({ page }) => {
    await mockOnboardingApi(page);
    await page.goto(`/dev/onboarding?screen=${screen}&hold=1`);
    await expect(page.locator(".ally-frame")).toBeVisible();
    await ready(page);
    await expect(page).toHaveScreenshot(`dark-onboarding-${screen}.png`, { fullPage: true });
  });
}
