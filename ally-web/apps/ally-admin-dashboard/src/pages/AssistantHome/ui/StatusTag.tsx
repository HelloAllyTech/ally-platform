import React from "react";

import { Tag, type TagTone } from "@ally-ui-mono/design-system";

/** Where a status sits in its list's order: new, running, finished, stopped, or none of those. */
export type StatusTone = "new" | "active" | "done" | "stopped" | "neutral";

const TONE: Record<StatusTone, TagTone> = {
  new: "accent",
  active: "success",
  done: "neutral",
  stopped: "warning",
  neutral: "neutral",
};

/** A status as a library Tag; the tone follows where the status sits in the list's order. */
export const StatusTag: React.FC<{ label: string; tone: StatusTone }> = ({ label, tone }) => (
  <Tag tone={TONE[tone]}>{label}</Tag>
);
