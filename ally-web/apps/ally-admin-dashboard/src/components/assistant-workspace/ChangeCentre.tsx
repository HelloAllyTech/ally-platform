import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Button, Skeleton, Tabs, ToggleChip } from "@ally-ui-mono/design-system";
import {
  useApplyAssistantWaitingChangesMutation,
  useDiscardAssistantWaitingChangeMutation,
  useGetAssistantChangeHistoryQuery,
  useGetAssistantCopilotActionLogQuery,
  useGetAssistantWaitingChangesQuery,
  useRestoreAssistantChangeMutation,
  useUndoAssistantChangeMutation,
} from "@api";
import type {
  AssistantChangeHistoryRow,
  AssistantCopilotActionLogEntry,
  AssistantWaitingChange,
} from "@types";

import { WS } from "./copy";
import { showFieldValue, showValue } from "./fieldValue";

const H = WS.history;
const W = WS.waiting;

type Source = "all" | "form" | "copilot" | "knowledge" | "allBots";

const A = H.allBots;

/** An Open link the server gave: only this app's own assistant paths are followed. */
const OPEN_PATH = /^\/assistants\/[A-Za-z0-9-]+(\?[A-Za-z0-9=&_-]*)?$/;

/**
 * AF3-M: the action log as a History section. Every change the Copilot made, and every analysis it
 * ran, across the bots this person works on (one organisation), newest first, each with Open to that
 * bot's History, where a change's Undo is.
 */
