import React, { useId, useState } from "react";

import { Button, ChoiceInput, Field, Input, Select, Textarea } from "@ally-ui-mono/design-system";

import { SAFETY_DEFAULTS, SAFETY_LIMITS } from "./useSafetySettings";
import { SAFETY_PRIVACY_COPY as C } from "../copy/safetyPrivacy";

import type { HumanContact, SafetyValues } from "./useSafetySettings";

/** MD1: ally-be `CARE_TEAM_MAX_RETENTION_DAYS`. */
const CARE_TEAM_MAX_RETENTION_DAYS = 30;

type Save = (patch: Partial<Record<keyof SafetyValues, unknown>>) => Promise<string | null>;

const Problem: React.FC<{ text: string | null; id?: string }> = ({ text, id }) =>
  text ? (
    <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert" id={id}>
      {text}
    </p>
  ) : null;

/** Who will use it: adults only or people who may be under 18. Saves at once. */
export const AudienceAgeField: React.FC<{
  value?: string;
  disabled: boolean;
  save: Save;
  /** Why go-live asked for it (a 409's missing item), shown beside the field. */
  missing?: string | null;
}> = ({ value, disabled, save, missing }) => {
  const [problem, setProblem] = useState<string | null>(null);
  const name = useId();
  const current = value ?? SAFETY_DEFAULTS.audienceAge;
  return (
    <fieldset className="ally-build__choices" disabled={disabled} data-testid="safety-audience">
      <legend className="ally-field__label ds-type-label">{C.audience.label}</legend>
      {(["adults", "includes_minors"] as const).map(id => (
        <label key={id} className="ally-build__choice">
          <ChoiceInput
            type="radio"
            name={name}
            checked={current === id}
            onChange={() => void save({ audienceAge: id }).then(setProblem)}
          />
          <span>{C.audience[id]}</span>
        </label>
      ))}
      {current === "unstated" && (
        <p className="ds-type-body-compact text-ds-muted">{C.audience.unstated}</p>
      )}
      <Problem text={problem ?? missing ?? null} />
    </fieldset>
  );
};

/** FX15 B-C16: the good bot is about children; the support box then adds Childline 1098. Saves at once. */
export const AboutChildrenField: React.FC<{
  value?: boolean;
  disabled: boolean;
  save: Save;
}> = ({ value, disabled, save }) => {
  const [problem, setProblem] = useState<string | null>(null);
  const hint = useId();
  return (
    <div className="ally-field" data-testid="safety-about-children">
      <label className="ally-build__choice">
        <ChoiceInput
          type="checkbox"
          checked={value ?? SAFETY_DEFAULTS.aboutChildren}
          disabled={disabled}
          aria-describedby={hint}
          onChange={e => void save({ aboutChildren: e.target.checked }).then(setProblem)}
        />
        <span>{C.aboutChildren.label}</span>
      </label>
      <p className="ds-type-body-compact text-ds-muted" id={hint}>
        {C.aboutChildren.hint}
      </p>
      <Problem text={problem} />
    </div>
  );
};

/** The first number of the stored helpline ("+91 20 4860 2525, iCall 9152987821" → the first). */
const firstHelpline = (numbers?: string | null): string =>
  (numbers ?? "").split(/\s*(?:,(?!\d)|;|\n|\s\/\s)\s*/)[0]?.trim() ?? "";

/**
 * How a customer reaches a person: phone, email and web page; at least one. RX1 H3: the phone is
 * also the helpline crisis replies give (ally-be writes both on save), so it opens on the
 * helpline's number when the contact has none: one field, never asked twice.
 */
export const HumanContactField: React.FC<{
  value?: HumanContact;
  /** The stored helpline numbers (`helplineNumbers`). */
  helpline?: string | null;
  disabled: boolean;
  save: Save;
  missing?: string | null;
}> = ({ value, helpline, disabled, save, missing }) => {
  const shown = (v?: HumanContact): HumanContact => {
    const phone = v?.phone?.trim() || firstHelpline(helpline);
    return phone ? { ...v, phone } : { ...v };
  };
  const [draft, setDraft] = useState<HumanContact>(shown(value));
  const stamp = JSON.stringify([value ?? {}, helpline ?? ""]);
  const [seen, setSeen] = useState(stamp);
  if (seen !== stamp) {
    setSeen(stamp);
    setDraft(shown(value));
  }
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const id = useId();
  const keys = ["phone", "email", "url"] as const;
  return (
    <div className="ally-field" data-testid="safety-contact">
      <span className="ally-field__label ds-type-label">{C.contact.label}</span>
      <span className="ally-field__hint ds-type-body-compact">{C.contact.hint}</span>
      {keys.map(key => (
        <div key={key} className="ally-field">
          <label className="ds-type-body-compact text-ds-muted" htmlFor={`${id}-${key}`}>
            {C.contact[key]}
          </label>
          <Input
            id={`${id}-${key}`}
            value={draft[key] ?? ""}
            disabled={disabled}
            onChange={e => {
              setDone(false);
              setDraft({ ...draft, [key]: e.target.value });
            }}
          />
          {key === "phone" && (
            <span className="ally-field__hint ds-type-body-compact">{C.contact.phoneHint}</span>
          )}
        </div>
      ))}
      <div>
        <Button
          variant="secondary"
          type="button"
          disabled={disabled}
          onClick={async () => {
            setDone(false);
            const clean = Object.fromEntries(
              keys.map(k => [k, (draft[k] ?? "").trim()]).filter(([, v]) => v),
            );
            // FX1 N20: nothing given and nothing saved before: say what's missing, never "Saved."
            const had = keys.some(k => (value?.[k] ?? "").trim());
            if (!Object.keys(clean).length && !had) {
              setProblem(C.contact.empty);
              return;
            }
            const reason = await save({ humanContact: clean });
            setProblem(reason);
            setDone(!reason);
          }}
        >
          {C.contact.save}
        </Button>
      </div>
      {done && (
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {C.saved}
        </p>
      )}
      <Problem text={problem ?? missing ?? null} />
    </div>
  );
};

