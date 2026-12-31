import React from "react";

import { Checkbox, DateField, Field, Input } from "@ally-ui-mono/design-system";
import type { HandoverSettings as Settings } from "@types";

import { HOME } from "../copy";
import { Group } from "../fields";

import type { HomeField } from "../useHomeField";

const t = HOME.handover;
const DAYS = [1, 2, 3, 4, 5, 6, 0];

/**
 * When someone asks for a person (chunk 11a): what visitors are told, opening hours (optional;
 * without them the in-hours line is always used), the auto hand-back, the owners' email, and
 * whether a reply is signed with the team member's first name. Saves as you go, like every field.
 */
export const HandoverSettingsGroup: React.FC<{
  field: HomeField<Settings>;
  disabled: boolean;
  /** The assistant's time zone (chunk 6b): opening hours start in it; they keep their own after. */
  zone?: string;
}> = ({ field, disabled, zone = "Asia/Kolkata" }) => {
  const value = field.value;
  const set = (patch: Partial<Settings>, now = false) => field.set({ ...value, ...patch }, { now });
  const hours = value.hours;

  return (
    <Group title={t.title} testId="share-handover">
      <Field label={t.replyWithin}>
        <Input
          value={value.replyWithin}
          maxLength={40}
          disabled={disabled}
          onChange={event => set({ replyWithin: event.target.value })}
          onBlur={field.flush}
        />
      </Field>

      <fieldset className="ally-field ally-home__hours" disabled={disabled}>
        <legend className="ally-field__label ds-type-label">{t.hours}</legend>
        <span className="ally-field__hint ds-type-body-compact">{t.hoursHint}</span>
        <Checkbox
          label={t.setHours}
          checked={hours !== null}
          disabled={disabled}
          onCheckedChange={on =>
            set(
              {
                hours: on
                  ? {
                      timeZone: zone,
                      days: [1, 2, 3, 4, 5],
                      from: "09:00",
                      to: "18:00",
                    }
                  : null,
              },
              true,
            )
          }
        />
        {hours && (
          <>
            <div className="ally-home__days" role="group" aria-label={t.days}>
              {DAYS.map(day => (
                <Checkbox
                  key={day}
                  label={t.dayNames[day]}
                  checked={hours.days.includes(day)}
                  disabled={disabled}
                  onCheckedChange={on =>
                    set(
                      {
                        hours: {
                          ...hours,
                          days: on
                            ? [...hours.days, day].sort()
                            : hours.days.filter(d => d !== day),
                        },
                      },
                      true,
                    )
                  }
                />
              ))}
            </div>
            <div className="ally-home__times">
              <Field label={t.from}>
                <DateField
                  kind="time"
                  value={hours.from}
                  disabled={disabled}
                  onChange={event => set({ hours: { ...hours, from: event.target.value } }, true)}
                />
              </Field>
              <Field label={t.to}>
                <DateField
                  kind="time"
                  value={hours.to}
                  disabled={disabled}
                  onChange={event => set({ hours: { ...hours, to: event.target.value } }, true)}
                />
              </Field>
            </div>
          </>
        )}
      </fieldset>

      <div className="ally-home__numbers">
        <Field label={t.autoHandBack}>
          <Input
            type="number"
            min={1}
            max={72}
            value={value.autoHandBackHours}
            disabled={disabled}
            onChange={event => set({ autoHandBackHours: Number(event.target.value) })}
            onBlur={field.flush}
          />
        </Field>
        <Field label={t.emailAfter}>
          <Input
            type="number"
            min={5}
            max={240}
            value={value.emailAfterMinutes}
            disabled={disabled}
            onChange={event => set({ emailAfterMinutes: Number(event.target.value) })}
            onBlur={field.flush}
          />
        </Field>
      </div>

      <Checkbox
        label={t.showFirstName}
        checked={value.showFirstName}
        disabled={disabled}
        onCheckedChange={on => set({ showFirstName: on }, true)}
      />

      {field.error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {field.error}
        </p>
      )}
    </Group>
  );
};
