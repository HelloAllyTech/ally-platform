import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yIssues } from "./a11y";
import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";
import { mockInbox } from "./inbox.fixture";
import { mockLists } from "./lists.fixture";

/** The assistant home (chunk 20d) from fixtures: every section's baseline, axe, Try it, saving. */
// Eight tabs under one sticky header. Knowledge and Share have parts (`part`); the rest do not.
// Screenshot baselines are named after these ids and must be regenerated (`--update-snapshots`).
const SECTIONS = [
  "overview",
  "build",
  "checkup",
  "history",
  "conversations",
  "channels",
  "knowledge",
  "knowledge-lists",
  "settings",
];

/** "knowledge-lists" is the What it knows tab's Lists part. */
const split = (id: string): { section: string; part?: string } => {
  const [section, part] = id.split("-");
  return { section, part };
};

const open = async (page: import("@playwright/test").Page, id: string) => {
  const { section, part } = split(id);
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=${section}${part ? `&part=${part}` : ""}`);
  await expect(page.getByTestId(`section-${section}`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

test.describe("good bot home sections", () => {
  for (const section of SECTIONS) {
    test(`${section}: matches its baseline and has no serious a11y issues`, async ({ page }) => {
      // The Inbox section is this assistant's inbox (chunk 11a), so it needs the inbox's chats too.
      await (section === "conversations" ? mockInbox(page) : mockAssistantHome(page));
      // Lists (chunk 5b) answers from its own fixture, with Slots and Appointments.
      if (section === "knowledge-lists") await mockLists(page, { start: "booked" });
      await open(page, section);
      if (section === "conversations") await expect(page.getByTestId("inbox-list")).toBeVisible();
      // The link and QR code moved from Overview to Channels. CP1: the page is four tabs, Link and
      // QR first; its look (with the preview) is the Look tab.
      if (section === "channels") {
        await expect(page.getByTestId("share-qr")).toBeVisible();
        await expect(page.getByTestId("chat-page-tabs")).toBeVisible();
      }
      await expect(page).toHaveScreenshot(`home-${section}.png`, { fullPage: true });
      await expectNoSeriousA11yIssues(page);
    });
  }
});

// Stage 7: the Overview is How it's doing (counts only); reply time, languages and document use
// ("See all numbers") are Ally staff's alone, so an owner never sees the button. The staff path is
// unit tested (Overview.test.tsx); this harness has no signed-in user.
test("the Overview shows how it's doing, and All numbers stays with Ally staff", async ({
  page,
}) => {
  await mockAssistantHome(page);
  await open(page, "overview");
  await expect(page.getByTestId("overview-doing")).toContainText("412");
  await expect(page.getByRole("button", { name: "See all numbers" })).toHaveCount(0);
});

// TE1 UI: the header's Try it opens the panel (a full-screen sheet on a phone); so do the
// next-step card, the checklist and an old `?section=test` link, which this uses.
test("Try it draws the bot page chat in the page's brand", async ({ page }) => {
  await mockAssistantHome(page);
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=test`);
  const panel = page.getByTestId("try-it");
  await expect(panel.getByText("What are your fees?")).toBeVisible();
  await expect(page).toHaveScreenshot("home-try-it.png");
  await expectNoSeriousA11yIssues(page);
});

// An editor's Edit is the Create and Build screen on the working copy. A field another tab saved
// first is not applied; the typed text stays, and "Use theirs" shows what it says now.
test("a field changed in another tab keeps your text and offers theirs", async ({ page }) => {
  const { workingCopy } = await mockAssistantHome(page);
  await open(page, "build");
  const name = page.getByLabel("Name shown in the chat", { exact: true });
  // Wait until the form holds the working copy it will be compared against.
  await expect(name).toHaveValue("Asha");
  // Another tab saves first: the field's version moves on.
  workingCopy.fields.assistantName = { value: "Ravi", version: "ffffffffffffffff" };
  await name.fill("Meera");
  await name.blur();
  const stale = page.getByTestId("field-stale-assistantName");
  await expect(stale).toContainText("This changed somewhere else while you were typing.");
  await expect(name).toHaveValue("Meera");
  await stale.getByRole("button", { name: "Use theirs" }).click();
  await expect(name).toHaveValue("Ravi");
});

test("a viewer sees everything and can change nothing", async ({ page }) => {
  await mockAssistantHome(page, { role: "viewer" });
  await open(page, "build");
  await expect(page.getByLabel("Name", { exact: true })).toBeDisabled();
  await expect(page.getByText("Changes save as you go")).toHaveCount(0);
});

// The engine settings (how it answers, Show typing) were behind the header's More menu. They are
// a collapsed group at the bottom of Settings, for owners only; a viewer has no such group.
test("only owners see the engine settings, in Settings", async ({ page }) => {
  await mockAssistantHome(page, { role: "viewer" });
  await open(page, "settings");
  await expect(page.getByTestId("settings-engine")).toHaveCount(0);
  await mockAssistantHome(page);
  await page.reload();
  const engine = page.getByTestId("settings-engine");
  await expect(engine).toBeVisible();
  await engine.getByRole("button", { name: "Show engine settings" }).click();
  await expect(engine.getByRole("button", { name: "Hide engine settings" })).toBeVisible();
});

// Suggested questions are one per line in the Build form: a blank line is never a question.
test("a blank suggested question is never saved, and the rest saves on leaving", async ({
  page,
}) => {
  const { saves } = await mockAssistantHome(page);
  await open(page, "build");
  const box = page.getByTestId("field-suggestedQuestions");
  await expect(box).toHaveValue("What are your fees?\nWho speaks Marathi?\nHow do I book?");
  await box.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  expect(saves.filter(s => s.field === "suggestedQuestions")).toEqual([]);
  await page.keyboard.type("Do you see children?");
  await box.blur();
  await expect
    .poll(() => saves.filter(s => s.field === "suggestedQuestions").at(-1)?.value)
    .toEqual([
      "What are your fees?",
      "Who speaks Marathi?",
      "How do I book?",
      "Do you see children?",
    ]);
});

test("a question before the chat stays until it has words", async ({ page }) => {
  const { saves } = await mockAssistantHome(page);
  await open(page, "channels");
  // CP1: the questions before a chat are their own tab under Chat page.
  await page.getByTestId("part-prechat").click();
  await page.getByRole("button", { name: "Add a question" }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("textbox", { name: "Question 3", exact: true })).toHaveValue("");
  expect(saves.filter(s => s.field === "prechat")).toEqual([]);
});
