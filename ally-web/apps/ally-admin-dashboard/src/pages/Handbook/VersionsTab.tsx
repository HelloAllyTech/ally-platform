import React, { useState } from "react";

import { useSearchParams } from "react-router-dom";

import { SidePanel, Tooltip } from "@ally-ui-mono/ui-shared";
import {
  useGetHandbookVersionQuery,
  useGetHandbookVersionsQuery,
  type HandbookVersionReview,
  type HandbookVersionRow,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { shortDate, summaryLine, usd } from "./handbookRun";
import { LoadFailed } from "./LoadFailed";
import { RestoreDialog } from "./update/RestoreDialog";
import { VisibilitySwitch } from "./VisibilitySwitch";

import type { HandbookTabContext } from "./handbookTabs";

/**
 * Versions (PLAN §10.6): a timeline, newest first, "Version 7 · 3 Dec · +3 new, 22 updated", with
 * what it cost and whether it was a restore. Opening one shows Review changes; a past version can be
 * restored, which makes a NEW version (the dialog says exactly what happens first). The Hidden /
 * Live switch lives here too. `?version=<id>` opens a version's review straight away.
 */
export const VersionsTab: React.FC<HandbookTabContext> = ({ slug, overview, run }) => {
  const copy = en.handbook.versions;
  const [params, setParams] = useSearchParams();
  const openId = params.get("version");
  const [restoreTarget, setRestoreTarget] = useState<{ id: string; number: number } | null>(null);
  const list = useGetHandbookVersionsQuery(slug);

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("version", id);
    else next.delete("version");
    setParams(next);
  };

  const live = overview.data?.visibility === "live";
  const versions = list.data?.versions ?? [];
  const nextNumber = (versions[0]?.number ?? 0) + 1;
  const updateRunning = run?.status === "running";

  return (
    <div className="flex flex-col gap-6" data-testid="handbook-versions">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2 className="text-lg text-typography-900">{copy.heading}</h2>
        <VisibilitySwitch
          slug={slug}
          visibility={overview.data?.visibility}
          versionNumber={overview.data?.version?.number ?? null}
        />
      </div>

      {list.isLoading ? (
        <SkeletonText paragraph lineCount={4} />
      ) : list.isError ? (
        <LoadFailed onRetry={() => void list.refetch()} />
      ) : versions.length === 0 ? (
        <p className="text-sm text-typography-700" data-testid="handbook-versions-empty">
          {copy.empty}
        </p>
      ) : (
        <ol className="flex flex-col" aria-label={copy.listLabel}>
          {versions.map(version => (
            <VersionRow
              key={version.id}
              version={version}
              live={live}
              updateRunning={updateRunning}
              onOpen={() => setOpen(version.id)}
              onRestore={() => setRestoreTarget({ id: version.id, number: version.number })}
            />
          ))}
        </ol>
      )}

      <SidePanel
        open={openId !== null}
        onClose={() => setOpen(null)}
        title={
          versions.find(v => v.id === openId)
            ? copy.reviewTitle(versions.find(v => v.id === openId)!.number)
            : copy.open
        }
        className="w-full sm:w-[36rem]"
        closeLabel={en.handbook.chapter.close}
      >
        {openId && <Review slug={slug} id={openId} />}
      </SidePanel>

      <RestoreDialog
        slug={slug}
        target={restoreTarget}
        nextNumber={nextNumber}
        bookHidden={!live}
        updateRunning={updateRunning}
        onClose={() => setRestoreTarget(null)}
      />
    </div>
  );
};

const VersionRow: React.FC<{
  version: HandbookVersionRow;
  live: boolean;
  updateRunning: boolean;
  onOpen: () => void;
  onRestore: () => void;
}> = ({ version, live, updateRunning, onOpen, onRestore }) => {
  const copy = en.handbook.versions;
  const facts = [
    version.costUsd !== null ? copy.cost(usd(version.costUsd)) : null,
    version.restoredFrom !== null ? copy.restoredFrom(version.restoredFrom) : null,
  ].filter(Boolean);

  return (
    <li
      className="flex flex-col gap-2 border-b border-neutral-200 py-4 sm:flex-row sm:items-center sm:justify-between"
      data-testid="handbook-version"
      data-status={version.status}
    >
      <div className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-typography-900">
            {copy.row(version.number, shortDate(version.publishedAt))}
          </span>
          {version.status === "published" && (
            <Tag type={live ? "green" : "gray"} size="sm">
              {live ? copy.live : copy.currentHidden}
            </Tag>
          )}
          {version.status === "draft" && (
            <Tag type="warm-gray" size="sm">
              {copy.held}
            </Tag>
          )}
        </span>
        <span className="text-sm text-typography-700" data-testid="handbook-version-summary">
          {summaryLine(version.summary)}
        </span>
        {facts.length > 0 && (
          <span className="text-xs text-typography-600">{facts.join(" · ")}</span>
        )}
        {version.status === "draft" && (
          <span className="text-xs text-typography-600">{copy.heldNote}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button kind="ghost" size="sm" onClick={onOpen}>
          {copy.open}
        </Button>
        {version.status === "superseded" && (
          <Tooltip
            description={updateRunning ? copy.restoreUnavailableRunning : copy.restoreTip}
            align="top"
          >
            <span className="inline-flex">
              <Button kind="tertiary" size="sm" disabled={updateRunning} onClick={onRestore}>
                {copy.restore}
              </Button>
            </span>
          </Tooltip>
        )}
      </div>
    </li>
  );
};

const KIND_ORDER: HandbookVersionReview["changes"][number]["kind"][] = [
  "added",
  "updated",
  "merged",
  "removed",
];

/** Review changes: what went in, grouped added / updated / merged / removed, with size and note. */
const Review: React.FC<{ slug: string; id: string }> = ({ slug, id }) => {
  const copy = en.handbook.versions;
  const query = useGetHandbookVersionQuery({ slug, id });

  if (query.isLoading) return <SkeletonText paragraph lineCount={5} />;
  if (query.isError || !query.data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 p-4">
        <p className="text-sm text-typography-900">{copy.reviewFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => void query.refetch()}>
          {en.handbook.chapter.retry}
        </Button>
      </div>
    );
  }
  const review = query.data;
  return (
    <div className="flex flex-col gap-5 p-4" data-testid="handbook-version-review">
      <p className="text-sm text-typography-700">{summaryLine(review.summary)}</p>
      {review.status === "draft" && <p className="text-sm text-typography-700">{copy.heldNote}</p>}
      {review.changes.length === 0 && (
        <p className="text-sm text-typography-700">{copy.noChanges}</p>
      )}
      {KIND_ORDER.map(kind => {
        const changes = review.changes.filter(c => c.kind === kind);
        if (changes.length === 0) return null;
        return (
          <section key={kind} className="flex flex-col gap-2" aria-label={copy.kinds[kind]}>
            <h3 className="text-sm text-typography-700">
              {copy.kinds[kind]} ({changes.length})
            </h3>
            <ul className="flex flex-col gap-2">
              {changes.map(change => (
                <li
                  key={`${kind}-${change.nodeId}`}
                  className="flex flex-col gap-1 border-b border-neutral-100 pb-2"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm text-typography-900">
                    {change.title}
                    {change.grade && (
                      <Tag type="cool-gray" size="sm">
                        {en.handbook.grades[change.grade] ?? change.grade}
                      </Tag>
                    )}
                  </span>
                  {change.whatChanged && (
                    <span className="text-xs text-typography-700">{change.whatChanged}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
};
