import React from "react";

/** A "Found…" line with its accent tick popping in (DESIGN.md §4). */
export const FindingLine: React.FC<{ children: React.ReactNode; index?: number }> = ({
  children,
  index = 0,
}) => (
  <li
    className="ally-finding ally-rise ds-type-body"
    style={{ ["--rise-i" as string]: Math.min(index, 8) }}
  >
    <span className="ally-finding__tick ally-pop ds-type-caption" aria-hidden="true">
      ✓
    </span>
    {children}
  </li>
);
