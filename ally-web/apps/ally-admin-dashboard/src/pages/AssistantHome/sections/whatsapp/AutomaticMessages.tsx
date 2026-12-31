import React, { useState } from "react";

import { DateField, Field } from "@ally-ui-mono/design-system";
import {
  useGetOutboundSendsQuery,
  useGetOutboundSettingsQuery,
  useSaveOutboundSettingsMutation,
  type OutboundSettings,
} from "@api";

import { shortDate } from "./shared";
import { WA_B } from "../../copy/waB";
import { Group } from "../../fields";
import { StatusTag } from "../../ui/StatusTag";
import { SwitchRow } from "../../ui/SwitchRow";

const t = WA_B.automatic;
const s = WA_B.sends;

const TONE = {
  sent: "done",
  queued: "new",
  sending: "active",
  skipped: "neutral",
  failed: "stopped",
  uncertain: "stopped",
} as const;

/**
 * WA-B §4: the three automatic messages, each off until the owner turns it on, quiet hours, and
 * the recent sends with why any wasn't sent. Viewers see the switches but can't change them.
 */
export const AutomaticMessages: React.FC<{ botId: string; canEdit: boolean }> = ({
  botId,
  canEdit,
}) => {
  const { data: settings } = useGetOutboundSettingsQuery(botId);
  const { data: sends } = useGetOutboundSendsQuery(botId);
  const [save] = useSaveOutboundSettingsMutation();
  const [error, setError] = useState(false);

  if (!settings) return null;
  const change = async (patch: Partial<OutboundSettings>) => {
    setError(false);
    try {
      await save({ id: botId, ...patch }).unwrap();
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <Group title={t.title} hint={t.hint} testId="wa-automatic">
        <SwitchRow
          label={t.confirmations}
          hint={t.confirmationsHint}
          checked={settings.confirmations}
          disabled={!canEdit}
          onChange={confirmations => change({ confirmations })}
        />
        <SwitchRow
          label={t.reminders}
          hint={t.remindersHint}
          checked={settings.reminders}
          disabled={!canEdit}
          onChange={reminders => change({ reminders })}
        />
        <SwitchRow
          label={t.followUps}
          hint={t.followUpsHint}
          checked={settings.callbackFollowUps}
          disabled={!canEdit}
          onChange={callbackFollowUps => change({ callbackFollowUps })}
        />
        <h4 className="ally-home__group-title">{t.quietTitle}</h4>
        <p className="ally-field__hint ds-type-body-compact">{t.quietHint}</p>
        <div className="ally-home__row" data-testid="wa-quiet-hours">
          <Field label={t.quietFrom}>
            <DateField
              kind="time"
              value={settings.quietHours.start}
              disabled={!canEdit}
              onChange={e =>
                change({ quietHours: { ...settings.quietHours, start: e.target.value } })
              }
            />
          </Field>
          <Field label={t.quietUntil}>
            <DateField
              kind="time"
              value={settings.quietHours.end}
              disabled={!canEdit}
              onChange={e =>
                change({ quietHours: { ...settings.quietHours, end: e.target.value } })
              }
            />
          </Field>
        </div>
        {error && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {t.saveFailed}
          </p>
        )}
      </Group>

      <Group title={s.title} testId="wa-sends">
        {!sends?.length ? (
          <p className="ally-field__hint ds-type-body-compact">{s.empty}</p>
        ) : (
          <ul className="ally-home__domains">
            {sends.slice(0, 20).map(row => {
              const why = row.skipReason ?? row.deferredFor ?? row.failureReason;
              return (
                <li key={row.id} data-testid="wa-send">
                  <span className="ally-home__strong">
                    {s.purpose[row.purpose] ?? row.purpose} ·{" "}
                    {row.contactName ?? WA_B.contacts.noName}
                  </span>{" "}
                  <StatusTag label={s.status[row.status] ?? row.status} tone={TONE[row.status]} />{" "}
                  <span className="ds-type-body-compact text-ds-muted">
                    {shortDate(row.sentAt ?? row.createdAt)}
                  </span>
                  {why && row.status !== "sent" && (
                    <span className="ds-type-body-compact text-ds-muted">
                      {" "}
                      · {s.reasons[why] ?? why}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Group>
    </>
  );
};
