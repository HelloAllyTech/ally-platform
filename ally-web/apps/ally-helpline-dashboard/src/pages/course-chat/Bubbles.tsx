import { FC, ReactNode } from "react";

import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";

/** Something Ally says: on the left, with Ally's mark. `wide` gives an activity room to work in. */
export const AllyBubble: FC<{ children: ReactNode; wide?: boolean; testId?: string }> = ({
  children,
  wide = false,
  testId,
}) => (
  <div className="flex items-start gap-2" data-testid={testId ?? "ally-bubble"}>
    <div
      aria-hidden
      className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-500 text-xs font-semibold text-white"
    >
      A
    </div>
    <div
      className={`min-w-0 rounded-2xl rounded-tl-sm border border-border-light bg-white px-4 py-3 text-typography-900 ${
        wide ? "w-full" : "max-w-[85%]"
      }`}
    >
      {children}
    </div>
  </div>
);

/** Something the learner said or did: on the right. */
export const LearnerBubble: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="flex justify-end" data-testid="learner-bubble">
    <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-primary-500 px-4 py-3 text-white">
      {children}
    </div>
  </div>
);

/** The learner's next move, as a button under the conversation. */
export const NextMove: FC<{
  label: string;
  onClick: () => void;
  disabled?: boolean;
  hint?: string | null;
  testId?: string;
}> = ({ label, onClick, disabled = false, hint, testId }) => (
  <div className="flex flex-col items-end gap-1" data-testid={testId ?? "next-move"}>
    <Button onClick={onClick} disabled={disabled}>
      {label}
    </Button>
    {hint && <p className="text-xs text-typography-700">{hint}</p>}
  </div>
);

/** The learner's replies to choose from: each one moves the conversation on, in their own words. */
export const ReplyChips: FC<{
  options: string[];
  onPick: (label: string) => void;
  disabled?: boolean;
  testId?: string;
  /** Side offers ("Explain it simpler"), quieter than the replies that move the reading on. */
  quiet?: boolean;
}> = ({ options, onPick, disabled = false, testId, quiet = false }) => (
  <div className="flex flex-wrap justify-end gap-2" data-testid={testId ?? "reply-chips"}>
    {options.map((label, index) => (
      <Button
        key={label}
        variant={quiet ? "ghost" : index === 0 ? "primary" : "secondary"}
        size={quiet ? "sm" : undefined}
        onClick={() => onPick(label)}
        disabled={disabled}
      >
        {label}
      </Button>
    ))}
  </div>
);

/** Ally's own short response to something the learner just did. */
export const AllyReaction: FC<{ children: ReactNode; testId?: string }> = ({
  children,
  testId,
}) => (
  <AllyBubble testId={testId ?? "ally-reaction"}>
    <p className="font-medium">{children}</p>
  </AllyBubble>
);

/** A part could not be opened: say so, with the one thing to do about it. */
export const StepFailed: FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useTranslation();
  return (
    <AllyBubble testId="step-failed">
      <p>{t("courseChat.loadFailed")}</p>
      <div className="mt-3">
        <Button variant="secondary" onClick={onRetry}>
          {t("courseChat.retry")}
        </Button>
      </div>
    </AllyBubble>
  );
};

/** While a part opens, or while Ally is about to say something (`label` says which, for screen readers). */
export const StepLoading: FC<{ label?: string; testId?: string }> = ({ label, testId }) => (
  <AllyBubble testId={testId ?? "step-loading"}>
    <span className="inline-flex gap-1" role="status" aria-busy="true" aria-label={label}>
      <span className="h-2 w-2 animate-pulse rounded-full bg-typography-500" />
      <span className="h-2 w-2 animate-pulse rounded-full bg-typography-500 [animation-delay:150ms]" />
      <span className="h-2 w-2 animate-pulse rounded-full bg-typography-500 [animation-delay:300ms]" />
    </span>
  </AllyBubble>
);
