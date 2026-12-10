import React, { useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubLeaderOption,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
} from "@api/productHubRoadmap";

import { decisionCardCopy as dc, liveCopy, roadmapCopy as rc } from "../copy";
import { HubLoadFailed } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { pickerLabeller } from "../pickerLabels";
import {
  AnsweredLine,
  DecisionCard,
  type DecisionDraft,
  type DecisionMove,
  type DecisionOption,
} from "./DecisionCard";

/** How many people show before typing a name: the suggested one and two more (board A). */
export const LEADER_ROWS = 3;

/**
 * Pick a leader as the shared card (boards A, B, D): people are the options, the suggested one
 * Recommended and picked; "Someone else: type a name" searches everyone with the Hub in place, no
 * dialog. The button names who you picked. Who may choose is ally-be's (`leader.canChoose`); this
 * only draws the choice.
 */
export const LeaderDecisionCard: React.FC<{
  code: string;
  title: string;
  age?: string | null;
  /** Changing a current leader: they aren't offered, and Cancel closes the card. */
  changing?: boolean;
  onCancel?: () => void;
  /** Needs you holds the send for Undo; elsewhere it's sent at once. */
  onChoose?: (person: { userId: number; name: string }, send: () => Promise<boolean>) => void;
  /** Under the hint: why you're the one choosing. */
  why?: string | null;
  /** "Context ›": the summary and PRD, opened in the card. */
  contextBody?: React.ReactNode;
  highlight?: boolean;
  compact?: boolean;
  id?: string;
  testId?: string;
}> = ({
  code,
  title,
  age,
  changing,
  onCancel,
  onChoose,
  why,
  contextBody,
  highlight,
  compact = true,
  id,
  testId = "leader-card",
}) => {
  const { data, isLoading, isError, refetch } = useGetHubLeaderOptionsQuery(code);
  const [choose, saving] = useChooseHubLeaderMutation();
  const [answered, setAnswered] = useState<string | null>(null);
  const [showContext, setShowContext] = useState(false);
  const people = useMemo(() => (data?.people ?? []).filter(p => !p.current), [data]);
  const labelOf = pickerLabeller(people, p => p.name ?? rc.leader.someoneElse);
  const suggested = people.find(p => p.suggested) ?? null;
  const [draft, setDraft] = useState<DecisionDraft | null>(null);
  const d: DecisionDraft = draft ?? {
    picked: suggested ? [String(suggested.userId)] : [],
    own: "",
  };

  const toOption = (p: HubLeaderOption): DecisionOption => ({
    key: String(p.userId),
    label: labelOf(p),
    description: p.why,
    recommended: p.userId === suggested?.userId,
    reason: p.userId === suggested?.userId ? dc.leader.suggestedReason : null,
  });
  const q = d.own.trim().toLowerCase();
  const matches = q ? people.filter(p => labelOf(p).toLowerCase().includes(q)) : [];
  const first = [
    ...(suggested ? [suggested] : []),
    ...people.filter(p => p !== suggested).slice(0, LEADER_ROWS - (suggested ? 1 : 0)),
  ];
  const picked = people.find(p => String(p.userId) === d.picked[0]) ?? null;
  const shown = q ? matches.slice(0, 6) : first;
  if (picked && !shown.includes(picked)) shown.push(picked);
  const options = shown.map(toOption);

  if (answered) return <AnsweredLine text={answered} />;

  const send = (p: HubLeaderOption) => async () => {
    try {
      await choose({ code, leaderUserId: p.userId }).unwrap();
      toast.success(rc.leader.done(labelOf(p)));
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, rc.leader.failed));
      return false;
    }
  };

  const context = (
    <>
      {dc.leader.contextCode}{" "}
      <Link to={hubPath.opportunity(code)} className="font-semibold text-typography-900">
        {code}
      </Link>{" "}
      {dc.leader.contextRest(title)}
    </>
  );
  const moves: DecisionMove[] = [];
  if (contextBody)
    moves.push({
      label: showContext ? dc.hideContext : dc.context,
      tone: "quiet",
      onSelect: () => setShowContext(v => !v),
    });
  if (onCancel) moves.push({ label: dc.cancel, onSelect: onCancel });

  const status = isLoading ? (
    <div role="status" className="flex items-center gap-2 text-[13px] text-typography-700">
      <InlineLoading />
      <span>{rc.leader.loading}</span>
    </div>
  ) : isError && !data ? (
    <HubLoadFailed label={liveCopy.peopleFailed} onRetry={refetch} />
  ) : people.length === 0 ? (
    <p className="m-0 text-[13px] text-typography-700">{rc.leader.nobody}</p>
  ) : null;

  return (
    <DecisionCard
      kind="decision"
      id={id}
      testId={testId}
      compact={compact}
      highlight={highlight}
      context={context}
      age={age}
      question={dc.leader.question(code)}
      hint={
        <>
          {changing ? dc.leader.changeHint : dc.leader.hint}
          {why ? <span className="block">{why}</span> : null}
        </>
      }
      before={status}
      options={status ? [] : options}
      draft={d}
      onDraft={setDraft}
      box={status ? false : dc.leader.someoneElse}
      after={
        <>
          {q && !matches.length && (
            <p className="m-0 text-xs text-typography-700">{dc.leader.noMatch(d.own.trim())}</p>
          )}
          {showContext && contextBody}
        </>
      }
      busy={saving.isLoading}
      primary={
        status
          ? undefined
          : {
              label: () => (picked ? rc.leader.make(labelOf(picked)) : dc.leader.pickSomeone),
              ready: () => !!picked,
              onConfirm: () => {
                if (!picked) return;
                const run = send(picked);
                if (onChoose) {
                  onChoose({ userId: picked.userId, name: labelOf(picked) }, run);
                  return;
                }
                void run().then(ok => ok && setAnswered(dc.leader.answered(labelOf(picked), code)));
              },
            }
      }
      moves={moves}
    />
  );
};
