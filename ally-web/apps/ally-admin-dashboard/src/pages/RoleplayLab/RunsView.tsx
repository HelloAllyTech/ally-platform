import React, { useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  useGetRoleplayLabRoleplaysQuery,
  useGetRoleplayLabRunQuery,
  useGetRoleplayLabRunsQuery,
  type RoleplayLabRunSummary,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Checkbox, Select } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CopyRef } from "./CopyRef";
import { FeedbackForm } from "./FeedbackForm";
import { ErrorNote } from "./LabPanels";
import { humanize } from "./labProtocol";
import { formatRunLength } from "./labRuns";
import { FeedbackList, RunLog } from "./RunReview";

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
  // Staff runs (the Lab tab) and counselor runs (released roleplays) told apart.
  const [audience, setAudience] = useState<"" | "staff" | "counselor">("");
  const filterKey = `${code}|${mine}|${audience}`;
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
        <div className="w-56">
          <Select
            id="roleplay-lab-runs-audience"
            labelText={en.roleplayLabRelease.runs.audienceFilter}
            value={audience}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
              setAudience(event.target.value as "" | "staff" | "counselor")
            }
          >
            <SelectItem value="" text={en.roleplayLabRelease.runs.all} />
            <SelectItem value="staff" text={en.roleplayLabRelease.runs.staff} />
            <SelectItem value="counselor" text={en.roleplayLabRelease.runs.counselor} />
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
              filter={{ code: code || undefined, mine, before, audience: audience || undefined }}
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
  filter: { code?: string; mine: boolean; before?: number; audience?: "staff" | "counselor" };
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
        <DsButton
          variant="link"
          size="sm"
          aria-label={t.open(run.ref)}
          onClick={() => onOpen(run.ref)}
        >
          {run.ref}
        </DsButton>
      </td>
      <td className={cell}>
        {run.roleplayTitle}
        <span className="block text-xs text-typography-500">v{run.roleplayVersion}</span>
      </td>
      <td className={cell}>
        {run.playedBy?.name ?? t.formerUser}
        {run.audience === "counselor" ? (
          <span className="block text-xs text-typography-500">
            {en.roleplayLabRelease.runs.counselorAt(run.organization?.name ?? "—")}
          </span>
        ) : null}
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
                run.voice ? t.voice(run.voice.name, run.voice.provider, run.voice.source) : null,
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
