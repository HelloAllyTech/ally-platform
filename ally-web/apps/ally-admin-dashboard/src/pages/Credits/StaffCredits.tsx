import React, { useMemo, useState } from "react";

import {
  useGetCreditAccountQuery,
  useGetCreditAccountsQuery,
  useGrantCreditsMutation,
  useRunCreditsCutoverMutation,
  useTransferChatbotBudgetMutation,
} from "@api";
import type { CreditAccountRow, CutoverReport } from "@api";
import { useConfirm } from "@components/confirm-dialog";

import { CREDIT_TOOLS_COPY as T, STAFF_CREDITS_COPY as C } from "./copy";
import { AccountStatusCard, RenewalCard, ReverseGrantAction } from "./CreditTools";
import { groupDecimals, money, moneyAt, parseDollars } from "./format";
import { GrantHistory, SpendCharts } from "./MyCredits";
import { Card, buttonClass, errorText, inputClass } from "./staffUi";

export const GrantForm: React.FC<{ accountId: string; ownerUserId?: number }> = ({ accountId }) => {
  const [grant, { isLoading }] = useGrantCreditsMutation();
  const [kind, setKind] = useState<"grant" | "adjustment">("grant");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [ownerNote, setOwnerNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const g = C.grant;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = parseDollars(amount);
    if (value === null || Number.isNaN(value)) return setMessage({ ok: false, text: g.needAmount });
    if (kind === "grant" && value <= 0) return setMessage({ ok: false, text: g.negativeGrant });
    if (!note.trim()) return setMessage({ ok: false, text: g.needNote });
    try {
      await grant({
        accountId,
        amountUsd: value,
        kind,
        note: note.trim(),
        ownerNote: ownerNote.trim() || undefined,
      }).unwrap();
      setAmount("");
      setNote("");
      setOwnerNote("");
      setMessage({ ok: true, text: g.done });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, g.failed) });
    }
  };

  return (
    <Card title={g.title} testId="staff-grant">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block text-sm">
          {g.kind}
          <select
            className={inputClass}
            value={kind}
            onChange={e => setKind(e.target.value as "grant" | "adjustment")}
          >
            <option value="grant">{g.grant}</option>
            <option value="adjustment">{g.adjustment}</option>
          </select>
        </label>
        <label className="block text-sm">
          {g.amount}
          <input
            className={inputClass}
            inputMode="decimal"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
          <span className="text-xs text-typography-600">{g.amountHint}</span>
        </label>
        <label className="block text-sm">
          {g.note}
          <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <label className="block text-sm">
          {T.ownerNote}
          <input
            className={inputClass}
            value={ownerNote}
            onChange={e => setOwnerNote(e.target.value)}
            data-testid="staff-grant-owner-note"
          />
          <span className="text-xs text-typography-600">{T.ownerNoteHint}</span>
        </label>
        <button type="submit" className={buttonClass} disabled={isLoading}>
          {g.action}
        </button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={message.ok ? "text-sm" : "text-sm text-red-700"}
            data-testid="staff-grant-message"
          >
            {message.text}
          </p>
        )}
      </form>
    </Card>
  );
};

/**
 * Grant to someone with no account yet (nobody has one until they build a chatbot or are
 * granted credits): by the email they sign in with. ally-be finds the login, creates the
 * account and grants; the page then opens their ledger.
 */
export const NewPersonGrant: React.FC<{ onGranted: (accountId: string) => void }> = ({
  onGranted,
}) => {
  const [grant, { isLoading }] = useGrantCreditsMutation();
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const n = C.newPerson;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = parseDollars(amount);
    if (!email.trim()) return setError(n.needEmail);
    if (value === null || Number.isNaN(value) || value <= 0) return setError(n.needAmount);
    if (!note.trim()) return setError(n.needNote);
    try {
      const account = await grant({
        email: email.trim(),
        amountUsd: value,
        kind: "grant",
        note: note.trim(),
      }).unwrap();
      setError(null);
      if (account.accountId) onGranted(account.accountId);
    } catch (failure) {
      setError(errorText(failure, n.failed));
    }
  };

  return (
    <Card title={n.title} testId="staff-new-person">
      <p className="text-sm text-typography-600">{n.intro}</p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block text-sm">
          {n.email}
          <input
            className={inputClass}
            type="email"
            autoComplete="off"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          {n.amount}
          <input
            className={inputClass}
            inputMode="decimal"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          {n.note}
          <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <button type="submit" className={buttonClass} disabled={isLoading}>
          {n.action}
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-700" data-testid="staff-new-person-error">
            {error}
          </p>
        )}
      </form>
    </Card>
  );
};

