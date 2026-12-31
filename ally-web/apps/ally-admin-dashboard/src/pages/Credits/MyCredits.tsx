import React, { useMemo, useState } from "react";

import { Link } from "react-router-dom";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { ColumnChart, pointsFromRows } from "@ally-ui-mono/design-system/charts";
import { useGetMyCreditsQuery, useRequestCreditsMutation } from "@api";
import type { CreditAccountView, CreditBudgetLine, MyCredits as MyCreditsView } from "@api";
import { ROUTES } from "@constants";

import { CREDITS_COPY as C } from "./copy";
import { groupDecimals, money, moneyAt, shortDay } from "./format";
import { WalletCards } from "./WalletCards";
import { fill } from "../WhatsAppBot/shared";

import "../AssistantHome/ui/scale.css";
import "./credits.css";
import "../WhatsAppBot/list-page.css";

const Card: React.FC<{ title?: string; testId?: string; children: React.ReactNode }> = ({
  title,
  testId,
  children,
}) => (
  <section className="ally-plan__card" data-testid={testId}>
    {title && <h2>{title}</h2>}
    {children}
  </section>
);

const Figure: React.FC<{ label: string; value: string; hint?: string; testId: string }> = ({
  label,
  value,
  hint,
  testId,
}) => (
  <div data-testid={testId} style={{ minWidth: 140 }}>
    <p className="ds-type-body-compact text-ds-muted" style={{ margin: 0 }}>
      {label}
    </p>
    <p className="ally-display" style={{ margin: 0 }}>
      {value}
    </p>
    {hint && (
      <p className="ds-type-body-compact text-ds-muted" style={{ margin: 0 }}>
        {hint}
      </p>
    )}
  </div>
);

export const taskLabel = (task: string): string =>
  C.spend.tasks[task] ?? task.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());

/** UX3 (U21): each usage kind under one of four plain names. */
const KIND_GROUP: Record<string, keyof typeof C.spend.kinds> = {
  try_it: "testing",
  checkup: "testing",
  judge: "testing",
  setup: "setup",
  site_reading: "setup",
  document_reading: "setup",
  indexing: "setup",
  change_by_chat: "setup",
  instructions: "setup",
  customer_reply: "conversations",
  memory_check: "conversations",
  summary: "conversations",
  whatsapp: "conversations",
  voice_note: "conversations",
  crisis_check: "safety",
  crisis_check_blocked: "safety",
};

