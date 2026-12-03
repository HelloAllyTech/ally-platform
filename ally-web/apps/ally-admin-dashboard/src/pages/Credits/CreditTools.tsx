import React, { useState } from "react";

import {
  useLazyGetGrantReversibleQuery,
  useResumeAccountMutation,
  useReverseGrantMutation,
  useSetCreditRenewalMutation,
  useStopCreditRenewalMutation,
  useSuspendAccountMutation,
} from "@api";
import type { CreditRenewal } from "@api";

import { CREDIT_TOOLS_COPY as T } from "./copy";
import { money, parseDollars } from "./format";
import { Card, buttonClass, errorText, inputClass } from "./staffUi";

type Message = { ok: boolean; text: string } | null;

const Note: React.FC<{ message: Message; testId: string }> = ({ message, testId }) =>
  message ? (
    <p
      role={message.ok ? "status" : "alert"}
      className={message.ok ? "text-sm" : "text-sm text-red-700"}
      data-testid={testId}
    >
      {message.text}
    </p>
  ) : null;

/**
 * FX2 D3: suspend or resume a builder's account. Suspending stops every spend: building, testing
 * and customers' replies (who then see the notice with crisis information; the crisis check still
 * runs). A note and a confirmation each time; in the history with who and when.
 */
export const AccountStatusCard: React.FC<{ accountId: string; status: string }> = ({
  accountId,
  status,
}) => {
  const [suspend, { isLoading: suspending }] = useSuspendAccountMutation();
  const [resume, { isLoading: resuming }] = useResumeAccountMutation();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const suspended = status === "suspended";

  const act = async () => {
    if (!note.trim()) return setMessage({ ok: false, text: T.needNote });
    if (!window.confirm(suspended ? T.status.confirmResume : T.status.confirmSuspend)) return;
    try {
      await (suspended ? resume : suspend)({ accountId, note: note.trim() }).unwrap();
      setNote("");
      setMessage({ ok: true, text: suspended ? T.status.resumed : T.status.suspended });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, T.failed) });
    }
  };

  return (
    <Card title={T.status.title} testId="staff-account-status">
      <p className="text-sm" data-testid="staff-account-state" data-status={status}>
        {suspended ? T.status.isSuspended : T.status.isActive}
      </p>
      <label className="block text-sm">
        {T.note}
        <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <button
        type="button"
        className={buttonClass}
        disabled={suspending || resuming}
        onClick={act}
        data-testid={suspended ? "staff-account-resume" : "staff-account-suspend"}
      >
        {suspended ? T.status.resume : T.status.suspend}
      </button>
      <Note message={message} testId="staff-account-status-message" />
    </Card>
  );
};

/**
 * FX2 D3: the monthly renewal. On its day each month the free balance is topped back up to the
 * amount (set-aside budgets are untouched); shorter months renew on their last day.
 */
