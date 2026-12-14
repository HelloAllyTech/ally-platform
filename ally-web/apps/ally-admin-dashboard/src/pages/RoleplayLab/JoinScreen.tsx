import React from "react";

import { Button, Select, SelectItem } from "@ally-ui-mono/ui-shared";
import type { RoleplayLabRoleplay } from "@api";
import { en } from "@constants";

import { CallOverview } from "./CallOverview";
import { CopyRef } from "./CopyRef";
import { characterName } from "./labCall";
import { ErrorNote } from "./LabPanels";
import { LabPortrait } from "./LabPortrait";
import { useMicCheck, useMicLevel } from "./useCallMedia";

import type { LabError } from "./useRoleplayLabSession";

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
      className="flex h-3 items-center gap-1"
    >
      {Array.from({ length: METER_BARS }, (_, bar) => (
        <span
          key={bar}
          className={`h-full flex-1 rounded-sm transition-colors ${
            bar < lit ? "bg-success-400" : "bg-neutral-200"
          }`}
        />
      ))}
    </div>
  );
};

interface JoinScreenProps {
  roleplay: RoleplayLabRoleplay;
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
export const JoinScreen: React.FC<JoinScreenProps> = ({ roleplay, error, onJoin, onCancel }) => {
  const t = en.roleplayLab;
  const j = t.join;
  const mic = useMicCheck();
  const level = useMicLevel(mic.track);
  const name = characterName(roleplay.title);
  return (
    <section
      aria-labelledby="lab-join-heading"
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl bg-neutral-900 p-6">
          <LabPortrait roleplay={roleplay} size="lg" tone="dark" />
          <p className="font-secondary text-lg text-white">{name}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Select
            id="lab-join-microphone"
            labelText={j.microphone}
            value={mic.deviceId}
            disabled={mic.devices.length === 0}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) => mic.pick(event.target.value)}
          >
            {mic.devices.length === 0 ? (
              <SelectItem value="" text={j.micDefault} />
            ) : (
              mic.devices.map((device, index) => (
                <SelectItem
                  key={device.id}
                  value={device.id}
                  text={device.label || j.micNumber(index + 1)}
                />
              ))
            )}
          </Select>
          <MicMeter level={level} label={j.micLevel} />
          {mic.problem && (
            <p className="text-sm text-amber-700">
              {mic.problem === "blocked" ? j.micBlocked : j.micUnavailable}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="lab-join-heading" className="font-secondary text-2xl text-typography-900">
            {j.heading}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base text-typography-700">{roleplay.title}</p>
            {roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />}
          </div>
        </div>
        <CallOverview roleplay={roleplay} />
        <p className="text-xs text-typography-500 max-w-[65ch]">{j.hint}</p>
        {error && <ErrorNote>{t.errors[error]}</ErrorNote>}
        <div className="flex flex-wrap items-center gap-2">
          <Button kind="primary" size="md" onClick={() => onJoin(mic.deviceId || undefined)}>
            {j.joinCall}
          </Button>
          <Button kind="tertiary" size="md" onClick={onCancel}>
            {j.cancel}
          </Button>
        </div>
      </div>
    </section>
  );
};
