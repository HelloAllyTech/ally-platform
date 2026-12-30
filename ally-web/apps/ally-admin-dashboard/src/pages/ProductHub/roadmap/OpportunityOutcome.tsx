import React, { useState } from "react";

import { Button, Dialog, RadioGroup, Tag, Textarea } from "@ally-ui-mono/design-system";
import type {
  HubBetVerdict,
  HubBetView,
  HubOpportunity,
  HubOpportunityDetails,
  HubOutcome,
  HubOutcomeFigure,
  HubStopReason,
} from "@api/productHubRoadmap";

import { shortDate } from "../copy";
import { BetChange } from "./BetChange";
import { card, cardHead } from "./OpportunityStage";
import { outcomesCopy as c } from "./outcomesCopy";
import { betSentence, dayLabel, goalOf, withUnit } from "../shelf/prdWords";

const NOTE_MAX = 1000;

/** "Priorities changed. After the audit.", or null when neither was given. */
export const stopLine = (
  d: Pick<HubOpportunityDetails, "stopReason"> | undefined,
  note?: string | null,
): string | null =>
  [d?.stopReason ? `${c.stop.reasons[d.stopReason]}.` : null, note].filter(Boolean).join(" ") ||
  null;

export const StopReasonChoice: React.FC<{
  value: HubStopReason | null;
  onChange: (v: HubStopReason) => void;
}> = ({ value, onChange }) => (
  <div className="flex flex-col gap-2">
    <span className="text-sm text-typography-700">{c.stop.ask}</span>
    <RadioGroup
      label={c.stop.ask}
      value={value ?? ""}
      onValueChange={v => onChange(v as HubStopReason)}
      options={Object.entries(c.stop.reasons).map(([key, label]) => ({ value: key, label }))}
    />
  </div>
);

