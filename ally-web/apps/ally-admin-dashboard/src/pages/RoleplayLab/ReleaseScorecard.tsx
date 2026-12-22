import React, { useState } from "react";

import { Tooltip } from "@ally-ui-mono/ui-shared";
import {
  useSignOffRoleplayLabRoleplayMutation,
  type RoleplayLabReleaseItem,
  type RoleplayLabReleaseScorecard,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag, TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { budgetValue, scorecardRows, type ScorecardStatus } from "./labReleases";

const STATUS_TAG: Record<ScorecardStatus, "green" | "red" | "warm-gray" | "purple"> = {
  pass: "green",
  fail: "red",
  warn: "purple",
  pending: "warm-gray",
};

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="inline-flex cursor-pointer items-center align-middle">
      <TooltipIcon />
    </button>
  </Tooltip>
);

/** The error ally-be sent back, in its words when it has some. */
const errorText = (error: unknown, fallback: string): string => {
  const data = (error as { data?: { message?: string | string[] } })?.data;
  const message = Array.isArray(data?.message) ? data?.message.join(" ") : data?.message;
  return message || fallback;
};

/**
 * One roleplay's release scorecard: test cases, standard checks, the skill gap, budgets and staff
 * sign-off, each passing or blocking, with the sign-off form when every automated check passes.
 * Staff only; counselors are never told why a roleplay is unavailable.
 */
export const ReleaseScorecard: React.FC<{ item: RoleplayLabReleaseItem }> = ({ item }) => {
  const t = en.roleplayLabRelease.scorecard;
  const card = item.scorecard;
  if (!card) return <p className="text-sm text-typography-500">{item.gate.message}</p>;
  const rows = scorecardRows(card, iso => formatDateTime(iso));
  const label: Record<string, string> = {
    tests: t.tests,
    standard: t.standard,
    gap: t.gap,
    budgets: t.budgets,
    signoff: t.signoff,
  };
  const help: Record<string, string | undefined> = {
    gap: t.gapHelp,
    budgets: t.budgetsHelp,
    signoff: t.signoffHelp,
  };
  const statusWord: Record<ScorecardStatus, string> = {
    pass: t.pass,
    fail: t.fail,
    warn: t.warn,
    pending: t.pending,
  };
  const warnings = item.gate.warnings ?? [];
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm text-typography-900">{t.title}</h3>
      <ul className="flex flex-col gap-3">
        {rows.map(row => (
          <li key={row.key} className="flex flex-col gap-1 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <Tag type={STATUS_TAG[row.status]} size="sm" className="!m-0">
                {statusWord[row.status]}
              </Tag>
              <span className="text-typography-900">{label[row.key]}</span>
              {help[row.key] ? <Help label={help[row.key]!} /> : null}
              <span className="text-typography-500">{row.detail}</span>
            </span>
            {row.key === "standard" ? <StandardChecks card={card} /> : null}
            {row.key === "gap" ? <GapPlayers card={card} /> : null}
            {row.key === "budgets" ? <Budgets card={card} /> : null}
          </li>
        ))}
      </ul>
      {warnings.length ? (
        <p className="text-xs text-typography-500">
          {t.warnings}: {warnings.join(" ")}
        </p>
      ) : null}
      {card.signoff.canSign && card.story ? (
        <SignOffForm item={item} storyVersion={card.story.version} />
      ) : null}
    </div>
  );
};

const StandardChecks: React.FC<{ card: RoleplayLabReleaseScorecard }> = ({ card }) => {
  const t = en.roleplayLabRelease.scorecard;
  if (!card.standard) return null;
  return (
    <ul className="ml-6 flex flex-col gap-0.5 text-xs text-typography-500">
      {card.standard.checks.map(check => (
        <li key={check.key}>
          <span className="text-typography-700">{check.title}</span>
          {" · "}
          {check.passed === null
            ? t.checkByTests
            : `${check.passed ? t.pass : t.fail} (${check.cases.join(", ")})`}
        </li>
      ))}
    </ul>
  );
};

const GapPlayers: React.FC<{ card: RoleplayLabReleaseScorecard }> = ({ card }) => {
  const t = en.roleplayLabRelease.scorecard;
  const gap = card.skillGap;
  if (!gap || !gap.players.length) return null;
  return (
    <div className="ml-6 text-xs text-typography-500">
      <span>{t.players}: </span>
      {gap.players.map(p => `${p.name} ${p.average ?? "—"}`).join(" · ")}
      {gap.costUsd !== null ? <span> · {t.gapCost(`$${gap.costUsd.toFixed(2)}`)}</span> : null}
    </div>
  );
};

const Budgets: React.FC<{ card: RoleplayLabReleaseScorecard }> = ({ card }) => {
  const t = en.roleplayLabRelease.scorecard;
  const b = card.budgets;
  const limits = card.budgetLimits;
  return (
    <ul className="ml-6 flex flex-col gap-0.5 text-xs text-typography-500">
      <li>
        {t.replyTime(limits.firstAudioP95S)} ·{" "}
        {b ? t.replyMeasured(b.replies.overCount, b.replies.count) : t.notMeasured}
      </li>
      <li>
        {t.modelCalls(limits.modelCallsPerLearnerTurn)} ·{" "}
        {t.measured(budgetValue("calls", b?.modelCallsPerTurn.measured ?? null))}
      </li>
      <li>
        {t.costPerMinute(limits.costPerMinuteUsd)} ·{" "}
        {t.measured(budgetValue("cost", b?.costPerMinuteUsd.measured ?? null))}
      </li>
    </ul>
  );
};

/** Sign off the story version the Lab runs now, with an optional note. */
const SignOffForm: React.FC<{ item: RoleplayLabReleaseItem; storyVersion: string }> = ({
  item,
  storyVersion,
}) => {
  const t = en.roleplayLabRelease.scorecard;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [signOff, signing] = useSignOffRoleplayLabRoleplayMutation();
  const version = item.version ?? "";
  const submit = async () => {
    setError(null);
    if (!window.confirm(t.signConfirm)) return;
    try {
      await signOff({
        roleplayId: item.roleplayId,
        version,
        note: note.trim() || undefined,
      }).unwrap();
      setNote("");
    } catch (failure) {
      setError(errorText(failure, t.signFailed));
    }
  };
  return (
    <div className="flex max-w-xl flex-col gap-2 rounded-md border border-border-light p-3">
      <span className="text-sm text-typography-900">
        {t.signTitle(`${version} (${storyVersion})`)}
      </span>
      <TextArea
        id={`lab-signoff-${item.roleplayId}`}
        labelText={t.signNote}
        placeholder={t.signNotePlaceholder}
        value={note}
        maxLength={2000}
        rows={2}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setNote(event.target.value)}
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive-700">
          {error}
        </p>
      ) : null}
      <div>
        <Button kind="primary" size="sm" disabled={signing.isLoading || !version} onClick={submit}>
          {signing.isLoading ? t.signing : t.sign}
        </Button>
      </div>
    </div>
  );
};