export const TransferForm: React.FC<{ budgets: { chatbotId: string; name: string | null }[] }> = ({
  budgets,
}) => {
  const [transfer, { isLoading }] = useTransferChatbotBudgetMutation();
  const [chatbotId, setChatbotId] = useState(budgets[0]?.chatbotId ?? "");
  const [toUser, setToUser] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const t = C.transfer;
  if (budgets.length === 0) {
    return (
      <Card title={t.title} testId="staff-transfer">
        <p className="text-sm">{t.none}</p>
      </Card>
    );
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const userId = Number(toUser);
    if (!Number.isInteger(userId) || userId <= 0)
      return setMessage({ ok: false, text: t.needUser });
    try {
      await transfer({ chatbotId: chatbotId || budgets[0].chatbotId, toUserId: userId }).unwrap();
      setToUser("");
      setMessage({ ok: true, text: t.done });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t.failed) });
    }
  };
  return (
    <Card title={t.title} testId="staff-transfer">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block text-sm">
          {t.chatbot}
          <select
            className={inputClass}
            value={chatbotId || budgets[0].chatbotId}
            onChange={e => setChatbotId(e.target.value)}
          >
            {budgets.map(b => (
              <option key={b.chatbotId} value={b.chatbotId}>
                {b.name ?? b.chatbotId}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          {t.toUser}
          <input
            className={inputClass}
            inputMode="numeric"
            value={toUser}
            onChange={e => setToUser(e.target.value)}
          />
        </label>
        <button type="submit" className={buttonClass} disabled={isLoading}>
          {t.action}
        </button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={message.ok ? "text-sm" : "text-sm text-red-700"}
            data-testid="staff-transfer-message"
          >
            {message.text}
          </p>
        )}
      </form>
    </Card>
  );
};

export const CutoverReportView: React.FC<{ report: CutoverReport }> = ({ report }) => {
  const r = C.cutover.report;
  return (
    <div className="space-y-1 text-sm" data-testid="staff-cutover-report">
      <p className="font-medium">{report.dryRun ? r.dryTitle : r.doneTitle}</p>
      <p>
        {r.credits}: {money(report.startingCreditsUsd)} · {r.budget}:{" "}
        {money(report.startingBudgetUsd)}
      </p>
      <p>
        {r.builders}: {report.totals.buildersGranted} · {r.budgets}: {report.totals.budgetsSet} ·{" "}
        {r.skipped}: {report.totals.skipped} · {r.total}: {money(report.totals.grantedUsd)}
      </p>
      {report.budgets
        .filter(b => b.outcome === "skipped")
        .map(b => (
          <p key={b.chatbotId} className="text-xs text-typography-600">
            {b.chatbotId}: {b.reason ?? "skipped"}
          </p>
        ))}
    </div>
  );
};

export const CutoverCard: React.FC = () => {
  const [run, { isLoading }] = useRunCreditsCutoverMutation();
  const [report, setReport] = useState<CutoverReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = C.cutover;
  const { confirm, dialog } = useConfirm();
  const go = async (dryRun: boolean) => {
    // FX17 A: the real run repeats the dry run's count and token, after the shared dialog.
    const plan = report?.dryRun ? report.confirm : undefined;
    if (!dryRun) {
      if (!plan || !report) return;
      const ok = await confirm({
        title: t.run,
        consequence: `${t.confirm} ${t.report.builders}: ${report.totals.buildersGranted} · ${t.report.budgets}: ${report.totals.budgetsSet}.`,
        confirmLabel: t.run,
        irreversible: true,
      });
      if (!ok) return;
    }
    setError(null);
    try {
      setReport(
        await run(
          dryRun ? { dryRun } : { dryRun, confirm: plan!.count, confirmToken: plan!.token },
        ).unwrap(),
      );
    } catch (e) {
      setError(errorText(e, t.failed));
    }
  };
  return (
    <Card title={t.title} testId="staff-cutover">
      {dialog}
      <p className="text-sm">{t.body}</p>
      <div className="flex gap-3">
        <button type="button" className={buttonClass} disabled={isLoading} onClick={() => go(true)}>
          {t.dry}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={isLoading || !report?.dryRun || !report.confirm}
          onClick={() => go(false)}
        >
          {t.run}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {report && <CutoverReportView report={report} />}
    </Card>
  );
};

/**
 * FX21 TA-28: the ledger's account figures, labelled, at one set of decimals. Held shows only
 * when something is held.
 */
export const ledgerFigures = (data: {
  grantedUsd: number;
  setAsideUsd: number;
  builderSpentUsd: number;
  reservedUsd: number;
  freeBalanceUsd: number;
}): Array<[string, string, string]> => {
  const L = C.ledger.figures;
  const rows: Array<[string, string, number]> = [
    ["granted", L.granted, data.grantedUsd],
    ["set-aside", L.setAside, data.setAsideUsd],
    ["builder", L.builder, data.builderSpentUsd],
    ...(data.reservedUsd > 0
      ? [["held", L.held, data.reservedUsd] as [string, string, number]]
      : []),
    ["free", L.free, data.freeBalanceUsd],
  ];
  const d = groupDecimals(rows.map(r => r[2]));
  return rows.map(([key, label, n]) => [key, label, moneyAt(n, d)]);
};

