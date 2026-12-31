import React, { useState } from "react";

import { Button, ChoiceInput, Input as DsInput } from "@ally-ui-mono/design-system";
import {
  useGetAccountLimitsQuery,
  useGetOwnKeyQuery,
  useGetUsageQuery,
  useRemoveOwnKeyMutation,
  useSaveOwnKeyMutation,
  useSetAccountLimitMutation,
  useSetFundingMutation,
  useSetOwnModelsMutation,
  useTestOwnKeyMutation,
} from "@api";
import type { AccountLimits, CapView, OwnKeyStatus, OwnKeyTest, UsageReport } from "@api";
import { useConfirm } from "@components/confirm-dialog";

import { saveAskingBelowSpend } from "./belowSpend";
import { BUDGET_COPY, CREDITS_COPY } from "./copy";
import { fromMicros, moneyMicros, parseDollars, shortDay } from "./format";
import {
  ACCOUNT_LIMITS_COPY as L,
  OWN_KEY_CARD_COPY as K,
  USAGE_COPY as U,
  USAGE_GROUP_LABELS,
} from "./walletCopy";
import { fill } from "../WhatsAppBot/shared";

type Note = { ok: boolean; text: string } | null;

const Card: React.FC<{ title: string; testId: string; children: React.ReactNode }> = ({
  title,
  testId,
  children,
}) => (
  <section className="ally-plan__card" data-testid={testId}>
    <h2>{title}</h2>
    {children}
  </section>
);

const serverMessage = (error: unknown): string => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  return typeof message === "string" && message ? message : BUDGET_COPY.failed;
};

const noteView = (n: Note, testId: string) =>
  n && (
    <p
      className={
        n.ok
          ? "ds-type-body-compact text-ds-muted"
          : "ally-error-gap ds-type-caption text-ds-danger"
      }
      role={n.ok ? "status" : "alert"}
      data-testid={testId}
    >
      {n.text}
    </p>
  );

/**
 * MESH2: the Credits page's Account limits, Usage and own-key cards, under the existing ones.
 * Each draws nothing while the wallet is off (404) or for someone who doesn't pay (403).
 */
export const WalletCards: React.FC = () => (
  <div className="ally-plan" data-testid="wallet-cards">
    <AccountLimitsCard />
    <UsageCard />
    <OwnKeyCard />
  </div>
);

// ── Account limits (S21–S26) ──

export const AccountLimitsCard: React.FC = () => {
  const { data, isError } = useGetAccountLimitsQuery();
  // Anything but the limits' own shape (an old server, a proxy page) draws nothing.
  if (isError || !data?.month || !data.quarter) return null;
  return <AccountLimitsBody key={JSON.stringify(data)} data={data} />;
};

const AccountLimitsBody: React.FC<{ data: AccountLimits }> = ({ data }) => (
  <Card title={L.title} testId="credits-account-limits">
    <p className="ds-type-body-compact text-ds-muted">{L.intro}</p>
    <LimitForm period="month" label={L.month} cap={data.month} />
    <LimitForm period="quarter" label={L.quarter} cap={data.quarter} />
    <p className="ds-type-body-compact text-ds-muted">{L.help}</p>
  </Card>
);

const LimitForm: React.FC<{ period: "month" | "quarter"; label: string; cap: CapView }> = ({
  period,
  label,
  cap,
}) => {
  const [save, { isLoading }] = useSetAccountLimitMutation();
  const start = fromMicros(cap.capMicros);
  const [value, setValue] = useState(start === null ? "" : String(start));
  const [note, setNote] = useState<Note>(null);
  const { confirm, dialog } = useConfirm();
  const id = `account-limit-${period}`;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const usd = parseDollars(value);
    if (Number.isNaN(usd)) return setNote({ ok: false, text: BUDGET_COPY.failed });
    setNote(null);
    try {
      // FX17 A4: below this period's spend, the server's sentence is shown and the builder asked.
      const saved = await saveAskingBelowSpend(
        acceptBelowSpend => save({ period, usd, acceptBelowSpend }).unwrap(),
        confirm,
      );
      if (saved) setNote({ ok: true, text: BUDGET_COPY.saved });
    } catch (error) {
      setNote({ ok: false, text: serverMessage(error) });
    }
  };

  return (
    <form onSubmit={submit} noValidate data-testid={id}>
      {dialog}
      <label className="ally-field__label ds-type-label" htmlFor={id + "-input"}>
        {label}
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <DsInput
          id={id + "-input"}
          inputMode="decimal"
          placeholder="$"
          value={value}
          onChange={e => setValue(e.target.value)}
        />
        <Button variant="secondary" type="submit" disabled={isLoading}>
          {K.save}
        </Button>
      </div>
      {cap.capMicros !== null && (
        <p className="ds-type-body-compact text-ds-muted" data-testid={`${id}-progress`}>
          {fill(L.progress, {
            used: moneyMicros(cap.usedMicros),
            cap: moneyMicros(cap.capMicros),
            period: L.periods[period],
          })}
        </p>
      )}
      {noteView(note, `${id}-note`)}
    </form>
  );
};

