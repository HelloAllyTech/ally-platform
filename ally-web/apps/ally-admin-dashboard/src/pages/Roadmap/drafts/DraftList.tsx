import React from "react";

import { AnimatePresence, motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { RowButton } from "@ally-ui-mono/design-system";
import { Button } from "@components/design-system-v2/adapters/Button";
import { ROUTES, en } from "@constants";
import { useUser } from "@hooks";

import { agoText } from "./draftUtils";
import {
  useArchiveRoadmapDraftMutation,
  useRestoreRoadmapDraftMutation,
} from "../../../api/roadmapV2Flow";
import { displayCode } from "../../../constants/ideaCode";
import {
  fadeUpVariants,
  listStaggerDelay,
  motionTransition,
  useReducedMotionPreference,
} from "../../../motion";
import { TransferMenu, TransferPending } from "../components/TransferControls";
import { shortDate } from "../utils/copy";
import { isMine } from "../utils/draftList";

import type { RoadmapDraftRow } from "../../../types/roadmapV2Flow";

interface DraftListProps {
  rows: RoadmapDraftRow[];
  /** A phone or tablet: taller rows, bigger buttons. */
  touch: boolean;
  /** The draft open beside the list. */
  selected?: string | null;
  /** A row was chosen: the pane opens it (or, with no pane, its page). */
  onOpen: (code: string) => void;
  /** An archived draft was put back: where to go (default: its page). */
  onRestored?: (code: string) => void;
  /** A draft was archived from its row: the Drafts tab closes the pane if it was the open one. */
  onArchived?: (code: string) => void;
}

/**
 * The drafts as an inbox list: one row per draft, whole row opens it, with Archive (yours),
 * Restore (yours, once archived) and the hand-over menu beside it. The Drafts tab draws it beside
 * the draft that is open; the Archived tab draws the archived ones.
 */
export const DraftList: React.FC<DraftListProps> = ({
  rows,
  touch,
  selected,
  onOpen,
  onRestored,
  onArchived,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.drafts;
  const navigate = useNavigate();
  const [restore] = useRestoreRoadmapDraftMutation();
  const [archive] = useArchiveRoadmapDraftMutation();
  const { user } = useUser();
  return (
    <ul className="m-0 list-none p-0">
      <AnimatePresence initial={false}>
        {rows.map((row, index) => {
          // A draft started with Start new draft has its code and no words yet.
          const title = (!row.blank && row.title?.trim()) || copy.untitled;
          const mine = isMine(row);
          const isSelected = selected === row.code;
          return (
            <motion.li
              key={row.code}
              layout={reduced ? false : "position"}
              {...fadeUpVariants(reduced)}
              transition={{
                ...motionTransition("moderate", "productive", reduced),
                delay: listStaggerDelay(index, reduced),
              }}
              aria-current={isSelected ? "true" : undefined}
              className={`flex items-center gap-2 border-b border-l-4 border-border-light pr-4 ${
                isSelected
                  ? "border-l-primary-500 bg-primary-50"
                  : "border-l-transparent hover:bg-neutral-50"
              } ${touch ? "min-h-[72px]" : "min-h-12"}`}
            >
              <div className="min-w-0 flex-1">
                <RowButton
                  onClick={() => onOpen(row.code)}
                  // Someone else's draft opens read-only, until its author hands it over.
                  aria-label={mine ? copy.continueLabel(title) : copy.openLabel(title)}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="ds-type-body-compact truncate" title={title}>
                      {title}
                    </span>
                    <span className="line-clamp-2 text-xs text-typography-secondary">
                      {/* The same readiness the draft page reads (US-07): ready, or what is missing. */}
                      {displayCode(row.code)} ·{" "}
                      {row.author && (
                        <>
                          <span className={mine ? "" : "font-semibold text-typography-primary"}>
                            {mine ? copy.mineLabel : copy.by(row.author.name)}
                          </span>{" "}
                          ·{" "}
                        </>
                      )}
                      {row.blank
                        ? copy.blankMeta
                        : (row.readiness?.summary ??
                          copy.checks(row.checksMet, row.checksTotal))}{" "}
                      · {copy.edited(agoText(new Date(row.updatedAt).getTime()))}
                      {row.archivedAt && <> · {copy.archivedOn(shortDate(row.archivedAt))}</>}
                    </span>
                  </span>
                </RowButton>
              </div>
              {row.archivedAt && mine && (
                <Button
                  kind="tertiary"
                  size={touch ? "md" : "sm"}
                  onClick={async () => {
                    try {
                      await restore(row.code).unwrap();
                      if (onRestored) onRestored(row.code);
                      else navigate(ROUTES.ROADMAP_IDEA(row.code));
                    } catch {
                      toast.error(en.roadmapV2.draft.restoreFailed);
                    }
                  }}
                >
                  {en.roadmapV2.draft.restore}
                </Button>
              )}
              {/* Your own draft: put it away yourself. Nothing archives a draft for you. */}
              {mine && !row.archivedAt && (
                <Button
                  kind="tertiary"
                  size={touch ? "md" : "sm"}
                  aria-label={copy.archiveLabel(title)}
                  onClick={async () => {
                    try {
                      await archive(row.code).unwrap();
                      toast.success(copy.archivedToast);
                      onArchived?.(row.code);
                    } catch {
                      toast.error(copy.archiveFailed);
                    }
                  }}
                >
                  {copy.archive}
                </Button>
              )}
              {/* Hand the draft to someone, or ask its author for it: the recipient accepts. */}
              <div className="flex shrink-0 flex-col items-end gap-1">
                <TransferMenu
                  subject="draft"
                  code={row.code}
                  title={title}
                  holderId={row.author?.id ?? null}
                  pending={row.pendingTransfer}
                  currentUserId={user?.id}
                />
                <TransferPending pending={row.pendingTransfer} currentUserId={user?.id} />
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
};