/** Spend by kind of work, by chatbot and by day. Dollars from the ledger; nothing per customer. */
export const SpendCharts: React.FC<{ view: CreditAccountView; testId?: string }> = ({
  view,
  testId = "credits-spend",
}) => {
  const byTask = useMemo(() => {
    // UX3 (U21): by what the work was for, in four plain names, when the server says it.
    if (view.spendByKind?.length) {
      const sums = new Map<string, number>();
      for (const r of view.spendByKind) {
        if (r.costUsd <= 0) continue;
        const group = C.spend.kinds[KIND_GROUP[r.kind] ?? "other"];
        sums.set(group, (sums.get(group) ?? 0) + r.costUsd);
      }
      return [...sums].map(([group, value]) => ({ group, value: Math.round(value * 100) / 100 }));
    }
    return view.spendByTask
      .filter(r => r.costUsd > 0)
      .map(r => ({ group: taskLabel(r.task), value: r.costUsd }));
  }, [view.spendByKind, view.spendByTask]);
  const byChatbot = useMemo(
    () =>
      view.spendByChatbot
        .filter(r => r.costUsd > 0)
        .map(r => ({
          group: r.name ?? (r.chatbotId ? C.spend.deleted : C.spend.other),
          value: r.costUsd,
        })),
    [view.spendByChatbot],
  );
  const byDay = useMemo(
    () =>
      view.spendByDay
        .filter(r => r.costUsd > 0)
        .map(r => ({ group: C.spend.axis, key: r.day.slice(5), value: r.costUsd })),
    [view.spendByDay],
  );
  const byDayPoints = useMemo(() => pointsFromRows(byDay), [byDay]);
  const byTaskPoints = useMemo(() => pointsFromRows(byTask), [byTask]);
  const byChatbotPoints = useMemo(() => pointsFromRows(byChatbot), [byChatbot]);
  const none = byTask.length === 0 && byChatbot.length === 0 && byDay.length === 0;
  return (
    <Card title={C.spend.title} testId={testId}>
      <p className="ds-type-body-compact text-ds-muted" data-testid="credits-ally-pays">
        {C.spend.allyPays}
      </p>
      {none ? (
        <p className="ds-type-body-compact text-ds-muted" data-testid="credits-spend-empty">
          {C.spend.empty}
        </p>
      ) : (
        <>
          {byTask.length > 0 && (
            <div data-testid="credits-spend-task">
              <h3 className="ds-type-body-compact text-ds-muted">{C.spend.byTask}</h3>
              <ColumnChart
                title={C.spend.byTask}
                hideTitle
                horizontal
                height={240}
                data={byTaskPoints}
                series={{ "": { label: C.spend.axis, tone: "accent" } }}
                yTitle={C.spend.axis}
              />
            </div>
          )}
          {byChatbot.length > 0 && (
            <div data-testid="credits-spend-chatbot">
              <h3 className="ds-type-body-compact text-ds-muted">{C.spend.byChatbot}</h3>
              <ColumnChart
                title={C.spend.byChatbot}
                hideTitle
                horizontal
                height={240}
                data={byChatbotPoints}
                series={{ "": { label: C.spend.axis, tone: 5 } }}
                yTitle={C.spend.axis}
              />
            </div>
          )}
          {byDay.length > 0 && (
            <div data-testid="credits-spend-day">
              <h3 className="ds-type-body-compact text-ds-muted">{C.spend.byDay}</h3>
              <ColumnChart
                title={C.spend.byDay}
                hideTitle
                height={240}
                data={byDayPoints}
                series={{ [C.spend.axis]: { tone: "accent" } }}
                yTitle={C.spend.axis}
              />
            </div>
          )}
        </>
      )}
    </Card>
  );
};

