import { expect, test } from "@playwright/test";

import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";

import type { Page } from "@playwright/test";

/**
 * The staff-only screens in the standard design-system look (they no longer wear the legacy
 * `ally-v2` scope): the read-only support frame (its banner is the library's InlineMessage) and the
 * four Defaults panels of Assistants admin. Light and dark, from fixtures; every call the panels
 * make that has no fixture answers an empty list, so the shots show the panels' chrome, fields and
 * empty states.
 */
const SCREENS = [
  { screen: "read-only", testId: "staff-read-only" },
  { screen: "settings", testId: "defaults-panel-settings" },
  { screen: "replies", testId: "defaults-panel-replies" },
  { screen: "library", testId: "defaults-panel-library" },
  { screen: "channels", testId: "defaults-panel-channels" },
] as const;

const open = async (page: Page, screen: string, testId: string) => {
  // Empty answers for anything without a fixture; the home fixture, registered after, wins.
  await page.route("**/api/v1/**", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  // The shared library lists documents, counts and organisations; an empty library is enough.
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route("**/api/v1/knowledge-base/documents*", route =>
    route.fulfill(json({ documents: [], count: 0 })),
  );
  await page.route("**/api/v1/knowledge-base/stats*", route =>
    route.fulfill(json({ byStatus: {}, totalChunks: 0, indexedChunks: 0 })),
  );
  await page.route("**/api/v1/tenants*", route => route.fulfill(json({ data: [], count: 0 })));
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
        await expect(page).toHaveScreenshot(`${prefix}staff-${screen}.png`, { fullPage: true });
      });
    }
  });
}
