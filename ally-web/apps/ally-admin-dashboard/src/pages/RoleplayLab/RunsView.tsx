import React, { useState } from "react";

import { Button, Checkbox, Select, SelectItem } from "@ally-ui-mono/ui-shared";
import {
  useGetRoleplayLabRoleplaysQuery,
  useGetRoleplayLabRunQuery,
  useGetRoleplayLabRunsQuery,
  type RoleplayLabRunDetail,
  type RoleplayLabRunSummary,
} from "@api";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CopyRef } from "./CopyRef";
import { FeedbackForm } from "./FeedbackForm";
import { ActivityPanel, ConversationPanel, ReportPanel } from "./LabPanels";
import { humanize } from "./labProtocol";
import { formatRunLength } from "./labRuns";

import type { CaptionLine } from "./labProtocol";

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

interface RunsListProps {
  code: string;
  mine: boolean;
  onFilter: (next: { code: string; mine: boolean }) => void;
  onOpen: (ref: string) => void;
}

/** Every recorded run, newest first, filtered by roleplay code and "only mine". */
export const RunsList: React.FC<RunsListProps> = ({ code, mine, onFilter, onOpen }) => {
  const t = en.roleplayLab.runs;
  const { data: catalog } = useGetRoleplayLabRoleplaysQuery();
  const codes = (catalog?.roleplays ?? []).filter(r => r.code);
  // Each "Show older runs" adds the cursor of the next page; each page is its own cached query.
  const [cursors, setCursors] = useState<(number | undefined)[]>([undefined]);
  const filterKey = `${code}|${mine}`;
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
              onFilter({ code: event.target.value, mine })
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
            onFilter({ code, mine: checked })
          }
        />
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
              filter={{ code: code || undefined, mine, before }}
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
  filter: { code?: string; mine: boolean; before?: number };
  first: boolean;
  last: boolean;
  onOpen: (ref: string) => void;
  onOlder: (before: number) => void;
}> = ({ filter, first, last, onOpen, onOlder }) => {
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
  if (first && runs.length === 0) return note(t.empty);
  return (
    <tbody>
      {runs.map(run => (
        <RunRow key={run.id} run={run} onOpen={onOpen} />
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

const RunRow: React.FC<{ run: RoleplayLabRunSummary; onOpen: (ref: string) => void }> = ({
  run,
  onOpen,
}) => {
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
      <td className={cell}>{run.playedBy?.name ?? t.formerUser}</td>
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
        {run.feedbackCount ? (
          t.feedbackSummary(run.feedbackCount, run.averageRating)
        ) : (
          <span className="text-typography-500">{t.noFeedback}</span>
        )}
      </td>
    </tr>
  );
};

/** The saved transcript as the Conversation panel's lines. */
const transcriptLines = (run: RoleplayLabRunDetail): CaptionLine[] =>
  run.transcript.map(line => ({
    id: String(line.seq),
    speaker: line.speaker === "player" ? "you" : "character",
    text: line.text,
  }));

/** One run: what was said, what each agent did, the report, and all feedback on it. */
export const RunDetail: React.FC<{ runRef: string; onBack: () => void }> = ({ runRef, onBack }) => {
  const t = en.roleplayLab.run;
  const { data: run, isLoading, isError, error, refetch } = useGetRoleplayLabRunQuery(runRef);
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
            </div>
            <p className="text-xs text-typography-500">
              {[
                t.versionAndLanguage(run.roleplayVersion, run.language),
                formatDateTime(run.startedAt),
                formatRunLength(run.durationS),
                run.endReason ? humanize(run.endReason) : null,
                t.playedBy(run.playedBy?.name ?? en.roleplayLab.runs.formerUser),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {!run.hasLog && <p className="text-sm text-typography-600 max-w-[80ch]">{t.noLog}</p>}
          {run.trimmed && <p className="text-xs text-typography-500">{t.trimmed}</p>}
          {run.hasLog && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:h-[60dvh]">
              <ConversationPanel lines={transcriptLines(run)} youLabel={t.player} />
              <ActivityPanel entries={run.activity} />
              <ReportPanel report={run.report} />
            </div>
          )}
          <section className="flex flex-col gap-3" aria-label={t.feedbackTitle}>
            <h2 className="text-base text-typography-900 font-secondary">{t.feedbackTitle}</h2>
            {run.feedback.length === 0 ? (
              <p className="text-sm text-typography-500">{t.feedbackEmpty}</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {run.feedback.map(item => (
                  <li key={item.id} className="rounded-lg border border-border-light p-3">
                    <p className="text-xs text-typography-500">
                      {t.feedbackBy(
                        item.by?.name ?? en.roleplayLab.runs.formerUser,
                        formatDateTime(item.createdAt),
                      )}
                      {item.rating !== null && (
                        <span className="text-typography-900"> · {t.ratingValue(item.rating)}</span>
                      )}
                    </p>
                    {item.whatWorked && (
                      <p className="pt-1 text-sm text-typography-900">
                        <span className="text-xs text-green-700">
                          {en.roleplayLab.whatWorked}:{" "}
                        </span>
                        {item.whatWorked}
                      </p>
                    )}
                    {item.whatToChange && (
                      <p className="pt-1 text-sm text-typography-900">
                        <span className="text-xs text-amber-700">
                          {en.roleplayLab.whatToChange}:{" "}
                        </span>
                        {item.whatToChange}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <FeedbackForm key={run.id} runRef={run.ref} />
          </section>
        </>
      )}
    </div>
  );
};
