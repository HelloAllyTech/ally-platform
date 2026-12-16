import { expect, test, type Page } from "@playwright/test";

import { logIn, mockBilling } from "./billing.fixture";
import {
  TONE_CARD,
  TONE_CHANGE,
  historyRow,
  mockGoodBot,
  newState,
  type BuilderOptions,
  type BuilderState,
} from "./goodBotsBuilder.fixture";

/**
 * Good Bots phase 3, the release gate: the builder's flows on the new screen, from fixtures, since
 * it reaches every organisation at once. A new bot starts in the copilot; "Show settings" swaps the settings into the
 * Copilot's place (FX15 F8); a change the copilot proposes is applied and proved; Undo; Apply; go-live. Every call is
 * answered by `goodBotsBuilder.fixture.ts`, which records what the screen sent.
 */

async function open(page: Page, url: string, options: BuilderOptions = {}) {
  const state: BuilderState = newState();
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBilling(page);
  await mockGoodBot(page, state, options);
  await page.goto(url);
  await logIn(page);
  await page.goto(url);
  return state;
}

test("a new bot starts in the copilot, and Show settings opens the form beside the preview", async ({
  page,
}) => {
  const state = await open(page, "/assistants/new", { blank: true });
  await expect(page).toHaveURL(/\/assistants\/new\/d1/);
  expect(state.creates).toBeGreaterThanOrEqual(1);

  const start = page.getByTestId("book-start");
  await expect(start).toBeVisible();
  await expect(page.getByTestId("book-start-template")).toBeVisible();
  await expect(page.getByTestId("book-start-scratch")).toBeVisible();
  await expect(page.getByTestId("book-start-forms")).toBeVisible();

  await page.getByTestId("book-start-forms").click();
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();
  // One screen: the preview and the Copilot are open; the settings are one click away.
  await expect(page.getByTestId("workspace-preview").getByTestId("draft-test-pane")).toBeVisible();
  await expect(page.getByTestId("workspace-copilot")).toBeVisible();
  await expect(page.getByTestId("workspace-form")).toBeHidden();
  await page.getByTestId("header-form").click();
  await expect(page.getByTestId("header-form")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("workspace-section")).toBeVisible();
  await expect(page.getByTestId("workspace-preview")).toBeVisible();
  expect(state.modes).toContain("form");
});

test("Show settings puts the settings in the Copilot's place, and the preview always stays", async ({
  page,
}) => {
  // FX15 F8 (D-16, D-7, N11): two columns, never three. One header button swaps the Copilot
  // column for the settings and back; the preview stays beside both.
  await open(page, "/assistants/new/d1");
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();

  const form = page.getByTestId("header-form");
  const preview = page.getByTestId("workspace-preview");
  const copilotPane = page.getByTestId("workspace-copilot");
  const formPane = page.getByTestId("workspace-form");

  // On arrival: the preview and the Copilot; the settings are hidden.
  await expect(form).toHaveAttribute("aria-expanded", "false");
  await expect(form).toHaveText("Show settings");
  await expect(preview).toBeVisible();
  await expect(copilotPane).toBeVisible();
  await expect(formPane).toBeHidden();

  // Show settings: they take the Copilot's place; the preview stays.
  await form.click();
  await expect(form).toHaveAttribute("aria-expanded", "true");
  await expect(form).toHaveText("Back to Copilot");
  await expect(formPane).toBeVisible();
  await expect(copilotPane).toBeHidden();
  await expect(preview).toBeVisible();

  // Back to Copilot.
  await form.click();
  await expect(form).toHaveAttribute("aria-expanded", "false");
  await expect(copilotPane).toBeVisible();
  await expect(formPane).toBeHidden();
  await expect(preview).toBeVisible();
});

