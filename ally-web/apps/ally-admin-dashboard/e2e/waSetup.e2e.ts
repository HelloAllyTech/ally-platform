import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import path from "path";

import { expectNoSeriousA11yIssues } from "./a11y";
import { mockWaSetup, openSetup, setupOf, STEPS, type SetupState } from "./waSetup.fixture";

/**
 * WA-G §2: the guided WhatsApp setup, built from the approved mock and texts (TEXTS-WA-G.md).
 * Every screen at 1440 and 390, light and dark, with axe; resuming on every screen; reduced
 * motion; and each route end to end against a faked API.
 *
 * Screenshots are written for review to docs/agents-v2/wa-g/screens/ (not compared: baselines
 * are made in the Playwright Docker image, e2e/README.md).
 */
const SHOTS = path.resolve(__dirname, "../../../../docs/agents-v2/wa-g/screens");

const shot = async (page: Page, project: string, theme: string, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  // The sheet scrolls inside the viewport; for a review shot, let it grow to its full height
  // over a page of its own, so nothing behind it shows through.
  await page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>('[data-testid="wa-setup-sheet"]');
    const panel = sheet?.querySelector<HTMLElement>(".ally-sheet__panel");
    if (!sheet || !panel) return;
    document.body.replaceChildren(sheet);
    sheet.style.position = "static";
    panel.style.height = "auto";
    panel.style.overflow = "visible";
    panel.style.width = "100%";
    sheet.querySelector<HTMLElement>(".ally-sheet__scrim")?.remove();
  });
  await page.screenshot({
    path: `${SHOTS}/${project}-${theme}-${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
};

/**
 * axe on the setup alone. In dark mode the assistant page behind the sheet has contrast issues of
 * its own (the classic outlined buttons; not WA-G's), so dark runs check the setup's own markup.
 */
const expectSetupA11y = async (page: Page) => {
  const results = await new AxeBuilder({ page })
    .include('[data-testid="wa-setup"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(v => v.impact === "serious" || v.impact === "critical");
  expect(serious.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`)).toEqual(
    [],
  );
};

/** Every screen, as a saved setup that resumes on it. */
const SCREENS: [string, SetupState | null, { gupshupAvailable?: boolean }?][] = [
  ["1-start", null],
  ["2-q1", setupOf({ screen: "q1", answers: { q1: "business_app" } })],
  ["3a-q2-gupshup-closed", setupOf({ screen: "q2", answers: { q1: "new_number" } })],
  [
    "3b-q2-gupshup-open",
    setupOf({ screen: "q2", answers: { q1: "new_number" } }),
    { gupshupAvailable: true },
  ],
  [
    "4-connect",
    setupOf({ screen: "connect", route: "gupshup", steps: { ...STEPS.gupshup } }),
    { gupshupAvailable: true },
  ],
  [
    "5-own-app",
    setupOf({ screen: "own", route: "meta_own_app", steps: { ...STEPS.meta_own_app } }),
  ],
  [
    "6-ask-ally",
    setupOf({ screen: "ask", route: "ask_ally", status: "waiting", steps: { ...STEPS.ask_ally } }),
  ],
  [
    "7a-checklist-signed-up",
    setupOf({
      screen: "checklist",
      route: "gupshup",
      status: "waiting",
      steps: { ...STEPS.gupshupWaiting },
    }),
    { gupshupAvailable: true },
  ],
  [
    "7b-checklist-name-rejected",
    setupOf({
      screen: "checklist",
      route: "gupshup",
      status: "waiting",
      steps: { ...STEPS.nameRejected },
      displayPhoneNumber: "+91 78350 39205",
    }),
    { gupshupAvailable: true },
  ],
  [
    "7c-checklist-ask-ally",
    setupOf({
      screen: "checklist",
      route: "ask_ally",
      status: "waiting",
      steps: { ...STEPS.ask_ally },
      answers: { askAlly: { number: "+91 78350 39205", callTime: "morning" } },
    }),
  ],
  [
    "8-test",
    setupOf({
      screen: "test",
      route: "gupshup",
      status: "waiting",
      steps: { ...STEPS.live },
      displayPhoneNumber: "+91 78350 39205",
    }),
  ],
  [
    "9-connected",
    setupOf({
      screen: "done",
      route: "gupshup",
      status: "connected",
      steps: { ...STEPS.connected },
      displayPhoneNumber: "+91 78350 39205",
    }),
  ],
];

