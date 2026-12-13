import React from "react";

import { en } from "@constants";

import { normalizeAgentReceipt } from "../../utils/agentReceipt";

import "./agentChat.css";

export type AgentReceiptStrings = typeof en.agentChat.receipt;

interface AgentReceiptProps {
  /** Anything off the wire or a row; drawn only if it reads as a receipt. */
  receipt: unknown;
  /** The agent's own wording where it differs from `en.agentChat.receipt`. */
  strings?: Partial<AgentReceiptStrings>;
  /** One more group at the end of the summary — Builder's "PRD v7 → v9". */
  extraSummary?: string | null;
}

const List: React.FC<{ heading: string; items: string[]; mono?: boolean }> = ({
  heading,
  items,
  mono,
}) => (
  <div>
    <p className="ally-chat__receipt-heading">{heading}</p>
    <ul
      className={
        mono ? "ally-chat__receipt-list ally-chat__receipt-list--mono" : "ally-chat__receipt-list"
      }
    >
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>{item}</li>
      ))}
    </ul>
  </div>
);

/**
 * What one agent turn did, drawn under its reply: what it read, searched, changed and what failed.
 * Shared by Builder, Course Copilot and the character interview.
 *
 * The receipt is built by the server from what actually happened, so it is the record — the
 * agent's own account of its turn is the reply above it, and the two are meant to be checked
 * against each other. That sets what is folded away and what is not:
 *
 * - The summary is one muted line and the long lists sit behind "Details" (a native `<details>`:
 *   keyboard-accessible, no state to keep). Reading and searching are what a person will rarely
 *   audit.
 * - Failures, warnings and the reason nothing changed are never behind the toggle. A lookup that
 *   failed or a change that never landed is exactly the thing a fluent reply papers over, so it
 *   has to be on screen without a click — and in words as well as colour.
 *
 * Anything that is not a readable receipt renders nothing.
 */
export const AgentReceipt: React.FC<AgentReceiptProps> = ({
  receipt: raw,
  strings: overrides,
  extraSummary,
}) => {
  const receipt = normalizeAgentReceipt(raw);
  if (!receipt) return null;

  const strings: AgentReceiptStrings = { ...en.agentChat.receipt, ...overrides };
  const { read, searched, changed, failed, warnings } = receipt;
  const noted = receipt.noted ?? [];
  // RX1 C7: "Nothing changed" beside a change contradicts it (rows stored before the server's fix).
  const unchangedBecause = changed.length ? undefined : receipt.unchangedBecause;

  // "Read 3 · Searched 4 · 2 changes" — only the groups that are non-zero.
  const parts = [
    read.length ? strings.read(read.length) : "",
    searched.length ? strings.searched(searched.length) : "",
    changed.length ? strings.changed(changed.length) : "",
    noted.length ? strings.noted(noted.length) : "",
    extraSummary ?? "",
  ].filter(Boolean);
  // Nothing read, searched or changed. "No lookups" would be a lie if a lookup was attempted and
  // failed, and the failure lines already say what happened — so then there is no summary at all.
  // A stated reason for nothing changing is shown on its own line; it is not said twice.
  const summary = parts.length
    ? parts.join(" · ")
    : failed.length
      ? ""
      : unchangedBecause
        ? strings.noLookups
        : strings.noActivity;
  const hasDetails =
    read.length > 0 || searched.length > 0 || changed.length > 0 || noted.length > 0;

  if (!summary && !failed.length && !warnings.length && !unchangedBecause) return null;

  return (
    <div role="group" aria-label={strings.label} className="ally-chat__receipt">
      {hasDetails ? (
        <details>
          <summary className="ally-chat__receipt-summary">{summary}</summary>
          <div className="ally-chat__receipt-detail">
            {read.length > 0 && <List heading={strings.readHeading} items={read} mono />}
            {searched.length > 0 && <List heading={strings.searchedHeading} items={searched} />}
            {changed.length > 0 && <List heading={strings.changedHeading} items={changed} />}
            {noted.length > 0 && <List heading={strings.notedHeading} items={noted} />}
          </div>
        </details>
      ) : (
        summary && <p>{summary}</p>
      )}

      {failed.length > 0 && (
        <div className="ally-chat__receipt-failed">
          <p className="ally-chat__receipt-heading">{strings.failedHeading}</p>
          <ul className="ally-chat__receipt-list">
            {failed.map((line, index) => (
              <li key={`${line}-${index}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="ally-chat__receipt-warn">
          <p className="ally-chat__receipt-heading">{strings.warningsHeading}</p>
          <ul className="ally-chat__receipt-list">
            {warnings.map((line, index) => (
              <li key={`${line}-${index}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {unchangedBecause && <p>{strings.unchanged(unchangedBecause)}</p>}
    </div>
  );
};
