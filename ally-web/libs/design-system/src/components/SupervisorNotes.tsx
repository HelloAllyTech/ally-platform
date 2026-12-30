"use client";

import { FC, useEffect, useRef } from "react";

import { motion } from "framer-motion";

import { Tag } from "./Tag";
import { Tooltip, TooltipProvider } from "./Tooltip";

/** One note. `seq` is assigned per session by the agent and is the note's identity. */
export interface SupervisorNoteType {
  note: string;
  seq: number;
  turnIndex?: number;
  timestamp?: string;
}

export interface SupervisorNotesProps {
  notes: SupervisorNoteType[];
  translations?: {
    supervisorEmptyState?: string;
    supervisorAiLabel?: string;
    supervisorAiTooltip?: string;
  };
}

const DEFAULT_EMPTY_STATE =
  "Your supervisor is listening — notes appear here when there's something useful.";
const DEFAULT_AI_LABEL = "AI-generated";
const DEFAULT_AI_TOOLTIP =
  "Ally is an AI supervisor. It's listening live and sending these notes automatically — not a person.";

/**
 * The live feed of coaching hints the AI supervisor sends during a session.
 *
 * Deliberately quiet. The learner is mid-conversation with a client, so this
 * panel never animates for attention, never spins, and never shows a count —
 * the unread badge on the tab is the only signal, and it is the sidebar's job.
 * Newest note last and highlighted; earlier ones dim but stay readable, since
 * a hint the learner half-read and wants to check again is the common case.
 *
 * The disclosure badge sits above the notes rather than on each one — the
 * tab is already named "Supervisor" and reads as a person unless something
 * says otherwise, so it earns a permanent label rather than a one-time toast.
 */
export const SupervisorNotes: FC<SupervisorNotesProps> = ({ notes = [], translations }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    // Guarded rather than assumed: scrollTo is absent in jsdom, and a missing
    // auto-scroll should never be able to take the panel down with it.
    if (typeof container?.scrollTo === "function") {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [notes.length]);

  return (
    <>
      <div className="mb-ds-3 flex items-center">
        <TooltipProvider>
          <Tooltip label={translations?.supervisorAiTooltip ?? DEFAULT_AI_TOOLTIP}>
            <span
              data-testid="supervisor-ai-disclosure"
              tabIndex={0}
              className="inline-flex cursor-help items-center uppercase tracking-wide"
            >
              <Tag>{translations?.supervisorAiLabel ?? DEFAULT_AI_LABEL}</Tag>
            </span>
          </Tooltip>
        </TooltipProvider>
      </div>

      {notes.length === 0 ? (
        <div
          data-testid="supervisor-notes-empty"
          className="ds-type-body-compact text-ds-muted leading-relaxed"
        >
          {translations?.supervisorEmptyState ?? DEFAULT_EMPTY_STATE}
        </div>
      ) : (
        <div
          data-testid="supervisor-notes"
          ref={containerRef}
          className="flex flex-col gap-ds-3 custom-scrollbar"
        >
          {notes.map((item, index) => {
            const isLast = index === notes.length - 1;
            return (
              <motion.div
                key={item.seq}
                data-testid={`supervisor-note-${index}`}
                className={`ds-type-body-compact shrink-0 rounded-ds-card bg-ds-sunken p-ds-4 leading-relaxed ${
                  isLast ? "text-ds-ink" : "text-ds-ink-2 opacity-70"
                }`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: isLast ? 1 : 0.7, y: 0 }}
                transition={{ duration: 0.3 }}
              >
                {item.note}
              </motion.div>
            );
          })}
        </div>
      )}
    </>
  );
};
