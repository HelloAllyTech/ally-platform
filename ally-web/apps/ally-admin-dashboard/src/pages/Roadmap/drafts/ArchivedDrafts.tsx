import React from "react";

import { en } from "@constants";

import { DraftList } from "./DraftList";
import { useGetRoadmapDraftsQuery } from "../../../api/roadmapV2Flow";

/**
 * The drafts that were put away, under the Archived tab's ideas: whatever was archived, at any
 * stage, is found in the one place. Each can be opened, and Restore (the author's) brings it back to
 * Drafts. Nothing is drawn while there are none.
 */
export const ArchivedDrafts: React.FC<{
  touch: boolean;
  onOpen: (code: string) => void;
}> = ({ touch, onOpen }) => {
  const { data } = useGetRoadmapDraftsQuery({ archived: true });
  const rows = (Array.isArray(data?.drafts) ? data!.drafts : []).filter(r => r.archivedAt);
  if (rows.length === 0) return null;
  const label = en.roadmapV2.drafts.archivedSection;
  return (
    <section aria-label={label}>
      <h2 className="sticky top-0 z-10 m-0 bg-neutral-50 px-6 py-1.5 text-xs font-semibold uppercase tracking-wide text-typography-secondary">
        {label}
      </h2>
      <DraftList rows={rows} touch={touch} onOpen={onOpen} onRestored={onOpen} />
    </section>
  );
};
