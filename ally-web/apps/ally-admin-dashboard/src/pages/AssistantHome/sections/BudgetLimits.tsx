import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import {
  useGetChatbotBudgetQuery,
  useSetChatbotBudgetMutation,
  useSetChatbotSharingMutation,
  useTopUpChatbotBudgetMutation,
} from "@api";
import { isBudgetStatus } from "@api";
import type {
  BudgetSharing,
  ChatbotBudget,
  ChatbotBudgetResult,
  ChatbotBudgetStatus,
  VisitorCapPeriod,
} from "@api";
import { Input, Select } from "@components/v2";

import { BUDGET_COPY as C } from "../../Credits/copy";
import { money, moneyBreakdown, parseDollars } from "../../Credits/format";
import { fill } from "../copy";
import { Group } from "../fields";

import type { SectionProps } from "./props";

/** The free balance a budget change should leave, when the server doesn't say. */
export const FREE_BALANCE_RESERVE_USD = 5;

type Note = { ok: boolean; text: string } | null;

const amountText = (n: number | null | undefined) =>
  n === null || n === undefined ? "" : String(n);

type BudgetData = ChatbotBudget;

/**
 * Settings -> Budget and sharing (stage 6, CR4): what is set aside for people's conversations, and
 * how it is shared: an equal share for each invited person, the pool for everyone else with an
 * optional per-visitor cap. People show by name with a percentage, never dollars each.
 */
export const BudgetLimits: React.FC<SectionProps> = props => {
  const { bot } = props;
  const { data, isError, error } = useGetChatbotBudgetQuery(bot.id);

  // FX2 D2/D4: editors, responders and viewers don't see the budget (the server says 403).
  if (isError && (error as { status?: number } | undefined)?.status === 403) return null;
  if (isError) {
    return (
      <Group title={C.title} testId="settings-budget">
        <p className="ally-error" role="alert">
          {C.loadFailed}
        </p>
      </Group>
    );
  }
  if (!data)
    return (
      <Group title={C.title} hint={C.hint} testId="settings-budget">
        <p />
      </Group>
    );
  // FX2 D4: an owner who isn't the creator sees how it stands, with no amounts.
  if (isBudgetStatus(data)) return <BudgetStatusCard data={data} />;
  // Keyed by what the server holds, so the boxes start from it again whenever it changes.
  return <BudgetForm key={String(data.setAsideUsd)} {...props} data={data} />;
};

/** FX2 D4: Enough / Running low / Used up and who to ask. Only the creator moves money. */
const BudgetStatusCard: React.FC<{ data: ChatbotBudgetStatus }> = ({ data }) => (
  <Group title={C.title} hint={C.status.hint} testId="settings-budget">
    <p data-testid="budget-status" data-status={data.status}>
      <strong>{C.status[data.status]}</strong> · {C.status.explain[data.status]}
    </p>
    <p data-testid="budget-ask-creator">{data.askCreator}</p>
  </Group>
);

