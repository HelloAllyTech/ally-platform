import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export type SwipeActionProps = NoStyle<ButtonHTMLAttributes<HTMLButtonElement>>;

/** The action revealed behind a row when it is swiped aside: a block button that fills the height
 *  of its slot. Place it in an absolutely-positioned container of the width you want. */
export const SwipeAction = forwardRef<HTMLButtonElement, SwipeActionProps>(
  ({ type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      {...stripStyle(props)}
      className={cx(
        "ds-type-body-compact flex h-full w-full flex-col items-center justify-center gap-ds-1 bg-ds-ink-2 text-ds-surface",
        "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent",
      )}
    />
  ),
);
SwipeAction.displayName = "SwipeAction";
