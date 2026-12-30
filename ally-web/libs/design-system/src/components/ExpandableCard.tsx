import { useLayoutEffect, useRef, useState } from "react";

import { ChevronDown } from "lucide-react";

import { Button } from "./Button";
import { Tag } from "./Tag";
import { cx } from "../lib/cx";

export interface ExpandableCardProps {
  title: string;
  /** Plain text; line breaks are kept. */
  description: string;
  /** Shown as a tag above the title; leave out to show none. */
  category?: string;
  tags?: string[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Names the toggle while collapsed. Default "View more". */
  moreLabel?: string;
  /** Names the toggle while expanded. Default "View less". */
  lessLabel?: string;
}

/**
 * A result card: a category tag and tags, a title, and a description cut to two lines with a
 * "View more" toggle that appears only when there is more to show. Clicking anywhere on the card
 * toggles it too (a convenience for pointers; the toggle button is the accessible control).
 */
export function ExpandableCard({
  title,
  description,
  category,
  tags = [],
  expanded,
  onExpandedChange,
  moreLabel = "View more",
  lessLabel = "View less",
}: ExpandableCardProps) {
  const text = useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const node = text.current;
    if (!node || expanded) return;
    setOverflows(node.scrollHeight > node.clientHeight + 1);
  }, [description, expanded]);

  const toggle = () => onExpandedChange(!expanded);
  return (
    <article
      onClick={toggle}
      className="flex w-full min-w-0 flex-col gap-ds-2 rounded-ds-card border border-ds-line bg-ds-surface p-ds-3 text-ds-ink sm:p-ds-4"
    >
      {(category?.trim() || tags.length > 0) && (
        <div className="flex items-start justify-between gap-ds-2">
          {category?.trim() ? (
            <span className="shrink-0 capitalize">
              <Tag tone="accent">{category}</Tag>
            </span>
          ) : (
            <span />
          )}
          {tags.length > 0 && (
            <ul
              aria-label="Tags"
              className="m-0 flex min-w-0 list-none flex-wrap justify-end gap-ds-1 p-0 sm:max-w-[80%]"
            >
              {tags.map(name => (
                <li key={name}>
                  <Tag>{name}</Tag>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <h3 className="ds-type-label m-0">{title}</h3>
      <p
        ref={text}
        className={cx(
          "ds-type-body-compact m-0 whitespace-pre-line text-ds-ink-2",
          !expanded && "line-clamp-2",
        )}
      >
        {description}
      </p>
      {(overflows || expanded) && (
        <div>
          <Button
            variant="link"
            size="sm"
            aria-expanded={expanded}
            onClick={e => {
              e.stopPropagation();
              toggle();
            }}
          >
            {expanded ? lessLabel : moreLabel}
            <ChevronDown aria-hidden className={cx("h-4 w-4", expanded && "rotate-180")} />
          </Button>
        </div>
      )}
    </article>
  );
}
