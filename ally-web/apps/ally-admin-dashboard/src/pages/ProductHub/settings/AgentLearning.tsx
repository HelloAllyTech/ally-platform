import React, { useState } from "react";

import {
  type HubAgentLesson,
  type HubAgentLessonChange,
  useGetHubAgentLessonsQuery,
  useGetHubAgentOverrulesQuery,
  useRemoveHubAgentLessonMutation,
  useRestoreHubAgentLessonMutation,
} from "@api/productHubGenerator";

import { hubAgentCopy, shortDate } from "../copy";
import { Button } from "../HubButton";
import { InlineLoading, Modal } from "../HubControls";
import { type HubQueryLike, isNotFound } from "../hubLive";
import { runHubSaveOk } from "./feedback";
import { Hint, SettingsBlock, Tick } from "./SettingsParts";

const l = hubAgentCopy.settings.learned;
const o = hubAgentCopy.settings.overruled;

/** Loading, or why there is nothing to show. */
const NotLoaded: React.FC<{ query: HubQueryLike; failed: string }> = ({ query, failed }) =>
  query.isError ? (
    <div role="alert" className="flex items-center gap-3 text-base">
      <span className="min-w-0">{failed}</span>
      <Button kind="ghost" size="sm" onClick={() => void query.refetch()}>
        {hubAgentCopy.settings.retry}
      </Button>
    </div>
  ) : (
    <InlineLoading description="" />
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
                  kind="ghost"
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
          <Button kind="ghost" size="sm" onClick={() => setAll(true)}>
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
                </div>
                <Button
                  kind="ghost"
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
      {!!query.data?.changes?.length && <LessonChanges changes={query.data.changes} />}
      {removing && (
        <Modal
          open
          danger
          size="sm"
          modalHeading={l.confirmTitle}
          primaryButtonText={l.remove}
          secondaryButtonText={l.cancel}
          primaryButtonDisabled={isLoading}
          onRequestClose={() => setRemoving(null)}
          onRequestSubmit={() =>
            void runHubSaveOk(() => remove(removing.id), l.removed).then(
              ok => ok && setRemoving(null),
            )
          }
        >
          <div className="flex flex-col gap-3 text-base">
            <p className="m-0">“{removing.text}”</p>
            <p className="m-0 text-typography-700">{l.confirm}</p>
          </div>
        </Modal>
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
