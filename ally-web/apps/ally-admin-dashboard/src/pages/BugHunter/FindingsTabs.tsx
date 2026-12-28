import { FC } from "react";

import { Tag, TabStrip, type TagTone } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { BucketCounts, LIFECYCLE_BUCKETS, LifecycleBucket } from "./lifecycleBucket";

/**
 * Read inside a function, never at module scope: `@constants` is a barrel, and
 * building a `Record` off it at import time broke nine admin test suites that
 * mock the barrel wholesale (the ally-web CLAUDE.md gotcha).
 */
export const bucketLabels = (): Record<LifecycleBucket, string> => ({
  needs_you: en.bugHunter.tabNeedsYou,
  failed: en.bugHunter.tabFailed,
  in_progress: en.bugHunter.tabInProgress,
  backlog: en.bugHunter.tabBacklog,
  merged: en.bugHunter.tabMerged,
  done: en.bugHunter.tabDone,
});

/**
 * The count pill's tone, when the tab has something in it.
 *
 * Only the two tabs whose next move belongs to a human get one, and only while
 * they are non-empty — the same warning and danger tones the status badges use, so a
 * colour means one thing everywhere on the page. "Backlog 52" stays as quiet
 * as "Backlog 0": a big number is not an urgent one.
 */
const OCCUPIED_TONES: Partial<Record<LifecycleBucket, TagTone>> = {
  needs_you: "warning",
  failed: "danger",
};

export interface FindingsTabsProps {
  counts: BucketCounts;
  value: LifecycleBucket;
  onChange: (value: LifecycleBucket) => void;
  /** The id of the region the tabs control, for `aria-controls`. */
  panelId: string;
  /** Dims the row and blocks clicks while the first page is in flight. */
  disabled?: boolean;
}

/**
 * Five tabs over the bugs table: Needs you, Failed, In progress, Backlog, Done.
 *
 * ## What this replaces (2026-10-13)
 *
 * A row of eight filter chips — "Everything" and seven lifecycle buckets —
 * defaulting to Everything. On prod that opened on 500 rows of which 44 were
 * open, and eight equally-sized chips gave no hint which to press. Tabs say
 * the list is *divided*, not filtered; there is no "Everything", and the page
 * opens on Needs you whenever anything is in it (see `defaultBucket`).
 *
 * Real tab semantics (`tablist`/`tab`/`aria-selected`, arrow keys move between
 * them) because these now are a tabset over one panel, which the chips
 * deliberately were not.
 *
 * Counts follow the search box and the facets (see `countTabs`), so a search
 * that matches nothing here but something under Done says so on the Done tab.
 */
export const FindingsTabs: FC<FindingsTabsProps> = ({
  counts,
  value,
  onChange,
  panelId,
  disabled = false,
}) => {
  const labels = bucketLabels();

  return (
    <div className={disabled ? "opacity-60 pointer-events-none" : ""}>
      <TabStrip
        label={en.bugHunter.tabsLabel}
        idPrefix="bug-findings-tab"
        value={value}
        onValueChange={bucket => onChange(bucket as LifecycleBucket)}
        items={LIFECYCLE_BUCKETS.map(bucket => ({
          value: bucket,
          label: labels[bucket],
          "aria-controls": panelId,
          badge: (
            <Tag tone={counts[bucket] > 0 ? (OCCUPIED_TONES[bucket] ?? "neutral") : "neutral"}>
              {counts[bucket]}
            </Tag>
          ),
        }))}
      />
    </div>
  );
};