const BudgetForm: React.FC<SectionProps & { data: BudgetData }> = ({ bot, canManage, data }) => {
  const [setBudget] = useSetChatbotBudgetMutation();
  const [topUp] = useTopUpChatbotBudgetMutation();
  const [add, setAdd] = useState("");
  const [total, setTotal] = useState(String(data.setAsideUsd));
  const [note, setNote] = useState<Note>(null);
  // Kept here, not in the sharing form: that form starts again from what the server holds after a
  // save, and "Saved." should outlive it.
  const [sharingNote, setSharingNote] = useState<Note>(null);
  const sharing = data.sharing;

  const reserve = data.reserveUsd ?? FREE_BALANCE_RESERVE_USD;
  const free = data.freeBalanceUsd;
  const out = data.hasBudget && data.remainingUsd <= 0;

  /** The free balance this change leaves, as a warning when it is under the reserve. */
  const warnFor = (leaves: number | null): string | null =>
    leaves !== null && leaves < reserve ? C.warn(money(reserve), money(Math.max(0, leaves))) : null;

  const finish = (result: ChatbotBudgetResult, leaves: number | null) => {
    const text = [result.clamped ? C.clamped : C.saved, result.warning ?? warnFor(leaves)]
      .filter(Boolean)
      .join(" ");
    setNote({ ok: true, text });
  };

  const doTopUp = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = parseDollars(add);
    if (amount === null || Number.isNaN(amount) || amount <= 0)
      return setNote({ ok: false, text: C.topUp.invalid });
    if (free !== null && amount > free)
      return setNote({ ok: false, text: C.topUp.over(money(free)) });
    try {
      const result = await topUp({ id: bot.id, amountUsd: amount }).unwrap();
      setAdd("");
      finish(result, free === null ? null : free - amount);
    } catch {
      setNote({ ok: false, text: C.failed });
    }
  };

  const doSet = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = parseDollars(total);
    if (amount === null || Number.isNaN(amount) || amount < 0)
      return setNote({ ok: false, text: C.setAside.invalid });
    try {
      const result = await setBudget({ id: bot.id, setAsideUsd: amount }).unwrap();
      finish(result, free === null ? null : free - (amount - data.setAsideUsd));
    } catch {
      setNote({ ok: false, text: C.failed });
    }
  };

  // FX21 TA-28: one set of decimals for the card, and Left = Set aside − Used − Held as shown.
  const figures = moneyBreakdown(
    data.setAsideUsd,
    [data.spentUsd, Math.max(0, data.reservedUsd)],
    data.remainingUsd,
  );

  return (
    <Group title={C.title} hint={C.hint} testId="settings-budget">
      {!data.hasBudget && (
        <p className="ally-body" role="status" data-testid="budget-none">
          <strong>{C.noBudget.title}.</strong> {C.noBudget.body}
        </p>
      )}
      {out && (
        <p className="ally-body" role="status" data-testid="budget-out">
          <strong>{C.out.title}.</strong> {C.out.body}
        </p>
      )}
      <dl className="ally-home__facts" data-testid="budget-current">
        <div>
          <dt>{C.current.setAside}</dt>
          <dd data-testid="budget-set-aside">{figures.total}</dd>
        </div>
        <div>
          <dt>{C.current.used}</dt>
          <dd data-testid="budget-used">{figures.parts[0]}</dd>
        </div>
        {/* TF1 round 2, N-12: Left is what is set aside less what is used and what replies
            in progress hold, so the line adds up. FX21 TA-28: any amount held shows (a held
            fraction of a cent made "$0.02 − $0.01 = $0.0043"), and every figure here has the
            same decimals. */}
        {data.reservedUsd > 0 && (
          <div>
            <dt>{C.current.held}</dt>
            <dd data-testid="budget-held">{figures.parts[1]}</dd>
          </div>
        )}
        <div>
          <dt>{C.current.left}</dt>
          <dd data-testid="budget-left">{figures.left}</dd>
        </div>
        {free !== null && (
          <div>
            <dt>{C.current.free}</dt>
            <dd data-testid="budget-free">{money(free)}</dd>
          </div>
        )}
      </dl>

      {canManage && (
        <>
          <form onSubmit={doTopUp} noValidate>
            <label className="ally-field__label" htmlFor={`budget-add-${bot.id}`}>
              {C.topUp.label}
            </label>
            <Input
              id={`budget-add-${bot.id}`}
              inputMode="decimal"
              placeholder={C.topUp.placeholder}
              value={add}
              onChange={e => setAdd(e.target.value)}
            />
            <Button variant="secondary" type="submit">
              {C.topUp.action}
            </Button>
          </form>
          <form onSubmit={doSet} noValidate>
            <label className="ally-field__label" htmlFor={`budget-total-${bot.id}`}>
              {C.setAside.label}
            </label>
            <Input
              id={`budget-total-${bot.id}`}
              inputMode="decimal"
              value={total}
              onChange={e => setTotal(e.target.value)}
            />
            <p className="ally-field__hint">{C.setAside.hint}</p>
            <Button variant="secondary" type="submit">
              {C.setAside.action}
            </Button>
          </form>
          {noteView(note, "budget-note")}
        </>
      )}

      {sharing && canManage && (
        <SharingForm
          key={JSON.stringify([
            sharing.locked,
            sharing.poolPercentSet,
            sharing.poolPercent,
            sharing.visitorCapUsd,
            sharing.visitorCapPeriod,
          ])}
          botId={bot.id}
          sharing={sharing}
          note={sharingNote}
          setNote={setSharingNote}
        />
      )}
      {sharing && <WhoUsedHowMuch sharing={sharing} />}
    </Group>
  );
};

const noteView = (n: Note, testId: string) =>
  n && (
    <p
      className={n.ok ? "ally-field__hint" : "ally-error"}
      role={n.ok ? "status" : "alert"}
      data-testid={testId}
    >
      {n.text}
    </p>
  );

/** The pool as the owner types it: a number from 0 to 100, or NaN. */
export const parsePercent = (raw: string): number => {
  const text = raw.trim().replace(/%$/, "").trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  const n = Number(text);
  return n >= 0 && n <= 100 ? n : Number.NaN;
};

/** The server's own words for a refusal (400 with B13, 403 for anyone but the creator). */
const serverMessage = (error: unknown): string | null => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  return typeof message === "string" && message ? message : null;
};