test("a change the copilot proposes is confirmed, shown applied, and proved", async ({ page }) => {
  const state = await open(page, "/assistants/new/d1", {
    stream: [
      { event: "token", data: { delta: "A warmer tone fits a helpline." } },
      { event: "confirm", data: TONE_CARD },
    ],
  });
  const copilot = page.getByTestId("assistant-copilot");
  await expect(copilot).toBeVisible();

  await copilot.getByRole("textbox").fill("Make it warmer");
  await copilot.getByRole("button", { name: /^send/i }).click();
  expect(state.messages).toEqual([{ message: "Make it warmer" }]);

  // The proposal waits for a click: nothing is applied yet.
  const card = copilot.getByTestId("copilot-confirm");
  await expect(card).toContainText("Change tone?");
  await expect(card).toContainText("professional");
  await expect(card).toContainText("warm");
  expect(state.confirmations).toEqual([]);

  await card.getByRole("button", { name: "Confirm" }).click();
  expect(state.confirmations).toEqual([{ id: "c-tone", accept: true }]);

  // The change shows applied, with its Undo, in the thread...
  const change = copilot.getByTestId("copilot-change");
  await expect(change).toContainText(TONE_CHANGE.summary);
  await expect(change).toContainText("Applied");
  // ... the self-test is its proof ...
  await expect(copilot.getByTestId("copilot-before-after")).toContainText(
    "Are you open on Sunday?",
  );
  await expect(copilot.getByTestId("copilot-before-after-verdict")).toHaveText("Changed as asked");
  // ... and the change is told here, in the Copilot, not above the preview.
});

test("Undo in History sends the undo and marks the change undone", async ({ page }) => {
  const state = await open(page, "/assistants/new/d1", { history: [historyRow()] });
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();

  await page.getByTestId("open-history").click();
  const timeline = page.getByTestId("history-timeline");
  await expect(timeline.getByTestId("history-row")).toHaveCount(1);
  await expect(timeline).toContainText("Tone changed to warm");

  await timeline.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => state.undos).toEqual(["ev-tone"]);
  await expect(timeline.getByTestId("history-row")).toContainText("Undone");
  await expect(timeline.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
});

test("Apply all publishes the changes waiting on a live good bot", async ({ page }) => {
  const state = await open(page, "/assistants/new/d1", {
    live: true,
    waiting: [
      {
        id: "w1",
        at: "2026-12-10T09:00:00.000Z",
        area: "setting",
        field: "tone",
        label: "Tone",
        before: "professional",
        after: "warm",
        summary: "Tone changed to warm",
        who: "Ally Ops",
      },
    ],
  });
  const waiting = page.getByTestId("open-waiting");
  await expect(waiting).toContainText("Waiting to go live (1)");
  await waiting.click();

  const panel = page.getByTestId("waiting-panel");
  await expect(panel.getByTestId("waiting-row")).toHaveCount(1);
  await panel.getByTestId("apply-all").click();

  await expect.poll(() => state.applies).toBe(1);
  await expect(panel.getByRole("status")).toContainText("1");
  await expect(panel.getByTestId("waiting-row")).toHaveCount(0);
});

test("Turn it on goes live and shows the confirmation", async ({ page }) => {
  const state = await open(page, "/assistants/new/d1");
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();

  // The go-live checklist sits in Safety and privacy: open the settings, then the sections list.
  await page.getByTestId("header-form").click();
  await page.getByTestId("form-sections").click();
  await page
    .getByTestId("home-menu")
    .getByRole("button", { name: /Safety and privacy/i })
    .click();

  const golive = page.getByTestId("build-golive");
  await expect(golive).toBeVisible();
  await expect(golive.getByTestId("golive-checklist")).toBeVisible();
  await golive.getByRole("button", { name: "Turn it on" }).click();

  await expect.poll(() => state.publishes).toEqual([{ access: "invite" }]);
  await expect(page.getByTestId("golive-on")).toContainText("It's on.");
  await expect(page.getByTestId("golive-link")).toHaveAttribute(
    "href",
    "https://chat.example.test/sunrise-helpline",
  );
});
