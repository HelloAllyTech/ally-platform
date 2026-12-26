import "@carbon/charts/styles.css";

import React, { useMemo, useState } from "react";

import { Button, Dialog, Spinner } from "@ally-ui-mono/design-system";
import {
  type HubAgentLesson,
  type HubAgentLessonChange,
  useGetHubAgentLessonsQuery,
  useGetHubAgentOverrulesQuery,
  useGetHubAgentResultsQuery,
  useRemoveHubAgentLessonMutation,
  useRestoreHubAgentLessonMutation,
} from "@api/productHubGenerator";
import { StackedBarChart } from "@components/charts";

import { PALETTE, stackedBarOpts } from "../../Analytics/chartKit";
import { hubAgentCopy, shortDate } from "../copy";
import { type HubQueryLike, isNotFound } from "../hubLive";
import { runHubSaveOk } from "./feedback";
import { Hint, SettingsBlock, Tick } from "./SettingsParts";

const l = hubAgentCopy.settings.learned;
const o = hubAgentCopy.settings.overruled;
const b = hubAgentCopy.settings.better;

/** Loading, or why there is nothing to show. */
const NotLoaded: React.FC<{ query: HubQueryLike; failed: string }> = ({ query, failed }) =>
  query.isError ? (
    <div role="alert" className="flex items-center gap-3 text-base">
      <span className="min-w-0">{failed}</span>
      <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
        {hubAgentCopy.settings.retry}
      </Button>
    </div>
  ) : (
    <Spinner label="Loading" />
  );

/** An ally-be from before 12-25 has neither list: the tab stays as it was. */
const isOlder = (query: HubQueryLike) => !query.data && isNotFound(query.error);

const CHANGES_SHOWN = 3;

