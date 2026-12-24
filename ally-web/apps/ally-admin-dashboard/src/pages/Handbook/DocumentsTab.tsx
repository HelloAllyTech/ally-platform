import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import {
  OverflowMenuItem,
  ProgressBar,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableSelectAll,
  TableSelectRow,
} from "@ally-ui-mono/ui-shared";
import {
  useGetHandbookVersionsQuery,
  useRemoveHandbookSourceMutation,
  useRetryHandbookSourceMutation,
  useSetHandbookAliasMutation,
  type HandbookSource,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { OverflowMenu, Tag, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { AliasDialog } from "./AliasDialog";
import { DropZone } from "./DropZone";
import {
  formatAdded,
  problemLine,
  statusLabel,
  statusTip,
  statusWordOf,
  type StatusWord,
} from "./handbookStatus";
import { LoadFailed } from "./LoadFailed";
import { RemoveDialog } from "./RemoveDialog";

import type { HandbookTabContext } from "./handbookTabs";
import type { UploadEntry } from "./upload/useHandbookUploads";

const TAG_TYPE: Record<StatusWord, "gray" | "blue" | "green" | "red" | "cool-gray"> = {
  waiting: "gray",
  reading: "blue",
  ready: "green",
  failed: "red",
  duplicate: "cool-gray",
};

/**
 * One line of the table: a document the server knows, a file still going up this session, or both
 * (the server row appears the moment its label is reserved, while the file is still being sent).
 */
interface Row {
  key: string;
  source?: HandbookSource;
  entry?: UploadEntry;
}

/**
 * Documents: what was added, where each one is, and what to do about the ones that could not be
 * read (plans/book-ai §10.3). No filename column: the server never has one. A file added in this
 * page session shows its name under its label, from this page's memory alone, until a reload.
 */
export const DocumentsTab: React.FC<HandbookTabContext> = ({
  slug,
  sources,
  uploads,
  onChooseFiles,
}) => {
  const copy = en.handbook.documents;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [aliasTarget, setAliasTarget] = useState<HandbookSource | null>(null);
  const [aliasFailed, setAliasFailed] = useState(false);
  const [removeTargets, setRemoveTargets] = useState<HandbookSource[]>([]);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [setAlias, aliasState] = useSetHandbookAliasMutation();
  const [removeSource, removeState] = useRemoveHandbookSourceMutation();
  const [retrySource] = useRetryHandbookSourceMutation();
  // "In version 7": a document's version is an id; the versions list turns it into a number.
  const versionsQuery = useGetHandbookVersionsQuery(slug);
  const versionNumbers = useMemo(
    () => new Map((versionsQuery.data?.versions ?? []).map(v => [v.id, v.number])),
    [versionsQuery.data],
  );

  const rows = useMemo<Row[]>(() => {
    const bySource = new Map(uploads.entries.filter(e => e.sourceId).map(e => [e.sourceId, e]));
    const serverIds = new Set((sources.data ?? []).map(s => s.id));
    // An attempt that failed has already had its server row cleared: don't show both.
    const failedIds = new Set(
      uploads.entries.filter(e => e.phase === "failed" && e.sourceId).map(e => e.sourceId),
    );
    const local: Row[] = uploads.entries
      .filter(
        e =>
          e.phase !== "done" && (!e.sourceId || !serverIds.has(e.sourceId) || e.phase === "failed"),
      )
      .map(entry => ({ key: entry.key, entry }));
    const server: Row[] = (sources.data ?? [])
      .filter(s => s.status !== "removed" && !failedIds.has(s.id))
      .map(source => ({ key: source.id, source, entry: bySource.get(source.id) }));
    return [...local, ...server];
  }, [sources.data, uploads.entries]);

  const selectable = rows.filter(r => r.source).map(r => r.source as HandbookSource);
  const chosen = selectable.filter(s => selected.has(s.id));
  const allSelected = selectable.length > 0 && chosen.length === selectable.length;

  const toggle = (id: string, on: boolean) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const confirmRemove = async () => {
    setRemoveFailed(false);
    const results = await Promise.allSettled(
      removeTargets.map(t => removeSource({ slug, id: t.id }).unwrap()),
    );
    const done = results.filter(r => r.status === "fulfilled").length;
    if (done > 0) toast.success(en.handbook.toast.removed(done));
    const failedIds = new Set(
      removeTargets.filter((_, i) => results[i].status === "rejected").map(t => t.id),
    );
    setSelected(prev => new Set([...prev].filter(id => failedIds.has(id))));
    if (failedIds.size > 0) {
      setRemoveTargets(removeTargets.filter(t => failedIds.has(t.id)));
      setRemoveFailed(true);
    } else {
      setRemoveTargets([]);
    }
  };

  const retryMany = async (list: HandbookSource[]) => {
    const results = await Promise.allSettled(
      list.map(t => retrySource({ slug, id: t.id }).unwrap()),
    );
    const done = results.filter(r => r.status === "fulfilled").length;
    if (done > 0) toast.success(en.handbook.toast.retried(done));
    if (done < list.length) toast.error(en.handbook.toast.retryFailed);
    setSelected(new Set());
  };

  if (sources.isLoading && !sources.data) {
    return <SkeletonText paragraph lineCount={5} data-testid="handbook-documents-loading" />;
  }
  if (sources.isError && !sources.data) return <LoadFailed onRetry={sources.refetch} />;

  const retryable = chosen.filter(s => s.canRetry);

  return (
    <div className="flex flex-col gap-4" data-testid="handbook-documents">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg text-typography-900">{copy.heading}</h2>
        {rows.length > 0 && (
          <Button kind="primary" size="md" onClick={onChooseFiles}>
            {en.handbook.drop.chooseMore}
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <>
          <p className="text-sm text-typography-700" data-testid="handbook-documents-empty">
            {copy.empty}
          </p>
          <DropZone onChoose={onChooseFiles} />
        </>
      ) : (
        <>
          {chosen.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-3 border border-neutral-300 bg-neutral-50 px-4 py-2"
              role="region"
              aria-label={copy.selected(chosen.length)}
              data-testid="handbook-bulk-bar"
            >
              <span className="text-sm text-typography-900">{copy.selected(chosen.length)}</span>
              {retryable.length > 0 && (
                <Button kind="tertiary" size="sm" onClick={() => void retryMany(retryable)}>
                  {copy.retrySelected}
                </Button>
              )}
              <Tooltip description={en.handbook.actions.removeTip} align="bottom">
                <Button
                  kind="danger--tertiary"
                  size="sm"
                  onClick={() => {
                    setRemoveFailed(false);
                    setRemoveTargets(chosen);
                  }}
                >
                  {copy.removeSelected}
                </Button>
              </Tooltip>
              <Button kind="ghost" size="sm" onClick={() => setSelected(new Set())}>
                {copy.clearSelection}
              </Button>
            </div>
          )}

          <div className="overflow-x-auto">
            <Table
              aria-label={copy.tableLabel}
              size="lg"
              className="min-w-[56rem]"
              data-testid="handbook-table"
            >
              <TableHead>
                <TableRow>
                  <TableSelectAll
                    id="handbook-select-all"
                    name="handbook-select-all"
                    ariaLabel={copy.selectAll}
                    checked={allSelected}
                    indeterminate={chosen.length > 0 && !allSelected}
                    disabled={selectable.length === 0}
                    onSelect={() =>
                      setSelected(allSelected ? new Set() : new Set(selectable.map(s => s.id)))
                    }
                  />
                  <TableHeader className="min-w-[16rem]">{copy.columns.document}</TableHeader>
                  <TableHeader>{copy.columns.type}</TableHeader>
                  <TableHeader>{copy.columns.pages}</TableHeader>
                  <TableHeader>{copy.columns.added}</TableHeader>
                  <TableHeader>{copy.columns.status}</TableHeader>
                  <TableHeader>{copy.columns.keyPoints}</TableHeader>
                  <TableHeader className="min-w-[11rem]">{copy.columns.inVersion}</TableHeader>
                  <TableHeader>
                    <span className="sr-only">{copy.columns.actions}</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map(row => (
                  <DocumentRow
                    key={row.key}
                    row={row}
                    isSelected={Boolean(row.source && selected.has(row.source.id))}
                    onSelect={on => row.source && toggle(row.source.id, on)}
                    onEditAlias={() => {
                      setAliasFailed(false);
                      setAliasTarget(row.source ?? null);
                    }}
                    onRetry={() => row.source && void retryMany([row.source])}
                    onRemove={() => {
                      setRemoveFailed(false);
                      setRemoveTargets(row.source ? [row.source] : []);
                    }}
                    onRetryUpload={() => row.entry && uploads.retry(row.entry.key)}
                    onDismissUpload={() => row.entry && uploads.dismiss(row.entry.key)}
                    versionNumber={
                      row.source?.includedInVersion
                        ? (versionNumbers.get(row.source.includedInVersion) ?? null)
                        : null
                    }
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <AliasDialog
        target={aliasTarget}
        isWorking={aliasState.isLoading}
        failed={aliasFailed}
        onClose={() => setAliasTarget(null)}
        onSave={alias => {
          if (!aliasTarget) return;
          setAliasFailed(false);
          setAlias({ slug, id: aliasTarget.id, alias })
            .unwrap()
            .then(() => setAliasTarget(null))
            .catch(() => setAliasFailed(true));
        }}
      />
      <RemoveDialog
        targets={removeTargets.map(t => ({ id: t.id, label: t.label, keyPoints: t.noteCount }))}
        isWorking={removeState.isLoading}
        failed={removeFailed}
        onClose={() => setRemoveTargets([])}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  );
};

interface DocumentRowProps {
  row: Row;
  isSelected: boolean;
  onSelect: (on: boolean) => void;
  onEditAlias: () => void;
  onRetry: () => void;
  onRemove: () => void;
  onRetryUpload: () => void;
  onDismissUpload: () => void;
  /** The number of the version this document is in, once the versions list has said. */
  versionNumber: number | null;
}

const DocumentRow: React.FC<DocumentRowProps> = ({
  row,
  isSelected,
  onSelect,
  onEditAlias,
  onRetry,
  onRemove,
  onRetryUpload,
  onDismissUpload,
  versionNumber,
}) => {
  const copy = en.handbook.documents;
  const { source, entry } = row;

  // A file still on its way up, or one that failed to: the page's own memory describes it.
  const sending = entry && (entry.phase === "sending" || entry.phase === "preparing");
  const uploadFailed = entry?.phase === "failed";

  const word: StatusWord = uploadFailed
    ? "failed"
    : source
      ? statusWordOf(source.status)
      : "waiting";
  const label = source?.label ?? entry?.label ?? entry?.fileName ?? "";
  const primary = source?.alias || label;
  // The session-only name goes under the label, never in place of it once the label is known.
  const sessionName = entry && (source?.label || entry.label) ? entry.fileName : null;

  const problem = uploadFailed ? (entry?.problem ?? null) : source ? problemLine(source) : null;
  const stuck = source?.status === "uploading" && !entry;

  const percent = Math.round((entry?.progress ?? 0) * 100);

  return (
    <TableRow data-testid="handbook-row" data-status={word}>
      {source ? (
        <TableSelectRow
          id={`handbook-select-${source.id}`}
          name={`handbook-select-${source.id}`}
          ariaLabel={copy.selectRow(label)}
          checked={isSelected}
          onSelect={() => onSelect(!isSelected)}
        />
      ) : (
        <TableCell />
      )}
      <TableCell>
        <div className="flex flex-col gap-1">
          <span className="text-sm text-typography-900" data-testid="handbook-row-label">
            {primary}
          </span>
          {source?.alias && <span className="text-xs text-typography-600">{label}</span>}
          {sessionName && (
            <span className="flex items-center gap-1 text-xs text-typography-600">
              {/* The one place the real name appears: this page's memory, never saved. Excluded from
                  any capture tool, and shown with the reason. */}
              <span
                className="ph-no-capture"
                data-ph-no-capture="true"
                data-testid="handbook-session-name"
              >
                {sessionName}
              </span>
              <Tooltip label={copy.sessionName} align="top">
                <DsButton
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon={<TooltipIcon />}
                  aria-label={copy.sessionName}
                />
              </Tooltip>
            </span>
          )}
          {problem && (
            <span className="text-xs text-typography-800" data-testid="handbook-row-problem">
              {problem}
            </span>
          )}
          {stuck && <span className="text-xs text-typography-800">{copy.stuckUpload}</span>}
          {entry?.phase === "sending" && (
            <ProgressBar
              label={en.handbook.status.sending(percent)}
              hideLabel
              size="small"
              value={percent}
              max={100}
            />
          )}
        </div>
      </TableCell>
      <TableCell className="uppercase">{source?.fileType ?? entry?.fileType ?? ""}</TableCell>
      <TableCell>{source?.pages ?? copy.pagesUnknown}</TableCell>
      <TableCell>{source ? formatAdded(source.createdAt) : ""}</TableCell>
      <TableCell>
        <Tooltip description={statusTip(word)} align="top">
          <span className="inline-flex" tabIndex={0} data-testid="handbook-status">
            <Tag type={TAG_TYPE[word]} size="md">
              {sending && entry?.phase === "sending"
                ? en.handbook.status.sending(percent)
                : sending
                  ? en.handbook.status.preparing
                  : statusLabel(word)}
            </Tag>
          </span>
        </Tooltip>
      </TableCell>
      <TableCell>
        {source?.status === "ready" ? copy.keyPointsCount(source.noteCount) : ""}
      </TableCell>
      <TableCell>
        {source?.status === "ready"
          ? source.includedInVersion
            ? versionNumber !== null
              ? copy.inVersion(versionNumber)
              : copy.included
            : copy.waitingForUpdate
          : ""}
      </TableCell>
      <TableCell>
        {source ? (
          <OverflowMenu
            size="sm"
            flipped
            align="bottom"
            autoAlign
            iconDescription={copy.rowActions(label)}
            menuOptionsClass="handbook-row-menu"
          >
            <OverflowMenuItem
              itemText={source.alias ? en.handbook.actions.editAlias : en.handbook.actions.addAlias}
              onClick={onEditAlias}
            />
            {source.canRetry && (
              <OverflowMenuItem itemText={en.handbook.actions.retry} onClick={onRetry} />
            )}
            <OverflowMenuItem
              itemText={en.handbook.actions.remove}
              isDelete
              hasDivider
              onClick={onRemove}
            />
          </OverflowMenu>
        ) : uploadFailed ? (
          <div className="flex gap-2">
            {entry?.retryable && (
              <Button kind="tertiary" size="sm" onClick={onRetryUpload}>
                {en.handbook.actions.retry}
              </Button>
            )}
            <Button kind="ghost" size="sm" onClick={onDismissUpload}>
              {en.handbook.actions.dismiss}
            </Button>
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
};