/** A whole number from min to max, saved when the box is left. The backend's refusal shows. */
const NumberField: React.FC<{
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  field: keyof SafetyValues;
  disabled: boolean;
  save: Save;
}> = ({ label, hint, value, min, max, field, disabled, save }) => {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [problem, setProblem] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }
  return (
    <div className="ally-field">
      <label className="ally-field__label ds-type-label" htmlFor={id}>
        {label}
      </label>
      <span className="ally-field__hint ds-type-body-compact">{hint}</span>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={text}
        disabled={disabled}
        onChange={e => setText(e.target.value)}
        onBlur={async () => {
          if (text.trim() === String(value)) return;
          const reason = await save({ [field]: Number(text) });
          setProblem(reason);
          if (reason) setText(String(value));
        }}
      />
      <Problem text={problem} />
    </div>
  );
};

const ChoiceField: React.FC<{
  label: string;
  value: string;
  options: Record<string, string>;
  field: keyof SafetyValues;
  disabled: boolean;
  save: Save;
}> = ({ label, value, options, field, disabled, save }) => {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="ally-field">
      <Field label={label}>
        <Select
          value={value}
          disabled={disabled}
          options={Object.entries(options).map(([key, text]) => ({ value: key, label: text }))}
          onValueChange={next => void save({ [field]: next }).then(setProblem)}
        />
      </Field>
      <Problem text={problem} />
    </div>
  );
};

export const AlertPolicyField: React.FC<{
  value?: SafetyValues["alertPolicy"];
  disabled: boolean;
  save: Save;
  /** UX2 (§9): Go live's Safety step names it "Who gets alerts". */
  label?: string;
}> = ({ value, disabled, save, label = C.alerts.label }) => {
  const policy = value ?? SAFETY_DEFAULTS.alertPolicy;
  const [text, setText] = useState((policy.recipients ?? []).join("\n"));
  const [problem, setProblem] = useState<string | null>(null);
  const name = useId();
  const recipients = () =>
    text
      .split("\n")
      .map(l => l.trim())
      .filter(Boolean);
  const write = async (mode: "immediate" | "digest") => {
    const list = recipients();
    setProblem(await save({ alertPolicy: { mode, ...(list.length ? { recipients: list } : {}) } }));
  };
  return (
    <fieldset className="ally-build__choices" disabled={disabled} data-testid="safety-alerts">
      <legend className="ally-field__label ds-type-label">{label}</legend>
      <p className="ds-type-body-compact text-ds-muted">{C.alerts.hint}</p>
      {(["immediate", "digest"] as const).map(mode => (
        <label key={mode} className="ally-build__choice">
          <ChoiceInput
            type="radio"
            name={name}
            checked={policy.mode === mode}
            onChange={() => void write(mode)}
          />
          <span>{C.alerts[mode]}</span>
        </label>
      ))}
      <label className="ally-field">
        <span className="ds-type-body-compact text-ds-muted">{C.alerts.recipients}</span>
        <Textarea rows={2} value={text} onChange={e => setText(e.target.value)} />
      </label>
      <p className="ds-type-body-compact text-ds-muted">{C.alerts.recipientsHint}</p>
      <div>
        <Button variant="secondary" type="button" onClick={() => void write(policy.mode)}>
          {C.alerts.save}
        </Button>
      </div>
      <Problem text={problem} />
    </fieldset>
  );
};

