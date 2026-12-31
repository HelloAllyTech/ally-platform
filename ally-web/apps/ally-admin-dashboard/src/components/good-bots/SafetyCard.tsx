import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";

/**
 * The safety pack (DESIGN.md §4): shield, "{Pack} is on", the always-on sentence, and three panels
 * (Always / Never / If someone may be at risk). With `toggleLabel` the panels open from that link
 * (copy §5's "See what this covers").
 */
export const SafetyCard: React.FC<{
  title: string;
  body: string;
  panels: { always: string; never: string; atRisk: string };
  always: string[];
  never: string[];
  atRisk: string[];
  toggleLabel?: string;
}> = ({ title, body, panels, always, never, atRisk, toggleLabel }) => {
  const [open, setOpen] = useState(!toggleLabel);
  const panel = (label: string, items: string[], kind: string) =>
    items.length > 0 && (
      <section className={`ally-safety__panel ally-safety__panel--${kind}`}>
        <h3 className="ds-type-label text-ds-muted ally-flush">{label}</h3>
        <ul className="ds-type-body-compact">
          {items.map(item => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    );
  return (
    <div className="ally-safety ally-rise">
      <div className="ally-safety__head">
        <span className="ally-safety__shield" aria-hidden="true">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" />
            <path d="M8.5 12l2.5 2.5 4.5-5" />
          </svg>
        </span>
        <div>
          <h2 className="ally-safety__title ds-type-h2">{title}</h2>
          <p className="ds-type-caption text-ds-muted ally-safety__body">{body}</p>
        </div>
      </div>
      {toggleLabel && (
        <div>
          <Button variant="link" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            {toggleLabel}
          </Button>
        </div>
      )}
      {open && (
        <div className="ally-safety__panels ally-rise">
          {panel(panels.always, always, "always")}
          {panel(panels.never, never, "never")}
          {panel(panels.atRisk, atRisk, "risk")}
        </div>
      )}
    </div>
  );
};
