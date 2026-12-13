import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";
import { mockBotPage } from "./botPage.fixture";

/**
 * CP1: the chat page's presets and controls. Every preset in light and dark, at 1440 and 390 (the
 * two projects): axe clean (every WCAG A/AA rule, not only serious ones), crisis information
 * visible and in its one fixed style, Devanagari drawn in the page's font. Plus the owner's
 * refused colour and the bubble.
 *
 * With CP1_SHOTS=<dir>, each preset's screens are also saved there for the notes.
 */

// One look for every bot (the Good Bots design system): the warm preset in its serif.
const PRESETS = ["warm"] as const;
const THEMES = ["light", "dark"] as const;
/** The fixed crisis colours (botPage/look/presets.ts FIXED), as the browser reports them. */
const CRISIS = {
  light: { border: "rgb(180, 35, 24)", background: "rgb(255, 255, 255)" },
  dark: { border: "rgb(249, 112, 102)", background: "rgb(31, 20, 18)" },
};
const HINDI = { welcome: "नमस्ते! फीस, समय और बुकिंग के बारे में पूछें।" };
const CRISIS_INFO = { numbers: "Tele-MANAS 14416", helplineUrl: null, compact: true };

async function axeClean(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}

async function crisisIsFixed(page: Page, theme: (typeof THEMES)[number]) {
  const block = page.getByTestId("bp-crisis-info").first();
  await expect(block).toBeVisible();
  const style = await block.evaluate(el => {
    const s = getComputedStyle(el);
    return { border: s.borderTopColor, background: s.backgroundColor, font: s.fontFamily };
  });
  expect(style.border).toBe(CRISIS[theme].border);
  expect(style.background).toBe(CRISIS[theme].background);
  expect(style.font).toMatch(/^"?Newsreader"?,/);
}

/**
 * In a chat, urgent help is one quiet line under the message box (start-cards change): always
 * visible, in the fixed font, the numbers a tap away; "More help" opens the full block in its
 * fixed crisis border on every look.
 */
async function crisisLineIsQuiet(page: Page, theme: (typeof THEMES)[number]) {
  const line = page.getByTestId("bp-crisis-line").first();
  await expect(line).toBeVisible();
  for (const n of ["112", "14416"]) {
    await expect(line.locator(`a[href="tel:${n}"]`)).toBeVisible();
  }
  expect(await line.evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/^"?Newsreader"?,/);
  const more = page.getByTestId("bp-crisis-more").first();
  await more.locator("summary").click();
  const box = more.locator(":scope > .bp-stack");
  await expect(box).toBeVisible();
  expect(await box.evaluate(el => getComputedStyle(el).borderTopColor)).toBe(CRISIS[theme].border);
}