export const CopilotActionLog: React.FC<{ chatbotId: string }> = ({ chatbotId }) => {
  const log = useGetAssistantCopilotActionLogQuery(chatbotId);
  if (log.isLoading) return <Skeleton />;
  if (log.isError)
    return <p className="ally-error-gap ds-type-caption text-ds-danger">{A.failed}</p>;
  const entries = log.data?.entries ?? [];
  if (entries.length === 0) return <p className="ds-type-body-compact text-ds-muted">{A.empty}</p>;
  return (
    <ol className="ally-ws__rows" data-testid="action-log">
      {entries.map((entry: AssistantCopilotActionLogEntry, i) => (
        <li
          key={`${entry.kind}-${entry.at}-${i}`}
          className="ally-ws__row"
          data-testid="action-log-row"
        >
          <div className="ally-ws__row-main">
            <span className="ally-ws__row-title">
              {entry.kind === "change" ? entry.summary : A.analysis(entry.read_bots)}
            </span>
            {entry.kind === "change" && entry.undone && (
              <span className="ally-ws__tag ally-ws__tag--quiet">{H.undone}</span>
            )}
            {entry.kind === "analysis" && !entry.ok && (
              <span className="ally-ws__tag ally-ws__tag--quiet">{A.didNotRun}</span>
            )}
            <span className="ds-type-body-compact text-ds-muted ally-ws__row-meta">
              {entry.bot} · {entry.by} · {when(entry.at)}
            </span>
            {entry.kind === "change" && entry.can_undo && !entry.undone && (
              <span className="ds-type-body-compact text-ds-muted">{A.undoThere}</span>
            )}
            {entry.kind === "analysis" && (
              <details className="ally-ws__row-details">
                <summary className="ds-type-body-compact text-ds-muted">{A.receipt}</summary>
                {entry.datasets.map(d => (
                  <p key={d.name} className="ds-type-body-compact text-ds-muted">
                    {A.read(d.name, d.rows)}
                  </p>
                ))}
                {entry.ok && (
                  <p className="ds-type-body-compact text-ds-muted">
                    {A.gave(
                      entry.gave.numbers.length,
                      entry.gave.tables.length,
                      entry.gave.charts.length,
                    )}
                  </p>
                )}
                <p className="ds-type-body-compact text-ds-muted">{A.code(entry.code_sha256)}</p>
              </details>
            )}
          </div>
          {OPEN_PATH.test(entry.open) && (
            <Link
              className="ds-type-body-compact text-ds-muted"
              to={entry.open}
              aria-label={`${A.open}: ${entry.bot}`}
            >
              {A.open}
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
};

const when = (at: string) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      });
};

const whoOf = (row: AssistantChangeHistoryRow) =>
  row.actor === "copilot"
    ? row.who
      ? `${H.copilot} · ${row.who}`
      : H.copilot
    : row.actor === "system"
      ? H.system
      : (row.who ?? H.someone);

/**
 * Good Bots phase 2: a row said in plain words (it has `by`) carries its own state ("Live now.",
 * "Waiting to go live.") and, where it fits, its before and after, so the row doesn't repeat them.
 */
const inWords = (row: AssistantChangeHistoryRow) => typeof row.by === "string";

const errorText = (error: unknown) =>
  (error as { data?: { message?: string } })?.data?.message ?? H.failed409;

/** Good Bots phase 2: a passage the copilot added to a live good bot, waiting for Apply. */
const isPassage = (row: AssistantWaitingChange) =>
  row.area === "knowledge" || Boolean(row.field?.startsWith("knowledge."));

const passageText = (row: AssistantWaitingChange) => {
  const after = row.after as { text?: unknown } | null;
  return typeof after?.text === "string" ? after.text : showValue(row.after);
};

/**
 * One History timeline (story C7): settings and knowledge, newest first, who made each change and
 * whether it was the copilot, with one button per row: Undo on the newest change to a field,
 * "Restore this version" on an older one. Filter by source.
 */
export const HistoryTimeline: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  onChanged?: () => void;
}> = ({ chatbotId, canEdit, onChanged }) => {
  const history = useGetAssistantChangeHistoryQuery(chatbotId);
  const [undo, undoState] = useUndoAssistantChangeMutation();
  const [restore, restoreState] = useRestoreAssistantChangeMutation();
  const [source, setSource] = useState<Source>("all");
  const [problem, setProblem] = useState<string | null>(null);

  if (history.isLoading) return <Skeleton />;
  if (history.isError)
    return <p className="ally-error-gap ds-type-caption text-ds-danger">{H.failed}</p>;
  const rows = (history.data ?? []).filter(row =>
    source === "all"
      ? true
      : source === "knowledge"
        ? row.area === "knowledge"
        : row.origin === source,
  );

  const act = async (run: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await run();
      onChanged?.();
    } catch (error) {
      setProblem(errorText(error));
    }
  };
  const busy = undoState.isLoading || restoreState.isLoading;

  return (
    <div className="ally-ws__history" data-testid="history-timeline">
      {/* A filter, not navigation: a group of toggles that wraps, so none is hidden on a phone. */}
      <div role="group" aria-label={H.filter.label} className="ally-ws__filter">
        {(
          [
            ["all", H.filter.all],
            ["form", H.filter.form],
            ["copilot", H.filter.copilot],
            ["knowledge", H.filter.knowledge],
            ["allBots", A.filter],
          ] as [Source, string][]
        ).map(([id, label]) => (
          <ToggleChip key={id} selected={source === id} onClick={() => setSource(id)}>
            {label}
          </ToggleChip>
        ))}
      </div>
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
      {source === "allBots" ? (
        <CopilotActionLog chatbotId={chatbotId} />
      ) : rows.length === 0 ? (
        <p className="ds-type-body-compact text-ds-muted">{H.empty}</p>
      ) : (
        <ol className="ally-ws__rows">
          {rows.map(row => (
            <li key={row.id} className="ally-ws__row" data-testid="history-row">
              <div className="ally-ws__row-main">
                <span className="ally-ws__row-title">{row.summary}</span>
                {!inWords(row) && row.badge === "live_now" && (
                  <span className="ally-badge ally-ws__tag">{H.liveNow}</span>
                )}
                {!inWords(row) && row.badge === "waiting" && (
                  <span className="ally-badge ally-ws__tag">{H.waiting}</span>
                )}
                {row.undone && <span className="ally-ws__tag ally-ws__tag--quiet">{H.undone}</span>}
                {!inWords(row) && row.state === "discarded" && !row.undone && (
                  <span className="ally-ws__tag ally-ws__tag--quiet">{H.discarded}</span>
                )}
                <span className="ds-type-body-compact text-ds-muted ally-ws__row-meta">
                  {row.by ?? whoOf(row)} · {when(row.at)}
                </span>
                {row.valuesInTitle && row.costNote && (
                  <p className="ds-type-body-compact text-ds-muted">{row.costNote}</p>
                )}
                {!row.valuesInTitle && row.field && (row.before !== null || row.after !== null) && (
                  <details className="ally-ws__row-details">
                    <summary className="ds-type-body-compact text-ds-muted">{H.details}</summary>
                    <p className="ds-type-body-compact text-ds-muted">
                      {H.was}: {showFieldValue(row.field, row.before)}
                    </p>
                    <p className="ds-type-body-compact text-ds-muted">
                      {H.now}: {showFieldValue(row.field, row.after)}
                    </p>
                    {row.costNote && (
                      <p className="ds-type-body-compact text-ds-muted">{row.costNote}</p>
                    )}
                  </details>
                )}
              </div>
              {canEdit && row.action && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  aria-label={`${row.action === "undo" ? H.undo : H.restore}: ${row.summary}`}
                  onClick={() =>
                    void act(() =>
                      row.action === "undo"
                        ? undo({ chatbotId, eventId: row.id }).unwrap()
                        : restore({ chatbotId, eventId: row.id }).unwrap(),
                    )
                  }
                >
                  {row.action === "undo" ? H.undo : H.restore}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

/**
 * "Waiting to go live" (story C7, G4): each staged change with before and after, Discard on each,
 * and Apply all. Knowledge typed in the book never waits ("Live now"), and the panel says so; a
 * passage the copilot adds to a live good bot does (Good Bots phase 2), shown by its words.
 */
export const WaitingPanel: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  onChanged?: () => void;
}> = ({ chatbotId, canEdit, onChanged }) => {
  const waiting = useGetAssistantWaitingChangesQuery(chatbotId);
  const [applyAll, applyState] = useApplyAssistantWaitingChangesMutation();
  const [discard, discardState] = useDiscardAssistantWaitingChangeMutation();
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);

  if (waiting.isLoading) return <Skeleton />;
  const rows = waiting.data ?? [];

  const onApply = async () => {
    setNotice(null);
    try {
      const result = await applyAll({ chatbotId }).unwrap();
      // Name each field as the panel does, not by its internal name.
      const labelOf = (field: string) =>
        field === "sources"
          ? W.passage.sources
          : (rows.find(r => r.field === field)?.label ?? field);
      const missed = result.notApplied.map(n => W.notApplied(labelOf(n.field), n.errorCode));
      setNotice({
        text: [W.applied(result.applied.length), ...missed].join(" "),
        bad: missed.length > 0,
      });
      onChanged?.();
    } catch (error) {
      setNotice({
        text: (error as { data?: { message?: string } })?.data?.message ?? W.failed,
        bad: true,
      });
    }
  };

  return (
    <div className="ally-ws__waiting" data-testid="waiting-panel">
      <p className="ds-type-body-compact text-ds-muted">{W.knowledgeNote}</p>
      {notice && (
        <p
          className={
            notice.bad
              ? "ally-error-gap ds-type-caption text-ds-danger"
              : "ds-type-body-compact text-ds-muted"
          }
          role="status"
        >
          {notice.text}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="ds-type-body-compact text-ds-muted">{W.empty}</p>
      ) : (
        <>
          <ol className="ally-ws__rows">
            {rows.map(row => (
              <li key={row.id} className="ally-ws__row" data-testid="waiting-row">
                <div className="ally-ws__row-main">
                  {isPassage(row) ? (
                    <>
                      <span className="ally-ws__row-title">{W.passage.title}</span>
                      <span
                        className="ds-type-body-compact text-ds-muted"
                        data-testid="waiting-passage"
                      >
                        {passageText(row)}
                      </span>
                      <span className="ds-type-body-compact text-ds-muted">{W.passage.note}</span>
                    </>
                  ) : (
                    <>
                      <span className="ally-ws__row-title">{row.label ?? row.summary}</span>
                      <span className="ds-type-body-compact text-ds-muted">
                        {H.was}: {showFieldValue(row.field, row.before)}
                      </span>
                      <span className="ds-type-body-compact text-ds-muted">
                        {W.yours}: {showFieldValue(row.field, row.after)}
                      </span>
                    </>
                  )}
                  {row.who && (
                    <span className="ds-type-body-compact text-ds-muted ally-ws__row-meta">
                      {row.who}
                    </span>
                  )}
                  {row.changedSince && (
                    <div className="ally-ws__conflict" role="note" data-testid="waiting-conflict">
                      <span className="ally-badge ally-ws__tag">{W.conflict.tag}</span>
                      <p className="ds-type-body-compact text-ds-muted">
                        {W.conflict.body(showValue(row.changedSince.now))}
                      </p>
                    </div>
                  )}
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    disabled={discardState.isLoading || applyState.isLoading}
                    aria-label={`${W.discard}: ${isPassage(row) ? W.passage.title : (row.label ?? row.summary)}`}
                    onClick={async () => {
                      setNotice(null);
                      try {
                        await discard({ chatbotId, eventId: row.id }).unwrap();
                        onChanged?.();
                      } catch (error) {
                        setNotice({ text: errorText(error), bad: true });
                      }
                    }}
                  >
                    {W.discard}
                  </Button>
                )}
              </li>
            ))}
          </ol>
          {canEdit && (
            <Button
              variant="primary"
              disabled={applyState.isLoading}
              onClick={() => void onApply()}
              data-testid="apply-all"
            >
              {W.applyAll}
            </Button>
          )}
        </>
      )}
    </div>
  );
};

/**
 * History and, on a live assistant, "Waiting to go live", as tabs: one place to undo. Controlled
 * when `tab` is given, so the drawer's title follows the tab (P8: it said "Waiting to go live"
 * over the History).
 */
export const ChangeCentre: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  live: boolean;
  initial?: "history" | "waiting";
  tab?: "history" | "waiting";
  onTab?: (tab: "history" | "waiting") => void;
  onChanged?: () => void;
}> = ({ chatbotId, canEdit, live, initial = "history", tab: shown, onTab, onChanged }) => {
  const [own, setOwn] = useState<"history" | "waiting">(live ? initial : "history");
  const tab = shown ?? own;
  const setTab = (next: "history" | "waiting") => {
    setOwn(next);
    onTab?.(next);
  };
  return (
    <div className="ally-ws__centre" data-testid="change-centre">
      {live && (
        <Tabs
          variant="segmented"
          label={WS.head.history}
          value={tab}
          onValueChange={value => setTab(value as "history" | "waiting")}
          items={[
            { value: "history", label: H.title, content: null },
            { value: "waiting", label: W.title, content: null },
          ]}
        />
      )}
      {tab === "waiting" && live ? (
        <WaitingPanel chatbotId={chatbotId} canEdit={canEdit} onChanged={onChanged} />
      ) : (
        <HistoryTimeline chatbotId={chatbotId} canEdit={canEdit} onChanged={onChanged} />
      )}
    </div>
  );
};
