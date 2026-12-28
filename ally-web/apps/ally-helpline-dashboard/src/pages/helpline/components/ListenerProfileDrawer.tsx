import { FC, FormEvent, useEffect, useId, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button, Checkbox, Input } from "@ally-ui-mono/design-system";
import { useUpdateHelplineProfileMutation } from "@api/helpline";
import Drawer from "@components/drawer";
import { HELPLINE_LIMITS } from "@constants/helpline";
import type { HelplineMeDto } from "@types";

import { languageName } from "../../helpline-talk/components/ConsentScreen";

interface ListenerProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  me: HelplineMeDto;
  canEdit: boolean;
}

/** The alias talkers see, how many chats at once (≤ the org cap), languages, alerts. */
export const ListenerProfileDrawer: FC<ListenerProfileDrawerProps> = ({
  open,
  onClose,
  me,
  canEdit,
}) => {
  const { t } = useTranslation();
  const [updateProfile, { isLoading }] = useUpdateHelplineProfileMutation();
  const [displayName, setDisplayName] = useState(me.profile.displayName);
  const [maxChats, setMaxChats] = useState(me.profile.maxConcurrentChats);
  const [languages, setLanguages] = useState<string[]>(me.profile.languages);
  const [notifications, setNotifications] = useState(me.profile.notificationsEnabled);
  const [aliasError, setAliasError] = useState(false);
  const aliasId = useId();
  const aliasHintId = useId();
  const maxId = useId();
  const maxHintId = useId();
  const orgCap = Math.max(1, me.orgMaxConcurrentPerListener);
  const offered = me.settings.languages.length ? me.settings.languages : me.profile.languages;

  useEffect(() => {
    if (!open) return;
    setDisplayName(me.profile.displayName);
    setMaxChats(Math.min(me.profile.maxConcurrentChats, orgCap));
    setLanguages(me.profile.languages);
    setNotifications(me.profile.notificationsEnabled);
    setAliasError(false);
  }, [open, me.profile, orgCap]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const alias = displayName.trim();
    if (!alias) {
      setAliasError(true);
      return;
    }
    try {
      await updateProfile({
        displayName: alias,
        maxConcurrentChats: Math.min(Math.max(1, maxChats), orgCap),
        languages,
        notificationsEnabled: notifications,
      }).unwrap();
      toast.success(t("helplineWorkspace.profile.saved"));
      onClose();
    } catch {
      toast.error(t("helplineWorkspace.profile.failed"));
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title={t("helplineWorkspace.profile.title")}>
      <form onSubmit={submit} className="flex flex-col gap-5 p-1 font-primary">
        <div className="flex flex-col gap-1">
          <label htmlFor={aliasId} className="text-sm font-medium text-typography-900">
            {t("helplineWorkspace.profile.aliasLabel")}
          </label>
          <Input
            id={aliasId}
            value={displayName}
            maxLength={HELPLINE_LIMITS.DISPLAY_NAME_MAX}
            disabled={!canEdit}
            aria-invalid={aliasError}
            aria-describedby={aliasHintId}
            onChange={event => {
              setDisplayName(event.target.value);
              setAliasError(false);
            }}
          />
          <p
            id={aliasHintId}
            className={`text-xs ${aliasError ? "text-destructive-700" : "text-typography-700"}`}
          >
            {aliasError
              ? t("helplineWorkspace.profile.aliasRequired")
              : t("helplineWorkspace.profile.aliasHint")}
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={maxId} className="text-sm font-medium text-typography-900">
            {t("helplineWorkspace.profile.maxLabel")}
          </label>
          <div className="w-24">
            <Input
              id={maxId}
              type="number"
              min={1}
              max={orgCap}
              value={maxChats}
              disabled={!canEdit}
              aria-describedby={maxHintId}
              onChange={event => setMaxChats(Number(event.target.value) || 1)}
            />
          </div>
          <p id={maxHintId} className="text-xs text-typography-700">
            {t("helplineWorkspace.profile.maxHint", { max: orgCap })}
          </p>
        </div>

        {offered.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-typography-900">
              {t("helplineWorkspace.profile.languagesLabel")}
            </legend>
            <div className="flex flex-wrap gap-3">
              {offered.map(code => (
                <div key={code}>
                  <Checkbox
                    label={<span lang={code}>{languageName(code)}</span>}
                    checked={languages.includes(code)}
                    disabled={!canEdit}
                    onCheckedChange={checked =>
                      setLanguages(current =>
                        checked ? [...current, code] : current.filter(item => item !== code),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <Checkbox
          label={
            <>
              <span className="block text-base text-typography-900">
                {t("helplineWorkspace.profile.notificationsLabel")}
              </span>
              <span className="block text-xs text-typography-700">
                {t("helplineWorkspace.profile.notificationsHint")}
              </span>
            </>
          }
          checked={notifications}
          disabled={!canEdit}
          onCheckedChange={setNotifications}
        />

        <div className="flex gap-2">
          <Button type="submit" disabled={!canEdit || isLoading}>
            {isLoading
              ? t("helplineWorkspace.profile.saving")
              : t("helplineWorkspace.profile.save")}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t("helplineWorkspace.profile.cancel")}
          </Button>
        </div>
      </form>
    </Drawer>
  );
};
