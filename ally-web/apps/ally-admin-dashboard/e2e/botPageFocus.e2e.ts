import { expect, test } from "@playwright/test";

import { mockBotPage } from "./botPage.fixture";

/**
 * Keyboard use of the bot page chat: the message box shows where focus is.
 */
test.describe("bot page keyboard focus", () => {
  test("the message box shows a visible focus ring", async ({ page }) => {
    await mockBotPage(page, { theme: "light" }, "ready");
    await page.goto("/b/sunrise-mind");
    await page.getByRole("button", { name: "Start" }).click();
    const box = page.locator(".bp-composer__box");
    await expect(box).toBeVisible();
    await page.locator(".bp-composer textarea").focus();
    const ring = await box.evaluate(el => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
    });
    // A solid ring of at least 2px (an outline: this look removes every shadow on the page).
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThanOrEqual(2);
  });
});
