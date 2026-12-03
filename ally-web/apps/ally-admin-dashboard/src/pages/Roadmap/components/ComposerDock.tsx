import React from "react";

/**
 * The layout every Roadmap card that takes typing shares, the way a chat app lays out: what is above
 * scrolls, and the box you type in is docked at the bottom and never moves. The card's header (and any
 * notices) sit above this, so the order down the card is: header, scrolling content, composer.
 *
 * It fills what is left of its parent (`flex-1`), so the parent must be a flex column with a height, as the reading pane and
 * the idea page do. Without a height to fill (a phone page that scrolls as a whole), it falls back to
 * a plain column with the composer last.
 */
export const DockedColumn: React.FC<{
  /** What scrolls: the conversation, the checks, whatever the card has. */
  children: React.ReactNode;
  /** The composer(s). Nothing is drawn for the dock while this is empty. */
  dock?: React.ReactNode;
  /** Extra classes for the scrolling region (padding and gaps are the caller's). */
  className?: string;
  /** Extra inline style for the dock (the phone lifts it above the keyboard). */
  dockStyle?: React.CSSProperties;
  dockClassName?: string;
  scrollRef?: React.Ref<HTMLDivElement>;
  /** An accessible name for the composer region. */
  dockLabel?: string;
}> = ({ children, dock, className = "", dockStyle, dockClassName = "", scrollRef, dockLabel }) => (
  <div className="flex min-h-0 flex-1 flex-col">
    <div ref={scrollRef} className={`min-h-0 flex-1 overflow-y-auto ${className}`}>
      {children}
    </div>
    {dock && (
      <div
        role="group"
        aria-label={dockLabel}
        style={dockStyle}
        className={`shrink-0 border-t border-border-light bg-white px-4 py-3 shadow-[0_-6px_8px_-8px_rgba(0,0,0,0.18)] ${dockClassName}`}
      >
        {dock}
      </div>
    )}
  </div>
);