// ── Usage (S27–S30, G1–G8) ──

export const UsageCard: React.FC = () => {
  const { data, isError } = useGetUsageQuery();
  if (isError || !Array.isArray(data?.byGroup) || !Array.isArray(data?.byBot)) return null;
  return <UsageBody data={data} />;
};

export const UsageBody: React.FC<{ data: UsageReport }> = ({ data }) => {
  const groups = data.byGroup.filter(g => g.micros > 0);
  return (
    <Card title={U.title} testId="credits-usage">
      {data.totalMicros <= 0 ? (
        <p className="ds-type-body-compact text-ds-muted" data-testid="credits-usage-empty">
          {U.empty}
        </p>
      ) : (
        <>
          {data.biggest && (
            <p className="ds-type-body text-ds-ink-2" data-testid="credits-usage-biggest">
              {fill(U.biggest, {
                bot: data.biggest.name ?? CREDITS_COPY.spend.deleted,
                group: USAGE_GROUP_LABELS[data.biggest.group],
                amount: moneyMicros(data.biggest.micros),
              })}
            </p>
          )}
          <table
            className="ally-table"
            style={{ width: "100%" }}
            data-testid="credits-usage-groups"
          >
            <tbody>
              {groups.map(g => (
                <tr key={g.group}>
                  <td>{USAGE_GROUP_LABELS[g.group]}</td>
                  <td align="right">{moneyMicros(g.micros)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.ownKeyMicros > 0 && (
            <p className="ds-type-body-compact text-ds-muted" data-testid="credits-usage-own-key">
              {fill(U.ownKey, { amount: moneyMicros(data.ownKeyMicros) })}
            </p>
          )}
        </>
      )}
    </Card>
  );
};

// ── Your own OpenRouter key (S31–S40) ──

export const OwnKeyCard: React.FC = () => {
  const { data, isError } = useGetOwnKeyQuery();
  // Decision 2: hidden wherever the router is off.
  if (isError || !data || !data.available) return null;
  return <OwnKeyBody status={data} />;
};

const testNote = (test: OwnKeyTest): Note =>
  test.ok ? { ok: true, text: K.passed } : { ok: false, text: test.error ?? BUDGET_COPY.failed };

export const OwnKeyBody: React.FC<{ status: OwnKeyStatus }> = ({ status }) => {
  const [saveKey, { isLoading: saving }] = useSaveOwnKeyMutation();
  const [testKey, { isLoading: testing }] = useTestOwnKeyMutation();
  const [removeKey] = useRemoveOwnKeyMutation();
  const [setFunding] = useSetFundingMutation();
  const [setModels] = useSetOwnModelsMutation();
  const [pasted, setPasted] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [confirming, setConfirming] = useState(false);
  const [models, setModelsState] = useState<string[]>(status.allowlist ?? []);
  const [modelsNote, setModelsNote] = useState<Note>(null);

  const run = async (action: () => Promise<Note | void>) => {
    try {
      const result = await action();
      if (result) setNote(result);
    } catch (error) {
      setNote({ ok: false, text: serverMessage(error) });
    }
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!pasted.trim()) return;
    void run(async () => {
      const result = await saveKey({ apiKey: pasted.trim() }).unwrap();
      // The key leaves the page whatever the answer: it is never kept in the browser.
      setPasted("");
      return testNote(result.test);
    });
  };

  const pay = (mode: "ally_credits" | "own_key") =>
    run(async () => {
      setConfirming(false);
      await setFunding({ mode }).unwrap();
      return { ok: true, text: BUDGET_COPY.saved };
    });

  const saveModels = async () => {
    try {
      await setModels({ models: models.length ? models : null }).unwrap();
      setModelsNote({ ok: true, text: BUDGET_COPY.saved });
    } catch (error) {
      setModelsNote({ ok: false, text: serverMessage(error) });
    }
  };

  return (
    <Card title={K.title} testId="credits-own-key">
      <p className="ds-type-body-compact text-ds-muted">{K.intro}</p>
      {status.key?.failingSince && (
        <p
          className="ally-error-gap ds-type-caption text-ds-danger"
          role="alert"
          data-testid="own-key-failing"
        >
          {fill(K.failing, { date: shortDay(status.key.failingSince) })}
        </p>
      )}
      {status.key && (
        <p className="ds-type-body text-ds-ink-2" data-testid="own-key-saved">
          {fill(K.saved, { last4: status.key.last4, date: shortDay(status.key.setAt) })}
        </p>
      )}
      <form onSubmit={save} noValidate>
        <label className="ally-field__label ds-type-label" htmlFor="own-key-input">
          {K.field}
        </label>
        <DsInput
          id="own-key-input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={pasted}
          onChange={e => setPasted(e.target.value)}
          data-testid="own-key-input"
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          <Button
            variant="secondary"
            type="button"
            disabled={testing}
            onClick={() => run(async () => testNote((await testKey().unwrap()).test))}
            data-testid="own-key-test"
          >
            {K.test}
          </Button>
          <Button variant="secondary" type="submit" disabled={saving || !pasted.trim()}>
            {K.save}
          </Button>
          {status.key && (
            <Button
              variant="secondary"
              type="button"
              onClick={() =>
                run(async () => {
                  await removeKey().unwrap();
                  return { ok: true, text: BUDGET_COPY.saved };
                })
              }
              data-testid="own-key-remove"
            >
              {K.remove}
            </Button>
          )}
        </div>
      </form>

      <fieldset style={{ marginTop: 12 }} data-testid="own-key-pay-with">
        <legend className="ally-field__label ds-type-label">{K.payWith}</legend>
        <label style={{ display: "block" }}>
          <ChoiceInput
            type="radio"
            name="own-key-pay-with"
            checked={status.fundingMode === "ally_credits"}
            onChange={() => pay("ally_credits")}
            data-testid="own-key-pay-ally"
          />{" "}
          {K.payAlly}
        </label>
        <label style={{ display: "block" }}>
          <ChoiceInput
            type="radio"
            name="own-key-pay-with"
            checked={status.fundingMode === "own_key"}
            onChange={() => setConfirming(true)}
            data-testid="own-key-pay-own"
          />{" "}
          {K.payOwn}
        </label>
        {confirming && status.fundingMode !== "own_key" && (
          <div role="alertdialog" data-testid="own-key-confirm">
            <p className="ds-type-body text-ds-ink-2">{K.confirm}</p>
            <Button variant="primary" type="button" onClick={() => pay("own_key")}>
              {K.payOwn}
            </Button>{" "}
            <Button variant="secondary" type="button" onClick={() => setConfirming(false)}>
              {CREDITS_COPY.request.cancel}
            </Button>
          </div>
        )}
      </fieldset>
      {noteView(note, "own-key-note")}

      {status.key && (
        <fieldset style={{ marginTop: 12 }} data-testid="own-key-models">
          <legend className="ally-field__label ds-type-label">{K.models}</legend>
          {status.allyModels.map(model => (
            <label key={model} style={{ display: "block" }}>
              <ChoiceInput
                type="checkbox"
                checked={models.includes(model)}
                onChange={e =>
                  setModelsState(current =>
                    e.target.checked ? [...current, model] : current.filter(m => m !== model),
                  )
                }
              />{" "}
              {model}
            </label>
          ))}
          <Button variant="secondary" type="button" onClick={saveModels}>
            {K.save}
          </Button>
          {noteView(modelsNote, "own-key-models-note")}
        </fieldset>
      )}
    </Card>
  );
};
