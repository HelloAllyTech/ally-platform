import React from "react";

import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import type { HubComposerBug, HubComposerContext } from "@api/productHubFrontDoor";
import type { HubIdea } from "@api/productHubIdeas";

import { contextParts } from "../bugs/bugModel";
import { homeBugCopy as c } from "../bugs/copy";
import { hubPath } from "../hubRoutes";

/** Only the Hub's own bug pages: the path is built by ally-be, but the link stays in the Hub. */
const bugLink = (bug: HubComposerBug): string =>
  bug.path.startsWith(hubPath.bugs() + "/") && !bug.path.includes("//")
    ? bug.path
    : hubPath.bugReport(bug.id);

const action =
  "min-h-8 border border-solid border-primary-500 bg-white px-3 text-sm text-primary-500 no-underline hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center";

/**
 * Home's reply when a message was read as something broken (chunk 10l, board HubReportBug): one
 * line, what was attached on its own, and three actions. There is no "Add a screenshot": the
 * bug-reports service takes words and context only, no attachments.
 */
export const BugReply: React.FC<{
  bug: HubComposerBug;
  context?: HubComposerContext;
  busy: boolean;
  onIsIdea: () => void;
  onUndo: () => void;
}> = ({ bug, context, busy, onIsIdea, onUndo }) => (
  <div
    data-testid="hub-bug-reply"
    className="flex max-w-[640px] flex-col gap-2.5 self-start border border-solid border-border-light bg-white px-4 py-3"
  >
    <p className="m-0 text-md leading-normal text-typography-900">
      {c.reported(bug.code)}
      {!bug.queued && <> {c.savedNotQueued}</>}
    </p>
    {context && (
      <p className="m-0 text-xs text-typography-700" data-testid="hub-bug-context">
        {c.attached(contextParts(context))}
      </p>
    )}
    <div className="flex flex-wrap gap-2">
      <Link to={bugLink(bug)} className={action}>
        {c.openBug}
      </Link>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onIsIdea}>
        {c.isIdea}
      </Button>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onUndo}>
        {c.undo}
      </Button>
    </div>
  </div>
);

/**
 * After "It's an idea, not a bug": the words are kept as a Not started idea (a note, no
 * interview), and the report stays with Bug Hunter because nothing can withdraw one yet.
 */
export const BugKeptAsNote: React.FC<{ idea: HubIdea; code: string | null }> = ({ idea, code }) => (
  <div
    data-testid="hub-bug-note"
    className="flex max-w-[640px] flex-col gap-2 self-start border border-solid border-border-light bg-white px-4 py-3 text-md leading-normal"
  >
    <p className="m-0 break-words">{c.keptAsNote(idea.title)}</p>
    <p className="m-0 text-sm text-typography-700">{c.reportStays(code)}</p>
    <Link
      to={hubPath.idea(idea.id)}
      className="self-start text-sm text-primary-500 no-underline hover:underline"
    >
      {c.openNote}
    </Link>
  </div>
);
