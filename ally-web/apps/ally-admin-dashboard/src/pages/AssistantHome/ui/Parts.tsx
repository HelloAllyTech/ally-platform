import React from "react";

import { Button } from "@ally-ui-mono/design-system";

import { STRUCTURE } from "../copy/structure";

/** The parts of Build, Knowledge or Channels: a tab each, arrow keys move between them. */
export function Parts<T extends string>({
  parts,
  value,
  onChange,
  testId,
  labels,
}: {
  parts: readonly T[];
  value: T;
  onChange: (part: T) => void;
  testId?: string;
  /** Labels for parts not in STRUCTURE.parts (WA-B's Channels parts). */
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <div
      className="ally-home__parts"
      role="tablist"
      aria-label={STRUCTURE.partsLabel}
      data-testid={testId}
    >
      {parts.map((part, index) => (
        <Button
          key={part}
          variant="ghost"
          role="tab"
          id={`part-tab-${part}`}
          data-testid={`part-${part}`}
          aria-selected={part === value}
          aria-controls={`part-panel-${part}`}
          tabIndex={part === value ? 0 : -1}
          onClick={() => onChange(part)}
          onKeyDown={event => {
            const next =
              event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : null;
            if (next === null) return;
            onChange(parts[(next + parts.length) % parts.length]);
          }}
        >
          {labels?.[part] ?? STRUCTURE.parts[part as keyof typeof STRUCTURE.parts] ?? part}
        </Button>
      ))}
    </div>
  );
}
