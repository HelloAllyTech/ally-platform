import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

import { BOT_ID } from "./assistantHome.fixture";
import { mockWaSetup, openSetup, setupOf, STEPS } from "./waSetup.fixture";

/**
 * WA-G2: "I already use Gupshup" (an organisation's own Gupshup account), built from the mock
 * and draft texts (TEXTS-WA-G2.md), against a faked API: the route end to end (Ally's webhook
 * added, or the address to paste), a refused key, resuming, and replacing the key with its expiry
 * warning on Share → WhatsApp. Every screen gets axe; screenshots for review go to
 * docs/agents-v2/wa-g2/screens/ (not compared).
 */
const SHOTS = path.resolve(__dirname, "../../../../docs/agents-v2/wa-g2/screens");

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Choose a date in the v2 DatePicker: open it, page to the month, click the day. */
const pickDate = async (scope: Page | Locator, label: string, iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  await scope.getByRole("button", { name: label }).click();
  for (let step = 0; step < 48; step++) {
    const shown = (await scope.getByRole("grid").getAttribute("aria-label")) ?? "";
    const [name, shownYear] = shown.split(" ");
    const gap = year * 12 + (month - 1) - (Number(shownYear) * 12 + MONTHS.indexOf(name));
    if (gap === 0) break;
    await scope.getByRole("button", { name: gap > 0 ? "Next month" : "Previous month" }).click();
  }
  await scope
    .getByRole("button", { name: new RegExp(`(^|\\s)${day} ${MONTHS[month - 1]} ${year}$`) })
    .click();
};

const shot = async (page: Page, name: string, project: string) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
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
    path: `${SHOTS}/${project}-${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
};

const a11y = async (page: Page, selector = '[data-testid="wa-setup"]') => {
  // The pointer is still over the button just clicked, so the next screen's primary button is
  // hovered, and its colour transition (hover:bg-primary-600) can be caught half-way: axe then
  // reads a blended colour and reports color-contrast. Whether it lands mid-transition depends on
  // how busy the runner is (it failed once sharded), so park the pointer and freeze transitions.
  await page.mouse.move(0, 0);
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  const results = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(v => v.impact === "serious" || v.impact === "critical");
  expect(serious.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`)).toEqual(
    [],
  );
};

const screenIs = async (page: Page, screen: string) =>
  expect(page.getByTestId("wa-setup")).toHaveAttribute("data-screen", screen);

test("closed: no fourth route while the switch is off", async ({ page }) => {
  await mockWaSetup(page, { setup: setupOf({ screen: "q2", answers: { q1: "business_app" } }) });
  await openSetup(page);
  await screenIs(page, "q2");
  await expect(page.getByTestId("wa-setup-route-gupshup_own")).toHaveCount(0);
  await expect(page.getByText("All three end in the same place.", { exact: false })).toBeVisible();
});