/** 12-25: what the agent changed in its lessons by itself, each with why and an undo. */
const LessonChanges: React.FC<{ changes: HubAgentLessonChange[] }> = ({ changes }) => {
  const [all, setAll] = useState(false);
  const [restore, { isLoading }] = useRestoreHubAgentLessonMutation();
  const c = l.changes;
  const shown = all ? changes : changes.slice(0, CHANGES_SHOWN);
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-base font-semibold">{c.title}</h4>
      <Hint>{c.note}</Hint>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map(x => {
          const why = c.why[x.kind]?.(x.count, x.of) ?? "";
          return (
            <li
              key={x.id}
              data-testid="hub-agent-lesson-change"
              className="flex items-start justify-between gap-3 border-0 border-t border-solid border-border-light py-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="break-words text-base text-typography-700">
                  {c.was}: {x.was.map(t => `“${t}”`).join(" ")}
                </span>
                <span className="break-words text-base">
                  {x.now ? `${c.now}: “${x.now}”` : c.gone}
                </span>
                <span className="text-sm text-typography-700">
                  {why} · {shortDate(x.at)}
                </span>
              </div>
              {x.canUndo && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isLoading}
                  aria-label={c.undoName(x.was[0])}
                  onClick={() => void runHubSaveOk(() => restore(x.id), c.undone)}
                >
                  {c.undo}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {changes.length > shown.length && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            {c.more(changes.length - shown.length)}
          </Button>
        </div>
      )}
    </section>
  );
};

/** 12-25: what the agent learned about writing proposals; anyone here can remove a lesson. */
export const LearnedBlock: React.FC<{ use: boolean; onUse: (use: boolean) => void }> = ({
  use,
  onUse,
}) => {
  const query = useGetHubAgentLessonsQuery();
  const [removing, setRemoving] = useState<HubAgentLesson | null>(null);
  const [remove, { isLoading }] = useRemoveHubAgentLessonMutation();
  if (isOlder(query)) return null;
  const lessons = query.data?.lessons;
  return (
    <SettingsBlock
      title={l.title}
      summary={lessons ? l.summary(lessons.length, use) : ""}
      testId="hub-block-learned"
    >
      <Tick id="hub-agent-useLessons" label={l.use} checked={use} onChange={onUse} />
      <Hint>{l.note}</Hint>
      {!lessons ? (
        <NotLoaded query={query} failed={l.failed} />
      ) : !lessons.length ? (
        <p className="m-0 text-base">{l.none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {lessons.map(x => {
            const from = [l.from[x.from] ?? l.from.check, x.about && `“${x.about}”`]
              .filter(Boolean)
              .join(": ");
            return (
              <li
                key={x.id}
                data-testid="hub-agent-lesson"
                className="flex items-start justify-between gap-3 border-0 border-t border-solid border-border-light py-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="break-words text-base">{x.text}</span>
                  <span className="flex min-w-0 gap-1 text-sm text-typography-700">
                    <span className="min-w-0 truncate" title={from}>
                      {from}
                    </span>
                    <span className="shrink-0">· {shortDate(x.createdAt)}</span>
                  </span>
                  {x.results && (
                    <span
                      className="break-words text-sm text-typography-700"
                      data-testid="hub-agent-lesson-results"
                    >
                      {l.results(x.results)}
                    </span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={l.removeName(x.text)}
                  onClick={() => setRemoving(x)}
                >
                  {l.remove}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {lessons?.some(x => x.results) && <Hint>{l.resultsNote}</Hint>}
      {!!query.data?.changes?.length && <LessonChanges changes={query.data.changes} />}
      {removing && (
        <Dialog
          open
          title={l.confirmTitle}
          size="sm"
          onOpenChange={o => {
            if (!o) (() => setRemoving(null))();
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                {l.cancel}
              </Button>
              <Button
                variant="danger"
                disabled={isLoading}
                onClick={() =>
                  void runHubSaveOk(() => remove(removing.id), l.removed).then(
                    ok => ok && setRemoving(null),
                  )
                }
              >
                {l.remove}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-base">
            <p className="m-0">“{removing.text}”</p>
            <p className="m-0 text-typography-700">{l.confirm}</p>
          </div>
        </Dialog>
      )}
    </SettingsBlock>
  );
};

const KINDS = ["accepted", "edited", "rejected"] as const;
const COLOURS = {
  [b.accepted]: PALETTE.blue,
  [b.edited]: PALETTE.teal,
  [b.rejected]: PALETTE.magenta,
};
const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const bars = stackedBarOpts({ leftTitle: b.axis, colorScale: COLOURS, height: "240px" });
/** Whole proposals only on the axis. */
const wholeOnly = (tick: number | Date) => (Number.isInteger(Number(tick)) ? String(tick) : "");
const OPTIONS = {
  ...bars,
  axes: { ...bars.axes, left: { ...bars.axes.left, ticks: { formatter: wholeOnly } } },
};

/** 12-26: accepted, edited and rejected proposals, month by month. The whole agent, not lessons. */
export const GettingBetterBlock: React.FC = () => {
  const query = useGetHubAgentResultsQuery();
  const months = query.data?.months;
  const data = useMemo(
    () =>
      (months ?? []).flatMap(m =>
        KINDS.map(k => ({ group: b[k], key: monthName(m.month), value: m[k] })),
      ),
    [months],
  );
  if (isOlder(query)) return null;
  const latest = months?.[months.length - 1];
  const since = query.data?.lessonsSince;
  return (
    <SettingsBlock
      title={b.title}
      summary={months ? b.summary(data.reduce((n, d) => n + d.value, 0)) : ""}
      testId="hub-block-better"
    >
      {!months ? (
        <NotLoaded query={query} failed={b.failed} />
      ) : !latest ? (
        <p className="m-0 text-base">{b.none}</p>
      ) : (
        <>
          <p className="m-0 text-base">{b.month(monthName(latest.month), latest)}</p>
          <div className="min-w-0 overflow-hidden" data-testid="hub-agent-better-chart">
            <StackedBarChart data={data} options={OPTIONS as never} />
          </div>
          <Hint>{since ? b.since(shortDate(since) ?? "") : b.notSince}</Hint>
          <Hint>{b.note}</Hint>
        </>
      )}
    </SettingsBlock>
  );
};

/** 12-25: per check, what product owners decided on the proposals it doubted. Only shown. */
export const OverruledBlock: React.FC = () => {
  const query = useGetHubAgentOverrulesQuery();
  if (isOlder(query)) return null;
  const rows = query.data?.overrules;
  return (
    <SettingsBlock
      title={o.title}
      summary={rows ? o.summary(rows.length) : ""}
      testId="hub-block-overruled"
    >
      {!rows ? (
        <NotLoaded query={query} failed={o.failed} />
      ) : !rows.length ? (
        <p className="m-0 text-base">{o.none}</p>
      ) : (
        <>
          <Hint>{o.intro}</Hint>
          <ul className="m-0 flex list-none flex-col p-0">
            {rows.map(x => (
              <li
                key={x.check}
                data-testid="hub-agent-overrule"
                className="flex items-baseline justify-between gap-3 border-0 border-t border-solid border-border-light py-3 text-base"
              >
                <span className="min-w-0 truncate">{o.checks[x.check] ?? x.check}</span>
                <span className="shrink-0 text-sm text-typography-700">
                  {o.counts(x.accepted, x.rejected)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Hint>{o.note}</Hint>
    </SettingsBlock>
  );
};
