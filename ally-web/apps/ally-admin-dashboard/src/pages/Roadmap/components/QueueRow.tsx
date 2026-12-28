import React, { useEffect, useRef, useState } from "react";

import { AnimatePresence, PanInfo, motion, useAnimationControls } from "framer-motion";

import { RowButton, Tag, type TagTone } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import type { RoadmapItemRow } from "@types";

import { LeadChip } from "./LeadChip";
import { LeadControl } from "./LeadControl";
import { StageMenu } from "./StageMenu";
import { displayCode } from "../../../constants/ideaCode";
import {
  haptic,
  motionTransition,
  springTransition,
  useReducedMotionPreference,
} from "../../../motion";
import { ideaStageOf, shortDate, stageWord, whyHereLine } from "../utils/copy";
import { showsRank } from "../utils/stageStrip";

/** The stage's tag tone, matching its banner. */
const STAGE_TONE: Record<string, TagTone> = {
  drafted: "accent",
  planning: "accent",
  planned: "accent",
  building: "accent",
  released: "success",
  not_pursuing: "danger",
  rough_idea: "neutral",
  archived: "neutral",
};

export interface QueueRowActions {
  onOpen: (code: string) => void;
  onMarkRead: (code: string) => void;
  /** Long-press on touch: the action sheet (open the idea). */
  onLongPress?: (code: string) => void;
  /** Hovered or focused for 150 ms: prefetch the reading pane (§4.12). */
  onPrefetch?: (code: string) => void;
  /** The viewer may set a card's stage by hand (Idea role and up): the card shows a stage menu. */
  canEditStage?: boolean;
  /** The viewer, to tell a request they must answer from one they sent (older hand-overs). */
  currentUserId?: number;
}

interface QueueRowProps extends QueueRowActions {
  row: RoadmapItemRow;
  selected: boolean;
  /** Left the view while the list was held: shown faded until released (§4.12). */
  gone?: boolean;
  /** Phone and tablet: swipe-reveal and long-press are on. */
  touch: boolean;
  /** Every Roadmap role may vote (§3.1); false only where the caller has none. */
  index: number;
}

const REVEAL_LEFT = -132;
const SNAP_THRESHOLD = 56;
const LONG_PRESS_MS = 500;
const PREFETCH_DELAY_MS = 150;

/**
 * One row of the Queue (§4.3): code, title, stage word and the one line saying why it's here, votes
 * on the right. Bold with a dot = changed since you last opened it, and the open button's
 * name says "Unread" too, so the state is never carried by weight alone.
 *
 * On touch, a swipe left only REVEALS Mark read; it is also in the row's ⋯ menu (§4.17). (Swipe
 * right revealed Watch until per-idea watching was removed from the UI on 2026-11-19.) The row is a plain list item with one named button, never a
 * `role="button"` row, so screen readers keep the list semantics.
 */
