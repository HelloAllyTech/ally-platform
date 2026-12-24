import React from "react";

import { InlineMessage, type FeedbackTone } from "@ally-ui-mono/design-system";
import { InlineNotification as OldInlineNotification } from "@ally-ui-mono/ui-shared";

import { DesignSystemV2Scope } from "../DesignSystemV2Scope";
import { useDesignSystemV2 } from "../useDesignSystemV2";

const TONE: Record<string, FeedbackTone> = {
  error: "danger",
  info: "info",
  "info-square": "info",
  success: "success",
  warning: "warning",
  "warning-alt": "warning",
};

type OldNotificationProps = React.ComponentProps<typeof OldInlineNotification>;

const only = (props: object, allowed: string[]): boolean =>
  Object.keys(props).every(
    k => allowed.includes(k) || k.startsWith("aria-") || k.startsWith("data-"),
  );

/**
 * The old inline notification, drawn as the design-system message when the helpline's new look
 * is on. Only a plain message (kind, title, subtitle, no actions or close button, and no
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
  return (
    <DesignSystemV2Scope>
      <div className={p.className}>
        <InlineMessage
          tone={TONE[String(p.kind ?? "info")] ?? "info"}
          title={subtitle ? title : undefined}
        >
          {subtitle ?? title}
        </InlineMessage>
      </div>
    </DesignSystemV2Scope>
  );
};