const Ledger: React.FC<{ accountId: string; onBack: () => void }> = ({ accountId, onBack }) => {
  const { data, isLoading, isError } = useGetCreditAccountQuery(accountId);
  if (isLoading) return <p className="text-sm">…</p>;
  if (isError || !data)
    return (
      <p role="alert" className="text-sm text-red-700">
        {C.loadFailed}
      </p>
    );
  return (
    <div className="space-y-4" data-testid="staff-ledger">
      <button type="button" className="text-sm underline" onClick={onBack}>
        {C.ledger.back}
      </button>
      <Card title={C.ledger.title}>
        {/* FX21 TA-28: each figure with its label, at one set of decimals. "Used for building"
            (not all use) so granted − set aside − used − held = free balance. */}
        <p className="text-sm" data-testid="staff-ledger-figures">
          {ledgerFigures(data).map(([key, label, text], index) => (
            <React.Fragment key={key}>
              {index > 0 && " · "}
              {key === "free" ? (
                <strong data-testid="staff-ledger-free">
                  {label} {text}
                </strong>
              ) : (
                <span data-testid={`staff-ledger-${key}`}>
                  {label} {text}
                </span>
              )}
            </React.Fragment>
          ))}
        </p>
        <table className="w-full text-sm" data-testid="staff-ledger-budgets">
          <caption className="text-left font-medium">{C.ledger.budgets}</caption>
          <thead>
            <tr>
              <th align="left">{C.ledger.budgetColumns.chatbot}</th>
              <th align="right">{C.ledger.budgetColumns.setAside}</th>
              <th align="right">{C.ledger.budgetColumns.used}</th>
              <th align="right">{C.ledger.budgetColumns.left}</th>
            </tr>
          </thead>
          <tbody>
            {data.budgets.map(b => {
              const d = groupDecimals([b.setAsideUsd, b.spentUsd, b.remainingUsd]);
              return (
                <tr key={b.chatbotId}>
                  <td>{b.name ?? b.chatbotId}</td>
                  <td align="right">{moneyAt(b.setAsideUsd, d)}</td>
                  <td align="right">{moneyAt(b.spentUsd, d)}</td>
                  <td align="right">{moneyAt(b.remainingUsd, d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <SpendCharts view={data} testId="staff-ledger-spend" />
      <AccountStatusCard accountId={accountId} status={data.status} />
      <GrantHistory
        grants={data.grants}
        title={C.ledger.grants}
        action={g =>
          g.kind === "grant" || g.kind === "renewal" ? <ReverseGrantAction grantId={g.id} /> : null
        }
      />
      <GrantForm accountId={accountId} />
      <RenewalCard accountId={accountId} renewal={data.renewal} />
      <TransferForm budgets={data.budgets.filter(b => !b.archived)} />
    </div>
  );
};

const matches = (row: CreditAccountRow, q: string) =>
  !q || (row.name ?? "").toLowerCase().includes(q) || (row.email ?? "").toLowerCase().includes(q);

/** Ally admin -> Credits (`manage_costs`, checked by ally-be and by the route). */
export const StaffCredits: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { data, isLoading, isError } = useGetCreditAccountsQuery();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () => (data ?? []).filter(r => matches(r, query.trim().toLowerCase())),
    [data, query],
  );
  const a = C.accounts;
  return (
    <div className={embedded ? "space-y-4" : "p-4 md:p-6 space-y-4"} data-testid="staff-credits">
      {!embedded && (
        <header>
          <h1 className="text-2xl font-medium">{C.title}</h1>
          <p className="text-sm text-typography-600">{C.intro}</p>
        </header>
      )}
      {open ? (
        <Ledger accountId={open} onBack={() => setOpen(null)} />
      ) : (
        <>
          <Card title={a.title} testId="staff-accounts">
            <input
              className={inputClass}
              aria-label={a.search}
              placeholder={a.search}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {isLoading && <p className="text-sm">…</p>}
            {isError && (
              <p role="alert" className="text-sm text-red-700">
                {C.loadFailed}
              </p>
            )}
            {data && rows.length === 0 && <p className="text-sm">{a.none}</p>}
            {rows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th align="left">{a.columns.builder}</th>
                      <th align="left">{a.columns.status}</th>
                      <th align="right">{a.columns.granted}</th>
                      <th align="right">{a.columns.setAside}</th>
                      <th align="right">{a.columns.used}</th>
                      <th align="right">{a.columns.free}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.accountId} data-testid="staff-account-row">
                        <td>{r.name ?? r.email ?? `#${r.ownerUserId}`}</td>
                        <td>{r.status}</td>
                        <td align="right">{money(r.grantedUsd)}</td>
                        <td align="right">{money(r.setAsideUsd)}</td>
                        <td align="right">{money(r.builderSpentUsd)}</td>
                        <td align="right">{money(r.freeBalanceUsd)}</td>
                        <td>
                          <button
                            type="button"
                            className="underline"
                            onClick={() => setOpen(r.accountId)}
                          >
                            {a.open}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <NewPersonGrant onGranted={setOpen} />
          <CutoverCard />
        </>
      )}
    </div>
  );
};
