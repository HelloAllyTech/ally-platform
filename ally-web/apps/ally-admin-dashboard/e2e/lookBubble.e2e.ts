import { expect, test } from "@playwright/test";

import { mockBotPage } from "./botPage.fixture";
import { LOCAL_NETWORK_OFF, mockSite, SITE } from "./widget.fixture";

/** CP1: the website bubble matches the page (its own file: it needs the widget's browser flags). */
test.use({ launchOptions: { args: [LOCAL_NETWORK_OFF] } });

test("the bubble is the page's colour, and opens the page in the same look", async ({ page }) => {
  await mockBotPage(page, { preset: "clinic", accent: "#1F5FAF" }, "ready");
  await mockSite(page, true, { accent: "#1F5FAF", position: "left", label: "Ask Asha" });
  await page.goto(`${SITE}/`);
  const bubble = page.getByRole("button", { name: "Ask Asha" });
  await expect(bubble).toBeVisible();
  expect(await bubble.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(
    "rgb(31, 95, 175)",
  );
  await bubble.click();
  const frame = page.frameLocator('iframe[title="Chat with Sunrise Mind"]');
  await expect(frame.locator(".bp-root")).toHaveAttribute("data-preset", "clinic");
});
