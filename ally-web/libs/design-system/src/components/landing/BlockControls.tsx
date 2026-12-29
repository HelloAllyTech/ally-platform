import { FC, ReactNode } from "react";

import { cx } from "../../lib/cx";
import { Button } from "../Button";

interface BlockProps {
  /** Block name, for example "Quote slider". */
  label: string;
  enabled: boolean;
  editable: boolean;
  onToggle: (next: boolean) => void;
  className?: string;
  children: ReactNode;
}

/**
 * Wraps a page block with a show/hide switch while editing. A hidden block
 * stays on screen, dimmed and labelled, so it can be switched back on; as a
 * visitor sees the page it is simply absent.
 */
export const Block: FC<BlockProps> = ({
  label,
  enabled,
  editable,
  onToggle,
  className,
  children,
}) => {
  if (!editable) return enabled ? <div className={className}>{children}</div> : null;

  return (
    <div
      className={cx(
        "group/block relative outline-dashed outline-1 outline-offset-4 outline-transparent hover:outline-ds-line-strong",
        className,
      )}
    >
      <div
        className={cx(
          "absolute -top-4 left-ds-2 z-10",
          enabled && "opacity-0 focus-within:opacity-100 group-hover/block:opacity-100",
        )}
      >
        <Button
          variant="secondary"
          size="sm"
          aria-pressed={enabled}
          aria-label={`${enabled ? "Hide" : "Show"} ${label}`}
          onClick={() => onToggle(!enabled)}
        >
          {enabled ? `Hide ${label}` : `Show ${label}`}
        </Button>
      </div>
      {!enabled && (
        <p className="ds-type-caption m-0 mb-ds-2 pt-ds-4 italic text-ds-muted">
          {label} is hidden and will not appear on the page.
        </p>
      )}
      <div className={enabled ? undefined : "opacity-40"}>{children}</div>
    </div>
  );
};
