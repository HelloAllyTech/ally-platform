import React from "react";

export const COMING_SOON = "Coming soon";

/**
 * Something on the canvas that the Hub can't do yet. It keeps its place, size and style, disabled,
 * with this small grey tag on it or in place of a number it doesn't have. Never invented data.
 */
export const ComingSoonTag: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span
    data-testid="coming-soon"
    className={`inline-block whitespace-nowrap bg-[#e0e0e0] px-1.5 py-px align-middle text-[11px] font-normal leading-4 text-[#525252] ${className}`}
  >
    {COMING_SOON}
  </span>
);
