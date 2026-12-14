import React, { useState } from "react";

import { Button, Checkbox, Select, SelectItem, Tag } from "@ally-ui-mono/ui-shared";
import {
  useGetRoleplayLabRoleplaysQuery,
  useGetRoleplayLabRunQuery,
  useGetRoleplayLabRunsQuery,
  type RoleplayLabPracticePlayer,
  type RoleplayLabRunPlayers,
  type RoleplayLabRunSummary,
} from "@api";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CopyRef } from "./CopyRef";
import { FeedbackForm } from "./FeedbackForm";
import { humanize } from "./labProtocol";
import { formatRunLength, practicePlayerName } from "./labRuns";
import { FeedbackList, RunLog } from "./RunReview";

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

const cell = "px-3 py-2 text-sm text-typography-900 align-top";
const head = "px-3 py-2 text-left text-xs font-normal text-typography-500";
const chip = "h-8 cursor-pointer rounded-full border px-3 text-sm";

/** The "Played by" filter's chips, in order. All, the default, shows both. */
export const RUN_PLAYERS: RoleplayLabRunPlayers[] = ["people", "practice", "all"];

/** "Practice · The listener": the player's name from the catalog, or its key if it isn't there. */
const PracticeBadge: React.FC<{ playerKey: string; players: RoleplayLabPracticePlayer[] }> = ({
  playerKey,
  players,
}) => (
  <Tag type="purple" size="sm">
    {en.roleplayLab.runs.practiceBadge(practicePlayerName(playerKey, players))}
  </Tag>
);

interface RunsListProps {
  code: string;
  mine: boolean;
  /** People's runs, practice players' runs, or both. */
  players?: RoleplayLabRunPlayers;
  onFilter: (next: { code: string; mine: boolean; players: RoleplayLabRunPlayers }) => void;
  onOpen: (ref: string) => void;
}

/**
 * Every recorded run, newest first, filtered by roleplay code, "only mine", and who played it:
 * people or practice players (AI counselors). Practice runs are marked with their player.
 */
