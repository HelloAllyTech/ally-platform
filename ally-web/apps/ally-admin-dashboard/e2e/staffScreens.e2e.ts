import { expect, test } from "@playwright/test";

import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";

import type { Page } from "@playwright/test";

/**
 * The staff-only screens in the standard design-system look (they no longer wear the legacy
 * `ally-v2` scope): the read-only support frame (its banner is the library's InlineMessage) and the
 * Defaults panels (starting settings, quick replies, channels; the knowledge library panel needs a richer fixture and is not shot) of Assistants admin. Light and dark, from fixtures; every call the panels
 * make that has no fixture answers an empty list, so the shots show the panels' chrome, fields and
 * empty states.
 */
const SCREENS = [
  { screen: "read-only", testId: "staff-read-only" },
  { screen: "settings", testId: "defaults-panel-settings" },
  { screen: "replies", testId: "defaults-panel-replies" },
  { screen: "channels", testId: "defaults-panel-channels" },
] as const;

const open = async (page: Page, screen: string, testId: string) => {
  // Empty answers for anything without a fixture; the home fixture, registered after, wins.
  await page.route("**/api/v1/**", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await mockAssistantHome(page);
  await page.goto(`/dev/staff-screens/${BOT_ID}?screen=${screen}`);
  await expect(page.getByTestId(testId)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

for (const mode of ["light", "dark"] as const) {
  test.describe(`staff screens (${mode})`, () => {
    test.beforeEach(async ({ page }) => {
      if (mode === "dark") {
        await page.addInitScript(() => localStorage.setItem("ally-color-mode", "dark"));
      }
    });
    for (const { screen, testId } of SCREENS) {
      test(`${screen}`, async ({ page }) => {
        await open(page, screen, testId);
        const prefix = mode === "dark" ? "dark-" : "";
        // The read-only frame holds a whole assistant home that changes between runs; its banner
        // is what changed, so only the banner is shot. The panels are shot whole.
        const target = screen === "read-only" ? page.getByTestId("staff-read-only-banner") : page;
        await expect(target).toHaveScreenshot(
          `${prefix}staff-${screen}.png`,
          screen === "read-only" ? undefined : { fullPage: true },
        );
      });
    }
  });
}
