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
 * it reaches every organisation at once. A new bot starts in the copilot; the header's Try it and
 * Copilot share one side panel; a change the copilot proposes is applied and proved; Undo; Apply; go-live. Every call is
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

test("a new bot starts in the copilot, and Set up with forms opens the form with Try it beside it", async ({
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
  // The form is the section; the one side panel opens on Try it.
  await expect(page.getByTestId("workspace-section")).toBeVisible();
  await expect(page.getByTestId("header-try")).toHaveAttribute("aria-pressed", "true");
  const side = page.getByTestId("workspace-side");
  await expect(side.getByTestId("draft-test-pane")).toBeVisible();
  // The copilot is one click away, in the same panel.
  await page.getByTestId("header-copilot").click();
  await expect(page.getByTestId("header-copilot")).toHaveAttribute("aria-pressed", "true");
  await expect(side.getByTestId("assistant-copilot")).toBeVisible();
  await expect(side.getByTestId("draft-test-pane")).toBeHidden();
  expect(state.modes).toContain("form");
});

test("the header opens Try it or the Copilot in one side panel, and the section always stays", async ({
  page,
}) => {
  await open(page, "/assistants/new/d1");
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();

  const copilot = page.getByTestId("header-copilot");
  const tryIt = page.getByTestId("header-try");
  const section = page.getByTestId("workspace-section");
  const side = page.getByTestId("workspace-side");
  const copilotPanel = side.getByTestId("assistant-copilot");
  const tryPanel = side.getByTestId("draft-test-pane");

  // A new bot is set up in the copilot: it is open beside the section on arrival.
  await expect(copilot).toHaveAttribute("aria-pressed", "true");
  await expect(section).toBeVisible();
  await expect(copilotPanel).toBeVisible();

  // Try it takes the panel's place: never both.
  await tryIt.click();
  await expect(tryIt).toHaveAttribute("aria-pressed", "true");
  await expect(copilot).toHaveAttribute("aria-pressed", "false");
  await expect(tryPanel).toBeVisible();
  await expect(copilotPanel).toBeHidden();

  // Pressed again, it closes the panel; the section stays.
  await tryIt.click();
  await expect(tryIt).toHaveAttribute("aria-pressed", "false");
  await expect(side).toBeHidden();
  await expect(section).toBeVisible();

  // The copilot comes back with its conversation kept (it stays mounted while closed).
  await copilot.click();
  await expect(copilot).toHaveAttribute("aria-pressed", "true");
  await expect(copilotPanel).toBeVisible();
  await expect(section).toBeVisible();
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
  // ... and the test column says what changed.
  await expect(page.getByTestId("preview-note")).toContainText(TONE_CHANGE.summary);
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

  // The go-live checklist sits in Safety and privacy, opened from the setup menu.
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