export const RunsList: React.FC<RunsListProps> = ({
  code,
  mine,
  players = "all",
  onFilter,
  onOpen,
}) => {
  const t = en.roleplayLab.runs;
  const { data: catalog } = useGetRoleplayLabRoleplaysQuery();
  const codes = (catalog?.roleplays ?? []).filter(r => r.code);
  const practicePlayers = catalog?.practicePlayers ?? [];
  // Each "Show older runs" adds the cursor of the next page; each page is its own cached query.
  const [cursors, setCursors] = useState<(number | undefined)[]>([undefined]);
  const filterKey = `${code}|${mine}|${players}`;
  const [shownFor, setShownFor] = useState(filterKey);
  if (shownFor !== filterKey) {
    setShownFor(filterKey);
    setCursors([undefined]);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-72">
          <Select
            id="roleplay-lab-runs-code"
            labelText={t.roleplayFilter}
            value={code}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
              onFilter({ code: event.target.value, mine, players })
            }
          >
            <SelectItem value="" text={t.allRoleplays} />
            {codes.map(r => (
              <SelectItem key={r.code} value={r.code ?? ""} text={`${r.code} · ${r.title}`} />
            ))}
          </Select>
        </div>
        <Checkbox
          id="roleplay-lab-runs-mine"
          labelText={t.onlyMine}
          checked={mine}
          onChange={(_event: unknown, { checked }: { checked: boolean }) =>
            onFilter({ code, mine: checked, players })
          }
        />
        <div>
          <p id="roleplay-lab-runs-players" className="text-xs text-typography-700 pb-1">
            {t.playersFilter}
          </p>
          <div role="group" aria-labelledby="roleplay-lab-runs-players" className="flex gap-1">
            {RUN_PLAYERS.map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={players === option}
                onClick={() => onFilter({ code, mine, players: option })}
                className={
                  players === option
                    ? `${chip} border-primary-600 bg-primary-600 text-white`
                    : `${chip} border-border-light bg-white text-typography-900 hover:bg-gray-50`
                }
              >
                {t.players[option]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border-light">
        <table className="w-full">
          <thead className="border-b border-border-light">
            <tr>
              <th className={head}>{t.columns.run}</th>
              <th className={head}>{t.columns.roleplay}</th>
              <th className={head}>{t.columns.playedBy}</th>
              <th className={head}>{t.columns.when}</th>
              <th className={head}>{t.columns.length}</th>
              <th className={head}>{t.columns.ended}</th>
              <th className={head}>{t.columns.feedback}</th>
            </tr>
          </thead>
          {cursors.map((before, index) => (
            <RunsPage
              key={before ?? "first"}
              filter={{
                code: code || undefined,
                mine,
                before,
                players: players === "all" ? undefined : players,
              }}
              practicePlayers={practicePlayers}
              first={index === 0}
              last={index === cursors.length - 1}
              onOpen={onOpen}
              onOlder={next => setCursors(prev => [...prev, next])}
            />
          ))}
        </table>
      </div>
    </div>
  );
};

const RunsPage: React.FC<{
  filter: { code?: string; mine: boolean; before?: number; players?: RoleplayLabRunPlayers };
  practicePlayers: RoleplayLabPracticePlayer[];
  first: boolean;
  last: boolean;
  onOpen: (ref: string) => void;
  onOlder: (before: number) => void;
}> = ({ filter, practicePlayers, first, last, onOpen, onOlder }) => {
  const t = en.roleplayLab.runs;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabRunsQuery(filter);
  const note = (children: React.ReactNode) => (
    <tbody>
      <tr>
        <td colSpan={7} className="px-3 py-4 text-sm text-typography-500">
          {children}
        </td>
      </tr>
    </tbody>
  );
  if (isLoading) return note(t.loading);
  if (isError) {
    return note(
      <span className="flex items-center gap-3">
        {t.loadFailed}
        <Button kind="ghost" size="sm" onClick={() => refetch()}>
          {en.roleplayLab.retry}
        </Button>
      </span>,
    );
  }
  const runs = data?.runs ?? [];
  if (first && runs.length === 0) {
    return note(filter.players === "practice" ? t.emptyPractice : t.empty);
  }
  return (
    <tbody>
      {runs.map(run => (
        <RunRow key={run.id} run={run} practicePlayers={practicePlayers} onOpen={onOpen} />
      ))}
      {last && data?.nextBefore ? (
        <tr>
          <td colSpan={7} className="px-3 py-2">
            <Button kind="ghost" size="sm" onClick={() => onOlder(data.nextBefore as number)}>
              {t.older}
            </Button>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
};

const RunRow: React.FC<{
  run: RoleplayLabRunSummary;
  practicePlayers: RoleplayLabPracticePlayer[];
  onOpen: (ref: string) => void;
}> = ({ run, practicePlayers, onOpen }) => {
  const t = en.roleplayLab.runs;
  return (
    <tr className="border-b border-border-light last:border-b-0">
      <td className={cell}>
        <button
          type="button"
          aria-label={t.open(run.ref)}
          onClick={() => onOpen(run.ref)}
          className="cursor-pointer font-mono text-xs text-primary-600 underline"
        >
          {run.ref}
        </button>
      </td>
      <td className={cell}>
        {run.roleplayTitle}
        <span className="block text-xs text-typography-500">v{run.roleplayVersion}</span>
      </td>
      <td className={cell}>
        {run.practicePlayer ? (
          <>
            <PracticeBadge playerKey={run.practicePlayer} players={practicePlayers} />
            {run.playedBy && (
              <span className="block text-xs text-typography-500">
                {t.startedBy(run.playedBy.name)}
              </span>
            )}
          </>
        ) : (
          (run.playedBy?.name ?? t.formerUser)
        )}
      </td>
      <td className={cell}>{formatDateTime(run.startedAt)}</td>
      <td className={cell}>{formatRunLength(run.durationS)}</td>
      <td className={cell}>
        {run.hasLog ? (
          humanize(run.endReason ?? "")
        ) : (
          <span className="text-typography-500">{t.noLog}</span>
        )}
      </td>
      <td className={cell}>
        {run.feedbackCount || run.commentCount ? (
          <>
            {run.feedbackCount ? t.feedbackSummary(run.feedbackCount, run.averageRating) : null}
            {run.commentCount ? (
              <span className="block text-xs text-typography-500">
                {en.roleplayLab.comments.count(run.commentCount)}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-typography-500">{t.noFeedback}</span>
        )}
      </td>
    </tr>
  );
};

/**
 * One run: what was said (open for comments on any words), what each agent did, the report, and
 * all feedback on it.
 */
export const RunDetail: React.FC<{ runRef: string; onBack: () => void }> = ({ runRef, onBack }) => {
  const t = en.roleplayLab.run;
  const { data: run, isLoading, isError, error, refetch } = useGetRoleplayLabRunQuery(runRef);
  const { data: catalog } = useGetRoleplayLabRoleplaysQuery();
  const playedBy = run?.playedBy?.name ?? en.roleplayLab.runs.formerUser;
  const notFound =
    isError && typeof error === "object" && error !== null && "status" in error
      ? error.status === 404
      : false;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button kind="ghost" size="sm" onClick={onBack}>
          {t.back}
        </Button>
      </div>
      {isLoading && <p className="text-sm text-typography-500">{t.loading}</p>}
      {isError && (
        <div className="flex flex-col items-start gap-3">
          <ErrorNote>{notFound ? t.notFound : t.loadFailed}</ErrorNote>
          {!notFound && (
            <Button kind="tertiary" size="md" onClick={() => refetch()}>
              {en.roleplayLab.retry}
            </Button>
          )}
        </div>
      )}
      {run && (
        <>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg text-typography-900 font-secondary">{run.roleplayTitle}</h2>
              <CopyRef value={run.ref} help={en.roleplayLab.runHelp} />
              {run.practicePlayer && (
                <PracticeBadge
                  playerKey={run.practicePlayer}
                  players={catalog?.practicePlayers ?? []}
                />
              )}
            </div>
            <p className="text-xs text-typography-500">
              {[
                t.versionAndLanguage(run.roleplayVersion, run.language),
                formatDateTime(run.startedAt),
                formatRunLength(run.durationS),
                run.endReason ? humanize(run.endReason) : null,
                run.practicePlayer
                  ? run.playedBy && en.roleplayLab.runs.startedBy(playedBy)
                  : t.playedBy(playedBy),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {!run.hasLog && <p className="text-sm text-typography-600 max-w-[80ch]">{t.noLog}</p>}
          {run.trimmed && <p className="text-xs text-typography-500">{t.trimmed}</p>}
          {run.hasLog && <RunLog run={run} youLabel={t.player} />}
          <section className="flex flex-col gap-3" aria-label={t.feedbackTitle}>
            <h2 className="text-base text-typography-900 font-secondary">{t.feedbackTitle}</h2>
            <FeedbackList run={run} />
            <FeedbackForm key={run.id} runRef={run.ref} />
          </section>
        </>
      )}
    </div>
  );
};
