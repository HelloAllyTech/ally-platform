import { BOT_ID, mockAssistantHome } from "./assistantHome.fixture";

import type { Page, Route } from "@playwright/test";

/**
 * WA-G: the guided WhatsApp setup's API, faked with state, over the assistant home's fixture. A
 * test can start from any saved screen and step (resume), switch the Gupshup route on or off, and
 * see every request the screens made.
 */
type Step = { state: string; reason?: string; detail?: string; at: string };
export type SetupState = {
  id: string;
  chatbotId: string;
  route: "gupshup" | "gupshup_own" | "meta_own_app" | "ask_ally" | null;
  status: "started" | "waiting" | "connected" | "cancelled";
  screen: string | null;
  answers: Record<string, unknown>;
  steps: Record<string, Step>;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  businessNumberId: string | null;
  /** WA-G2: where an own-Gupshup setup is. */
  gupshupOwn?: {
    checked: boolean;
    auth: "api_key" | "customer_secret" | null;
    secretExpiresAt: string | null;
    subscribeMode: "api" | "manual" | null;
    business: string | null;
  } | null;
  startedAt: string;
  updatedAt: string;
};

const AT = "2026-12-03T10:00:00.000Z";
const s = (state: string, reason?: string, detail?: string): Step => ({
  state,
  ...(reason ? { reason } : {}),
  ...(detail ? { detail } : {}),
  at: AT,
});