for (const theme of ["light", "dark"] as const) {
  test.describe(`every screen (${theme})`, () => {
    for (const [name, setup, opts] of SCREENS) {
      test(`${name}: resumes there, and has no serious a11y issues`, async ({ page }, info) => {
        await mockWaSetup(page, { setup, ...opts });
        await openSetup(page, { dark: theme === "dark" });
        const expected = setup ? (setup.status === "connected" ? "done" : setup.screen) : "start";
        await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", expected!);
        await expectSetupA11y(page);
        if (theme === "light") await expectNoSeriousA11yIssues(page);
        await shot(page, info.project.name, theme, name);
      });
    }
  });
}

test("question 1: no Skip, the coexistence lines, then question 2", async ({ page }) => {
  const api = await mockWaSetup(page);
  await openSetup(page);
  await page.getByTestId("wa-setup").getByRole("button", { name: "Start" }).click();
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "q1");
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.getByRole("button", { name: /Yes, in the WhatsApp Business app/ }).click();
  const more = page.getByTestId("wa-setup-q1-more");
  await expect(more).toContainText("2.24.17 or later");
  await expect(more).toContainText("at least once every 13 days");
  await expect(more).toContainText("can't get a green tick");
  await expect(more).not.toContainText("3 months");
  await expect(more).not.toContainText("profile photo");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  // Started with no route, then question 1's answer saved with the screen.
  expect(api.requests.find(r => r.method === "POST" && r.path.endsWith("/setup"))?.body).toEqual(
    {},
  );
  expect(
    api.requests.some(
      r =>
        r.path.endsWith("/progress") &&
        (r.body as { answers?: { q1?: string } })?.answers?.q1 === "business_app",
    ),
  ).toBe(true);
});

test('Gupshup closed: "Ask Ally" first, the Gupshup card says why and can\'t be chosen', async ({
  page,
}) => {
  await mockWaSetup(page, { setup: setupOf({ screen: "q2" }) });
  await openSetup(page);
  const cards = page.locator(".wa-setup__opt");
  await expect(cards.first()).toContainText("Ask Ally to do it for me");
  const gupshup = page.getByTestId("wa-setup-route-gupshup");
  await expect(gupshup).toContainText("Not open yet");
  await expect(gupshup).toContainText("once Meta approves Ally as a WhatsApp partner");
  // aria-disabled: a click (forced, as a person can still press it) chooses nothing.
  await gupshup.click({ force: true });
  await expect(gupshup).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
});

test('"Ask Ally": sent, then the team line once above rows that show only state and time', async ({
  page,
}) => {
  const api = await mockWaSetup(page, { setup: setupOf({ screen: "q2" }) });
  await openSetup(page);
  await page.getByTestId("wa-setup-route-ask_ally").click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Step 3 of 3")).toBeVisible();
  await page.getByLabel("The number to connect").fill("+91 78350 39205");
  await page.getByRole("button", { name: "Morning" }).click();
  await page.getByRole("button", { name: "Send to Ally" }).click();
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "checklist");
  expect(api.requests.find(r => r.path.endsWith("/ask-ally"))?.body).toEqual({
    number: "+91 78350 39205",
    callTime: "morning",
  });
  const team = "The Ally team is on it. We'll call you, usually within one working day.";
  await expect(page.getByTestId("wa-setup-ally-team")).toHaveText(team);
  await expect(page.getByText(team)).toHaveCount(1);
  await expect(page.getByTestId("wa-setup-step-business")).toContainText("Waiting");
  await expect(page.getByTestId("wa-setup-step-payment")).toContainText("Not needed now.");
  // No step counter from the checklist on, and "Saved" once (the header).
  await expect(page.getByText(/Step \d of 3/)).toHaveCount(0);
  await expect(page.getByText("Saved. You can leave and come back.")).toHaveCount(1);
});

