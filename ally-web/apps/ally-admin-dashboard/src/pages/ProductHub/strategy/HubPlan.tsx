import React from "react";

import { Link } from "react-router-dom";

import { type HubPlan as Plan, useGetHubPlanQuery } from "@api/productHubShelf";

import { HubQueryState, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { strategyHubCopy } from "./copy";
import { dayLabel, withUnit } from "../shelf/prdWords";

const c = strategyHubCopy.plan;

const Block: React.FC<{ title: string; help?: string; children: React.ReactNode }> = ({
  title,
  help,
  children,
}) => (
  <section className="flex flex-col gap-3 border border-solid border-border-light bg-white p-5">
    <div>
      <h3 className="m-0 font-serif text-xl font-normal text-typography-900">{title}</h3>
      {help && <p className="m-0 mt-1 text-sm text-typography-700">{help}</p>}
    </div>
    {children}
  </section>
);

/** One thing and, under it, what goes with it. */
const Rows: React.FC<{ rows: { top: React.ReactNode; under: string }[] }> = ({ rows }) => (
  <ul className="m-0 flex list-none flex-col gap-3 p-0">
    {rows.map((r, i) => (
      <li key={i}>
        <p className="m-0 text-base text-typography-900">{r.top}</p>
        {r.under && <p className="m-0 mt-1 text-sm text-typography-700">{r.under}</p>}
      </li>
    ))}
  </ul>
);

const Work: React.FC<{ work: Plan["work"] }> = ({ work }) => (
  <Rows
    rows={work.map(w => ({
      top: (
        <>
          <Link to={hubPath.generatedDraft(w.id)} className="text-primary-500">
            {w.title}
          </Link>{" "}
          <span className="text-sm text-typography-700">{c.stage[w.stage]}</span>
        </>
      ),
      under: w.why,
    }))}
  />
);

/**
 * Strategy › Plan (01-01): the strategy as the Hub agent reads it now, its goals with today's
 * numbers, and under each goal the work it chose. Read-only: the strategy is the owner's, and what
 * pulls apart in it is a question in Decisions.
 */
export const HubPlan: React.FC = () => {
  const query = useGetHubPlanQuery(undefined, hubWatch(true));
  return (
    <HubQueryState query={query}>
      <PlanPage plan={query.data?.plan ?? null} />
    </HubQueryState>
  );
};

const PlanPage: React.FC<{ plan: Plan | null }> = ({ plan }) => {
  if (!plan)
    return (
      <p role="note" className="m-0 text-base text-typography-900">
        {c.none}
      </p>
    );
  const other = plan.work.filter(w => !plan.goals.some(g => g.id === w.goalId));
  return (
    <div className="flex flex-col gap-5" data-testid="hub-plan">
      <p className="m-0 text-sm text-typography-700">
        {c.help} {c.made(dayLabel(plan.at.slice(0, 10)))}.
      </p>
      <Block title={plan.challenge}>
        <p className="m-0 text-base text-typography-900">{plan.approach}</p>
        {plan.limits.length > 0 && (
          <div>
            <h4 className="m-0 text-sm font-semibold text-typography-900">{c.limits}</h4>
            <ul className="m-0 mt-1 list-disc pl-5 text-sm text-typography-700">
              {plan.limits.map(l => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
      </Block>
      <Block title={c.goals} help={plan.together}>
        {plan.goals.map(g => {
          const work = plan.work.filter(w => w.goalId === g.id);
          return (
            <div
              key={g.id}
              className="flex flex-col gap-2 border-0 border-t border-solid border-border-light pt-3"
            >
              <h4 className="m-0 text-base font-semibold text-typography-900">{g.name}</h4>
              <p className="m-0 text-sm text-typography-700">
                {g.value === null
                  ? c.noNumber
                  : c.today(withUnit(g.value, g.unit), g.measuredOn && dayLabel(g.measuredOn))}
                {g.why && `. ${g.why}`}
              </p>
              {work.length ? (
                <Work work={work} />
              ) : (
                <p className="m-0 text-sm text-typography-700">{c.nothingFor}</p>
              )}
            </div>
          );
        })}
        {other.length > 0 && <Work work={other} />}
      </Block>
      {plan.tasks.length > 0 && (
        <Block title={c.team}>
          <Rows rows={plan.tasks.map(t => ({ top: t.what, under: t.why }))} />
        </Block>
      )}
      {plan.learned.length > 0 && (
        <Block title={c.learned}>
          <Rows
            rows={plan.learned.map(l => ({
              top: l.what,
              under: l.suggest && c.suggest(l.suggest),
            }))}
          />
        </Block>
      )}
      {plan.conflicts.length > 0 && (
        <Block title={c.open} help={c.openHelp}>
          <Rows rows={plan.conflicts.map(x => ({ top: x.question, under: x.reading }))} />
        </Block>
      )}
    </div>
  );
};
