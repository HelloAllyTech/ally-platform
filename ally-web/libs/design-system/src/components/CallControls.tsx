import { type ReactNode } from "react";

import { CallControlButton, type CallControlTone } from "./CallControlButton";

export interface CallControl {
  id: string;
  label: string;
  icon: ReactNode;
  tone?: CallControlTone;
  /** For a toggle: whether it is on. */
  pressed?: boolean;
  disabled?: boolean;
  /** Left out of the bar when false. */
  show?: boolean;
  onClick: () => void;
  testId?: string;
}

export interface CallControlsProps {
  controls: CallControl[];
  testId?: string;
}

/** The control bar of a call: mute, focus, pause, end and the like, side by side on the immersive surface. */
export function CallControls({ controls, testId }: CallControlsProps) {
  return (
    <div
      role="group"
      data-testid={testId}
      className="flex flex-wrap items-center justify-center gap-ds-2"
    >
      {controls
        .filter(control => control.show !== false)
        .map(({ id, label, icon, tone, pressed, disabled, onClick, testId: controlTestId }) => (
          <CallControlButton
            key={id}
            icon={icon}
            label={label}
            tone={pressed && !tone ? "active" : tone}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
            data-testid={controlTestId}
          />
        ))}
    </div>
  );
}
