import React, { useState } from "react";

import { characterName, initialsOf } from "@ally-ui-mono/shared/lab-call/labCall";
import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";
import type { LabCallRoleplay } from "@ally-ui-mono/shared/lab-call/types";

const SIZES = {
  sm: "h-12 w-12 text-base",
  md: "h-24 w-24 text-3xl",
  lg: "h-32 w-32 text-4xl sm:h-40 sm:w-40",
  xl: "h-36 w-36 text-5xl sm:h-48 sm:w-48 lg:h-56 lg:w-56",
} as const;

export interface LabPortraitProps {
  roleplay: Pick<LabCallRoleplay, "title" | "portrait">;
  /** The image to show (an object URL each app fetches with its own token); none: initials. */
  src?: string | null;
  size: keyof typeof SIZES;
  /** Beside the character's name already: hidden from screen readers. */
  decorative?: boolean;
}

/** The character's portrait, round. Its initials while it loads, or when there is none. */
export const LabPortrait: React.FC<LabPortraitProps> = ({
  roleplay,
  src,
  size,
  decorative = false,
}) => {
  const name = characterName(roleplay.title);
  const label = LAB_CALL_STRINGS.portraitOf(name);
  const [broken, setBroken] = useState(false);
  const showImage = Boolean(roleplay.portrait !== false && src && !broken);
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full bg-ds-accent-soft text-ds-accent-text ${SIZES[size]}`}
    >
      {showImage ? (
        <img
          src={src ?? undefined}
          alt={decorative ? "" : label}
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <span
          {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
          className="flex h-full w-full select-none items-center justify-center font-serif"
        >
          {initialsOf(name)}
        </span>
      )}
    </div>
  );
};
