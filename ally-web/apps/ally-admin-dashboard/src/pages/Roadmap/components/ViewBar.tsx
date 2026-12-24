import React from "react";

import { Search } from "@icons";

import { Button } from "@ally-ui-mono/design-system";
import { en } from "@constants";

/**
 * The search button that opens quick open (⌘K on desktop, full screen on a phone). The Queue's view
 * tabs, sort and saved-view controls live in QueueTabs, QueueSortSelect and SavedViewControls.
 */
export const SearchButton: React.FC<{ onClick: () => void; compact?: boolean }> = ({
  onClick,
  compact,
}) => {
  const copy = en.roadmapV2.quickOpen;
  return (
    <Button
      variant="secondary"
      size={compact ? "lg" : "sm"}
      iconOnly={compact}
      icon={<Search size={16} aria-hidden />}
      onClick={onClick}
      aria-label={copy.open}
    >
      <span>{copy.open}</span>
      <kbd className="rounded border border-border-light px-1 text-xs">⌘K</kbd>
    </Button>
  );
};
