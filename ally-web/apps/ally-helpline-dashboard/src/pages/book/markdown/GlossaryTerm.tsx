import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { COPY } from "../copy";

/**
 * A glossary term on first use (PLAN §9.8): dotted underline; hover (mouse),
 * focus or tap opens a short definition card. It's a disclosure — a real button
 * with aria-expanded — not a tooltip, because the card can hold a link. Esc or a
 * tap elsewhere closes it.
 */
export const GlossaryTerm = ({
  definition,
  more,
  children,
}: {
  definition: string;
  more: { href: string } | null;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const hoverTimer = useRef<number>();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        wrap.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hover = (next: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return undefined;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(next), next ? 250 : 200);
  };

  return (
    <span
      className="book-term"
      ref={wrap}
      onPointerEnter={hover(true)}
      onPointerLeave={hover(false)}
    >
      <Button
        variant="link"
        size="sm"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(o => !o)}
      >
        {children}
      </Button>
      <span id={id} className="book-term__card" role="note" hidden={!open}>
        <span className="book-term__def">{definition}</span>
        {more && (
          <Link className="book-term__more" to={more.href}>
            {COPY.chapter.glossaryMore} →
          </Link>
        )}
      </span>
    </span>
  );
};