export const QueueRow: React.FC<QueueRowProps> = ({
  row,
  selected,
  gone = false,
  touch,
  index,
  onOpen,
  onMarkRead,
  onLongPress,
  onPrefetch,
  canEditStage = false,
  currentUserId,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2;
  const controls = useAnimationControls();
  const [revealed, setRevealed] = useState<"none" | "left">("none");
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  useEffect(
    () => () => {
      if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  const month = row.plannedMonth
    ? (() => {
        const [y, mo] = row.plannedMonth.split("-").map(Number);
        return y && mo
          ? new Date(y, mo - 1, 1).toLocaleString("en", { month: "short", year: "numeric" })
          : row.plannedMonth;
      })()
    : null;
  // Who leads it is the LeadChip on the first line; the facts line doesn't repeat it.
  const facts = [
    row.goal?.name,
    month ? `Planned ${month}` : null,
    row.createdAt ? copy.card.created(shortDate(row.createdAt)) : null,
    row.author?.name ? en.roadmapV2.people.wrote(row.author.name) : null,
  ].filter((v): v is string => !!v);

  const why = whyHereLine(row.whyHere);

  const schedulePrefetch = () => {
    if (!onPrefetch) return;
    if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
    prefetchTimer.current = setTimeout(() => onPrefetch(row.code), PREFETCH_DELAY_MS);
  };
  const cancelPrefetch = () => {
    if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
    prefetchTimer.current = null;
  };

  const snapTo = (where: "none" | "left") => {
    setRevealed(where);
    void controls.start({
      x: where === "left" ? REVEAL_LEFT : 0,
      transition: springTransition(reduced),
    });
  };

  const onDragEnd = (_event: unknown, info: PanInfo) => {
    if (info.offset.x < -SNAP_THRESHOLD) snapTo("left");
    else snapTo("none");
  };

  const startLongPress = () => {
    if (!touch || !onLongPress) return;
    longPressed.current = false;
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      haptic(10);
      onLongPress(row.code);
    }, LONG_PRESS_MS);
  };
  const cancelLongPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const act = (fn: (code: string) => void) => () => {
    fn(row.code);
    snapTo("none");
  };

  const openLabel = row.unread
    ? copy.row.openUnread(row.code, row.title)
    : copy.row.open(row.code, row.title);

  return (
    <motion.li
      layout={reduced ? false : "position"}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
      animate={{ opacity: gone ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{
        ...motionTransition("moderate", "productive", reduced),
        delay: reduced || index >= 8 ? 0 : index * 0.03,
      }}
      className="relative list-none overflow-hidden border-b border-border-light"
      data-code={row.code}
      data-selected={selected || undefined}
    >
      {touch && (
        <>
          {/* Revealed by a swipe left. */}
          <div
            className="absolute inset-y-0 right-0 flex items-center"
            aria-hidden={revealed !== "left"}
          >
            <button
              type="button"
              tabIndex={revealed === "left" ? 0 : -1}
              onClick={act(onMarkRead)}
              className="flex h-full w-[132px] flex-col items-center justify-center gap-1 bg-neutral-700 text-sm text-white"
            >
              {copy.row.markRead}
            </button>
          </div>
        </>
      )}

      <motion.div
        animate={controls}
        drag={touch && !reduced ? "x" : false}
        dragConstraints={{ left: REVEAL_LEFT, right: 0 }}
        dragElastic={0.1}
        dragDirectionLock
        onDragStart={cancelLongPress}
        onDragEnd={onDragEnd}
        className={`relative flex flex-wrap items-stretch bg-white ${touch ? "min-h-[72px]" : "min-h-12"}`}
      >
        {/* The selected background tints in from the left (§4.18 "Select a row"). */}
        <AnimatePresence>
          {selected && (
            <motion.span
              className="pointer-events-none absolute inset-0 origin-left bg-primary-50"
              initial={reduced ? { opacity: 0 } : { scaleX: 0 }}
              animate={reduced ? { opacity: 1 } : { scaleX: 1 }}
              exit={{ opacity: 0 }}
              transition={motionTransition("moderate", "productive", reduced)}
              aria-hidden
            />
          )}
        </AnimatePresence>

        <span className="relative flex w-6 shrink-0 items-start justify-center pt-4" aria-hidden>
          <AnimatePresence>
            {row.unread && (
              <motion.span
                className="block h-2 w-2 rounded-full bg-primary-600"
                initial={{ scale: 1 }}
                exit={reduced ? { opacity: 0 } : { scale: 0 }}
                transition={motionTransition("fast", "productive", reduced)}
              />
            )}
          </AnimatePresence>
        </span>

        {/* The text asks for 14rem before it will share the line: in a narrow list (the reading pane
            is open) the stage menu drops under the text instead of squeezing the title to a sliver. */}
        <div className="relative min-w-0 flex-[1_1_14rem]">
          <RowButton
            aria-label={openLabel}
            aria-current={selected ? "true" : undefined}
            onClick={() => {
              if (longPressed.current) {
                longPressed.current = false;
                return;
              }
              if (revealed !== "none") {
                snapTo("none");
                return;
              }
              onOpen(row.code);
            }}
            onFocus={schedulePrefetch}
            onBlur={cancelPrefetch}
            onPointerEnter={event => {
              if (event.pointerType !== "touch" && event.pointerType !== "pen") schedulePrefetch();
            }}
            onPointerLeave={cancelPrefetch}
            onTouchStart={startLongPress}
            onTouchEnd={cancelLongPress}
            onTouchMove={cancelLongPress}
          >
            <span className="block min-w-0 flex-1">
              {/* Line 1: where it stands. Line 2: the title, in full up to two lines. Line 3: what it is
              about and who has it, so a row can be read before it is opened. */}
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {typeof row.queueRank === "number" && showsRank(row) && (
                  <span
                    className="shrink-0 text-xs font-semibold tabular-nums text-primary-700"
                    title={copy.row.rankHelp(row.queueRank)}
                    data-testid="queue-rank"
                  >
                    <span aria-hidden>#{row.queueRank}</span>
                    <span className="sr-only">{copy.row.rankLabel(row.queueRank)}</span>
                  </span>
                )}
                <span className="shrink-0 text-xs tabular-nums text-typography-secondary">
                  {displayCode(row.code)}
                </span>
                {typeof row.score === "number" && (
                  <span
                    className="shrink-0 rounded-sm bg-primary-50 px-1.5 text-xs font-semibold tabular-nums text-primary-700"
                    title={copy.card.scoreHelp}
                  >
                    {copy.card.score(row.score)}
                  </span>
                )}
                {/* The stage shows in one place: the stage menu on the right, or this tag without it. */}
                {!canEditStage && (
                  <span className="shrink-0">
                    <Tag tone={STAGE_TONE[ideaStageOf(row)] ?? "neutral"}>
                      {stageWord(ideaStageOf(row))}
                    </Tag>
                  </span>
                )}
                {/* The lead shows in one place too: the lead control beside the stage menu, or this
                tag without it. */}
                {!canEditStage && <LeadChip row={row} />}
                {(row.source === "pm_agent" || row.source === "debrief") && (
                  <span className="shrink-0" title={en.roadmapV2.origin.sourceLabel}>
                    <Tag tone="accent">
                      {row.source === "pm_agent"
                        ? en.roadmapV2.origin.pmAgent
                        : en.roadmapV2.origin.debrief}
                    </Tag>
                  </span>
                )}
              </span>
              <span
                // No `block` here: it overrides line-clamp's own display and the title never truncated.
                className={`mt-1 line-clamp-2 break-words text-base leading-snug ${
                  row.unread ? "font-semibold text-typography-primary" : "text-typography-primary"
                }`}
                title={row.title}
              >
                {row.title}
              </span>
              {facts.length > 0 && (
                <span
                  className="mt-1 block truncate text-xs text-typography-secondary"
                  title={facts.join(" · ")}
                >
                  {facts.join(" · ")}
                </span>
              )}
              {why && (
                <span
                  className="mt-0.5 block truncate text-xs text-typography-secondary"
                  title={why}
                >
                  {why}
                </span>
              )}
            </span>
          </RowButton>
        </div>
        {/* A sibling of the open button, never inside it: a menu inside a button can't be used. */}
        {canEditStage && (
          <div
            className="relative ml-auto flex shrink-0 flex-col items-end gap-1 py-2 pr-3"
            onPointerDownCapture={event => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-end gap-2">
              {/* Who leads it, and handing it over: here and nowhere else on the row. */}
              <LeadControl row={row} currentUserId={currentUserId} />
              <StageMenu row={row} />
            </div>
          </div>
        )}
      </motion.div>
    </motion.li>
  );
};