/** Each route's starting checklist, as ally-be's `initialSteps` makes it. */
export const STEPS = {
  none: {
    business: s("not_yet"),
    number: s("not_yet"),
    display_name: s("not_yet"),
    assistant: s("not_yet"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
  gupshup: {
    business: s("needs_you", "sign_up"),
    number: s("not_yet"),
    display_name: s("not_yet"),
    assistant: s("not_yet"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
  gupshupWaiting: {
    business: s("waiting", "meta_signup"),
    number: s("not_yet"),
    display_name: s("not_yet"),
    assistant: s("not_yet"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
  live: {
    business: s("done"),
    number: s("done"),
    display_name: s("waiting", "meta_display_name"),
    assistant: s("needs_you", "test_message"),
    templates: s("needs_you", "templates_none"),
    payment: s("not_yet", "not_needed_now"),
  },
  nameRejected: {
    business: s("done"),
    number: s("done"),
    display_name: s("needs_you", "display_name_rejected", "NAME_FORMAT_UNACCEPTABLE"),
    assistant: s("needs_you", "test_message"),
    templates: s("waiting", "meta_templates"),
    payment: s("not_yet", "not_needed_now"),
  },
  connected: {
    business: s("done"),
    number: s("done"),
    display_name: s("waiting", "meta_display_name"),
    assistant: s("done"),
    templates: s("done"),
    payment: s("done", "through_ally"),
  },
  ask_ally: {
    business: s("waiting", "ally_team"),
    number: s("waiting", "ally_team"),
    display_name: s("waiting", "ally_team"),
    assistant: s("waiting", "ally_team"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
  // WA-G2: an own Gupshup account, before and after Ally's webhook is on the app.
  gupshup_own: {
    business: s("needs_you", "own_gupshup_details"),
    number: s("not_yet"),
    display_name: s("not_yet"),
    assistant: s("not_yet"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
  gupshupOwnLinked: {
    business: s("done", "already_live"),
    number: s("done", "already_live"),
    display_name: s("done", "already_live"),
    assistant: s("needs_you", "test_message"),
    templates: s("done"),
    payment: s("not_yet", "not_needed_now"),
  },
  gupshupOwnConnected: {
    business: s("done", "already_live"),
    number: s("done", "already_live"),
    display_name: s("done", "already_live"),
    assistant: s("done"),
    templates: s("done"),
    payment: s("done", "paid_by_gupshup"),
  },
  meta_own_app: {
    business: s("needs_you", "own_app_details"),
    number: s("not_yet"),
    display_name: s("not_yet"),
    assistant: s("not_yet"),
    templates: s("not_yet"),
    payment: s("not_yet", "not_needed_now"),
  },
} as const;

export const setupOf = (patch: Partial<SetupState> = {}): SetupState => ({
  id: "setup-1",
  chatbotId: BOT_ID,
  route: null,
  status: "started",
  screen: null,
  answers: {},
  steps: structuredClone(STEPS.none) as Record<string, Step>,
  displayPhoneNumber: null,
  verifiedName: null,
  businessNumberId: null,
  startedAt: AT,
  updatedAt: AT,
  ...patch,
});

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function mockWaSetup(
  page: Page,
  options: {
    setup?: SetupState | null;
    gupshupAvailable?: boolean;
    ownAppError?: string;
    signupError?: boolean;
    /** WA-G2: "I already use Gupshup" open, and what the fake Gupshup answers. */
    gupshupOwnAvailable?: boolean;
    gupshupOwnCheckError?: string;
    gupshupOwnOthers?: { id: string; place: string }[] | null;
    gupshupOwnSubscribe?: "api" | "manual";
  } = {},
) {
  await mockAssistantHome(page);
  const state = {
    setup: options.setup === undefined ? null : options.setup,
    gupshupAvailable: options.gupshupAvailable ?? false,
    others: options.gupshupOwnOthers === undefined ? [] : options.gupshupOwnOthers,
    requests: [] as { method: string; path: string; body: unknown }[],
  };
  const base = `/chatbots/${BOT_ID}/whatsapp/setup`;
  await page.route(`**/api/v1/chatbots/${BOT_ID}/whatsapp/setup**`, async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, "");
    const body = req.postDataJSON?.() ?? null;
    state.requests.push({ method: req.method(), path, body });
    if (path === base && req.method() === "GET") {
      return json(route, {
        setup: state.setup,
        gupshupAvailable: state.gupshupAvailable,
        gupshupOwnAvailable: options.gupshupOwnAvailable ?? false,
      });
    }
    if (path === base && req.method() === "POST") {
      const routeName = (body?.route ?? null) as SetupState["route"];
      if (!state.setup || state.setup.status === "cancelled") state.setup = setupOf();
      if (routeName && routeName !== state.setup.route) {
        const steps = STEPS[routeName];
        state.setup = {
          ...state.setup,
          route: routeName,
          gupshupOwn:
            routeName === "gupshup_own"
              ? {
                  checked: false,
                  auth: null,
                  secretExpiresAt: null,
                  subscribeMode: null,
                  business: null,
                }
              : null,
          steps: structuredClone(steps) as Record<string, Step>,
          status: routeName === "ask_ally" ? "waiting" : "started",
        };
      }
      if (body?.answers) state.setup.answers = { ...state.setup.answers, ...body.answers };
      return json(route, state.setup);
    }
    if (path === `${base}/progress`) {
      if (!state.setup) return json(route, { errorCode: "setup_none" }, 400);
      if (body?.screen) state.setup.screen = body.screen;
      if (body?.answers) state.setup.answers = { ...state.setup.answers, ...body.answers };
      return json(route, state.setup);
    }
    if (path === `${base}/gupshup/connect-link`) {
      if (options.signupError) {
        return json(route, { errorCode: "setup_gupshup_unavailable" }, 400);
      }
      state.setup = {
        ...state.setup!,
        steps: structuredClone(STEPS.gupshupWaiting) as Record<string, Step>,
        status: "waiting",
      };
      return json(route, { link: "about:blank#gupshup-sign-up" });
    }
    if (path === `${base}/own-app`) {
      if (options.ownAppError) {
        return json(route, { message: options.ownAppError }, 400);
      }
      state.setup = {
        ...state.setup!,
        steps: structuredClone(STEPS.live) as Record<string, Step>,
        status: "waiting",
        businessNumberId: "num-1",
        displayPhoneNumber: "+91 78350 39205",
      };
      return json(route, {
        setup: state.setup,
        callbackUrl: "https://api.ally.example/api/v1/webhook/whatsapp/q7FXk2",
        verifyToken: "3b9e0c41a",
      });
    }
    if (path === `${base}/gupshup-own/check`) {
      if (options.gupshupOwnCheckError) {
        return json(route, { errorCode: options.gupshupOwnCheckError }, 400);
      }
      state.setup = {
        ...state.setup!,
        displayPhoneNumber: "917835039205",
        verifiedName: "Sukoon Clinic",
        gupshupOwn: {
          checked: true,
          auth: body?.kind ?? "api_key",
          secretExpiresAt: body?.expiresOn ? `${body.expiresOn}T23:59:59.000Z` : null,
          subscribeMode: null,
          business: "Sukoon Health Pvt Ltd",
        },
      };
      return json(route, {
        setup: state.setup,
        found: { number: "917835039205", name: "Sukoon Clinic", business: "Sukoon Health Pvt Ltd" },
      });
    }
    if (path === `${base}/gupshup-own/webhooks`) {
      return json(route, { others: state.others });
    }
    if (path === `${base}/gupshup-own/webhooks/remove`) {
      if (body?.confirm !== true)
        return json(route, { errorCode: "gupshup_own_remove_confirm" }, 400);
      state.others = (state.others ?? []).filter(o => o.id !== body.subscriptionId);
      return json(route, { others: state.others });
    }
    if (path === `${base}/gupshup-own/connect`) {
      if (body?.otherSystemOff !== true)
        return json(route, { errorCode: "gupshup_own_confirm" }, 400);
      const mode = options.gupshupOwnSubscribe ?? "api";
      state.setup = {
        ...state.setup!,
        steps: structuredClone(STEPS.gupshupOwnLinked) as Record<string, Step>,
        status: "waiting",
        gupshupOwn: { ...state.setup!.gupshupOwn!, subscribeMode: mode },
      };
      return json(route, {
        setup: state.setup,
        mode,
        callbackUrl:
          mode === "manual"
            ? "https://api.ally.example/api/v1/webhook/whatsapp/gupshup/q7FXk2"
            : null,
      });
    }
    if (path === `${base}/ask-ally`) {
      state.setup = { ...state.setup!, answers: { ...state.setup!.answers, askAlly: body } };
      return json(route, state.setup);
    }
    if (path === base && req.method() === "DELETE") {
      state.setup = { ...state.setup!, status: "cancelled" };
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });
  return state;
}

/** The assistant home's Share section, with the setup opened from "Connect a WhatsApp number". */
export async function openSetup(page: Page, opts: { dark?: boolean } = {}) {
  if (opts.dark) {
    await page.addInitScript(() => localStorage.setItem("ally-admin-color-mode", "dark"));
  }
  await page.goto(`/dev/assistant-home/${BOT_ID}?section=channels`);
  await page.getByTestId("whatsapp-numbers").waitFor();
  const resume = page.getByTestId("wa-setup-resume");
  if (await resume.isVisible()) {
    await resume.getByRole("button").click();
  } else {
    await page.getByRole("button", { name: "Connect a WhatsApp number" }).click();
  }
  await page.getByTestId("wa-setup").waitFor();
  await page.evaluate(() => document.fonts.ready);
}
