import React, { useState } from "react";

import {
  useCheckGupshupOwnMutation,
  useConnectGupshupOwnMutation,
  useGetGupshupOwnWebhooksQuery,
  useRemoveGupshupOwnWebhookMutation,
  useReplaceGupshupKeyMutation,
} from "@api";
import type { GupshupOwnAuthKind, GupshupOwnFound } from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input/Input";
import { ButtonVariant } from "@components/types";

import { fill } from "../../copy";
import { WA_G, WA_G_ADDED } from "../../copy/waG";
import { WA_G2, WA_G2_ADDED } from "../../copy/waG2";
import { InlineConfirm } from "../../ui/List";

const T = WA_G2;
const A = WA_G2_ADDED.screens;

/** WA-G2: the screens of "I already use Gupshup", in order. */
export const GUPSHUP_OWN_SCREENS = [
  "gs-app",
  "gs-key",
  "gs-found",
  "gs-current",
  "gs-paste",
] as const;
export type GupshupOwnScreen = (typeof GUPSHUP_OWN_SCREENS)[number];

/**
 * What the owner typed and what Gupshup answered, kept by the setup across these screens. The key
 * or secret lives only here, in memory, until "Check with Gupshup" sends it; it is cleared then.
 */
export interface GupshupOwnDraft {
  appId: string;
  kind: GupshupOwnAuthKind;
  value: string;
  expiresOn: string;
  found: GupshupOwnFound | null;
  callbackUrl: string | null;
  confirmed: boolean;
}

export const emptyGupshupOwnDraft = (): GupshupOwnDraft => ({
  appId: "",
  kind: "customer_secret",
  value: "",
  expiresOn: "",
  found: null,
  callbackUrl: null,
  confirmed: false,
});

const errorCode = (err: unknown): string | null => {
  const data = (err as { data?: { errorCode?: unknown } })?.data;
  return typeof data?.errorCode === "string" ? data.errorCode : null;
};

/** The screen's words for an ally-be error code; never Gupshup's own. */
export function gupshupOwnError(err: unknown, fallback: string): string {
  const code = errorCode(err);
  if (code === "gupshup_own_expiry_past") return A.expiryPast;
  if (code && code in T.errors) return T.errors[code as keyof typeof T.errors];
  return fallback;
}

/** The parts of the setup screen these screens use, so they look and move like the rest. */
export interface SetupFrame {
  botId: string;
  go: (next: string, answers?: Record<string, unknown>) => void;
  heading: (text: string) => React.ReactNode;
  actions: (primary: React.ReactNode, withBack?: boolean) => React.ReactNode;
  primary: (label: string, onClick: () => void, disabled?: boolean) => React.ReactNode;
  setError: (message: string | null) => void;
  copy: (id: string, value: string) => void;
  copied: string | null;
  /** "Your Gupshup account · Step 3 of 3". */
  eyebrow: (text: string) => string;
}

/** Customer Secret or API key, with the field (and the expiry date for a secret). */
export const CredentialFields: React.FC<{
  draft: Pick<GupshupOwnDraft, "kind" | "value" | "expiresOn">;
  onChange: (patch: Partial<GupshupOwnDraft>) => void;
  idPrefix: string;
  showBodies?: boolean;
}> = ({ draft, onChange, idPrefix, showBodies = true }) => {
  const secret = draft.kind === "customer_secret";
  return (
    <>
      <div className="wa-setup__opts" role="group" aria-label={T.key.title}>
        {(["customer_secret", "api_key"] as const).map(kind => (
          <Button
            key={kind}
            type="button"
            variant={ButtonVariant.TEXT}
            className="wa-setup__opt"
            aria-pressed={draft.kind === kind}
            data-testid={`wa-setup-gs-kind-${kind}`}
            onClick={() => onChange({ kind })}
          >
            <span className="wa-setup__opt-title">{T.key.options[kind].title}</span>
            {showBodies && <span className="wa-setup__opt-body">{T.key.options[kind].body}</span>}
          </Button>
        ))}
      </div>
      {secret && (
        <div className="wa-setup__explain" data-testid="wa-setup-gs-secret-shared">
          <p>{T.key.secretShared}</p>
        </div>
      )}
      <div className="wa-setup__field" style={{ marginTop: 20 }}>
        <label htmlFor={`${idPrefix}-value`}>
          {secret ? T.key.secretLabel : T.key.apiKeyLabel}
        </label>
        <Input
          id={`${idPrefix}-value`}
          className="wa-setup__input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={draft.value}
          onChange={e => onChange({ value: e.target.value })}
        />
      </div>
      {secret && (
        <div className="wa-setup__field">
          <label htmlFor={`${idPrefix}-expires`}>{T.key.expiresLabel}</label>
          <Input
            id={`${idPrefix}-expires`}
            className="wa-setup__input"
            type="date"
            value={draft.expiresOn}
            aria-describedby={`${idPrefix}-expires-where`}
            onChange={e => onChange({ expiresOn: e.target.value })}
          />
          <span id={`${idPrefix}-expires-where`} className="wa-setup__where">
            {T.key.expiresWhere}
          </span>
        </div>
      )}
      <p className="wa-setup__small">{T.key.safe}</p>
    </>
  );
};

