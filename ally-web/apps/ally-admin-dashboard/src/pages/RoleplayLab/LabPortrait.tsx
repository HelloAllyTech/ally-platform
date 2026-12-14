import React, { useState } from "react";

import { useGetRoleplayLabPortraitQuery, type RoleplayLabRoleplay } from "@api";
import { en } from "@constants";

import { characterName, initialsOf } from "./labCall";

const SIZES = {
  sm: "h-12 w-12 text-base",
  md: "h-24 w-24 text-3xl",
  lg: "h-32 w-32 text-4xl sm:h-40 sm:w-40",
  xl: "h-36 w-36 text-5xl sm:h-48 sm:w-48 lg:h-56 lg:w-56",
} as const;

const TONES = {
  light: "bg-primary-100 text-primary-700",
  dark: "bg-neutral-700 text-white",
} as const;

interface LabPortraitProps {
  roleplay: Pick<RoleplayLabRoleplay, "id" | "title" | "portrait">;
  size: keyof typeof SIZES;
  /** light on the page, dark on the call screen. */
  tone?: keyof typeof TONES;
  /** Beside the character's name already: hidden from screen readers. */
  decorative?: boolean;
  className?: string;
}

/**
 * The character's portrait, round, from the roleplay's package (fetched with the admin's token,
 * cached per roleplay). Its initials while it loads, or when there is none.
 */
export const LabPortrait: React.FC<LabPortraitProps> = ({
  roleplay,
  size,
  tone = "light",
  decorative = false,
  className = "",
}) => {
  const name = characterName(roleplay.title);
  const label = en.roleplayLab.portraitOf(name);
  const { data: src, isError } = useGetRoleplayLabPortraitQuery(roleplay.id, {
    skip: !roleplay.portrait,
  });
  const [broken, setBroken] = useState(false);
  const showImage = Boolean(roleplay.portrait && src && !isError && !broken);
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ${SIZES[size]} ${TONES[tone]} ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={decorative ? "" : label}
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <span
          {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
          className="flex h-full w-full select-none items-center justify-center font-secondary"
        >
          {initialsOf(name)}
        </span>
      )}
    </div>
  );
};
