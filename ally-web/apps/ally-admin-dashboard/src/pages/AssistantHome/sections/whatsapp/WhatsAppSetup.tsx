import React, { useEffect, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import {
  useAskAllyWaSetupMutation,
  useCancelWaSetupMutation,
  useConnectWaOwnAppMutation,
  useGetWaSetupQuery,
  useOpenGupshupSignupMutation,
  useSaveWaSetupProgressMutation,
  useStartWaSetupMutation,
} from "@api";
import type { SetupRoute, SetupStep, StepState, WaSetup } from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input/Input";
import { ButtonVariant } from "@components/types";

import {
  GUPSHUP_OWN_SCREENS,
  GupshupOwnScreen,
  GupshupOwnSetupScreen,
  emptyGupshupOwnDraft,
  gupshupOwnError,
} from "./GupshupOwnSetup";
import { Qr } from "../../../Onboarding/Screens";
import { useWaNumbers } from "../../../WhatsAppBot/NumberTab";
import { copyToClipboard } from "../../../WhatsAppBot/shared";
import { fill } from "../../copy";
import { WA_G, WA_G_ADDED } from "../../copy/waG";
import { WA_G2 } from "../../copy/waG2";
import { InlineConfirm } from "../../ui/List";

import "./waSetup.css";

const T = WA_G;
const A = WA_G_ADDED.screens;

/** The screens, in order. `own` steps through the four details; the rest are one screen each. */
export const SETUP_SCREENS = [
  "start",
  "q1",
  "q2",
  "connect",
  "own",
  "webhook",
  "ask",
  // WA-G2: "I already use Gupshup".
  ...GUPSHUP_OWN_SCREENS,
  "checklist",
  "test",
  "done",
] as const;
type Screen = (typeof SETUP_SCREENS)[number];

const PROGRESS: Record<Screen, number> = {
  start: 0,
  q1: 15,
  q2: 30,
  connect: 45,
  own: 45,
  webhook: 55,
  ask: 45,
  "gs-app": 40,
  "gs-key": 45,
  "gs-found": 50,
  "gs-current": 55,
  "gs-paste": 60,
  checklist: 70,
  test: 85,
  done: 100,
};
/**
 * "Step n of 3" up to each route's own screens; none from the checklist on (approved 3 Dec).
 * WA-G2: "I already use Gupshup" counts across its route: questions 1 and 2, then its four
 * screens (the paste screen finishes Connect), "of 6" (approved 4 Dec).
 */
const STEP_OF: Partial<Record<Screen, { n: number; total: number }>> = {
  q1: { n: 1, total: 3 },
  q2: { n: 2, total: 3 },
  connect: { n: 3, total: 3 },
  own: { n: 3, total: 3 },
  webhook: { n: 3, total: 3 },
  ask: { n: 3, total: 3 },
  "gs-app": { n: 3, total: 6 },
  "gs-key": { n: 4, total: 6 },
  "gs-found": { n: 5, total: 6 },
  "gs-current": { n: 6, total: 6 },
  "gs-paste": { n: 6, total: 6 },
};
const ROUTE_SCREEN: Record<SetupRoute, Screen> = {
  gupshup: "connect",
  gupshup_own: "gs-app",
  meta_own_app: "own",
  ask_ally: "ask",
};
const Q1_KEYS = ["business_app", "personal_app", "new_number", "no_number"] as const;
type Q1 = (typeof Q1_KEYS)[number];
const OWN_FIELDS = ["phoneNumberId", "wabaId", "accessToken", "appSecret"] as const;
const CALL_TIMES = ["morning", "afternoon", "evening"] as const;
const STEP_KEYS: SetupStep[] = [
  "business",
  "number",
  "display_name",
  "assistant",
  "templates",
  "payment",
];
const ICON: Record<StepState, string> = { done: "✓", waiting: "", needs_you: "!", not_yet: "" };
/** Where "Change the name" and "Add a payment method" go: Meta's own screens. */
const META_LINKS: Record<string, string> = {
  display_name_rejected: "https://business.facebook.com/wa/manage/phone-numbers/",
  add_payment_method: "https://business.facebook.com/billing_hub/",
};

const digits = (s: string | null | undefined) => (s ?? "").replace(/[^\d]/g, "");
const isOpen = (s: WaSetup | null | undefined) =>
  Boolean(s && (s.status === "started" || s.status === "waiting"));
const isScreen = (s: unknown): s is Screen =>
  typeof s === "string" && (SETUP_SCREENS as readonly string[]).includes(s);
const isGupshupOwnScreen = (s: Screen | null): s is GupshupOwnScreen =>
  (GUPSHUP_OWN_SCREENS as readonly string[]).includes(s ?? "");

/** Where to carry on: the screen saved on the server, else what its state implies. */
export function resumeScreen(setup: WaSetup | null | undefined): Screen {
  if (!setup) return "start";
  if (setup.status === "connected") return "done";
  if (setup.route === "gupshup_own") {
    // The key is never kept in the page: a setup left before "Check with Gupshup" starts its
    // two questions again; after it, carry on from what Gupshup said.
    const own = setup.gupshupOwn;
    if (!own?.checked) return "gs-app";
    // Ally's webhook is on the app: the checklist. Not yet, or pasted by the owner: "Connect"
    // again, which gives the address back when it was pasted.
    return own.subscribeMode === "api" ? "checklist" : "gs-current";
  }
  if (isScreen(setup.screen)) return setup.screen;
  return setup.route ? "checklist" : "q1";
}

const errorMessage = (err: unknown): string | null => {
  const data = (err as { data?: { message?: unknown } })?.data;
  return typeof data?.message === "string" ? data.message : null;
};
const errorCode = (err: unknown): string | null => {
  const data = (err as { data?: { errorCode?: unknown } })?.data;
  return typeof data?.errorCode === "string" ? data.errorCode : null;
};

/**
 * WA-G §2: the guided WhatsApp setup, one question per screen, built from the approved mock and
 * texts (TEXTS-WA-G.md). Every screen is saved on the server as the person reaches it, so closing
 * the sheet (or the browser) and coming back carries on where they were; the four Meta details on
 * the own-app route are never saved, only sent to Meta.
 */
export const WhatsAppSetup: React.FC<{ botId: string; onClose: () => void }> = ({
  botId,
  onClose,
}) => {
  const navigate = useNavigate();
  const [screen, setScreen] = useState<Screen | null>(null);
  const polling = screen === "test" ? 5_000 : screen === "checklist" ? 15_000 : 0;
  const { data, isLoading, isError, refetch } = useGetWaSetupQuery(botId, {
    pollingInterval: polling,
  });
  const setup = data?.setup ?? null;
  const gupshupOpen = data?.gupshupAvailable ?? false;
  const gupshupOwnOpen = data?.gupshupOwnAvailable ?? false;
  const { data: numbers = [] } = useWaNumbers(botId);

  const [start] = useStartWaSetupMutation();
  const [saveProgress] = useSaveWaSetupProgressMutation();
  const [openSignup, { isLoading: opening }] = useOpenGupshupSignupMutation();
  const [connectOwn, { isLoading: checking }] = useConnectWaOwnAppMutation();
  const [askAlly, { isLoading: sending }] = useAskAllyWaSetupMutation();
  const [cancel] = useCancelWaSetupMutation();

  const [q1, setQ1] = useState<Q1 | null>(null);
  const [route, setRoute] = useState<SetupRoute | null>(null);
  const [fieldIndex, setFieldIndex] = useState(0);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [webhook, setWebhook] = useState<{ url: string | null; token: string | null } | null>(null);
  const [ask, setAsk] = useState({ number: "", callTime: "", note: "" });
  const [sent, setSent] = useState(false);
  const [waitingWindow, setWaitingWindow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  // WA-G2: what the owner typed on "I already use Gupshup" (the key only until it is checked).
  const [gsDraft, setGsDraft] = useState(emptyGupshupOwnDraft);
  const qrRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Resume once: the saved screen, question 1's answer and the route.
  useEffect(() => {
    if (screen !== null || isLoading || !data) return;
    const s = data.setup;
    const live = isOpen(s) || s?.status === "connected";
    setScreen(live ? resumeScreen(s) : "start");
    if (live && s) {
      const saved = s.answers?.q1;
      if (typeof saved === "string" && (Q1_KEYS as readonly string[]).includes(saved)) {
        setQ1(saved as Q1);
      }
      setRoute(s.route);
    }
  }, [data, isLoading, screen]);

  // Each new screen: focus its heading, so a screen reader hears where it is.
  useEffect(() => {
    headingRef.current?.focus();
  }, [screen, fieldIndex]);

  /** Go to a screen and save it (and the answers) for resuming. */
  const go = (next: Screen, answers?: Record<string, unknown>) => {
    setCopied(null);
    setError(null);
    setScreen(next);
    if (isOpen(setup) || answers) {
      void saveProgress({ id: botId, screen: next, ...(answers ? { answers } : {}) })
        .unwrap()
        .catch(() => setError(A.saveFailed));
    }
  };

  const back = () => {
    const prev: Partial<Record<Screen, Screen>> = {
      q1: "start",
      q2: "q1",
      connect: "q2",
      own: "q2",
      webhook: "own",
      ask: "q2",
      "gs-app": "q2",
      "gs-key": "gs-app",
      "gs-found": "gs-key",
      "gs-current": "gs-found",
      "gs-paste": "gs-current",
      test: "checklist",
      done: "checklist",
    };
    if (screen === "own" && fieldIndex > 0) {
      setFieldIndex(i => i - 1);
      return;
    }
    const target = screen ? prev[screen] : undefined;
    if (target) go(target);
  };

  const begin = async () => {
    try {
      await start({ id: botId }).unwrap();
      go("q1", {});
    } catch {
      setError(A.saveFailed);
    }
  };

  const chooseRoute = async () => {
    if (!route) return;
    try {
      await start({ id: botId, route, answers: q1 ? { q1 } : undefined }).unwrap();
      go(ROUTE_SCREEN[route]);
    } catch (err) {
      setError(
        errorCode(err) === "setup_gupshup_off"
          ? T.errors.setup_gupshup_off
          : gupshupOwnError(err, A.saveFailed),
      );
    }
  };

  const connectWithMeta = async () => {
    // Opened now, in the click, so it isn't blocked as a pop-up; pointed at Meta's sign-up once
    // Ally has the link.
    const win = window.open("", "_blank");
    setError(null);
    setWaitingWindow(true);
    try {
      const { link } = await openSignup({ id: botId, lang: "English" }).unwrap();
      if (win) {
        win.opener = null;
        win.location.href = link;
      } else {
        window.open(link, "_blank", "noopener");
      }
      go("checklist");
    } catch (err) {
      win?.close();
      setWaitingWindow(false);
      setError(
        errorCode(err) === "setup_gupshup_off"
          ? T.errors.setup_gupshup_off
          : T.errors.setup_gupshup_unavailable,
      );
    }
  };

  const toAskAlly = async () => {
    try {
      await start({ id: botId, route: "ask_ally" }).unwrap();
      setRoute("ask_ally");
      go("ask");
    } catch {
      setError(A.saveFailed);
    }
  };

  const checkOwnApp = async () => {
    setError(null);
    try {
      const result = await connectOwn({
        id: botId,
        phoneNumberId: fields.phoneNumberId ?? "",
        wabaId: fields.wabaId ?? "",
        accessToken: fields.accessToken ?? "",
        appSecret: fields.appSecret ?? "",
      }).unwrap();
      setFields({});
      setWebhook({ url: result.callbackUrl, token: result.verifyToken });
      go("webhook");
    } catch (err) {
      setError(fill(A.ownAppRejected, { detail: errorMessage(err) ?? A.retry }));
    }
  };

  const sendToAlly = async () => {
    setError(null);
    try {
      await askAlly({
        id: botId,
        number: ask.number.trim(),
        callTime: ask.callTime,
        ...(ask.note.trim() ? { note: ask.note.trim() } : {}),
      }).unwrap();
      setSent(true);
      go("checklist");
    } catch {
      setError(A.askAllyFailed);
    }
  };

  const stopSetup = async () => {
    setConfirmingCancel(false);
    try {
      await cancel(botId).unwrap();
      onClose();
    } catch {
      setError(A.saveFailed);
    }
  };

  const copy = (id: string, value: string) => {
    void copyToClipboard(value);
    setCopied(id);
  };

  const number =
    setup?.displayPhoneNumber ??
    ((setup?.answers?.askAlly as { number?: string } | undefined)?.number || null);
  const waLink = number ? `https://wa.me/${digits(number)}` : null;

  // ─────────────────────────────────────────── screens

  const counter = (s: Screen, eyebrow: string) =>
    STEP_OF[s] ? `${eyebrow} · ${fill(T.common.stepOf, STEP_OF[s]!)}` : eyebrow;

  const heading = (text: string) => (
    <h1 ref={headingRef} tabIndex={-1}>
      {text}
    </h1>
  );

  const actions = (primary: React.ReactNode, withBack = true) => (
    <div className="wa-setup__actions">
      {withBack && (
        <Button
          type="button"
          variant={ButtonVariant.TERTIARY}
          className="wa-setup__tap"
          onClick={back}
        >
          {T.common.back}
        </Button>
      )}
      <span className="wa-setup__spacer" />
      {primary}
    </div>
  );

  const primary = (label: string, onClick: () => void, disabled = false) => (
    <Button
      type="button"
      variant={ButtonVariant.PRIMARY}
      className="wa-setup__tap"
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </Button>
  );

  const renderStart = () => (
    <>
      <p className="wa-setup__eyebrow">{T.start.eyebrow}</p>
      {heading(T.start.title)}
      <p className="wa-setup__sub">{T.start.body}</p>
      <div className="wa-setup__explain">
        <p>{T.start.honest}</p>
      </div>
      {actions(
        primary(T.start.action, () => void begin()),
        false,
      )}
    </>
  );

  const renderQ1 = () => {
    const picked = q1 ? T.q1.options[q1] : null;
    const more = picked && "more" in picked ? (picked.more as readonly string[]) : null;
    return (
      <>
        <p className="wa-setup__eyebrow">{counter("q1", T.q1.eyebrow)}</p>
        {heading(T.q1.title)}
        <p className="wa-setup__sub">{T.q1.sub}</p>
        <div className="wa-setup__opts" role="group" aria-label={T.q1.title}>
          {Q1_KEYS.map(key => (
            <Button
              key={key}
              type="button"
              variant={ButtonVariant.TEXT}
              className="wa-setup__opt"
              aria-pressed={q1 === key}
              onClick={() => setQ1(key)}
            >
              <span className="wa-setup__opt-title">{T.q1.options[key].title}</span>
              <span className="wa-setup__opt-body">{T.q1.options[key].body}</span>
            </Button>
          ))}
        </div>
        {more && (
          <div
            className={`wa-setup__explain ${q1 === "personal_app" ? "wa-setup__explain--warn" : ""}`}
            data-testid="wa-setup-q1-more"
          >
            {more.map(line => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        {actions(primary(T.common.next, () => go("q2", { q1 }), !q1))}
      </>
    );
  };

  const renderQ2 = () => {
    const card = (key: SetupRoute) => {
      // WA-G2: the fourth route's texts are WA-G2's; the other three are WA-G's.
      const o = key === "gupshup_own" ? WA_G2.q2.gupshup_own : T.q2.options[key];
      const closed = key === "gupshup" && !gupshupOpen;
      return (
        <Button
          key={key}
          type="button"
          variant={ButtonVariant.TEXT}
          className="wa-setup__opt"
          aria-pressed={route === key}
          aria-disabled={closed || undefined}
          data-testid={`wa-setup-route-${key}`}
          onClick={() => {
            if (!closed) setRoute(key);
          }}
        >
          <span className="wa-setup__opt-title">
            {o.title}
            {key === "gupshup" &&
              (closed ? (
                <span className="wa-setup__tag wa-setup__tag--closed">{T.q2.notOpen}</span>
              ) : (
                <span className="wa-setup__tag wa-setup__tag--rec">{T.q2.recommended}</span>
              ))}
          </span>
          <span className="wa-setup__opt-body">
            {closed && "closed" in o ? (o.closed as string) : o.body}
          </span>
        </Button>
      );
    };
    // WA-G2: "I already use Gupshup" only while it is open; the closed partner route goes last.
    const own: SetupRoute[] = gupshupOwnOpen ? ["gupshup_own"] : [];
    const order: SetupRoute[] = gupshupOpen
      ? ["gupshup", "ask_ally", ...own, "meta_own_app"]
      : ["ask_ally", ...own, "meta_own_app", "gupshup"];
    return (
      <>
        <p className="wa-setup__eyebrow">{counter("q2", T.q2.eyebrow)}</p>
        {heading(T.q2.title)}
        <p className="wa-setup__sub">{gupshupOwnOpen ? WA_G2.q2.sub : T.q2.sub}</p>
        <div className="wa-setup__opts" role="group" aria-label={T.q2.title}>
          {order.map(card)}
        </div>
        {actions(primary(T.common.next, () => void chooseRoute(), !route))}
      </>
    );
  };

  const renderConnect = () => (
    <>
      <p className="wa-setup__eyebrow">{counter("connect", T.connect.eyebrow)}</p>
      {heading(T.connect.title)}
      <p className="wa-setup__sub">{T.connect.sub}</p>
      <ol className="wa-setup__steps">
        {T.connect.steps.map(s => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="wa-setup__small">{T.connect.stay}</p>
      {waitingWindow && (
        <>
          <p className="wa-setup__wait">{T.connect.waiting}</p>
          <Button
            type="button"
            variant={ButtonVariant.TEXT}
            className="wa-setup__link"
            onClick={() => void connectWithMeta()}
          >
            {T.connect.reopen}
          </Button>
        </>
      )}
      {actions(primary(`${T.connect.action} ↗`, () => void connectWithMeta(), opening))}
      <p>
        <Button
          type="button"
          variant={ButtonVariant.TEXT}
          className="wa-setup__link wa-setup__link--quiet"
          onClick={() => void toAskAlly()}
        >
          {T.connect.noFacebook}
        </Button>
      </p>
    </>
  );

  const renderOwn = () => {
    const key = OWN_FIELDS[fieldIndex];
    const f = T.ownApp.fields[key];
    const last = fieldIndex === OWN_FIELDS.length - 1;
    const value = fields[key] ?? "";
    const secret = key === "accessToken" || key === "appSecret";
    return (
      <>
        <p className="wa-setup__eyebrow">{counter("own", T.ownApp.eyebrow)}</p>
        <p className="wa-setup__counter">
          {fieldIndex + 1} / {OWN_FIELDS.length}
        </p>
        {heading(f.label)}
        <div className="wa-setup__field">
          <label htmlFor="wa-setup-field">{f.label}</label>
          <Input
            id="wa-setup-field"
            className="wa-setup__input"
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            value={value}
            aria-describedby="wa-setup-where"
            onChange={e => setFields(prev => ({ ...prev, [key]: e.target.value }))}
          />
          <span id="wa-setup-where" className="wa-setup__where">
            {f.where}
          </span>
        </div>
        {actions(
          last
            ? primary(
                checking ? T.ownApp.checking : T.ownApp.check,
                () => void checkOwnApp(),
                !value.trim() || checking,
              )
            : primary(T.common.next, () => setFieldIndex(i => i + 1), !value.trim()),
        )}
      </>
    );
  };

  const renderWebhook = () => {
    const saved = numbers.find(n => n.id === setup?.businessNumberId);
    const url = webhook?.url ?? saved?.callbackUrl ?? "";
    const token = webhook?.token ?? saved?.verifyToken ?? "";
    const row = (label: string, value: string, id: string) => (
      <div className="wa-setup__field">
        <span className="wa-setup__label" id={`wa-setup-${id}`}>
          {label}
        </span>
        <div className="wa-setup__copy">
          <code aria-labelledby={`wa-setup-${id}`}>{value}</code>
          <Button
            type="button"
            variant={ButtonVariant.TERTIARY}
            className="wa-setup__tap"
            onClick={() => copy(id, value)}
          >
            {copied === id ? T.ownApp.copied : T.ownApp.copy}
          </Button>
        </div>
      </div>
    );
    return (
      <>
        <p className="wa-setup__eyebrow">{counter("webhook", T.ownApp.eyebrow)}</p>
        {heading(T.ownApp.webhookTitle)}
        <p className="wa-setup__sub">{T.ownApp.webhookSub}</p>
        {row(T.ownApp.callbackUrl, url, "url")}
        {row(T.ownApp.verifyToken, token, "token")}
        {actions(primary(T.ownApp.done, () => go("checklist")))}
      </>
    );
  };

  const renderAsk = () => (
    <>
      <p className="wa-setup__eyebrow">{counter("ask", T.askAlly.eyebrow)}</p>
      {heading(T.askAlly.title)}
      <div className="wa-setup__field">
        <label htmlFor="wa-setup-number">{T.askAlly.number}</label>
        <Input
          id="wa-setup-number"
          className="wa-setup__input"
          inputMode="tel"
          autoComplete="tel"
          value={ask.number}
          aria-describedby="wa-setup-number-hint"
          onChange={e => setAsk(a => ({ ...a, number: e.target.value }))}
        />
        <span id="wa-setup-number-hint" className="wa-setup__where">
          {T.askAlly.numberHint}
        </span>
      </div>
      <div className="wa-setup__field">
        <span className="wa-setup__label" id="wa-setup-when">
          {T.askAlly.when}
        </span>
        <div className="wa-setup__chips" role="group" aria-labelledby="wa-setup-when">
          {CALL_TIMES.map(key => (
            <Button
              key={key}
              type="button"
              variant={ButtonVariant.TEXT}
              className="wa-setup__chip"
              aria-pressed={ask.callTime === key}
              onClick={() => setAsk(a => ({ ...a, callTime: key }))}
            >
              {A.callTimes[key]}
            </Button>
          ))}
        </div>
      </div>
      <div className="wa-setup__field">
        <label htmlFor="wa-setup-note">{T.askAlly.note}</label>
        <textarea
          id="wa-setup-note"
          className="wa-setup__input"
          rows={2}
          value={ask.note}
          onChange={e => setAsk(a => ({ ...a, note: e.target.value }))}
        />
      </div>
      <h2 className="wa-setup__label" style={{ fontSize: 20, margin: "28px 0 12px" }}>
        {T.askAlly.nextTitle}
      </h2>
      <ol className="wa-setup__steps">
        {T.askAlly.next.map(s => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {sent && <div className="wa-setup__got">{T.askAlly.sent}</div>}
      {actions(
        primary(
          T.askAlly.action,
          () => void sendToAlly(),
          sending || !ask.callTime || digits(ask.number).length < 8,
        ),
      )}
    </>
  );

  const doIt = (reason: string) => {
    if (reason === "sign_up") return go("connect");
    if (reason === "test_message") return go("test");
    if (reason === "own_app_details") {
      setFieldIndex(0);
      return go("own");
    }
    if (reason === "own_gupshup_details") return go("gs-app");
    if (reason === "templates_none" || reason === "template_rejected") {
      onClose();
      navigate({ search: "?section=channels&part=templates" });
      return;
    }
    const link = META_LINKS[reason];
    if (link) window.open(link, "_blank", "noopener");
  };

  const renderChecklist = () => {
    if (!setup) return null;
    const c = T.checklist;
    const allyRoute = setup.route === "ask_ally";
    return (
      <>
        <p className="wa-setup__eyebrow">{c.eyebrow}</p>
        {heading(fill(c.title, { number: number ?? A.yourNumber }))}
        <p className="wa-setup__sub">{c.sub}</p>
        {allyRoute && setup.status !== "connected" && (
          <div className="wa-setup__explain" data-testid="wa-setup-ally-team">
            <p>{c.allyTeam}</p>
          </div>
        )}
        <ol className="wa-setup__check" data-testid="wa-setup-checklist">
          {STEP_KEYS.map(key => {
            const st = setup.steps[key];
            const reason = st.reason as keyof typeof c.reasons | undefined;
            // WA-G2's reasons (an own Gupshup account) are in its own texts.
            const own2 = WA_G2.checklist;
            const text =
              reason && reason in own2.reasons
                ? own2.reasons[reason as keyof typeof own2.reasons]
                : reason
                  ? c.reasons[reason]
                  : undefined;
            // "Ask Ally": the team line is said once, above; the rows show only state and time.
            const why =
              reason && reason !== "ally_team" && text
                ? fill(text, { detail: st.detail ?? "" })
                : null;
            const action =
              st.state === "needs_you" && reason && reason in own2.doIt
                ? own2.doIt[reason as keyof typeof own2.doIt]
                : st.state === "needs_you" && reason && reason in c.doIt
                  ? c.doIt[reason as keyof typeof c.doIt]
                  : null;
            return (
              <li key={key} className={`st-${st.state}`} data-testid={`wa-setup-step-${key}`}>
                <span className="wa-setup__icon" aria-hidden="true">
                  {ICON[st.state]}
                </span>
                <div>
                  <div className="wa-setup__row-label">{c.steps[key].label}</div>
                  {why && <div className="wa-setup__why">{why}</div>}
                  {st.state !== "done" && <div className="wa-setup__time">{c.steps[key].time}</div>}
                  {action && (
                    <div className="wa-setup__do">
                      <Button
                        type="button"
                        variant={ButtonVariant.TERTIARY}
                        className="wa-setup__tap"
                        onClick={() => doIt(reason as string)}
                      >
                        {action}
                      </Button>
                    </div>
                  )}
                </div>
                <span className="wa-setup__state">{c.states[st.state]}</span>
              </li>
            );
          })}
        </ol>
        {setup.status === "connected" &&
          actions(
            primary(T.common.next, () => go("done")),
            false,
          )}
        {isOpen(setup) && (
          <div style={{ marginTop: 24 }}>
            {confirmingCancel ? (
              <InlineConfirm
                question={c.cancelConfirm}
                confirmLabel={A.cancelStop}
                cancelLabel={A.cancelKeep}
                onConfirm={() => void stopSetup()}
                onCancel={() => setConfirmingCancel(false)}
              />
            ) : (
              <Button
                type="button"
                variant={ButtonVariant.TEXT}
                className="wa-setup__link wa-setup__link--quiet"
                onClick={() => setConfirmingCancel(true)}
              >
                {c.cancel}
              </Button>
            )}
          </div>
        )}
      </>
    );
  };

  const shareBlock = (label?: string) =>
    waLink && (
      <div className="wa-setup__share">
        <div ref={qrRef} className="wa-setup__qr" role="img" aria-label={waLink}>
          <Qr link={waLink} />
        </div>
        <div>
          {label ? (
            <>
              <div className="wa-setup__small">{label}</div>
              <div className="wa-setup__url">{waLink}</div>
            </>
          ) : (
            <div className="wa-setup__num">{number}</div>
          )}
        </div>
      </div>
    );

  const renderTest = () => {
    const connected = setup?.status === "connected";
    return (
      <>
        <p className="wa-setup__eyebrow">{T.test.eyebrow}</p>
        {heading(T.test.title)}
        <p className="wa-setup__sub">{T.test.sub}</p>
        {shareBlock()}
        {waLink && <p className="wa-setup__small">{T.test.scan}</p>}
        {connected ? (
          <div className="wa-setup__got" role="status">
            {T.test.got}
          </div>
        ) : (
          <>
            <p className="wa-setup__wait" role="status">
              {T.test.waiting}
            </p>
            <p className="wa-setup__small">
              {fill(T.test.notArriving, { number: number ?? A.yourNumber })}
            </p>
          </>
        )}
        {actions(connected ? primary(T.common.next, () => go("done")) : null)}
      </>
    );
  };

  const downloadQr = () => {
    const img = qrRef.current?.querySelector("img");
    if (!img) return;
    const a = document.createElement("a");
    a.href = img.src;
    a.download = "whatsapp-qr.png";
    a.click();
  };

  const renderDone = () => {
    const nameWaiting = setup ? setup.steps.display_name.state !== "done" : false;
    return (
      <>
        <p className="wa-setup__eyebrow">{T.done.eyebrow}</p>
        {heading(T.done.title)}
        <p className="wa-setup__sub">{fill(T.done.sub, { number: number ?? A.yourNumber })}</p>
        {shareBlock(T.done.link)}
        {waLink && (
          <div className="wa-setup__actions" style={{ marginTop: 12 }}>
            <Button
              type="button"
              variant={ButtonVariant.TERTIARY}
              className="wa-setup__tap"
              onClick={() => copy("link", waLink)}
            >
              {copied === "link" ? T.ownApp.copied : T.done.copyLink}
            </Button>
            <Button
              type="button"
              variant={ButtonVariant.TERTIARY}
              className="wa-setup__tap"
              onClick={downloadQr}
            >
              {T.done.downloadQr}
            </Button>
          </div>
        )}
        {nameWaiting && (
          <div className="wa-setup__explain">
            <p>{T.done.nameWaiting}</p>
          </div>
        )}
        {actions(primary(T.done.finish, onClose))}
      </>
    );
  };

  const ownFrame = {
    botId,
    go: (next: string, answers?: Record<string, unknown>) => go(next as Screen, answers),
    heading,
    actions,
    primary,
    setError,
    copy,
    copied,
    eyebrow: (text: string) => (screen ? counter(screen, text) : text),
  };
  const renderOwnGupshup = () =>
    isGupshupOwnScreen(screen) ? (
      <GupshupOwnSetupScreen
        screen={screen}
        frame={ownFrame}
        draft={gsDraft}
        setDraft={setGsDraft}
      />
    ) : null;

  const views: Record<Screen, () => React.ReactNode> = {
    start: renderStart,
    q1: renderQ1,
    q2: renderQ2,
    connect: renderConnect,
    own: renderOwn,
    webhook: renderWebhook,
    ask: renderAsk,
    "gs-app": renderOwnGupshup,
    "gs-key": renderOwnGupshup,
    "gs-found": renderOwnGupshup,
    "gs-current": renderOwnGupshup,
    "gs-paste": renderOwnGupshup,
    checklist: renderChecklist,
    test: renderTest,
    done: renderDone,
  };

  return (
    <div
      className="wa-setup ally-v2 ally-gb"
      data-testid="wa-setup"
      data-screen={screen ?? "loading"}
    >
      <header className="wa-setup__top">
        {screen && screen !== "start" && <span className="wa-setup__saved">{T.common.saved}</span>}
        <Button
          type="button"
          variant={ButtonVariant.TERTIARY}
          className="wa-setup__tap wa-setup__close"
          onClick={onClose}
        >
          {A.close}
        </Button>
      </header>
      <div className="wa-setup__progress" aria-hidden="true">
        <i style={{ width: `${screen ? PROGRESS[screen] : 0}%` }} />
      </div>
      <main className="wa-setup__stage">
        <div className="wa-setup__col" aria-live="polite">
          {isError ? (
            <div className="wa-setup__error">
              <p>{A.loadFailed}</p>
              <Button
                type="button"
                variant={ButtonVariant.TEXT}
                className="wa-setup__link"
                onClick={() => void refetch()}
              >
                {A.retry}
              </Button>
            </div>
          ) : !screen ? (
            <p className="wa-setup__small">{A.loading}</p>
          ) : (
            <section key={`${screen}-${fieldIndex}`} className="wa-setup__screen">
              {views[screen]()}
              {error && (
                <div className="wa-setup__error" role="alert">
                  {error}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
