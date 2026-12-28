import React from "react";

import type { HubNoteStatus } from "@api/productHubNotes";

import { noteJourneyCopy } from "./noteJourneyCopy";

const GREY = "bg-background-tertiary text-typography-900";
const YELLOW = "bg-warning-50 text-warning-600";

/** The same colours as the stage tags in Recent chats: blue Roadmap, purple building. */
const TONE: Record<HubNoteStatus, string> = {
  unread: GREY,
  read: GREY,
  bug: GREY,
  bug_reported: GREY,
  declined: GREY,
  watching: YELLOW,
  shortlisted: YELLOW,
  with_owner: YELLOW,
  roadmap: "bg-primary-50 text-primary-600",
  building: "bg-purple-200 text-purple-700",
  released: "bg-success-50 text-success-600",
};

/** Where a note stands (12-24): on its card on Home, and on its page. */
export const NoteStatusTag: React.FC<{ status: HubNoteStatus }> = ({ status }) =>
  // A status this admin doesn't know yet (a newer ally-be) shows nothing.
  noteJourneyCopy.status[status] ? (
    <span
      data-testid="note-status"
      className={`shrink-0 whitespace-nowrap px-2 py-0.5 text-xs ${TONE[status]}`}
    >
      {noteJourneyCopy.status[status]}
    </span>
  ) : null;
