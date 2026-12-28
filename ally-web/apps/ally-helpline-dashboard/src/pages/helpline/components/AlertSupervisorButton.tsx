import { FC, KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { BellRing } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { HELPLINE_LIMITS } from "@constants/helpline";

import type { SupervisorAlertState } from "../useSupervisorAlert";

interface AlertSupervisorButtonProps {
  alert: SupervisorAlertState;
  /** "banner" sits on the risk banner's tinted background. */
  variant?: "panel" | "banner";
  /**
   * Called after an alert went out and the note panel closed. The button disables itself for the
   * cooldown at that moment, so it cannot take focus back — a host with focus to place (a dialog)
   * does it here.
   */
  onSent?: () => void;
}

/**
 * **Alert a supervisor**, with an optional "What do you need?" note in a small
 * panel that opens under the button (in the flow, not floating, so it can't be
 * clipped by the scrolling side panels). After a send it stays disabled for
 * two minutes and says when it went.
 */
export const AlertSupervisorButton: FC<AlertSupervisorButtonProps> = ({
  alert,
  variant = "panel",
  onSent,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const panelId = useId();
  const noteId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) noteRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const send = async () => {
    const ok = await alert.send(note);
    if (ok) {
      setNote("");
      close();
      onSent?.();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };

  const label = alert.coolingDown
    ? alert.minutesAgo < 1
      ? t("helplineWorkspace.alertSupervisor.alertedJustNow")
      : t("helplineWorkspace.alertSupervisor.alertedAgo", { count: alert.minutesAgo })
    : t("helplineWorkspace.alertSupervisor.button");

  const disabled = alert.coolingDown || alert.sending;

  return (
    <div className="flex flex-col gap-2" data-testid={`alert-supervisor-${variant}`}>
      <Button
        ref={buttonRef}
        variant="secondary"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled}
        title={
          alert.coolingDown ? t("helplineWorkspace.alertSupervisor.coolingDownHint") : undefined
        }
        onClick={() => setOpen(current => !current)}
        icon={<BellRing aria-hidden="true" className="h-4 w-4" />}
      >
        {label}
      </Button>

      {alert.noSupervisor && (
        <p role="alert" className="font-primary text-xs font-medium text-typography-900">
          {t("helplineWorkspace.alertSupervisor.noneSetUp")}
          {alert.supportContact
            ? ` ${t("helplineWorkspace.alertSupervisor.supportContact", {
                contact: alert.supportContact,
              })}`
            : ""}
        </p>
      )}

      {open && !disabled && (
        <div
          id={panelId}
          role="group"
          aria-label={t("helplineWorkspace.alertSupervisor.button")}
          onKeyDown={onKeyDown}
          className="flex flex-col gap-2 rounded-xl border border-border-medium bg-white p-3 font-primary shadow-sm"
        >
          <label htmlFor={noteId} className="text-xs font-medium text-typography-800">
            {t("helplineWorkspace.alertSupervisor.noteLabel")}
          </label>
          <Textarea
            id={noteId}
            ref={noteRef}
            rows={2}
            value={note}
            maxLength={HELPLINE_LIMITS.SUPERVISOR_ALERT_NOTE_MAX}
            onChange={event => setNote(event.target.value)}
            placeholder={t("helplineWorkspace.alertSupervisor.notePlaceholder")}
          />
          <p className="text-right text-xs text-typography-700">
            {t("helplineWorkspace.alertSupervisor.noteCount", {
              count: note.length,
              max: HELPLINE_LIMITS.SUPERVISOR_ALERT_NOTE_MAX,
            })}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={close}>
              {t("helplineWorkspace.info.cancel")}
            </Button>
            <Button size="sm" onClick={() => void send()} disabled={alert.sending}>
              {alert.sending
                ? t("helplineWorkspace.alertSupervisor.sending")
                : t("helplineWorkspace.alertSupervisor.send")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