const credentialReady = (d: Pick<GupshupOwnDraft, "kind" | "value" | "expiresOn">) =>
  d.value.trim().length >= 6 && (d.kind !== "customer_secret" || Boolean(d.expiresOn));

/**
 * WA-G2: one screen of "I already use Gupshup" (TEXTS-WA-G2.md). The app id, then the key or
 * Customer Secret (checked with Gupshup before anything is kept), "Is this the right number?",
 * what else gets this number's messages (§3), and, only when Gupshup won't let Ally add its
 * webhook, the address to paste into Gupshup.
 */
export const GupshupOwnSetupScreen: React.FC<{
  screen: GupshupOwnScreen;
  frame: SetupFrame;
  draft: GupshupOwnDraft;
  setDraft: React.Dispatch<React.SetStateAction<GupshupOwnDraft>>;
}> = ({ screen, frame, draft, setDraft }) => {
  const [check, { isLoading: checking }] = useCheckGupshupOwnMutation();
  const [connect, { isLoading: connecting }] = useConnectGupshupOwnMutation();
  const [remove] = useRemoveGupshupOwnWebhookMutation();
  const [removing, setRemoving] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const webhooks = useGetGupshupOwnWebhooksQuery(frame.botId, { skip: screen !== "gs-current" });
  const patch = (p: Partial<GupshupOwnDraft>) => setDraft(d => ({ ...d, ...p }));

  const runCheck = async () => {
    frame.setError(null);
    try {
      const result = await check({
        id: frame.botId,
        appId: draft.appId.trim(),
        kind: draft.kind,
        value: draft.value.trim(),
        ...(draft.kind === "customer_secret" ? { expiresOn: draft.expiresOn } : {}),
      }).unwrap();
      // Sent once; never kept in the page afterwards.
      patch({ value: "", found: result.found });
      frame.go("gs-found");
    } catch (err) {
      frame.setError(gupshupOwnError(err, T.errors.gupshup_own_unreachable));
    }
  };

  const runRemove = async (subscriptionId: string) => {
    setRemoving(null);
    try {
      await remove({ id: frame.botId, subscriptionId, confirm: true }).unwrap();
      setRemoved(true);
      void webhooks.refetch();
    } catch {
      frame.setError(A.removeFailed);
    }
  };

  const runConnect = async () => {
    frame.setError(null);
    try {
      const result = await connect({ id: frame.botId, otherSystemOff: true }).unwrap();
      if (result.mode === "manual") {
        patch({ callbackUrl: result.callbackUrl });
        frame.go("gs-paste");
      } else {
        frame.go("checklist");
      }
    } catch (err) {
      frame.setError(gupshupOwnError(err, T.errors.gupshup_own_unreachable));
    }
  };

  if (screen === "gs-app") {
    return (
      <>
        <p className="wa-setup__eyebrow">{frame.eyebrow(T.app.eyebrow)}</p>
        {frame.heading(T.app.title)}
        <div className="wa-setup__field">
          <label htmlFor="wa-setup-gs-app">{T.app.label}</label>
          <Input
            id="wa-setup-gs-app"
            className="wa-setup__input"
            autoComplete="off"
            spellCheck={false}
            value={draft.appId}
            aria-describedby="wa-setup-gs-app-where"
            onChange={e => patch({ appId: e.target.value })}
          />
          <span id="wa-setup-gs-app-where" className="wa-setup__where">
            {T.app.where}
          </span>
        </div>
        {frame.actions(
          frame.primary(WA_G.common.next, () => frame.go("gs-key"), draft.appId.trim().length < 8),
        )}
      </>
    );
  }

  if (screen === "gs-key") {
    return (
      <>
        <p className="wa-setup__eyebrow">{frame.eyebrow(T.key.eyebrow)}</p>
        {frame.heading(T.key.title)}
        <p className="wa-setup__sub">{T.key.sub}</p>
        <CredentialFields draft={draft} onChange={patch} idPrefix="wa-setup-gs" />
        {checking && <p className="wa-setup__wait">{T.key.checking}</p>}
        {frame.actions(
          frame.primary(
            checking ? T.key.checking : T.key.check,
            () => void runCheck(),
            checking || !credentialReady(draft),
          ),
        )}
      </>
    );
  }

  if (screen === "gs-found") {
    const f = draft.found;
    const row = (label: string, value: string | null | undefined) => (
      <div className="wa-setup__field">
        <span className="wa-setup__label">{label}</span>
        <div>{value || T.found.unknown}</div>
      </div>
    );
    return (
      <>
        <p className="wa-setup__eyebrow">{frame.eyebrow(T.found.eyebrow)}</p>
        {frame.heading(T.found.title)}
        <p className="wa-setup__sub">{T.found.sub}</p>
        <div className="wa-setup__explain" data-testid="wa-setup-gs-found">
          {row(T.found.number, f?.number)}
          {row(T.found.name, f?.name)}
          {row(T.found.business, f?.business)}
        </div>
        {frame.actions(frame.primary(T.found.yes, () => frame.go("gs-current")))}
        <p>
          <Button
            type="button"
            variant={ButtonVariant.TEXT}
            className="wa-setup__link wa-setup__link--quiet"
            onClick={() => {
              patch({ appId: "", found: null });
              frame.go("gs-app");
            }}
          >
            {T.found.no}
          </Button>
        </p>
      </>
    );
  }

  if (screen === "gs-current") {
    const others = webhooks.data?.others;
    const unknown = webhooks.isError || others === null;
    return (
      <>
        <p className="wa-setup__eyebrow">{frame.eyebrow(T.current.eyebrow)}</p>
        {frame.heading(T.current.title)}
        <p className="wa-setup__sub">{T.current.sub}</p>
        {webhooks.isLoading ? (
          <p className="wa-setup__small">{WA_G_ADDED.screens.loading}</p>
        ) : unknown ? (
          <div className="wa-setup__explain wa-setup__explain--warn">
            <p>{T.current.unknown}</p>
          </div>
        ) : others && others.length ? (
          <>
            <p className="wa-setup__label">{T.current.listTitle}</p>
            <ul className="wa-setup__check" data-testid="wa-setup-gs-others">
              {others.map(o => (
                <li key={o.id} className="st-not_yet">
                  <span className="wa-setup__hook" aria-hidden="true">
                    ↗
                  </span>
                  <div className="wa-setup__row-label">{o.place}</div>
                  {removing === o.id ? (
                    <InlineConfirm
                      question={fill(T.current.removeConfirm, { place: o.place })}
                      confirmLabel={T.current.remove}
                      cancelLabel={WA_G.common.back}
                      onConfirm={() => void runRemove(o.id)}
                      onCancel={() => setRemoving(null)}
                    />
                  ) : (
                    <Button
                      type="button"
                      variant={ButtonVariant.TERTIARY}
                      className="wa-setup__tap"
                      onClick={() => setRemoving(o.id)}
                    >
                      {T.current.remove}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="wa-setup__got" role="status">
            {removed ? T.current.removed : T.current.none}
          </div>
        )}
        <label className="wa-setup__confirm">
          <Input
            type="checkbox"
            checked={draft.confirmed}
            data-testid="wa-setup-gs-confirm"
            onChange={e => patch({ confirmed: e.target.checked })}
          />
          <span>{T.current.confirm}</span>
        </label>
        <p className="wa-setup__small">{unknown ? T.current.blockedUnknown : T.current.blocked}</p>
        {connecting && <p className="wa-setup__wait">{T.current.connecting}</p>}
        {frame.actions(
          frame.primary(T.current.action, () => void runConnect(), !draft.confirmed || connecting),
        )}
      </>
    );
  }

  // gs-paste: Gupshup wouldn't let Ally add its webhook; the owner pastes it.
  const url = draft.callbackUrl ?? "";
  return (
    <>
      <p className="wa-setup__eyebrow">{frame.eyebrow(T.paste.eyebrow)}</p>
      {frame.heading(T.paste.title)}
      <p className="wa-setup__sub">{T.paste.sub}</p>
      <div className="wa-setup__field">
        <span className="wa-setup__label" id="wa-setup-gs-url">
          {T.paste.label}
        </span>
        <div className="wa-setup__copy">
          <code aria-labelledby="wa-setup-gs-url">{url}</code>
          <Button
            type="button"
            variant={ButtonVariant.TERTIARY}
            className="wa-setup__tap"
            onClick={() => frame.copy("gs-url", url)}
          >
            {frame.copied === "gs-url" ? WA_G.ownApp.copied : WA_G.ownApp.copy}
          </Button>
        </div>
      </div>
      <p className="wa-setup__small">{T.paste.private}</p>
      {frame.actions(frame.primary(T.paste.done, () => frame.go("checklist")))}
    </>
  );
};

/**
 * WA-G2: replace the key or Customer Secret of a number on the organisation's own Gupshup account
 * (Share → WhatsApp), with the expiry warning above it. Checked with Gupshup first.
 */
export const ReplaceGupshupKey: React.FC<{
  numberId: string;
  onDone: () => void;
}> = ({ numberId, onDone }) => {
  const [replace, { isLoading }] = useReplaceGupshupKeyMutation();
  const [draft, setDraft] = useState({
    kind: "customer_secret" as GupshupOwnAuthKind,
    value: "",
    expiresOn: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async () => {
    setError(null);
    try {
      await replace({
        numberId,
        kind: draft.kind,
        value: draft.value.trim(),
        ...(draft.kind === "customer_secret" ? { expiresOn: draft.expiresOn } : {}),
      }).unwrap();
      setDraft(d => ({ ...d, value: "" }));
      setDone(true);
      onDone();
    } catch (err) {
      setError(gupshupOwnError(err, A.replaceFailed));
    }
  };
  return (
    <div className="wa-setup ally-v2 ally-gb wa-setup--inline" data-testid="wa-replace-gupshup-key">
      <h4 className="ally-home__subhead">{T.replace.title}</h4>
      <p className="wa-setup__small">
        {T.replace.sub} {T.replace.allNumbers}
      </p>
      <CredentialFields
        draft={draft}
        onChange={p => setDraft(d => ({ ...d, ...p }))}
        idPrefix={`wa-replace-${numberId}`}
        showBodies={false}
      />
      {done && (
        <div className="wa-setup__got" role="status">
          {T.replace.done}
        </div>
      )}
      {error && (
        <div className="wa-setup__error" role="alert">
          {error}
        </div>
      )}
      <div className="wa-setup__actions">
        <span className="wa-setup__spacer" />
        <Button
          type="button"
          variant={ButtonVariant.PRIMARY}
          className="wa-setup__tap"
          disabled={isLoading || !credentialReady(draft)}
          onClick={() => void submit()}
        >
          {isLoading ? T.key.checking : T.key.check}
        </Button>
      </div>
    </div>
  );
};

/** WA-G2: the warning for a Customer Secret within 14 days of expiring, or past it. */
export function gupshupSecretWarning(
  expiresAt: string | null | undefined,
  now = new Date(),
): string | null {
  if (!expiresAt) return null;
  const at = new Date(expiresAt);
  if (Number.isNaN(at.getTime())) return null;
  if (at <= now) return T.replace.expired;
  if (at.getTime() - now.getTime() > 14 * 24 * 60 * 60 * 1000) return null;
  return fill(T.replace.expiring, {
    // The date the owner typed (kept as the end of that day, UTC), not shifted by their clock.
    date: at.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }),
  });
}
