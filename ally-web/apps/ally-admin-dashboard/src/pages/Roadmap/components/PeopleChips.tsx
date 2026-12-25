import React from "react";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import type { RoadmapItemRow, RoadmapPersonRef } from "@types";

/**
 * A person's name as a chip. Hover or focus (a tap on a phone focuses it) shows "ideas shipped: 3"
 * (§4.14). Credit is positive only [FP-1019, FP-0992]: nothing shows for zero, and no declined
 * count exists anywhere.
 */
export const PersonChip: React.FC<{ person: RoadmapPersonRef; prefix?: string }> = ({
  person,
  prefix,
}) => {
  const hintId = React.useId();
  const shipped =
    typeof person.ideasShipped === "number" && person.ideasShipped > 0 ? person.ideasShipped : 0;
  const text = prefix ? `${prefix} ${person.name}` : person.name;
  if (!shipped) {
    return <span className="text-xs text-typography-600">{text}</span>;
  }
  const hint = en.roadmapV2Tools.people.ideasShipped(shipped);
  // The name stays the button's name and the count is its description (kept in a screen-reader-only
  // node so it is read at rest, not only while the tooltip is open), so a screen reader hears
  // "Ravi, ideas shipped: 3". Hover, focus or a tap opens the tooltip.
  return (
    <TooltipProvider>
      <Tooltip label={hint}>
        <Button variant="link" size="sm" aria-describedby={hintId}>
          {text}
        </Button>
      </Tooltip>
      <span id={hintId} className="sr-only">
        {hint}
      </span>
    </TooltipProvider>
  );
};

/**
 * "Submitted by Ravi · Builder: Priya", with each name a chip. Until a builder is assigned it says
 * nothing about one (the "No builder yet" placeholder was dropped 2026-12-03).
 */
export const PeopleChips: React.FC<{
  item: Pick<RoadmapItemRow, "author" | "lead"> &
    Partial<Pick<RoadmapItemRow, "stage" | "ideaStage" | "shownStage" | "statusParts">>;
  /** The builder is already named beside it (the header's Builder control): say who submitted only. */
  hideLead?: boolean;
}> = ({ item, hideLead = false }) => {
  const p = en.roadmapV2Tools.people;
  const parts: React.ReactNode[] = [];
  if (item.author?.name) {
    parts.push(
      <span key="author" className="inline-flex items-center gap-1">
        <span className="text-xs text-typography-600">{p.submittedBy}</span>
        <PersonChip person={item.author} />
      </span>,
    );
  }
  // With hideLead, the Builder control beside it names the builder (or "No builder yet").
  if (!hideLead && item.lead?.name) {
    parts.push(
      <span key="lead" className="inline-flex items-center gap-1">
        <span className="text-xs text-typography-600">{p.builder}</span>
        <PersonChip person={item.lead} />
      </span>,
    );
  }
  if (!parts.length) return null;
  return (
    <p
      className="m-0 flex flex-wrap items-center gap-x-1 text-xs text-typography-600"
      aria-label={en.roadmapV2Tools.people.label}
    >
      {parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 && <span aria-hidden>·</span>}
          {part}
        </React.Fragment>
      ))}
    </p>
  );
};
