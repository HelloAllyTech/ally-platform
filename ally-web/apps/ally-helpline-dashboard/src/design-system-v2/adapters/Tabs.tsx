import React from "react";

import { Tabs as DsTabs } from "@ally-ui-mono/design-system";
import { Tabs as OldTabs } from "@ally-ui-mono/ui-shared";

import { DesignSystemV2Scope } from "../DesignSystemV2Scope";
import { useDesignSystemV2 } from "../useDesignSystemV2";

type OldProps = React.ComponentProps<typeof OldTabs>;

// Only margin and padding classes may ride along: anything else (sticky, borders, widths, fonts)
// is a layout the library tabs cannot reproduce, so that screen keeps the old tabs.
const SPACING_ONLY = /^(\s*(-?m[trblxy]?|p[trblxy]?)-[\w./[\]-]+)*\s*$/;

/**
 * The helpline's tab strip, drawn as the design-system tabs when the new look is on. Needs plain
 * labels, no counts, no custom styles and spacing-only classes; the library tabs also reserve a
 * panel, which this strip does not use (`content` is empty).
 */
export const Tabs: React.FC<OldProps> = props => {
  const v2 = useDesignSystemV2();
  const { items, activeId, onChange, className, showCount, tabStyles } = props;
  const plain =
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(i => typeof i.label === "string" && i.count === undefined) &&
    showCount !== true &&
    tabStyles === undefined &&
    SPACING_ONLY.test(className ?? "") &&
    items.some(i => i.id === activeId);
  if (!v2 || !plain) return <OldTabs {...props} />;
  const strip = (
    <DsTabs
      variant="underline"
      label="Sections"
      value={activeId}
      onValueChange={onChange}
      items={items.map(i => ({ value: i.id, label: i.label, content: null }))}
    />
  );
  return (
    <DesignSystemV2Scope>
      {className?.trim() ? <div className={className}>{strip}</div> : strip}
    </DesignSystemV2Scope>
  );
};
