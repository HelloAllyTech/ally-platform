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
 * it reaches every organisation at once. A new bot starts in the copilot; the three panes show and
 * hide; a change the copilot proposes is applied and proved; Undo; Apply; go-live. Every call is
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

test("a new bot starts in the copilot, and Set up with forms opens the form pane", async ({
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
  await expect(page.getByTestId("pane-form")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("form-pane")).toBeVisible();
  // The copilot stays beside the form.
  await expect(page.getByTestId("assistant-copilot")).toBeVisible();
  expect(state.modes).toContain("form");
});

test("the header shows and hides the three panes, and the last open one stays", async ({
  page,
}) => {
  await open(page, "/assistants/new/d1");
  await expect(page.getByTestId("assistant-workspace")).toBeVisible();

  const copilot = page.getByTestId("pane-copilot");
  const form = page.getByTestId("pane-form");
  const test_ = page.getByTestId("pane-test");
  const copilotPane = page.getByTestId("workspace-pane-copilot");
  const formPane = page.getByTestId("workspace-pane-form");
  const testPane = page.getByTestId("workspace-pane-test");

  // Show every pane, whatever was remembered.
  for (const toggle of [copilot, form, test_]) {
    if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  }
  await expect(copilotPane).toBeVisible();
  await expect(formPane).toBeVisible();
  await expect(testPane).toBeVisible();

  await form.click();
  await expect(form).toHaveAttribute("aria-pressed", "false");
  await expect(formPane).toBeHidden();
  await expect(copilotPane).toBeVisible();

  await test_.click();
  await expect(testPane).toBeHidden();
  // Only the copilot is left: its toggle cannot close it.
  await expect(copilot).toBeDisabled();
  await expect(copilotPane).toBeVisible();

  await form.click();
  await expect(formPane).toBeVisible();
  await expect(copilot).toBeEnabled();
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

  // The go-live checklist sits in Safety and privacy, in the form.
  await page.getByTestId("pane-form").click();
  const form = page.getByTestId("form-pane");
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: /Safety and privacy/i }).click();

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
