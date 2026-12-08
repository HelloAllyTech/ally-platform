import React from "react";

import { AllyLogo } from "@ally-ui-mono/ui-shared";

import "./goodBotsWordmark.css";

/** The product's name beside Ally's logo. */
export const GOOD_BOTS_PRODUCT = "Good Bots";

/**
 * The Ally Good Bots wordmark: Ally's own logo (`AllyLogo`, the one Ally mark in ui-shared), then
 * "Good Bots" in Newsreader italic, in Claude's clay. The one place it is drawn: every Good Bots
 * surface that shows the brand uses this, so changing it here changes it everywhere.
 *
 * Its accessible name reads "Ally Good Bots" (the logo is an image named Ally). Wrap it in a link
 * where it should lead somewhere; it is not one itself.
 */
export const GoodBotsWordmark: React.FC<{
  /** `md` (24px) for a page's own bar, `sm` (20px) for the bars inside the app. */
  size?: "sm" | "md";
  className?: string;
  "data-testid"?: string;
}> = ({ size = "md", className = "", "data-testid": testId }) => (
  <span
    className={`good-bots-wordmark good-bots-wordmark--${size} ${className}`.trim()}
    data-testid={testId ?? "good-bots-wordmark"}
  >
    <AllyLogo className="good-bots-wordmark__logo" />
    <span className="good-bots-wordmark__product">{GOOD_BOTS_PRODUCT}</span>
  </span>
);
