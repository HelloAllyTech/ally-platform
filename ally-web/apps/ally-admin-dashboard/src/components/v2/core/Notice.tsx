import React from "react";

export type NoticeKind = "error" | "warning" | "info";

/**
 * A message that stays in the page until it is dealt with: something failed, something needs a
 * look, or a fact worth reading. Errors are announced at once (`alert`); the others politely. Give
 * `onClose` and `closeLabel` to let the person dismiss it.
 */
export const Notice: React.FC<{
  kind?: NoticeKind;
  title: string;
  children?: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
}> = ({ kind = "info", title, children, onClose, closeLabel = "Close" }) => (
  <div className={`ally-notice ally-notice--${kind}`} role={kind === "error" ? "alert" : "status"}>
    <div className="ally-notice__body">
      <p className="ally-notice__title">{title}</p>
      {children && <div className="ally-small">{children}</div>}
    </div>
    {onClose && (
      <button
        type="button"
        className="ally-notice__close"
        aria-label={closeLabel}
        onClick={onClose}
      >
        ×
      </button>
    )}
  </div>
);
