import { FC, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { RadioGroup } from "@ally-ui-mono/design-system";
import { useSetHelplinePresenceMutation } from "@api/helpline";
import type { HelplineMeDto } from "@types";

import { HelpTip } from "./HelpTip";
import { notificationPermission, requestNotificationPermission } from "../alerts";
import { effectiveCapacity } from "../utils";

type Choice = "AVAILABLE" | "AWAY";

/**
 * Available / Away as a two-option radio group (clearer than a toggle whose
 * "off" has to be guessed), with the listener's load beside it.
 *
 * The selection is local state that wins over the server value until the
 * server agrees, and rolls back on failure — never driven by a cache patch.
 * Turning Available on is the user gesture that asks for notification
 * permission, once, and respects a "no".
 */
export const PresenceSwitch: FC<{ me: HelplineMeDto; canEdit: boolean }> = ({ me, canEdit }) => {
  const { t } = useTranslation();
  const [setPresence, { isLoading }] = useSetHelplinePresenceMutation();
  const [pending, setPending] = useState<Choice | null>(null);
  const [notificationsBlocked, setNotificationsBlocked] = useState(false);
  const serverChoice: Choice = me.presence === "AVAILABLE" ? "AVAILABLE" : "AWAY";
  const current = pending ?? serverChoice;

  useEffect(() => {
    if (pending && pending === serverChoice) setPending(null);
  }, [pending, serverChoice]);

  const choose = async (next: Choice) => {
    if (!canEdit || next === current || isLoading) return;
    setPending(next);
    const permission =
      next === "AVAILABLE" && me.profile.notificationsEnabled
        ? requestNotificationPermission()
        : Promise.resolve(notificationPermission());
    try {
      await setPresence({ status: next }).unwrap();
    } catch {
      setPending(null);
      toast.error(t("helplineWorkspace.presence.failed"));
      return;
    }
    if (next === "AVAILABLE" && me.profile.notificationsEnabled) {
      setNotificationsBlocked((await permission) === "denied");
    }
  };

  const options: { value: Choice; label: string }[] = [
    { value: "AVAILABLE", label: t("helplineWorkspace.presence.available") },
    { value: "AWAY", label: t("helplineWorkspace.presence.away") },
  ];

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <RadioGroup
          label={t("helplineWorkspace.presence.label")}
          display="cards"
          disabled={!canEdit}
          value={current}
          onValueChange={value => void choose(value as Choice)}
          options={options}
        />
        <HelpTip
          label={t("helplineWorkspace.presence.tooltip")}
          ariaLabel={t("helplineWorkspace.presence.label")}
        />
        <span className="font-primary text-sm text-typography-800" data-testid="listener-load">
          {t("helplineWorkspace.presence.load", {
            active: me.activeChatCount,
            count: effectiveCapacity(me),
          })}
        </span>
      </div>
      {notificationsBlocked && (
        <p className="font-primary text-xs text-typography-700">
          {t("helplineWorkspace.presence.notificationsBlocked")}
        </p>
      )}
    </div>
  );
};