/** CR4 (B6-B13): the pool, each invited person's share and the per-visitor cap. Creator only. */
const SharingForm: React.FC<{
  botId: string;
  sharing: BudgetSharing;
  note: Note;
  setNote: (note: Note) => void;
}> = ({ botId, sharing, note, setNote }) => {
  const [save, { isLoading: saving }] = useSetChatbotSharingMutation();
  const startPool = String(sharing.locked ? 100 : (sharing.poolPercentSet ?? sharing.poolPercent));
  const [pool, setPool] = useState(startPool);
  const [cap, setCap] = useState(amountText(sharing.visitorCapUsd));
  const [period, setPeriod] = useState<VisitorCapPeriod>(sharing.visitorCapPeriod);
  const S = C.sharing;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // Untouched, the owner's own value (or the default) stays as it is.
    let poolPercent: number | null = sharing.poolPercentSet;
    if (!sharing.locked && pool.trim() !== startPool) {
      const parsed = parsePercent(pool);
      if (Number.isNaN(parsed)) return setNote({ ok: false, text: S.invalidPool });
      poolPercent = parsed;
    }
    if (sharing.locked) poolPercent = null;
    const capUsd = parseDollars(cap);
    if (capUsd !== null && (Number.isNaN(capUsd) || capUsd < 0))
      return setNote({ ok: false, text: S.invalidCap });
    try {
      await save({
        id: botId,
        poolPercent,
        visitorCapUsd: capUsd,
        visitorCapPeriod: period,
      }).unwrap();
      setNote({ ok: true, text: S.saved });
    } catch (error) {
      setNote({ ok: false, text: serverMessage(error) ?? C.failed });
    }
  };

  const poolId = `sharing-pool-${botId}`;
  const capId = `sharing-cap-${botId}`;
  return (
    <form onSubmit={submit} noValidate data-testid="budget-sharing">
      <label className="ally-field__label" htmlFor={poolId}>
        {S.pool}
      </label>
      <Input
        id={poolId}
        inputMode="decimal"
        value={sharing.locked ? "100" : pool}
        disabled={sharing.locked}
        aria-describedby={`${poolId}-hint`}
        onChange={e => setPool(e.target.value)}
        data-testid="sharing-pool"
      />
      <p className="ally-field__hint" id={`${poolId}-hint`}>
        {S.poolHint}
      </p>
      {sharing.locked && (
        <p className="ally-field__hint" data-testid="sharing-locked">
          {S.nobodyInvited}
        </p>
      )}
      {!sharing.locked &&
        sharing.defaultReason === "list_only" &&
        sharing.poolPercentSet === null && (
          <p className="ally-field__hint" data-testid="sharing-list-only">
            {S.listOnly}
          </p>
        )}
      {sharing.invitedCount > 0 && (
        <p className="ally-field__hint" data-testid="sharing-share">
          {fill(S.share, { share: money(sharing.shareUsd), n: sharing.invitedCount })}
        </p>
      )}

      <label className="ally-field__label" htmlFor={capId}>
        {S.cap}
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <Input
          id={capId}
          className="!w-40"
          inputMode="decimal"
          placeholder="$"
          value={cap}
          aria-describedby={`${capId}-hint`}
          onChange={e => setCap(e.target.value)}
          data-testid="sharing-cap"
        />
        <Select
          label={S.capPeriod}
          showLabel={false}
          value={period}
          options={[
            { value: "day", label: S.periods.day },
            { value: "month", label: S.periods.month },
          ]}
          onChange={value => setPeriod(value as VisitorCapPeriod)}
          testId="sharing-cap-period"
        />
      </div>
      <p className="ally-field__hint" id={`${capId}-hint`}>
        {S.capHint}
      </p>
      <Button variant="secondary" type="submit" disabled={saving}>
        {S.action}
      </Button>
      {noteView(note, "sharing-note")}
    </form>
  );
};

/** CR4 (B14-B18): who has used how much. People by name with a percentage; totals in dollars. */
const WhoUsedHowMuch: React.FC<{ sharing: BudgetSharing }> = ({ sharing }) => {
  const U = C.used;
  const nobody = sharing.people.length === 0 && sharing.totalUsedUsd <= 0;
  return (
    <div data-testid="budget-used-by">
      <h4 className="ally-home__group-title">{U.title}</h4>
      {nobody ? (
        <p className="ally-field__hint" data-testid="used-by-nobody">
          {U.nobody}
        </p>
      ) : (
        <>
          {sharing.people.length > 0 && (
            <table className="ally-table" style={{ width: "100%" }} data-testid="used-by-people">
              <thead>
                <tr>
                  <th align="left">{U.person}</th>
                  <th align="left">{U.shareUsed}</th>
                </tr>
              </thead>
              <tbody>
                {sharing.people.map((person, index) => (
                  <tr key={`${person.name}:${index}`} data-testid="used-by-person">
                    <td>{person.name}</td>
                    <td>
                      {person.usedUp
                        ? U.usedUp
                        : fill(U.pct, { pct: Math.max(0, Math.floor(person.pctUsed)) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="ally-body" data-testid="used-by-pool">
            {fill(U.pool, { used: money(sharing.poolUsedUsd), pool: money(sharing.poolUsd) })}
          </p>
          <p className="ally-body" data-testid="used-by-total">
            {fill(U.total, {
              used: money(sharing.totalUsedUsd),
              setAside: money(sharing.setAsideUsd),
            })}
          </p>
        </>
      )}
      {sharing.removedSpent && (
        <p className="ally-field__hint" data-testid="used-by-removed">
          {U.removed}
        </p>
      )}
    </div>
  );
};