/** Archiving work that was still open asks why it stopped. */
export const ArchiveDialog: React.FC<{
  onClose: () => void;
  onConfirm: (why: { stopReason: HubStopReason; note?: string }) => Promise<boolean>;
}> = ({ onClose, onConfirm }) => {
  const [stopReason, setStopReason] = useState<HubStopReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      title={c.stop.title}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.stop.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!stopReason || busy}
            onClick={async () => {
              if (!stopReason) return;
              setBusy(true);
              const ok = await onConfirm({ stopReason, note: note.trim() || undefined });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {c.stop.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="archive-dialog">
        <StopReasonChoice value={stopReason} onChange={setStopReason} />
        <label className="flex flex-col gap-1 text-sm text-typography-700">
          {c.stop.note}
          <Textarea
            value={note}
            maxLength={NOTE_MAX}
            rows={3}
            onChange={e => setNote(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
};

const Figure: React.FC<{ label: string; figure: HubOutcomeFigure | null }> = ({
  label,
  figure,
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-xs text-typography-700">
      {[label, figure?.value ? shortDate(figure.at) : null].filter(Boolean).join(", ")}
    </dt>
    <dd className="m-0 break-words text-sm text-typography-900">
      {figure?.value ?? c.result.noFigure}
      {!figure?.value && figure?.why && (
        <span className="block text-xs text-typography-700">{figure.why}</span>
      )}
      {figure?.value && figure.source && (
        <span className="block text-xs text-typography-700">{figure.source}</span>
      )}
    </dd>
  </div>
);

const verdictTone: Record<HubBetVerdict, "success" | "warning" | "danger" | "neutral"> = {
  worked: "success",
  partly: "warning",
  no: "danger",
  cant_tell: "neutral",
};

/** Whether a release paid off, in a word; nothing while its result is still to come. */
export const VerdictTag: React.FC<{ verdict: HubBetVerdict }> = ({ verdict }) => (
  <Tag tone={verdictTone[verdict]}>{c.bet.verdicts[verdict]}</Tag>
);

const Value: React.FC<{ label: string; children: React.ReactNode; on?: string }> = ({
  label,
  children,
  on,
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-xs text-typography-700">{label}</dt>
    <dd className="m-0 break-words text-lg text-typography-900">
      {children}
      {on && <span className="block text-xs text-typography-700">{on}</span>}
    </dd>
  </div>
);

/** 12-30 (owner): the bet a PRD was approved on, what its metric did, and its builder's report. */
const BetCard: React.FC<{
  code: string;
  owner: boolean;
  view: HubBetView;
  checks: HubOutcome["checks"];
}> = ({ code, owner, view: v, checks }) => {
  const b = c.bet;
  const said = checks.filter(k => k.answer).at(-1);
  const test = v.check === "ab_test";
  const g = goalOf(v.bet, v.metric);
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-bet">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={cardHead}>{b.title}</h2>
        {v.verdict ? (
          <VerdictTag verdict={v.verdict} />
        ) : (
          v.state !== "not_released" && <Tag tone="neutral">{b.open}</Tag>
        )}
      </div>
      <p className="m-0 break-words text-base leading-relaxed text-typography-900">
        {betSentence(v.bet, v.metric)}
      </p>
      {v.state !== "not_released" && (
        <>
          <span className="text-sm font-semibold text-typography-900">{g.name}</span>
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Value label={b.before} on={v.before ? dayLabel(v.before.measuredOn) : undefined}>
              {/* We keep no values of a bet's own number: the page has today's, its builder counts. */}
              {g.own && g.from !== null
                ? withUnit(g.from, g.unit)
                : v.before
                  ? withUnit(v.before.value, v.metric.unit)
                  : b.notMeasured}
            </Value>
            {(!g.own || v.state === "running") && (
              <Value
                label={b.after}
                on={
                  v.after
                    ? dayLabel(v.after.measuredOn)
                    : v.dueOn && v.state === "running"
                      ? b.due(dayLabel(v.dueOn))
                      : undefined
                }
              >
                {v.after
                  ? withUnit(v.after.value, v.metric.unit)
                  : v.state === "running"
                    ? b.notYet
                    : b.notMeasured}
              </Value>
            )}
            {g.to !== null && (
              <Value label={b.goal} on={dayLabel(v.bet.by)}>
                {withUnit(g.to, g.unit)}
              </Value>
            )}
          </dl>
        </>
      )}
      <p className="m-0 text-sm text-typography-700">
        {v.why}
        {v.state === "done" && v.before && v.after && !test && ` ${b.otherCauses}`}
      </p>
      {said?.answer ? (
        <div className="flex flex-col gap-0.5 border-0 border-t border-solid border-border-light pt-3 text-sm">
          <span className="text-xs text-typography-700">{b.report}</span>
          <span className="text-typography-900">
            {(test ? b.test : c.result.answers)[said.answer]}
          </span>
          {said.note && (
            <span className="whitespace-pre-wrap break-words text-typography-900">{said.note}</span>
          )}
          <span className="text-xs text-typography-700">
            {c.result.by(said.answeredBy?.name ?? null, shortDate(said.answeredAt))}
          </span>
        </div>
      ) : (
        v.state === "running" && <p className="m-0 text-sm text-typography-700">{b.reportAsked}</p>
      )}
      <BetChange code={code} view={v} owner={owner} />
    </section>
  );
};

/** An accepted proposal's figures, and each answer to "Did it solve the problem?". */
export const OutcomeCard: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const outcome = o.outcome;
  if (o.bet)
    return (
      <BetCard code={o.code} owner={!!o.bet.decides} view={o.bet} checks={outcome?.checks ?? []} />
    );
  if (!outcome) return null;
  const last = outcome.checks.at(-1);
  const r = c.result;
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-outcome">
      <h2 className={cardHead}>{r.title}</h2>
      {!last && <p className="m-0 text-sm text-typography-700">{r.notYet}</p>}
      {outcome.checks.map(k => (
        <div key={k.round} className="flex flex-col gap-0.5 text-sm">
          {k.answer ? (
            <>
              <span className="text-typography-900">{r.answers[k.answer]}</span>
              {k.note && (
                <span className="whitespace-pre-wrap break-words text-typography-900">
                  {k.note}
                </span>
              )}
              <span className="text-xs text-typography-700">
                {r.by(k.answeredBy?.name ?? null, shortDate(k.answeredAt))}
              </span>
            </>
          ) : (
            <span className="text-typography-700">{r.waiting(shortDate(k.askedAt))}</span>
          )}
        </div>
      ))}
      <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Figure label={r.before} figure={outcome.figureBefore} />
        {last && <Figure label={r.after} figure={last.figureAfter} />}
      </dl>
      {outcome.figureBefore?.value && last?.figureAfter?.value && (
        <p className="m-0 text-xs text-typography-700">{r.otherCauses}</p>
      )}
    </section>
  );
};