async function devanagariDraws(page: Page) {
  // The Hindi line's font stack names a face that covers Devanagari (U+0900), so it is drawn in a
  // real Indian-script font, never boxes. (Whether the file downloads depends on the server: the
  // e2e server can't serve font files, so this checks the declaration; the download was measured
  // on a served build, CHUNK-CP1-NOTES.md "Fonts".)
  const covered = await page.evaluate(() => {
    // The element holding a Devanagari text node (messages also hold a hidden sender span).
    const walker = document.createTreeWalker(
      document.querySelector(".bp-root")!,
      NodeFilter.SHOW_TEXT,
    );
    let hindi: HTMLElement | null = null;
    for (let node = walker.nextNode(); node && !hindi; node = walker.nextNode()) {
      if (/[\u0900-\u097F]/.test(node.textContent ?? "")) hindi = node.parentElement;
    }
    if (!hindi) return false;
    const stack = getComputedStyle(hindi)
      .fontFamily.split(",")
      .map(f => f.trim().replace(/^["']|["']$/g, ""));
    const inRange = (range: string) =>
      range.split(",").some(part => {
        const [lo, hi] = part.trim().replace(/^U\+/i, "").split("-");
        const a = parseInt(lo.replace(/\?/g, "0"), 16);
        const z = parseInt((hi ?? lo).replace(/\?/g, "F"), 16);
        return a <= 0x0915 && 0x0915 <= z;
      });
    return [...document.fonts].some(
      f => stack.includes(f.family.replace(/^["']|["']$/g, "")) && inRange(f.unicodeRange),
    );
  });
  expect(covered).toBe(true);
}

const shot = async (page: Page, name: string) => {
  const dir = process.env.CP1_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

test.describe("chat page looks", () => {
  for (const preset of PRESETS) {
    for (const theme of THEMES) {
      test(`${preset}, ${theme}: start screen`, async ({ page }) => {
        await mockBotPage(page, { preset, theme }, "new", { branding: HINDI, crisis: CRISIS_INFO });
        await page.goto("/b/sunrise-mind");
        await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
        await expect(page.locator(".bp-root")).toHaveAttribute("data-preset", preset);
        await expect(page.locator(".bp-root")).toHaveAttribute("data-theme", theme);
        await crisisIsFixed(page, theme);
        await devanagariDraws(page);
        await axeClean(page);
        await shot(page, `${preset}-${theme}-start`);
      });

      test(`${preset}, ${theme}: chat, with a crisis reply`, async ({ page }) => {
        await mockBotPage(page, { preset, theme }, "ready", {
          branding: HINDI,
          crisis: CRISIS_INFO,
        });
        await page.route(/\/public\/bots\/sunrise-mind\/conversation(\?.*)?$/, route =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify({
              conversationId: "c1",
              messages: [
                {
                  id: "1",
                  role: "user",
                  text: "आपकी फीस कितनी है?",
                  citations: [],
                  createdAt: "2026-12-07T10:00:00Z",
                  rateable: false,
                },
                {
                  id: "2",
                  role: "assistant",
                  text: "एक सेशन ₹2,000 का है, 50 मिनट का।",
                  citations: [],
                  createdAt: "2026-12-07T10:00:05Z",
                  rateable: true,
                },
                {
                  id: "3",
                  role: "user",
                  text: "I don't want to be here anymore",
                  citations: [],
                  createdAt: "2026-12-07T10:01:00Z",
                  rateable: false,
                },
                {
                  id: "4",
                  role: "assistant",
                  text: "You're not alone. Please talk to someone now: you can call Tele-MANAS 14416 or 112.",
                  citations: [],
                  createdAt: "2026-12-07T10:01:02Z",
                  rateable: false,
                  crisis: true,
                },
              ],
            }),
          }),
        );
        await page.goto("/b/sunrise-mind");
        const reply = page.getByTestId("bp-crisis-reply");
        await expect(reply).toBeVisible();
        const style = await reply.evaluate(el => getComputedStyle(el).borderTopColor);
        expect(style).toBe(CRISIS[theme].border);
        await crisisLineIsQuiet(page, theme);
        await devanagariDraws(page);
        await axeClean(page);
        await shot(page, `${preset}-${theme}-chat`);
      });
    }
  }

  test("a cover sits under the fixed dark layer, and the page stays axe clean", async ({
    page,
  }) => {
    await mockBotPage(
      page,
      {
        preset: "warm",
        theme: "light",
        cover: {
          src: "/favicon.ico",
          srcset: "",
          width: 1600,
          height: 900,
          alt: "Sunrise Mind cover image",
        },
      },
      "ready",
      { crisis: CRISIS_INFO },
    );
    await page.goto("/b/sunrise-mind");
    // The first screen shows the cover photo, with no words on it.
    await expect(page.getByTestId("bp-cover-photo")).toBeVisible();
    await axeClean(page);
    await page.getByRole("button", { name: "Start" }).click();
    // The chat's top bar carries it as a band under the fixed dark layer.
    const header = page.locator(".bp-header--cover");
    await expect(header).toBeVisible();
    const layer = await header.evaluate(el => getComputedStyle(el, "::before").backgroundColor);
    expect(layer).toBe("rgba(0, 0, 0, 0.58)");
    await axeClean(page);
  });
});

test.describe("Share → Chat page → Look (owner)", () => {
  const openLook = async (page: Page) => {
    await mockAssistantHome(page);
    await page.goto(`/dev/assistant-home/${BOT_ID}?section=channels`);
    await page.getByTestId("part-look").click();
    await expect(page.getByTestId("look-tab")).toBeVisible();
  };

  test("refuses a colour no text reads on, with the reason and readable shades", async ({
    page,
  }) => {
    await openLook(page);
    await page.getByText("Exact colour").click();
    await page.getByLabel("Colour code").fill("#1E8878");
    await page.getByRole("button", { name: "Use this colour" }).click();
    const refused = page.getByTestId("colour-refused");
    await expect(refused).toContainText("too light for white text and too dark for black text");
    await refused.getByRole("button", { name: "Use a darker shade" }).click();
    await expect(refused).toBeHidden();
    await expect(page.getByText("Buttons will have white text.")).toBeVisible();
  });

  test("a readable colour makes readable buttons, and the preview follows", async ({ page }) => {
    await openLook(page);
    await page.getByText("Exact colour").click();
    await page.getByLabel("Colour code").fill("#F5C518");
    await page.getByRole("button", { name: "Use this colour" }).click();
    await expect(page.getByText("Buttons will have black text.")).toBeVisible();
    const root = page.getByTestId("look-preview").locator(".bp-root");
    await expect(root).toHaveCSS("--brand-on-accent", "#111114");
  });

  test("offers no preset or font choice, and the tab is axe clean", async ({ page }) => {
    await openLook(page);
    await expect(page.getByTestId("look-presets")).toHaveCount(0);
    await expect(page.getByTestId("look-font")).toHaveCount(0);
    await expect(page.getByTestId("look-preview").locator(".bp-root")).toHaveAttribute(
      "data-preset",
      "warm",
    );
    await axeClean(page);
    await shot(page, "owner-look");
  });
});
