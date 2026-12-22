import { FC, useMemo, useState } from "react";

import { Delete } from "@icons";
import { toast } from "sonner";

import { Search } from "@ally-ui-mono/ui-shared";
import { CrmContactLog, useAddCrmLogMutation, useDeleteCrmLogMutation } from "@api";
import { ActionConfirmationPopup, Button } from "@components";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

import { formatDay, formatTimestamp } from "./formatDay";
import { LogDatePicker, toIsoDay } from "./LogDatePicker";
import { useIsMobile } from "./useIsMobile";

const todayIso = () => toIsoDay(new Date());

/** Entries longer than this are clamped to a few lines with a "Show more" toggle. */
const CLAMP_CHARS = 220;

/** Newest conversation first: by the day it happened, then by when it was logged. */
export const sortLogsNewestFirst = (logs: CrmContactLog[]): CrmContactLog[] =>
  [...logs].sort((a, b) =>
    a.occurredOn !== b.occurredOn
      ? a.occurredOn < b.occurredOn
        ? 1
        : -1
      : a.createdAt < b.createdAt
        ? 1
        : a.createdAt > b.createdAt
          ? -1
          : 0,
  );

/** What a log is searched against: its text, who logged it, and the date as shown and as stored. */
export const matchesLogSearch = (log: CrmContactLog, query: string): boolean => {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [log.summary, log.authorName ?? "", formatDay(log.occurredOn), log.occurredOn].some(part =>
    part.toLowerCase().includes(needle),
  );
};

interface ContactLogProps {
  contactId: string;
  logs: CrmContactLog[];
}

/**
 * The conversation log under one contact, built to sit under the contact's details without the
 * drawer needing to scroll: a search box, a two-line add form, then entries newest first, each on
 * a date · who logged it header with the text under it.
 */
export const ContactLog: FC<ContactLogProps> = ({ contactId, logs }) => {
  const t = en.crm.logs;
  const isMobile = useIsMobile();
  const [summary, setSummary] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIso);
  const [query, setQuery] = useState("");
  // The form stays out of the way once there is a history to read; with none, it is the point.
  const [adding, setAdding] = useState(logs.length === 0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState<CrmContactLog | null>(null);
  const [addLog, { isLoading: isAdding }] = useAddCrmLogMutation();
  const [deleteLog] = useDeleteCrmLogMutation();

  const sorted = useMemo(() => sortLogsNewestFirst(logs), [logs]);
  const visible = useMemo(() => sorted.filter(l => matchesLogSearch(l, query)), [sorted, query]);
  const searching = query.trim() !== "";

  const handleAdd = async () => {
    const result = await addLog({
      contactId,
      data: { summary: summary.trim(), occurredOn: occurredOn || undefined },
    });
    if ("error" in result && result.error) {
      toast.error(en.crm.toasts.logFailed);
      return;
    }
    setSummary("");
    setOccurredOn(todayIso());
    // A search that hides the entry just added would look like the save was lost.
    setQuery("");
    setAdding(false);
    toast.success(en.crm.toasts.logAdded);
  };

  const handleRemove = async () => {
    if (!removing) return;
    const result = await deleteLog({ contactId, logId: removing.id });
    setRemoving(null);
    if ("error" in result && result.error) {
      toast.error(en.crm.toasts.logRemoveFailed);
      return;
    }
    toast.success(en.crm.toasts.logRemoved);
  };

  const toggle = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section
      className="border-t border-border-light pt-3 [&_input]:text-base [&_textarea]:text-base md:[&_input]:text-sm md:[&_textarea]:text-sm"
      data-testid="crm-log"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-typography-900 font-secondary">
          {t.title}
          <span className="ml-2 text-xs font-normal text-typography-700" data-testid="log-count">
            {searching ? t.countFiltered(visible.length, logs.length) : t.count(logs.length)}
          </span>
        </h2>
        {logs.length > 0 && (
          <Button
            variant={ButtonVariant.TEXT}
            size="sm"
            onClick={() => setAdding(open => !open)}
            aria-expanded={adding}
            data-testid="toggle-add-entry"
          >
            {adding ? t.closeEntry : t.addEntry}
          </Button>
        )}
      </div>
      {logs.length > 0 && (
        <div className="mt-1">
          <Search
            id="crm-log-search"
            size={isMobile ? "lg" : "sm"}
            labelText={t.searchLabel}
            placeholder={t.searchPlaceholder}
            value={query}
            onChange={(e: { target: { value: string } }) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
          />
        </div>
      )}

      {adding && (
        <div className="mt-2 flex flex-col gap-2 rounded border border-border-light bg-background-secondary p-2">
          <TextArea
            id="crm-log-summary"
            labelText={t.summaryLabel}
            hideLabel
            rows={2}
            placeholder={t.summaryPlaceholder}
            value={summary}
            onChange={e => setSummary(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-full md:w-[200px]">
              <LogDatePicker
                id="crm-log-date"
                label={t.dateLabel}
                value={occurredOn}
                onChange={setOccurredOn}
                size={isMobile ? "md" : "sm"}
              />
            </div>
            <Button
              variant={ButtonVariant.SECONDARY}
              className="w-full md:w-auto"
              onClick={handleAdd}
              disabled={isAdding || !summary.trim()}
            >
              {t.add}
            </Button>
          </div>
        </div>
      )}

      {logs.length === 0 ? (
        <p className="text-sm text-typography-700 mt-3">{t.empty}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-typography-700 mt-3">{t.noMatches}</p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-border-light" data-testid="log-list">
          {visible.map(log => {
            const long = log.summary.length > CLAMP_CHARS;
            const open = expanded.has(log.id);
            return (
              <li key={log.id} className="py-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-typography-700">
                    <span className="font-medium text-typography-900">
                      {formatDay(log.occurredOn)}
                    </span>
                    {log.authorName ? ` · ${log.authorName}` : ""}
                    <span title={formatTimestamp(log.createdAt)}>
                      {" · "}
                      {t.loggedAt(formatTimestamp(log.createdAt))}
                    </span>
                  </p>
                  <p
                    className={`text-sm text-typography-900 whitespace-pre-wrap break-words mt-0.5 ${
                      long && !open ? "line-clamp-3" : ""
                    }`}
                  >
                    {log.summary}
                  </p>
                  {long && (
                    <button
                      type="button"
                      onClick={() => toggle(log.id)}
                      className="text-xs text-primary-500 hover:underline py-1.5 md:py-0.5"
                    >
                      {open ? t.showLess : t.showMore}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setRemoving(log)}
                  aria-label={t.remove}
                  title={t.remove}
                  className="shrink-0 -m-1 p-3 md:m-0 md:p-1 text-typography-700 hover:text-destructive-500"
                >
                  <Delete size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ActionConfirmationPopup
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        title={t.removeTitle}
        description={t.removeDescription}
        primaryButton={{ label: en.crm.panel.deleteConfirm, onClick: handleRemove }}
        secondaryButton={{ label: en.crm.panel.deleteCancel, onClick: () => setRemoving(null) }}
      />
    </section>
  );
};
