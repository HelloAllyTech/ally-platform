import React, { useEffect } from "react";

import { AnimatePresence, motion } from "framer-motion";
import { Lightbulb, MessageSquare } from "lucide-react";
import { createPortal } from "react-dom";

import { Button } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { motionTransition, popVariants, useReducedMotionPreference } from "../../../motion/index";

import type { ManualSelection } from "../hooks/useSelectionMenu";

const MENU_WIDTH = 300;
const MENU_HEIGHT = 40;

/** Where the menu sits: centred above the selection, below it when there's no room, on screen. */
export const menuPosition = (
  rect: ManualSelection["rect"],
  viewportWidth: number,
): { top: number; left: number } => {
  const above = rect.top - MENU_HEIGHT - 8;
  const top = above > 8 ? above : rect.top + rect.height + 8;
  const centred = rect.left + rect.width / 2 - MENU_WIDTH / 2;
  const left = Math.max(8, Math.min(centred, viewportWidth - MENU_WIDTH - 8));
  return { top, left };
};

/**
 * The small menu that floats over selected text in a page: Ask about this · Start a draft idea.
 * Mouse-first; the page header's overflow menu carries the same two actions for the keyboard.
 */
export const SelectionMenu: React.FC<{
  selection: ManualSelection | null;
  onAsk: () => void;
  onDraft: () => void;
  onClose: () => void;
}> = ({ selection, onAsk, onDraft, onClose }) => {
  const reduced = useReducedMotionPreference();
  const copy = en.productManual.selection;

  useEffect(() => {
    if (!selection) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selection, onClose]);

  if (typeof document === "undefined") return null;
  const position = selection
    ? menuPosition(selection.rect, window.innerWidth || 1024)
    : { top: 0, left: 0 };

  return createPortal(
    <AnimatePresence>
      {selection && (
        <motion.div
          key="manual-selection-menu"
          role="toolbar"
          aria-label={copy.label}
          className="ally-v2 fixed z-[9200] flex items-center rounded-ds-control border border-ds-line bg-ds-surface shadow-ds-float"
          style={{ top: position.top, left: position.left }}
          variants={popVariants(reduced)}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={motionTransition("fast", "productive", reduced)}
          // Keep the selection: a mousedown here would otherwise collapse it before the click lands.
          onMouseDown={event => event.preventDefault()}
        >
          <Button
            variant="ghost"
            size="sm"
            icon={<MessageSquare size={14} aria-hidden />}
            onClick={onAsk}
          >
            {copy.ask}
          </Button>
          <span className="h-5 w-px bg-ds-line" aria-hidden />
          <Button
            variant="ghost"
            size="sm"
            icon={<Lightbulb size={14} aria-hidden />}
            onClick={onDraft}
          >
            {copy.draft}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
