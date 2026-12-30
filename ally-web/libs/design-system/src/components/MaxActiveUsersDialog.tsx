import { useEffect, useState } from "react";

import { Users } from "lucide-react";

import { Button } from "./Button";
import { Dialog } from "./Overlay";

export interface MaxActiveUsersDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called on the person's click and again every time the countdown runs out. */
  onRetry: () => void;
  translations: {
    title: string;
    description: string;
    retry: string;
    /** Shown after a click; `{seconds}` is replaced by the seconds left before the next try. */
    manualRetry: string;
    /** Shown otherwise; `{seconds}` is replaced by the seconds left before the automatic try. */
    autoRetry: string;
  };
}

const RETRY_SECONDS = 30;

/**
 * "Everyone's busy" dialog for when the server is at its limit of live sessions: it retries on its
 * own every 30 seconds, and the Retry button tries now (then waits 30 seconds before it can be
 * pressed again).
 */
export function MaxActiveUsersDialog({
  open,
  onClose,
  onRetry,
  translations,
}: MaxActiveUsersDialogProps) {
  const [manualLeft, setManualLeft] = useState(RETRY_SECONDS);
  const [autoLeft, setAutoLeft] = useState(RETRY_SECONDS);
  const [clicked, setClicked] = useState(false);

  useEffect(() => {
    if (open) {
      setAutoLeft(RETRY_SECONDS);
      setManualLeft(RETRY_SECONDS);
      setClicked(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || clicked) return undefined;
    const interval = setInterval(() => {
      setAutoLeft(prev => {
        if (prev <= 1) {
          onRetry();
          return RETRY_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [open, clicked, onRetry]);

  useEffect(() => {
    if (!clicked) return undefined;
    if (manualLeft <= 0) {
      setClicked(false);
      return undefined;
    }
    const interval = setInterval(() => {
      setManualLeft(prev => {
        if (prev <= 1) {
          setClicked(false);
          setAutoLeft(RETRY_SECONDS);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [clicked, manualLeft]);

  const retryNow = () => {
    setClicked(true);
    setManualLeft(RETRY_SECONDS);
    onRetry();
  };

  const status = clicked
    ? translations.manualRetry.replace("{seconds}", String(manualLeft))
    : translations.autoRetry.replace("{seconds}", String(autoLeft));

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      title={translations.title}
      description={translations.description}
      size="sm"
    >
      <div className="flex flex-col items-center gap-ds-4 text-center">
        <Users aria-hidden className="h-10 w-10 text-ds-muted" />
        <Button onClick={retryNow} disabled={clicked}>
          {translations.retry}
        </Button>
        <p className="ds-type-body-compact text-ds-muted" aria-live="polite">
          {status}
        </p>
      </div>
    </Dialog>
  );
}