test("payment is never Done before the number is connected; then included through Ally", async ({
  page,
}) => {
  await mockWaSetup(page, {
    setup: setupOf({
      screen: "checklist",
      route: "gupshup",
      status: "waiting",
      steps: { ...STEPS.live },
    }),
  });
  await openSetup(page);
  const payment = page.getByTestId("wa-setup-step-payment");
  await expect(payment).toContainText("Not needed now.");
  await expect(payment).not.toContainText("Done");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockWaSetup(page, {
    setup: setupOf({
      screen: "checklist",
      route: "gupshup",
      status: "connected",
      steps: { ...STEPS.connected },
    }),
  });
  await openSetup(page);
  // A connected setup opens on "It's connected"; Back shows the checklist.
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "done");
  await page.getByTestId("wa-setup").getByRole("button", { name: "Back", exact: true }).click();
  await expect(payment).toContainText("Included through Ally. Nothing to add.");
  await expect(payment).toContainText("Done");
});

test("own Meta app: four details one at a time, then where Meta sends messages", async ({
  page,
}) => {
  const api = await mockWaSetup(page, { setup: setupOf({ screen: "q2" }) });
  await openSetup(page);
  await page.getByTestId("wa-setup-route-meta_own_app").click();
  await page.getByRole("button", { name: "Next" }).click();
  const values = ["106540352242922", "102290129340398", "EAAtest", "ab".repeat(16)];
  for (const [i, value] of values.entries()) {
    await expect(page.getByText(`${i + 1} / 4`)).toBeVisible();
    await page.locator("#wa-setup-field").fill(value);
    await page.getByRole("button", { name: i === 3 ? "Check with Meta" : "Next" }).click();
  }
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "webhook");
  await expect(
    page.getByText("https://api.ally.example/api/v1/webhook/whatsapp/q7FXk2"),
  ).toBeVisible();
  // The details went to Meta's check, and were never saved as progress.
  for (const r of api.requests.filter(r => r.path.endsWith("/progress"))) {
    expect(JSON.stringify(r.body)).not.toContain("EAAtest");
  }
  await page.getByRole("button", { name: "I've done this" }).click();
  await expect(page.getByTestId("wa-setup-step-assistant")).toContainText("Needs you");
});

test("own Meta app: Meta's refusal is shown in its words", async ({ page }) => {
  await mockWaSetup(page, {
    setup: setupOf({ screen: "own", route: "meta_own_app", steps: { ...STEPS.meta_own_app } }),
    ownAppError: "Meta did not accept these details: (#100) Invalid parameter",
  });
  await openSetup(page);
  for (const value of ["1", "2", "3"]) {
    await page.locator("#wa-setup-field").fill(value);
    await page.getByRole("button", { name: "Next" }).click();
  }
  await page.locator("#wa-setup-field").fill("4");
  await page.getByRole("button", { name: "Check with Meta" }).click();
  await expect(page.getByRole("alert")).toContainText("Invalid parameter");
});

test("Connect with Meta (Gupshup open): a new window, then the checklist", async ({
  page,
  context,
}) => {
  await mockWaSetup(page, {
    setup: setupOf({ screen: "connect", route: "gupshup", steps: { ...STEPS.gupshup } }),
    gupshupAvailable: true,
  });
  await openSetup(page);
  const popup = context.waitForEvent("page");
  await page.getByRole("button", { name: /Connect with Meta/ }).click();
  await (await popup).close();
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "checklist");
  await expect(page.getByTestId("wa-setup-step-business")).toContainText(
    "Waiting for you to finish in the Facebook window.",
  );
});

test("Connect with Meta: Gupshup failing says so plainly", async ({ page }) => {
  await mockWaSetup(page, {
    setup: setupOf({ screen: "connect", route: "gupshup", steps: { ...STEPS.gupshup } }),
    gupshupAvailable: true,
    signupError: true,
  });
  await openSetup(page);
  await page.getByRole("button", { name: /Connect with Meta/ }).click();
  await expect(page.getByRole("alert")).toContainText("We couldn't open Meta's sign-up just now");
});

test("leaving and coming back: the sheet reopens on the screen it was left on", async ({
  page,
}) => {
  await mockWaSetup(page, { setup: setupOf({ screen: "q1" }) });
  await openSetup(page);
  await page.getByRole("button", { name: /No, it isn't on WhatsApp yet/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "q2");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("wa-setup")).toHaveCount(0);
  await page.reload();
  await openSetup(page);
  await expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", "q2");
});

test("reduced motion: no screen animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockWaSetup(page, { setup: setupOf({ screen: "q1" }) });
  await openSetup(page);
  const animation = await page
    .locator(".wa-setup__screen")
    .evaluate(el => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});
