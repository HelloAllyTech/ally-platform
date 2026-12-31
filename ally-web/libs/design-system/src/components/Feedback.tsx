import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import * as ToastPrimitive from "@radix-ui/react-toast";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

import { cx } from "../lib/cx";

export type FeedbackTone = "info" | "success" | "warning" | "danger";
const TONE: Record<FeedbackTone, { box: string; Icon: typeof Info }> = {
  info: { box: "border-ds-line bg-ds-accent-soft text-ds-ink", Icon: Info },
  success: { box: "border-ds-line bg-ds-success-bg text-ds-success", Icon: CheckCircle2 },
  warning: { box: "border-ds-line bg-ds-warning-bg text-ds-warning", Icon: AlertTriangle },
  danger: { box: "border-ds-line bg-ds-danger-bg text-ds-danger", Icon: XCircle },
};

export interface InlineMessageProps {
  tone?: FeedbackTone;
  title?: string;
  children: ReactNode;
  /** Lets the person dismiss it; give `closeLabel` too (translated where the app is). */
  onClose?: () => void;
  closeLabel?: string;
}

/** Message tied to a part of the page (a form, a card). Errors and warnings are announced. */
export function InlineMessage({
  tone = "info",
  title,
  children,
  onClose,
  closeLabel = "Close",
}: InlineMessageProps) {
  const { box, Icon } = TONE[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cx("ds-type-body-compact flex gap-ds-3 rounded-ds-control border p-ds-3", box)}
    >
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="ds-type-label">{title}</p>}
        <div className="text-ds-ink">{children}</div>
      </div>
      {onClose && (
        <button
          type="button"
          aria-label={closeLabel}
          onClick={onClose}
          className="-m-ds-1 h-fit shrink-0 cursor-pointer p-ds-1 text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Full-width message for the whole page or app (an outage, a plan limit). */
export function Banner({
  tone = "info",
  children,
  action,
}: {
  tone?: FeedbackTone;
  children: ReactNode;
  action?: ReactNode;
}) {
  const { box, Icon } = TONE[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx(
        "ds-type-body-compact flex items-center gap-ds-3 border-b px-ds-5 py-ds-3",
        box,
      )}
    >
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      <div className="flex-1 text-ds-ink">{children}</div>
      {action}
    </div>
  );
}

/** A button inside a toast, e.g. "Undo". It runs, then the toast closes. */
export interface ToastAction {
  label: string;
  onAction: () => void;
}

interface ToastItem {
  id: number;
  tone: FeedbackTone;
  message: string;
  action?: ToastAction;
  duration?: number;
}
const ToastCtx = createContext<
  ((message: string, tone?: FeedbackTone, action?: ToastAction, duration?: number) => void) | null
>(null);

/** How long a toast stays when the caller doesn't say (milliseconds). */
const TOAST_MS = 5000;

/** Mount once near the app root. `useToast()` then shows a brief confirmation anywhere. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback(
    (message: string, tone: FeedbackTone = "success", action?: ToastAction, duration?: number) => {
      setItems(cur => [
        ...cur,
        { id: Date.now() + Math.random(), tone, message, action, duration },
      ]);
    },
    [],
  );
  const value = useMemo(() => show, [show]);
  return (
    <ToastCtx.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right" duration={TOAST_MS}>
        {children}
        {items.map(t => {
          const { box, Icon } = TONE[t.tone];
          return (
            <ToastPrimitive.Root
              key={t.id}
              duration={t.duration}
              onOpenChange={o => !o && setItems(cur => cur.filter(x => x.id !== t.id))}
              className={cx(
                "ds-type-body-compact flex items-start gap-ds-3 rounded-ds-control border p-ds-3 shadow-ds-float",
                box,
              )}
            >
              <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <ToastPrimitive.Description className="flex-1 text-ds-ink">
                {t.message}
              </ToastPrimitive.Description>
              {t.action && (
                <ToastPrimitive.Action altText={t.action.label} asChild>
                  <button
                    type="button"
                    onClick={t.action.onAction}
                    className="ds-type-label cursor-pointer text-ds-accent-text underline underline-offset-2 hover:text-ds-accent-text-hover"
                  >
                    {t.action.label}
                  </button>
                </ToastPrimitive.Action>
              )}
              <ToastPrimitive.Close
                aria-label="Dismiss"
                className="text-ds-muted hover:text-ds-ink"
              >
                <X aria-hidden className="h-4 w-4" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
        <ToastPrimitive.Viewport className="fixed bottom-ds-4 right-ds-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-ds-2" />
      </ToastPrimitive.Provider>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