export const RenewalCard: React.FC<{ accountId: string; renewal?: CreditRenewal | null }> = ({
  accountId,
  renewal,
}) => {
  const [save, { isLoading: saving }] = useSetCreditRenewalMutation();
  const [stop, { isLoading: stopping }] = useStopCreditRenewalMutation();
  const active = Boolean(renewal?.active);
  const [amount, setAmount] = useState(active ? String(renewal!.topUpToUsd) : "");
  const [day, setDay] = useState(active ? String(renewal!.dayOfMonth) : "1");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<Message>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = parseDollars(amount);
    if (value === null || Number.isNaN(value) || value <= 0)
      return setMessage({ ok: false, text: T.renewal.needAmount });
    const dayOfMonth = Number(day);
    if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)
      return setMessage({ ok: false, text: T.renewal.needDay });
    if (!note.trim()) return setMessage({ ok: false, text: T.needNote });
    if (!window.confirm(T.renewal.confirm(money(value), dayOfMonth))) return;
    try {
      const saved = await save({
        accountId,
        topUpToUsd: value,
        dayOfMonth,
        note: note.trim(),
      }).unwrap();
      setNote("");
      setMessage({ ok: true, text: T.renewal.saved(saved.nextRunOn ?? "") });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, T.failed) });
    }
  };

  const stopNow = async () => {
    if (!note.trim()) return setMessage({ ok: false, text: T.needNote });
    if (!window.confirm(T.renewal.confirmStop)) return;
    try {
      await stop({ accountId, note: note.trim() }).unwrap();
      setNote("");
      setMessage({ ok: true, text: T.renewal.stopped });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, T.failed) });
    }
  };

  return (
    <Card title={T.renewal.title} testId="staff-renewal">
      <p className="text-sm" data-testid="staff-renewal-state">
        {active
          ? T.renewal.running(
              money(renewal!.topUpToUsd),
              renewal!.dayOfMonth,
              renewal!.nextRunOn ?? "",
            )
          : T.renewal.none}
      </p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block text-sm">
          {T.renewal.amount}
          <input
            className={inputClass}
            inputMode="decimal"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
          <span className="text-xs text-typography-600">{T.renewal.amountHint}</span>
        </label>
        <label className="block text-sm">
          {T.renewal.day}
          <input
            className={inputClass}
            inputMode="numeric"
            value={day}
            onChange={e => setDay(e.target.value)}
          />
          <span className="text-xs text-typography-600">{T.renewal.dayHint}</span>
        </label>
        <label className="block text-sm">
          {T.note}
          <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass} disabled={saving}>
            {active ? T.renewal.update : T.renewal.start}
          </button>
          {active && (
            <button
              type="button"
              className="rounded-md border border-border-light px-4 py-2 text-sm"
              disabled={stopping}
              onClick={stopNow}
            >
              {T.renewal.stop}
            </button>
          )}
        </div>
      </form>
      <Note message={message} testId="staff-renewal-message" />
    </Card>
  );
};

/**
 * FX2 D3: reverse one grant. Shows what it would take back first (its unused part, never more than
 * the free balance), then asks for a note and a confirmation.
 */
export const ReverseGrantAction: React.FC<{ grantId: string }> = ({ grantId }) => {
  const [check, { data: quote, isFetching }] = useLazyGetGrantReversibleQuery();
  const [reverse, { isLoading }] = useReverseGrantMutation();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [ownerNote, setOwnerNote] = useState("");
  const [message, setMessage] = useState<Message>(null);

  const start = async () => {
    setOpen(true);
    setMessage(null);
    await check(grantId);
  };
  const submit = async () => {
    if (!note.trim()) return setMessage({ ok: false, text: T.needNote });
    if (!quote || quote.reversibleUsd <= 0)
      return setMessage({ ok: false, text: T.reverse.nothing });
    if (!window.confirm(T.reverse.confirm(money(quote.reversibleUsd)))) return;
    try {
      await reverse({
        grantId,
        note: note.trim(),
        ownerNote: ownerNote.trim() || undefined,
      }).unwrap();
      setOpen(false);
      setMessage({ ok: true, text: T.reverse.done(money(quote.reversibleUsd)) });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, T.failed) });
    }
  };

  if (!open)
    return (
      <>
        <button
          type="button"
          className="text-sm underline"
          onClick={start}
          data-testid="staff-reverse"
        >
          {T.reverse.action}
        </button>
        <Note message={message} testId="staff-reverse-message" />
      </>
    );
  return (
    <div className="space-y-2" data-testid="staff-reverse-form">
      <p className="text-sm">
        {isFetching || !quote
          ? T.reverse.checking
          : T.reverse.quote(
              money(quote.reversibleUsd),
              money(quote.leftUsd),
              money(quote.freeBalanceUsd),
            )}
      </p>
      <input
        className={inputClass}
        placeholder={T.note}
        aria-label={T.note}
        value={note}
        onChange={e => setNote(e.target.value)}
      />
      <input
        className={inputClass}
        placeholder={T.ownerNote}
        aria-label={T.ownerNote}
        value={ownerNote}
        onChange={e => setOwnerNote(e.target.value)}
      />
      <div className="flex gap-2">
        <button type="button" className={buttonClass} disabled={isLoading} onClick={submit}>
          {T.reverse.submit}
        </button>
        <button type="button" className="text-sm underline" onClick={() => setOpen(false)}>
          {T.cancel}
        </button>
      </div>
      <Note message={message} testId="staff-reverse-message" />
    </div>
  );
};
