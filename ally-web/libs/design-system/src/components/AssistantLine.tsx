import { type ReactNode, type Ref } from "react";

import { Orb } from "./Orb";
import { cx } from "../lib/cx";

export interface AssistantLineProps {
  children: ReactNode;
  /** The words are still arriving: shows a caret and the orb works. */
  streaming?: boolean;
  /** The assistant is busy but not yet writing. */
  working?: boolean;
}

/** The assistant speaking on a screen: its orb and its line, announced politely as it arrives. */
export function AssistantLine({
  children,
  streaming = false,
  working = false,
}: AssistantLineProps) {
  return (
    <div className="ds-type-body flex items-start gap-ds-3 text-ds-ink" aria-live="polite">
      <Orb size={24} working={working || streaming} />
      <p className="m-0">
        {children}
        {streaming && (
          <span
            aria-hidden
            className="ml-0.5 inline-block h-[1em] w-0.5 translate-y-0.5 animate-pulse bg-ds-ink"
          />
        )}
      </p>
    </div>
  );
}

export interface QuestionProps {
  /** A small caps line above the question, e.g. "Step 2 of 5". */
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  /** The heading takes focus when the screen opens, so a screen reader starts at the question. */
  headingRef?: Ref<HTMLHeadingElement>;
  as?: "h1" | "h2";
  /** The answer control. */
  children?: ReactNode;
}

/** A screen's question: eyebrow, large title, optional subtitle, then the answer control. */
export function Question({
  eyebrow,
  title,
  subtitle,
  headingRef,
  as: Heading = "h1",
  children,
}: QuestionProps) {
  return (
    <div className="flex flex-col gap-ds-3">
      {eyebrow && (
        <span className="ds-type-caption uppercase tracking-wide text-ds-muted">{eyebrow}</span>
      )}
      <Heading
        ref={headingRef}
        tabIndex={-1}
        data-ds="question-title"
        className={cx("ds-type-h1 m-0 text-ds-ink outline-none")}
      >
        {title}
      </Heading>
      {subtitle && <div className="ds-type-body text-ds-ink-2">{subtitle}</div>}
      {children && <div className="mt-ds-3 flex flex-col gap-ds-4">{children}</div>}
    </div>
  );
}