/** RX1 decision 3: the organisation's safeguarding contact (a name and an email). */
export const SafeguardingContactField: React.FC<{
  value?: SafetyValues["safeguardingContact"];
  disabled: boolean;
  save: Save;
}> = ({ value, disabled, save }) => {
  const [name, setName] = useState(value?.name ?? "");
  const [email, setEmail] = useState(value?.email ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const nameId = useId();
  const emailId = useId();
  return (
    <fieldset className="ally-build__choices" disabled={disabled} data-testid="safety-safeguarding">
      <legend className="ally-field__label ds-type-label">{C.safeguarding.label}</legend>
      <p className="ds-type-body-compact text-ds-muted">{C.safeguarding.hint}</p>
      <label className="ally-field" htmlFor={nameId}>
        <span className="ds-type-body-compact text-ds-muted">{C.safeguarding.name}</span>
        <Input id={nameId} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="ally-field" htmlFor={emailId}>
        <span className="ds-type-body-compact text-ds-muted">{C.safeguarding.email}</span>
        <Input id={emailId} type="email" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      <div>
        <Button
          variant="secondary"
          type="button"
          onClick={async () =>
            setProblem(
              await save({ safeguardingContact: { name: name.trim(), email: email.trim() } }),
            )
          }
        >
          {C.safeguarding.save}
        </Button>{" "}
        {value ? (
          <Button
            variant="secondary"
            type="button"
            onClick={async () => {
              const reason = await save({ safeguardingContact: null });
              setProblem(reason);
              if (!reason) {
                setName("");
                setEmail("");
              }
            }}
          >
            {C.safeguarding.clear}
          </Button>
        ) : null}
      </div>
      <Problem text={problem} />
    </fieldset>
  );
};

const TimeZoneField: React.FC<{ value: string; disabled: boolean; save: Save }> = ({
  value,
  disabled,
  save,
}) => {
  const id = useId();
  const [text, setText] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  return (
    <div className="ally-field">
      <label className="ally-field__label ds-type-label" htmlFor={id}>
        {C.timeZone.label}
      </label>
      <span className="ally-field__hint ds-type-body-compact">{C.timeZone.hint}</span>
      <Input
        id={id}
        value={text}
        disabled={disabled}
        onChange={e => setText(e.target.value)}
        onBlur={async () => {
          if (text.trim() === value) return;
          const reason = await save({ timeZone: text.trim() });
          setProblem(reason);
          if (reason) setText(value);
        }}
      />
      <Problem text={problem} />
    </div>
  );
};

/** The rest of "Safety and privacy": everything except audience and contact (used in Settings). */
export const SafetyPrivacyFields: React.FC<{
  values: SafetyValues;
  disabled: boolean;
  save: Save;
  /** MD1: a care-team assistant keeps chats 30 days at most. */
  careTeam?: boolean;
  /** Shows the safeguarding contact, which only risk policy v2 reads (RX1 condition 6). */
  safeguarding?: boolean;
}> = ({ values, disabled, save, careTeam = false, safeguarding = false }) => (
  <>
    <AudienceAgeField value={values.audienceAge} disabled={disabled} save={save} />
    <AboutChildrenField value={values.aboutChildren} disabled={disabled} save={save} />
    <HumanContactField
      value={values.humanContact}
      helpline={values.helplineNumbers}
      disabled={disabled}
      save={save}
    />
    <NumberField
      label={C.retention.label}
      hint={C.retention.hint}
      value={
        careTeam
          ? Math.min(
              values.retentionDays ?? CARE_TEAM_MAX_RETENTION_DAYS,
              CARE_TEAM_MAX_RETENTION_DAYS,
            )
          : (values.retentionDays ?? SAFETY_DEFAULTS.retentionDays)
      }
      {...SAFETY_LIMITS.retentionDays}
      {...(careTeam ? { max: CARE_TEAM_MAX_RETENTION_DAYS } : {})}
      field="retentionDays"
      disabled={disabled}
      save={save}
    />
    <ChoiceField
      label={C.noAnswer.label}
      value={values.noAnswerMode ?? SAFETY_DEFAULTS.noAnswerMode}
      options={{
        say_unknown_offer_person: C.noAnswer.say_unknown_offer_person,
        say_unknown: C.noAnswer.say_unknown,
        offer_person: C.noAnswer.offer_person,
      }}
      field="noAnswerMode"
      disabled={disabled}
      save={save}
    />
    <AlertPolicyField value={values.alertPolicy} disabled={disabled} save={save} />
    {safeguarding && (
      <SafeguardingContactField
        value={values.safeguardingContact}
        disabled={disabled}
        save={save}
      />
    )}
    <NumberField
      label={C.wait.label}
      hint={C.wait.hint}
      value={
        values.waitBeforeNoOneAvailableMinutes ?? SAFETY_DEFAULTS.waitBeforeNoOneAvailableMinutes
      }
      {...SAFETY_LIMITS.waitBeforeNoOneAvailableMinutes}
      field="waitBeforeNoOneAvailableMinutes"
      disabled={disabled}
      save={save}
    />
    <ChoiceField
      label={C.resume.label}
      value={values.crisisResumeRule ?? SAFETY_DEFAULTS.crisisResumeRule}
      options={{ never: C.resume.never, after_idle: C.resume.after_idle }}
      field="crisisResumeRule"
      disabled={disabled}
      save={save}
    />
    <TimeZoneField
      value={values.timeZone ?? SAFETY_DEFAULTS.timeZone}
      disabled={disabled}
      save={save}
    />
  </>
);
