import React from "react";

import {
  LabPortrait as SharedLabPortrait,
  type LabPortraitProps,
} from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import { useGetRoleplayLabPortraitQuery, type RoleplayLabRoleplay } from "@api";

/**
 * The character's portrait in the Lab: the shared portrait (ui-shared), with the image fetched
 * with the admin's token and cached per roleplay.
 */
export const LabPortrait: React.FC<
  Omit<LabPortraitProps, "roleplay" | "src"> & {
    roleplay: Pick<RoleplayLabRoleplay, "id" | "title" | "portrait">;
  }
> = ({ roleplay, ...rest }) => {
  const { data: src, isError } = useGetRoleplayLabPortraitQuery(roleplay.id, {
    skip: !roleplay.portrait,
  });
  return <SharedLabPortrait roleplay={roleplay} src={isError ? null : src} {...rest} />;
};

/** The admin's portrait image for a roleplay, for the shared screens' `portraitSrc`. */
export const useLabPortraitSrc = (
  roleplay: Pick<RoleplayLabRoleplay, "id" | "portrait"> | null,
): string | null => {
  const { data, isError } = useGetRoleplayLabPortraitQuery(roleplay?.id ?? "", {
    skip: !roleplay?.portrait,
  });
  return isError ? null : (data ?? null);
};