test("the route end to end: app, Customer Secret, the number, other webhooks, connected", async ({
  page,
}, info) => {
  const api = await mockWaSetup(page, {
    setup: setupOf({ screen: "q2", answers: { q1: "business_app" } }),
    gupshupOwnAvailable: true,
    gupshupOwnOthers: [{ id: "77", place: "crm.example-clinic.in" }],
  });
  const p = info.project.name;
  await openSetup(page);
  await screenIs(page, "q2");
  await expect(page.getByText("All four end in the same place.", { exact: false })).toBeVisible();
  await page.getByTestId("wa-setup-route-gupshup_own").click();
  await a11y(page);
  await shot(page, "1-q2", p);

  await openSetup(page);
  await page.getByTestId("wa-setup-route-gupshup_own").click();
  await page.getByRole("button", { name: "Next" }).click();
  await screenIs(page, "gs-app");
  await expect(page.getByRole("heading", { name: "Your Gupshup app" })).toBeFocused();
  await expect(page.getByText("Your Gupshup account · Step 3 of 6")).toBeVisible();
  await page.getByLabel("App ID").fill("1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d");
  await a11y(page);
  await page.getByRole("button", { name: "Next" }).click();

  await screenIs(page, "gs-key");
  // One step counter, counted across the route; the one-secret-per-account note before the field.
  await expect(page.getByText("Your Gupshup account · Step 4 of 6")).toBeVisible();
  await expect(page.getByText("2 / 2")).toHaveCount(0);
  await expect(page.getByTestId("wa-setup-gs-secret-shared")).toBeVisible();
  await page.getByLabel("Customer Secret", { exact: true }).fill("fake-customer-secret-0001");
  await expect(page.getByRole("button", { name: "Check with Gupshup" })).toBeDisabled();
  await pickDate(page, "When does it expire?", "2027-02-28");
  await a11y(page);
  await page.getByRole("button", { name: "Check with Gupshup" }).click();

  await screenIs(page, "gs-found");
  await expect(page.getByTestId("wa-setup-gs-found")).toContainText("917835039205");
  await expect(page.getByTestId("wa-setup-gs-found")).toContainText("Sukoon Clinic");
  await a11y(page);
  const check = api.requests.find(r => r.path.endsWith("/gupshup-own/check"));
  expect(check?.body).toEqual({
    appId: "1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d",
    kind: "customer_secret",
    value: "fake-customer-secret-0001",
    expiresOn: "2027-02-28",
  });
  // The secret went once, to the check, and nowhere else (no progress save carries it).
  const leaks = api.requests.filter(
    r =>
      !r.path.endsWith("/check") && JSON.stringify(r.body ?? "").includes("fake-customer-secret"),
  );
  expect(leaks).toEqual([]);
  await page.getByRole("button", { name: "Yes, this is it" }).click();

  await screenIs(page, "gs-current");
  await expect(page.getByText("crm.example-clinic.in")).toBeVisible();
  await expect(page.getByText("Before you connect · Step 6 of 6")).toBeVisible();
  // A plain mark beside the other webhook: the sheet's only checkbox is the owner's confirmation.
  await expect(page.getByTestId("wa-setup").getByRole("checkbox")).toHaveCount(1);
  await a11y(page);
  await shot(page, "4-current", p);
  await openSetup(page);
  await screenIs(page, "gs-current");
  await page.getByRole("button", { name: "Stop sending here" }).click();
  await expect(
    page.getByText(/Stop sending this number's messages to crm.example-clinic.in/),
  ).toBeVisible();
  await a11y(page);
  await page.getByRole("button", { name: "Stop sending here" }).last().click();
  await expect(page.getByText("Removed. Messages no longer go there.")).toBeVisible();
  const removal = api.requests.find(r => r.path.endsWith("/webhooks/remove"));
  expect(removal?.body).toEqual({ subscriptionId: "77", confirm: true });

  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeDisabled();
  await page.getByTestId("wa-setup-gs-confirm").check();
  await page.getByRole("button", { name: "Connect", exact: true }).click();

  await screenIs(page, "checklist");
  await expect(page.getByTestId("wa-setup-step-business")).toContainText(
    "Already working in your Gupshup account.",
  );
  await expect(page.getByTestId("wa-setup-step-assistant")).toContainText("Needs you");
  await a11y(page);
  await shot(page, "6-checklist", p);
});

test("Gupshup won't let Ally add its webhook: the address to paste, then the checklist", async ({
  page,
}, info) => {
  await mockWaSetup(page, {
    setup: setupOf({
      route: "gupshup_own",
      screen: "gs-current",
      status: "started",
      steps: structuredClone(STEPS.gupshup_own) as never,
      gupshupOwn: {
        checked: true,
        auth: "api_key",
        secretExpiresAt: null,
        subscribeMode: null,
        business: "Sukoon Health Pvt Ltd",
      },
    }),
    gupshupOwnAvailable: true,
    gupshupOwnOthers: null,
    gupshupOwnSubscribe: "manual",
  });
  await openSetup(page);
  await screenIs(page, "gs-current");
  await expect(
    page.getByText("We couldn't see what else gets this number's messages.", { exact: false }),
  ).toBeVisible();
  await page.getByTestId("wa-setup-gs-confirm").check();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await screenIs(page, "gs-paste");
  await expect(
    page.getByText("https://api.ally.example/api/v1/webhook/whatsapp/gupshup/q7FXk2"),
  ).toBeVisible();
  await expect(page.getByText("it works like a password", { exact: false })).toBeVisible();
  await a11y(page);
  await page.getByRole("button", { name: "I've done this" }).click();
  await screenIs(page, "checklist");
  // For review: the paste screen again (the shot takes the sheet out of the page, so last).
  await openSetup(page);
  await page.getByTestId("wa-setup-gs-confirm").check();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await screenIs(page, "gs-paste");
  await shot(page, "5-paste", info.project.name);
});

test("a refused key is said plainly, and nothing moves on", async ({ page }, info) => {
  await mockWaSetup(page, {
    setup: setupOf({
      route: "gupshup_own",
      screen: "gs-key",
      steps: structuredClone(STEPS.gupshup_own) as never,
      gupshupOwn: {
        checked: false,
        auth: null,
        secretExpiresAt: null,
        subscribeMode: null,
        business: null,
      },
    }),
    gupshupOwnAvailable: true,
    gupshupOwnCheckError: "gupshup_own_wrong_key",
  });
  await openSetup(page);
  // The key is never kept: an unchecked setup starts its two questions again.
  await screenIs(page, "gs-app");
  await page.getByLabel("App ID").fill("1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("wa-setup-gs-kind-api_key").click();
  await page.getByLabel("API key").fill("fakeapikey0000000000");
  await page.getByRole("button", { name: "Check with Gupshup" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Gupshup didn't accept that. Check you copied all of it, from the account that has this app.",
  );
  await screenIs(page, "gs-key");
  await a11y(page);
  await shot(page, "3-wrong-key", info.project.name);
});

test("a connected own-account number: the expiry warning, and replacing the key", async ({
  page,
}, info) => {
  await mockWaSetup(page, { setup: null });
  const soon = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const replaced: unknown[] = [];
  await page.route("**/api/v1/whatsapp/numbers**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/gupshup-key")) {
      replaced.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: "num-own",
          connectorId: "conn-1",
          chatbotId: BOT_ID,
          chatbotName: "Sukoon Clinic",
          tenantId: null,
          tenantName: null,
          phoneNumberId: "105523045970845",
          wabaId: "116676371511027",
          displayPhoneNumber: "+91 78350 39205",
          verifiedName: "Sukoon Clinic",
          source: "gupshup",
          provider: "gupshup_own",
          gupshupAuth: "customer_secret",
          gupshupSecretExpiresAt: `${soon}T23:59:59.000Z`,
          status: "connected",
          lastCheckedAt: null,
          lastError: null,
          lastInboundAt: null,
          callbackUrl: null,
          verifyToken: null,
          hasAppSecret: false,
          createdAt: "2026-12-04T10:00:00.000Z",
        },
      ]),
    });
  });
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=channels`);
  await page.getByTestId("whatsapp-numbers").waitFor();
  await expect(page.getByTestId("wa-gupshup-expiry-num-own")).toContainText(
    "Your Gupshup Customer Secret expires on",
  );
  await page.getByRole("button", { name: "Replace the Gupshup key" }).click();
  const form = page.getByTestId("wa-replace-gupshup-key");
  await expect(
    form.getByText(
      "Every number connected here from the same Gupshup account is updated at once.",
      {
        exact: false,
      },
    ),
  ).toBeVisible();
  await form.getByLabel("Customer Secret", { exact: true }).fill("fake-new-secret-00001");
  await pickDate(form, "When does it expire?", "2027-03-30");
  await a11y(page, '[data-testid="whatsapp-numbers"]');
  await page.screenshot({
    path: `${SHOTS}/${info.project.name}-7-replace-key.png`,
    fullPage: true,
    animations: "disabled",
  });
  await form.getByRole("button", { name: "Check with Gupshup" }).click();
  await expect(form.getByText("Replaced. Messages keep flowing.")).toBeVisible();
  expect(replaced).toEqual([
    { kind: "customer_secret", value: "fake-new-secret-00001", expiresOn: "2027-03-30" },
  ]);
});

test("review shots: the app, the key and the number screens", async ({ page }, info) => {
  await mockWaSetup(page, {
    setup: setupOf({
      route: "gupshup_own",
      screen: "gs-app",
      steps: structuredClone(STEPS.gupshup_own) as never,
      gupshupOwn: {
        checked: false,
        auth: null,
        secretExpiresAt: null,
        subscribeMode: null,
        business: null,
      },
    }),
    gupshupOwnAvailable: true,
  });
  const p = info.project.name;
  const to = async (fill: (page: Page) => Promise<void>, name: string) => {
    await openSetup(page);
    await screenIs(page, "gs-app");
    await fill(page);
    await shot(page, name, p);
  };
  await to(async pg => {
    await pg.getByLabel("App ID").fill("1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d");
  }, "2a-app");
  await to(async pg => {
    await pg.getByLabel("App ID").fill("1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d");
    await pg.getByRole("button", { name: "Next" }).click();
    await pg.getByLabel("Customer Secret", { exact: true }).fill("fake-customer-secret-0001");
    await pickDate(pg, "When does it expire?", "2027-02-28");
  }, "2b-key");
});