export const GrantHistory: React.FC<{
  grants: CreditAccountView["grants"];
  title?: string;
  /** FX2 D3, Ally admins only: an action per grant (Reverse). */
  action?: (grant: CreditAccountView["grants"][number]) => React.ReactNode;
}> = ({ grants, title = C.grants.title, action }) => (
  <Card title={title} testId="credits-grants">
    {grants.length === 0 ? (
      <p className="ds-type-body-compact text-ds-muted">{C.grants.none}</p>
    ) : (
      <table className="ally-table" style={{ width: "100%" }}>
        <thead>
          <tr>
            <th align="left">{C.grants.columns.when}</th>
            <th align="left">{C.grants.columns.kind}</th>
            <th align="right">{C.grants.columns.amount}</th>
            <th align="left">{C.grants.columns.note}</th>
            <th align="left">{C.grants.columns.by}</th>
            {action && <th aria-hidden="true" />}
          </tr>
        </thead>
        <tbody>
          {grants.map(g => (
            <tr key={g.id} data-testid="credits-grant-row">
              <td>{shortDay(g.at)}</td>
              <td>{C.grants.kinds[g.kind] ?? g.kind}</td>
              <td align="right">{money(g.amountUsd)}</td>
              <td>{g.note}</td>
              <td>{g.grantedBy ?? C.grants.ally}</td>
              {action && <td>{action(g)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Card>
);

/**
 * "Request credits": a button that opens one box (how many, for which good bot). Sending emails
 * Ally; nothing is stored. Used on the no-credits note and on the "Need more credits?" card.
 */
export const RequestCredits: React.FC<{ label?: string }> = ({ label = C.more.action }) => {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [send, { isLoading, isSuccess, isError, reset }] = useRequestCreditsMutation();
  const close = () => {
    setOpen(false);
    setMessage("");
    reset();
  };
  if (isSuccess) {
    return (
      <p
        className="ds-type-body-compact text-ds-muted"
        role="status"
        data-testid="credits-request-sent"
      >
        {C.request.sent}
      </p>
    );
  }
  if (!open) {
    return (
      <Button
        variant="secondary"
        data-testid="credits-contact-button"
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
    );
  }
  return (
    <form
      className="ally-credits__request"
      data-testid="credits-request-form"
      onSubmit={event => {
        event.preventDefault();
        if (message.trim() && !isLoading) void send({ message: message.trim() });
      }}
    >
      <label className="ally-field__label ds-type-label" htmlFor="credits-request-message">
        {C.request.label}
      </label>
      <Textarea
        id="credits-request-message"
        rows={3}
        maxLength={1000}
        placeholder={C.request.placeholder}
        value={message}
        onChange={e => setMessage(e.target.value)}
        autoFocus
      />
      {isError && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {C.request.failed}
        </p>
      )}
      <div className="ally-btn-row">
        <Button variant="primary" type="submit" disabled={!message.trim() || isLoading}>
          {isLoading ? C.request.sending : C.request.send}
        </Button>
        <Button variant="secondary" onClick={close}>
          {C.request.cancel}
        </Button>
      </div>
    </form>
  );
};

/** CR4 B3: how a budget is split between invited people and the pool. Nothing without the summary. */
export const sharingLine = (sharing: CreditBudgetLine["sharing"]): string | null => {
  if (!sharing) return null;
  if (sharing.invitedCount <= 0) return C.budgets.nobodyInvited;
  return fill(sharing.invitedCount === 1 ? C.budgets.sharedOne : C.budgets.shared, {
    n: String(sharing.invitedCount),
    invitedPart: money(sharing.invitedPartUsd),
    poolPart: money(sharing.poolUsd),
  });
};

/** The body, given the credits: also drawn by the tests. */
export const MyCreditsBody: React.FC<{ credits: MyCreditsView }> = ({ credits }) => {
  const hasAccount = credits.accountId !== null;
  const empty = hasAccount && credits.freeBalanceUsd <= 0;
  const low = hasAccount && !empty && credits.freeBalanceUsd < credits.reserveUsd;
  return (
    <div className="ally-plan" data-testid="my-credits">
      {!hasAccount && (
        <div className="ally-plan__note ds-type-body-compact" data-testid="credits-none">
          <p style={{ margin: "0 0 8px" }}>{C.noAccount}</p>
          <RequestCredits />
        </div>
      )}
      {(empty || low) && (
        <div
          className="ally-plan__note ds-type-body-compact"
          role="status"
          data-testid="credits-low"
        >
          <p style={{ margin: "0 0 8px" }}>
            <strong>{C.low.title}.</strong> {empty ? C.low.empty : C.low.body}
          </p>
          {/* Asking for more is offered once credits run low, and when there are none. */}
          <RequestCredits />
        </div>
      )}
      <Card testId="credits-totals">
        <div className="ally-credits__figures">
          <Figure
            label={C.totals.granted}
            value={money(credits.grantedUsd)}
            testId="credits-granted"
          />
          <Figure
            label={C.totals.used}
            value={money(credits.usedUsd)}
            hint={fill(C.totals.usedHint, {
              builder: money(credits.builderSpentUsd),
              customer: money(credits.customerSpentUsd),
            })}
            testId="credits-used"
          />
          <Figure
            label={C.totals.free}
            value={money(credits.freeBalanceUsd)}
            hint={C.totals.freeHint}
            testId="credits-free"
          />
          <Figure
            label={C.totals.setAside}
            value={money(credits.setAsideUsd)}
            hint={C.totals.setAsideHint}
            testId="credits-set-aside"
          />
          {credits.reservedUsd > 0 && (
            <Figure
              label={C.totals.held}
              value={money(credits.reservedUsd)}
              hint={C.totals.heldHint}
              testId="credits-held"
            />
          )}
        </div>
        {/* UX3 (U21): how the free balance is worked out, so the figures visibly add up. */}
        <p
          className="ds-type-body-compact text-ds-muted"
          data-testid="credits-sum"
          style={{ margin: "12px 0 0" }}
        >
          {fill(C.totals.sum, {
            granted: money(credits.grantedUsd),
            setAside: money(credits.setAsideUsd),
            builder: money(credits.builderSpentUsd),
            held: money(credits.reservedUsd),
            free: money(credits.freeBalanceUsd),
          })}
        </p>
      </Card>

      {credits.pausedJobs.length > 0 && (
        <Card title={C.paused.title} testId="credits-paused">
          <p className="ds-type-body-compact text-ds-muted" style={{ margin: 0 }}>
            {C.paused.body}
          </p>
          <ul>
            {credits.pausedJobs.map(j => (
              <li key={`${j.kind}:${j.subjectId}:${j.reason}`}>
                {C.paused.jobs[j.kind] ?? taskLabel(j.kind)} · {C.paused.since(shortDay(j.since))}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SpendCharts view={credits} />

      <Card title={C.budgets.title} testId="credits-budgets">
        {credits.budgets.length === 0 ? (
          <p className="ds-type-body-compact text-ds-muted">{C.budgets.none}</p>
        ) : (
          <table className="ally-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th align="left">{C.budgets.columns.chatbot}</th>
                <th align="right">{C.budgets.columns.setAside}</th>
                <th align="right">{C.budgets.columns.used}</th>
                <th align="right">{C.budgets.columns.left}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {credits.budgets.map(b => (
                <tr key={b.chatbotId} data-testid="credits-budget-row">
                  <td>
                    {b.name ?? C.spend.deleted}
                    {b.archived ? ` (${C.budgets.archived})` : ""}
                    {sharingLine(b.sharing) && (
                      <span
                        className="ds-type-body-compact text-ds-muted"
                        style={{ display: "block", margin: 0 }}
                        data-testid="credits-budget-sharing"
                      >
                        {sharingLine(b.sharing)}
                      </span>
                    )}
                  </td>
                  {/* FX21 TA-28: a row's figures share their decimals ($0.0200 · $0.0145 · $0.0043). */}
                  {[b.setAsideUsd, b.spentUsd, b.remainingUsd].map((n, i, row) => (
                    <td key={i} align="right">
                      {moneyAt(n, groupDecimals(row))}
                    </td>
                  ))}
                  <td>
                    {!b.archived && (
                      <Link
                        className="ds-type-body-compact text-ds-muted"
                        to={`${ROUTES.CHATBOT_DETAIL.replace(":botId", b.chatbotId)}?section=settings`}
                      >
                        {C.budgets.open}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <GrantHistory grants={credits.grants} />
    </div>
  );
};

/** The credits content with its loading and failed states, no page header: the page and the
 *  corner menu's drawer both draw it. */
export const MyCreditsPanel: React.FC = () => {
  const { data, isLoading, isError, error } = useGetMyCreditsQuery();
  // FX2 D2: only the person who pays sees this page; anyone else is told so, with no amounts.
  const notPayer = (error as { status?: number } | undefined)?.status === 403;
  return (
    <>
      {isLoading && <p className="ds-type-body-compact text-ds-muted">{C.loading}</p>}
      {notPayer && (
        <p className="ds-type-body-compact text-ds-muted" data-testid="credits-not-payer">
          {C.notAPayer}
        </p>
      )}
      {isError && !notPayer && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {C.loadFailed}
        </p>
      )}
      {data && <MyCreditsBody credits={data} />}
      {/* MESH2: limits, usage and the own key; each card hides itself while the wallet is off. */}
      {data && <WalletCards />}
    </>
  );
};

/** `/account/credits`: the same content as the corner menu's Credits tab, as a page. */
export const MyCredits: React.FC = () => (
  <div
    data-look="good-bots"
    className="ally-v2 ally-gb ally-list-page"
    data-testid="my-credits-page"
  >
    <header className="ally-list-page__head">
      <div className="ally-list-page__title">
        <h1 className="ally-display">{C.title}</h1>
        <p className="ds-type-body-compact text-ds-muted">{C.intro}</p>
      </div>
    </header>
    <MyCreditsPanel />
  </div>
);

export default MyCredits;
