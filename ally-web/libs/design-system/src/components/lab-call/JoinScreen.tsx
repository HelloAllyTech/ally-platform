import React from "react";

import { characterName } from "@ally-ui-mono/shared/lab-call/labCall";
import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";
import type { LabCallRoleplay } from "@ally-ui-mono/shared/lab-call/types";
import { useMicCheck, useMicLevel } from "@ally-ui-mono/shared/lab-call/useCallMedia";
import type { LabError } from "@ally-ui-mono/shared/lab-call/useLabCallSession";

import { Button } from "../Button";
import { Field } from "../Field";
import { Select } from "../Select";
import { CallOverview } from "./CallOverview";
import { ErrorNote } from "./LabCallPanels";
import { LabPortrait } from "./LabPortrait";

const METER_BARS = 12;

/** How loud the microphone is now, as a row of bars. */
export const MicMeter: React.FC<{ level: number; label: string }> = ({ level, label }) => {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * METER_BARS);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
      className="flex h-3 items-center gap-ds-1"
    >
      {Array.from({ length: METER_BARS }, (_, bar) => (
        <span
          key={bar}
          className={`h-full flex-1 rounded-ds-sm transition-colors ${
            bar < lit ? "bg-ds-success" : "bg-ds-line-strong"
          }`}
        />
      ))}
    </div>
  );
};

export interface JoinScreenProps {
  roleplay: LabCallRoleplay;
  /** The portrait to show (fetched by the app); none: initials. */
  portraitSrc?: string | null;
  /** Beside the title: the admin Lab puts the roleplay's code here. */
  badge?: React.ReactNode;
  /** Why the last try didn't start, if it didn't. */
  error: LabError | null;
  /** Start the call: ally-be opens the room only now. */
  onJoin: (microphoneId?: string) => void;
  onCancel: () => void;
}

/**
 * Before the call, like a video call's waiting room: who is calling, what to practise, a
 * microphone check, and Join call. Nothing is opened (no room, no run) until Join, so the
 * character speaks only once the counselor is there.
 */
export const JoinScreen: React.FC<JoinScreenProps> = ({
  roleplay,
  portraitSrc,
  badge,
  error,
  onJoin,
  onCancel,
}) => {
  const t = LAB_CALL_STRINGS;
  const j = t.join;
  const mic = useMicCheck();
  const level = useMicLevel(mic.track);
  const name = characterName(roleplay.title);
  return (
    <section
      aria-labelledby="lab-join-heading"
      className="grid grid-cols-1 items-start gap-ds-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
    >
      <div className="flex flex-col gap-ds-4">
        <div
          data-theme="dark"
          className="flex aspect-video flex-col items-center justify-center gap-ds-3 rounded-ds-card bg-ds-immersive-bg p-ds-6"
        >
          <LabPortrait roleplay={roleplay} src={portraitSrc} size="lg" />
          <p className="ds-type-h3 text-ds-immersive-ink">{name}</p>
        </div>
        <div className="flex flex-col gap-ds-2">
          <Field label={j.microphone} id="lab-join-microphone">
            <Select
              id="lab-join-microphone"
              value={mic.deviceId}
              disabled={mic.devices.length === 0}
              onValueChange={mic.pick}
              options={
                mic.devices.length === 0
                  ? [{ value: "", label: j.micDefault }]
                  : mic.devices.map((device, index) => ({
                      value: device.id,
                      label: device.label || j.micNumber(index + 1),
                    }))
              }
            />
          </Field>
          <MicMeter level={level} label={j.micLevel} />
          {mic.problem && (
            <p className="ds-type-body-compact text-ds-warning">
              {mic.problem === "blocked" ? j.micBlocked : j.micUnavailable}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-ds-4">
        <div className="flex flex-col gap-ds-1">
          <h2 id="lab-join-heading" className="ds-type-h2 text-ds-ink">
            {j.heading}
          </h2>
          <div className="flex flex-wrap items-center gap-ds-2">
            <p className="ds-type-body text-ds-ink-2">{roleplay.title}</p>
            {badge}
          </div>
        </div>
        <CallOverview roleplay={roleplay} />
        <p className="ds-type-caption max-w-[65ch] text-ds-muted">{j.hint}</p>
        {error && <ErrorNote>{t.errors[error]}</ErrorNote>}
        <div className="flex flex-wrap items-center gap-ds-2">
          <Button variant="primary" size="md" onClick={() => onJoin(mic.deviceId || undefined)}>
            {j.joinCall}
          </Button>
          <Button variant="ghost" size="md" onClick={onCancel}>
            {j.cancel}
          </Button>
        </div>
      </div>
    </section>
  );
};
