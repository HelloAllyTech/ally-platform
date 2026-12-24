import React from "react";

import { InlineMessage, Skeleton, type FeedbackTone } from "@ally-ui-mono/design-system";
import {
  InlineNotification as OldInlineNotification,
  SkeletonText as OldSkeletonText,
} from "@ally-ui-mono/ui-shared";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

const TONE: Record<string, FeedbackTone> = {
  error: "danger",
  info: "info",
  "info-square": "info",
  success: "success",
  warning: "warning",
  "warning-alt": "warning",
};

type OldNotificationProps = React.ComponentProps<typeof OldInlineNotification>;
type OldSkeletonProps = React.ComponentProps<typeof OldSkeletonText>;

const only = (props: object, allowed: string[]): boolean =>
  Object.keys(props).every(
    k => allowed.includes(k) || k.startsWith("aria-") || k.startsWith("data-"),
  );

/**
 * The old inline notification, drawn as the design-system message when the `design_system_v2`
 * toggle is on. Only a plain message (kind, title, subtitle, no actions or close button, and no
 * children) moves over; anything else keeps the old one until the library covers it.
 */
export const InlineNotification: React.FC<OldNotificationProps> = props => {
  const v2 = useDesignSystemV2();
  const p = props as OldNotificationProps & { hideCloseButton?: boolean };
  const plain =
    only(p, ["kind", "title", "subtitle", "className", "hideCloseButton", "lowContrast"]) &&
    (p.hideCloseButton === true || p.onClose === undefined);
  if (!v2 || !plain) return <OldInlineNotification {...props} />;
  const subtitle = typeof p.subtitle === "string" && p.subtitle !== "" ? p.subtitle : undefined;
  const title = typeof p.title === "string" ? p.title : undefined;
  if (p.subtitle !== undefined && p.subtitle !== "" && subtitle === undefined)
    return <OldInlineNotification {...props} />;
  if (p.title !== undefined && title === undefined) return <OldInlineNotification {...props} />;
  // `data-*` (test ids, analytics hooks) ride on the wrapper so they survive the swap.
  const data = Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith("data-")));
  return (
    <div className={p.className} {...data}>
      <InlineMessage
        tone={TONE[String(p.kind ?? "info")] ?? "info"}
        title={subtitle ? title : undefined}
      >
        {subtitle ?? title}
      </InlineMessage>
    </div>
  );
};

/** The old skeleton text, drawn as the design-system skeleton when the toggle is on. */
export const SkeletonText: React.FC<OldSkeletonProps> = props => {
  const v2 = useDesignSystemV2();
  const p = props as OldSkeletonProps & { lineCount?: number; paragraph?: boolean };
  if (!v2 || !only(p, ["paragraph", "lineCount"])) return <OldSkeletonText {...props} />;
  return <Skeleton lines={p.paragraph ? (p.lineCount ?? 3) : 1} />;
};
