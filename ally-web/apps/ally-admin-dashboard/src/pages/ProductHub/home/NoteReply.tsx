import React from "react";

import { Link } from "react-router-dom";

import type { HubNote } from "@api/productHubNotes";

import { hubPath } from "../hubRoutes";
import { captureCopy as c } from "./captureCopy";

/**
 * Home's reply to a note (12-15): one line, "Saved", and the way to it. No chat opens and nothing
 * answers it; the box is ready for the next one.
 */
export const NoteReply: React.FC<{ note: HubNote }> = ({ note }) => (
  <div
    role="status"
    data-testid="note-saved"
    className="flex items-center gap-2 text-sm text-typography-700"
  >
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
      className="text-success-600"
    >
      <path d="M5 12l5 5 9-10" />
    </svg>
    <span>{c.saved}</span>
    <Link to={hubPath.note(note.id)} className="text-primary-500 no-underline hover:underline">
      {c.open}
    </Link>
  </div>
);
