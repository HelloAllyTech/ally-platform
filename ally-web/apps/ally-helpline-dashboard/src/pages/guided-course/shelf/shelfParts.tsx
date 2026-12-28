import { FC, ReactNode, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Switch } from "@ally-ui-mono/design-system";

/** The Shelf's utility panels (plan §10 `shelf/`), opened from the journey menu. */
export type ShelfUtility = "notebook" | "memory" | "preferences";

export const SHELF_UTILITIES: ShelfUtility[] = ["notebook", "memory", "preferences"];

/** A scrolling page inside the Shelf (the item players own their own scrolling; these don't). */
export const UtilityPage: FC<{ children: ReactNode; testId: string }> = ({ children, testId }) => (
  <div className="h-full overflow-y-auto bg-[var(--g-card)]" data-testid={testId}>
    <div className="flex flex-col gap-4 px-4 py-4">{children}</div>
  </div>
);

export const ShelfLoading: FC = () => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={t("guide.shelf.loading")}>
      <div className="g-skeleton h-4 w-2/3" />
      <div className="g-skeleton h-4 w-full" />
      <div className="g-skeleton h-4 w-5/6" />
    </div>
  );
};

export const ShelfLoadFailed: FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-3" role="status">
      <p className="g-prose">{t("guide.shelf.loadFailed")}</p>
      <Button variant="secondary" onClick={onRetry}>
        {t("guide.common.retry")}
      </Button>
    </div>
  );
};

/**
 * An on/off setting. A real switch (`role="switch"`), with the label and the
 * line explaining it read together.
 */
export const SettingSwitch: FC<{
  label: string;
  hint?: string | null;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}> = ({ label, hint, checked, disabled, onChange, testId }) => (
  <div className="flex flex-col gap-1" data-testid={testId}>
    <Switch label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    {hint && <p className="ds-type-body-compact text-[var(--g-ink-soft)]">{hint}</p>}
  </div>
);

/**
 * Remove with a second, explicit tap: "Delete this?" · Delete · Keep. Nothing
 * here can be undone, so it never happens on one tap.
 */
export const ConfirmRemove: FC<{
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  busy?: boolean;
}> = ({ label, question, confirmLabel, onConfirm, busy }) => {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button variant="link" size="sm" onClick={() => setAsking(true)} disabled={busy}>
        {label}
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3" role="group" aria-label={question}>
      <span className="ds-type-body-compact text-[var(--g-ink)]">{question}</span>
      <Button
        variant="link"
        size="sm"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        disabled={busy}
      >
        {confirmLabel}
      </Button>
      <Button variant="link" size="sm" onClick={() => setAsking(false)}>
        {t("guide.shelf.keep")}
      </Button>
    </span>
  );
};

/** "12 Oct", in the reader's language. */
export const shortDate = (iso: string | null | undefined, language: string): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }).format(date);
  } catch {
    return date.toDateString();
  }
};
