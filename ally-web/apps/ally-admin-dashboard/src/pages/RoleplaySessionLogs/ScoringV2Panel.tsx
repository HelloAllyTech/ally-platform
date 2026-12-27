import React, { FC } from "react";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import type { ScoringV2, ScoringV2Behaviour } from "@types";

const VERDICT_LABEL: Record<string, string> = { yes: "Seen", no: "Not seen", unclear: "Unclear" };

const verdictClass = (category: string, verdict: string) => {
  if (verdict === "unclear") return "bg-neutral-100 text-typography-700";
  const good = category === "SHOULD_DO";
  if (verdict === "yes")
    return good ? "bg-success-50 text-success-700" : "bg-red-50 text-support-error";
  return "bg-neutral-100 text-typography-600";
};

const Behaviour: FC<{
  category: string;
  behaviour: ScoringV2Behaviour;
  lines: ScoringV2["lines"];
}> = ({ category, behaviour, lines }) => (
  <li className="flex flex-col gap-1 py-2" data-testid="scoring-v2-behaviour">
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`rounded px-1.5 py-0.5 text-xs font-medium ${verdictClass(category, behaviour.verdict)}`}
      >
        {VERDICT_LABEL[behaviour.verdict] ?? behaviour.verdict}
      </span>
      <span className="text-sm text-typography-900">{behaviour.name}</span>
      {behaviour.votes && (
        <span className="text-xs text-typography-500">
          judges: {behaviour.votes.yes} seen · {behaviour.votes.no} not seen
          {behaviour.votes.unclear ? ` · ${behaviour.votes.unclear} unclear` : ""}
        </span>
      )}
    </div>
    {behaviour.reason && <p className="text-xs text-typography-700">{behaviour.reason}</p>}
    {behaviour.lines.map(line =>
      lines[line] ? (
        <blockquote
          key={line}
          className="border-l-2 border-border-light pl-2 text-xs text-typography-600"
        >
          <span className="text-typography-500">
            Line {line} · {lines[line].speaker === "helper" ? "Learner" : "Client"}:{" "}
          </span>
          “{lines[line].text}”
        </blockquote>
      ) : null,
    )}
  </li>
);

/**
 * Scoring v2 (shadow trial) on a session's log: a second judge reads the whole conversation and
 * decides each behaviour once, so it can be compared with the score the learner got. It never
 * changes that score.
 */
export const ScoringV2Panel: FC<{
  scoringV2: ScoringV2 | null | undefined;
  learnerScore: number | null;
}> = ({ scoringV2, learnerScore }) => {
  const help =
    "A trial of a new way to score: a second AI judge reads the whole conversation and decides once whether each behaviour happened. It runs quietly beside the real score and never changes what the learner sees.";
  return (
    <section className="mt-6" data-testid="scoring-v2">
      {/* The tooltip sits beside the heading, not inside it: DetailNav names its jump link
          from the h2's text, which would otherwise include the tooltip's hidden label. */}
      <div className="mb-2 flex items-center gap-1">
        <h2 className="text-lg font-secondary text-typography-900">Scoring v2 (trial)</h2>
        <TooltipProvider>
          <Tooltip label={help}>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              aria-label="About scoring v2"
              icon={<TooltipIcon />}
            />
          </Tooltip>
        </TooltipProvider>
      </div>
      {!scoringV2 ? (
        <p className="text-sm text-typography-600">
          Not judged yet. Sessions are judged a few minutes after they end; sessions that ended
          before the trial started on 14 Dec 2026 (or more than 2 days before it) are not judged.
        </p>
      ) : scoringV2.status !== "scored" ? (
        <p className="text-sm text-typography-600">
          {scoringV2.status === "skipped"
            ? "Nothing to judge: the roleplay has no behaviours to score, or the learner never spoke."
            : `The judge could not score this session${scoringV2.error ? `: ${scoringV2.error}` : "."}`}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-border-light bg-white p-4 md:grid-cols-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">Learner's score (real)</span>
              <span className="text-sm text-typography-900">
                {learnerScore ?? scoringV2.v1Score ?? "—"}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">Scoring v2 score</span>
              <span className="text-sm text-typography-900" data-testid="scoring-v2-score">
                {scoringV2.score ?? "—"}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">Scoring v2 percent</span>
              <span className="text-sm text-typography-900">
                {scoringV2.percent === null ? "—" : `${scoringV2.percent}%`}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-typography-700">Behaviour points</span>
              <span className="text-sm text-typography-900">
                {scoringV2.behaviourPoints} of {scoringV2.shouldDoAvailable}
                {scoringV2.eventsScore ? ` · events ${scoringV2.eventsScore}` : ""}
              </span>
            </div>
          </div>
          {(["SHOULD_DO", "SHOULD_NOT_DO"] as const).map(category => {
            const rows = scoringV2.rows.filter(r => r.category === category);
            if (!rows.length) return null;
            return (
              <div
                key={category}
                className="mt-3 rounded-lg border border-border-light bg-white p-4"
              >
                <h3 className="text-sm font-medium text-typography-900">
                  {category === "SHOULD_DO" ? "Helpful behaviours" : "Unhelpful behaviours"}
                </h3>
                {rows.map((row, index) => (
                  <div key={index} className="mt-2">
                    <p className="text-xs text-typography-500">
                      {row.points > 0 ? `+${row.points}` : row.points} points
                    </p>
                    <ul className="divide-y divide-border-light">
                      {row.behaviours.map((behaviour, i) => (
                        <Behaviour
                          key={`${behaviour.name}-${i}`}
                          category={category}
                          behaviour={behaviour}
                          lines={scoringV2.lines}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            );
          })}
          <p className="mt-2 text-xs text-typography-500">
            Judge: {scoringV2.judgeModel} · {scoringV2.judgeRuns}{" "}
            {scoringV2.judgeRuns === 1 ? "reading" : "readings, majority vote"} · judged{" "}
            {new Date(scoringV2.judgedAt).toLocaleString()}
          </p>
        </>
      )}
    </section>
  );
};
