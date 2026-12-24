import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Copy, Tick } from "@icons";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { usePatchRoadmapItemMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { ROUTES, en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import { BuildMenu } from "./BuildMenu";
import { BuildModeControl, buildModeOf } from "./BuildModeControl";
import { ShipActions } from "./ReleaseDialog";
import { motionTransition, useReducedMotionPreference } from "../../../motion";
import { IdeaFlowAction, hasIdeaFlowAction } from "../triage/ReviewActions";
import { quietLine } from "../utils/copy";
import { PRIMARY_ACTIONS_BUILT, primaryActionFor } from "../utils/primaryAction";
import { showsRank } from "../utils/stageStrip";

/** An absolute link to an idea, for Copy link. Built from the app's own base, so /admin works. */
export const ideaUrl = (code: string): string => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${window.location.origin}${base}${ROUTES.ROADMAP_IDEA(code)}`;
};

/** Copy link; the icon morphs into a ✓ for 1.5 s (§4.18). */
export const CopyLinkButton: React.FC<{ code: string; compact?: boolean }> = ({
  code,
  compact,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.actions;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const onClick = async () => {
    try {
      await navigator.clipboard.writeText(ideaUrl(code));
      setCopied(true);
    } catch {
      toast.error(copy.copyFailed);
    }
  };
  return (
    <DsButton
      variant="ghost"
      size={compact ? "lg" : "sm"}
      iconOnly
      onClick={onClick}
      aria-label={copied ? copy.copied : copy.copyLink}
      icon={
        <>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={copied ? "done" : "copy"}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={motionTransition("fast", "productive", reduced)}
              className="inline-flex"
            >
              {copied ? <Tick size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            </motion.span>
          </AnimatePresence>
          <span className="sr-only" aria-live="polite">
            {copied ? copy.copied : ""}
          </span>
        </>
      }
    />
  );
};

/**
 * The only numbers the card header carries: the idea's total score, and its rank while it is To
 * build. There is no voting on a card any more (picks come from the Prioritize pairs), so these are
 * read-only; each says in a tooltip what it is made of.
 */
export const IdeaScore: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapV2;
  const rank = typeof item.queueRank === "number" && showsRank(item) ? item.queueRank : null;
  const score = typeof item.score === "number" ? item.score : null;
  if (rank === null && score === null) return null;
  return (
    <span className="inline-flex items-center gap-2" data-testid="idea-score">
      {rank !== null && (
        <span
          className="text-sm font-semibold tabular-nums text-primary-700"
          title={copy.row.rankHelp(rank)}
        >
          <span aria-hidden>#{rank}</span>
          <span className="sr-only">{copy.row.rankLabel(rank)}</span>
        </span>
      )}
      {score !== null && (
        <span
          className="rounded-sm bg-primary-50 px-1.5 text-sm font-semibold tabular-nums text-primary-700"
          title={copy.card.scoreHelp}
        >
          {copy.card.score(score)}
        </span>
      )}
    </span>
  );
};

/**
 * Inline title edit (§4.11): the border fades in on focus; saves on blur or Enter, Esc cancels; a ✓
 * flashes on save. Only where `can.editTitle`; otherwise a plain heading.
 */
export const IdeaTitle: React.FC<{
  item: RoadmapItemDetail;
  as: "h1" | "h2";
  className?: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
}> = ({ item, as: Heading, className = "", headingRef }) => {
  const reduced = useReducedMotionPreference();
  const [patch] = usePatchRoadmapItemMutation();
  const copy = en.roadmapV2.actions;
  const [value, setValue] = useState(item.title);
  const [saved, setSaved] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setValue(item.title), [item.title]);
  // A title is prose, not a code: it must wrap and show in full. A one-line <input> scrolled
  // sideways and clipped long titles, so grow the box to fit its content instead.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(false), 1200);
    return () => clearTimeout(t);
  }, [saved]);

  if (!item.can?.editTitle) {
    return (
      <Heading ref={headingRef} tabIndex={-1} className={`outline-none ${className}`}>
        {item.title}
      </Heading>
    );
  }

  const commit = async () => {
    const next = value.trim();
    if (!next || next === item.title) {
      setValue(item.title);
      return;
    }
    try {
      await patch({ code: item.code, patch: { title: next } }).unwrap();
      setSaved(true);
    } catch {
      setValue(item.title);
      toast.error(copy.editFailed);
    }
  };

  return (
    <Heading
      ref={headingRef}
      tabIndex={-1}
      className={`flex min-w-0 items-center gap-2 outline-none ${className}`}
    >
      <textarea
        ref={inputRef}
        rows={1}
        aria-label={copy.editTitle}
        value={value}
        maxLength={200}
        onChange={event => setValue(event.target.value.replace(/\n/g, " "))}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            inputRef.current?.blur();
          }
          if (event.key === "Escape") {
            setValue(item.title);
            event.stopPropagation();
            requestAnimationFrame(() => inputRef.current?.blur());
          }
        }}
        className="min-w-0 flex-1 resize-none overflow-hidden rounded border border-transparent bg-transparent px-1 font-[inherit] text-[length:inherit] outline-none transition-colors duration-100 hover:border-border-light focus:border-primary-600"
      />
      <AnimatePresence>
        {saved && (
          <motion.span
            className="inline-flex text-success-600"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={motionTransition("fast", "productive", reduced)}
            aria-live="polite"
          >
            <Tick size={16} aria-hidden />
            <span className="sr-only">{copy.editSaved}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </Heading>
  );
};

/**
 * The one primary action, or the quiet line (§4.5). Only Approve design exists in P2; the rest
 * render nothing until their phase builds them.
 */
export const PrimaryAction: React.FC<{
  item: RoadmapItemDetail;
  onApproveDesign: () => void;
  fullWidth?: boolean;
  /** Opens the side panel on a tab (Merge opens Build, where the pull requests are). */
  onOpenDetails?: (tab: "build" | "ship") => void;
  /** Phone: Build ▾ shows the Claude Code hint; Release slides to confirm. */
  phone?: boolean;
}> = props => {
  // Decline and Mark released are not here: the stage strip under the banner sets Not pursuing and
  // Released by hand (2026-12-03), so the header carries the next step only.
  const inner = <PrimaryActionSlot {...props} />;
  // Once a builder is assigned, how it's built sits beside the action (lifecycle 2026-11-18).
  const showMode =
    !!props.item.lead && (!!props.item.can?.setBuildMode || buildModeOf(props.item) !== null);
  if (!showMode) return inner;
  return (
    <div className={`flex flex-wrap items-center gap-2 ${props.fullWidth ? "w-full" : ""}`}>
      <BuildModeControl item={props.item} />
      {inner}
    </div>
  );
};

const PrimaryActionSlot: React.FC<{
  item: RoadmapItemDetail;
  onApproveDesign: () => void;
  fullWidth?: boolean;
  onOpenDetails?: (tab: "build" | "ship") => void;
  phone?: boolean;
}> = ({ item, onApproveDesign, fullWidth, onOpenDetails, phone }) => {
  const action = primaryActionFor(item);
  // Start planning, Close plan, Pick a builder, Mark released, and a declined idea's Reopen / New idea.
  if (hasIdeaFlowAction(item)) return <IdeaFlowAction item={item} fullWidth={fullWidth} />;
  if (!action) {
    return <p className="text-sm text-typography-secondary">{quietLine(item)}</p>;
  }
  if (!PRIMARY_ACTIONS_BUILT.includes(action)) {
    switch (action) {
      case "pickLead":
      case "startPlanning":
      case "continuePlanning":
      case "closePlan":
      case "markReleased":
        // Rendered by IdeaFlowAction above.
        return null;
      case "build":
        return <BuildMenu item={item} phone={phone} fullWidth={fullWidth} />;
      case "merge":
      case "release":
        return (
          <ShipActions
            item={item}
            kind={action}
            phone={phone}
            fullWidth={fullWidth}
            onOpenBuild={onOpenDetails ? () => onOpenDetails("build") : undefined}
          />
        );
      default:
        return null;
    }
  }
  return (
    <Button
      kind="primary"
      size={fullWidth ? "lg" : "md"}
      className={fullWidth ? "w-full max-w-none" : ""}
      onClick={onApproveDesign}
    >
      {en.roadmapV2.actions.approveDesign}
    </Button>
  );
};
